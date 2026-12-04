import { randomUUID } from 'node:crypto';
import { Router, type Request } from 'express';
import { applicationDefault, cert, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth, type DecodedIdToken } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';
import { z } from 'zod';
import firebaseConfig from './firebase-applet-config.json' with { type: 'json' };
import {
  catalogSchema, type AuditEntry, type CatalogEntry, type CatalogWord,
  type PublishedEntry, type StaffRole,
} from './src/admin/catalog.ts';

class RequestError extends Error {
  constructor(readonly status: number, message: string) {
    super(message);
  }
}

function services() {
  const app = getApps().find((candidate) => candidate.name === 'vocabmaster-admin')
    ?? initializeApp({
      projectId: firebaseConfig.projectId,
      credential: process.env.FIREBASE_ADMIN_CREDENTIALS
        ? cert(JSON.parse(process.env.FIREBASE_ADMIN_CREDENTIALS))
        : applicationDefault(),
    }, 'vocabmaster-admin');
  return { db: getFirestore(app, firebaseConfig.firestoreDatabaseId), auth: getAuth(app) };
}

const bootstrapUid = () => process.env.VOCABMASTER_ADMIN_UID;
const privateCollection = 'adminCatalog';
const publishedCollection = 'publishedCatalog';
const rolesCollection = 'adminRoles';
const auditCollection = 'adminAudit';

async function staff(req: Request, required?: StaffRole) {
  const match = req.get('Authorization')?.match(/^Bearer (\S+)$/i);
  if (!match) throw new RequestError(401, 'Sign in with Google to continue.');
  const { db, auth } = services();
  let user: DecodedIdToken;
  try {
    user = await auth.verifyIdToken(match[1], true);
  } catch (error) {
    const code = (error as { code?: string }).code;
    if (code && /^(auth\/)?(argument-error|id-token-expired|id-token-revoked|user-disabled|user-not-found|invalid-id-token)$/.test(code)) {
      throw new RequestError(401, 'Your session expired. Sign in again.');
    }
    throw error;
  }
  if (!user.email_verified) throw new RequestError(403, 'A verified account is required.');
  const role = user.uid === bootstrapUid()
    ? 'admin'
    : (await db.collection(rolesCollection).doc(user.uid).get()).data()?.role;
  if ((role !== 'admin' && role !== 'editor') || (required && role !== required)) {
    throw new RequestError(403, 'Your account does not have access to this action.');
  }
  return { db, auth, user, role: role as StaffRole };
}

function audit(actor: string, action: string, target: string): Omit<AuditEntry, 'id'> {
  return { actor, action, target, date: new Date().toISOString() };
}

const mutationSchema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('save'), revision: z.number().int().nonnegative(), content: catalogSchema }),
  z.object({
    action: z.enum(['submit', 'publish', 'archive', 'return']),
    revision: z.number().int().positive(),
  }),
]);

export function createAdminRouter() {
  const router = Router();
  router.use((_req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });
  router.get('/published', async (req, res, next) => {
    try {
      const cursor = z.uuid().optional().parse(req.query.cursor);
      let query = services().db.collection(publishedCollection).orderBy('__name__').limit(41);
      if (cursor) query = query.startAfter(cursor);
      const result = await query.get();
      const entries = result.docs.slice(0, 40).map((doc) => doc.data() as PublishedEntry);
      res.json({ entries, next: result.size > 40 ? entries.at(-1)?.id : undefined });
    } catch (error) { next(error); }
  });
  router.get('/session', async (req, res, next) => {
    try {
      const { role } = await staff(req);
      res.json({ role });
    } catch (error) { next(error); }
  });
  router.get('/catalog', async (req, res, next) => {
    try {
      const { db } = await staff(req);
      const cursor = z.uuid().optional().parse(req.query.cursor);
      let query = db.collection(privateCollection).orderBy('__name__').limit(101);
      if (cursor) query = query.startAfter(cursor);
      const documents = await query.get();
      const entries = documents.docs.slice(0, 100).map((doc) => doc.data() as CatalogEntry);
      res.json({ entries, next: documents.size > 100 ? entries.at(-1)?.id : undefined });
    } catch (error) { next(error); }
  });
  router.post('/catalog/:id', async (req, res, next) => {
    try {
      const { db, user, role } = await staff(req);
      const mutation = mutationSchema.parse(req.body);
      const id = z.uuid().parse(req.params.id);
      const ref = db.collection(privateCollection).doc(id);
      const publicRef = db.collection(publishedCollection).doc(id);
      const auditRef = db.collection(auditCollection).doc(randomUUID());
      const result = await db.runTransaction(async (transaction) => {
        const stored = (await transaction.get(ref)).data() as CatalogEntry | undefined;
        if (mutation.revision !== (stored?.revision ?? 0)) {
          throw new RequestError(409, 'This entry changed. Reload the catalog and try again.');
        }
        const entry = stored ?? { id, status: 'draft', live: false, revision: 0 };
        if (mutation.action === 'save') {
          if (stored && stored.content.kind !== mutation.content.kind) {
            throw new RequestError(400, 'The entry type cannot change.');
          }
          if (entry.status === 'review') throw new RequestError(409, 'Return the entry to Draft before editing.');
          const updated: CatalogEntry = { ...entry, content: mutation.content, status: 'draft', revision: entry.revision + 1 };
          transaction.set(ref, updated);
          transaction.set(auditRef, audit(user.uid, 'save', mutation.content.title));
          return updated;
        }
        if (!stored) throw new RequestError(404, 'Entry not found.');
        if (['publish', 'archive', 'return'].includes(mutation.action) && role !== 'admin') {
          throw new RequestError(403, 'An administrator must perform this action.');
        }
        const updated = { ...stored, revision: stored.revision + 1 };
        switch (mutation.action) {
          case 'submit':
            if (stored.status !== 'draft') throw new RequestError(409, 'Only drafts can be submitted.');
            updated.status = 'review';
            break;
          case 'return':
            if (stored.status !== 'review') throw new RequestError(409, 'Only entries in review can be returned.');
            updated.status = 'draft';
            break;
          case 'publish': {
            if (stored.status !== 'review') throw new RequestError(409, 'Submit the entry for review first.');
            let words: CatalogWord[] = [];
            if (stored.content.kind === 'lesson') {
              if (!stored.content.wordIds.length) throw new RequestError(400, 'Choose at least one published word.');
              const docs = await transaction.getAll(...stored.content.wordIds.map((wordId) =>
                db.collection(publishedCollection).doc(wordId)));
              words = docs.map((doc) => {
                const word = (doc.data() as PublishedEntry | undefined)?.content;
                if (!word || word.kind !== 'word') throw new RequestError(409, 'A selected word is no longer published.');
                return word;
              });
            }
            const published: PublishedEntry = { id, content: stored.content, words, publishedAt: new Date().toISOString() };
            transaction.set(publicRef, published);
            updated.status = 'published';
            updated.live = true;
            break;
          }
          case 'archive':
            if (!stored.live) throw new RequestError(409, 'This entry is already offline.');
            transaction.delete(publicRef);
            updated.status = 'archived';
            updated.live = false;
            break;
        }
        transaction.set(ref, updated);
        transaction.set(auditRef, audit(user.uid, mutation.action, stored.content.title));
        return updated;
      });
      res.json(result);
    } catch (error) { next(error); }
  });
  router.get('/users', async (req, res, next) => {
    try {
      const { auth, db } = await staff(req, 'admin');
      const cursor = z.string().optional().parse(req.query.cursor);
      const page = await auth.listUsers(40, cursor);
      const roles = page.users.length
        ? await db.getAll(...page.users.map((user) => db.collection(rolesCollection).doc(user.uid)))
        : [];
      res.json({
        next: page.pageToken,
        users: page.users.map((user, index) => ({
          uid: user.uid,
          email: user.email,
          disabled: user.disabled,
          verified: user.emailVerified,
          bootstrap: user.uid === bootstrapUid(),
          role: user.uid === bootstrapUid() ? 'admin' : roles[index].data()?.role ?? 'learner',
        })),
      });
    } catch (error) { next(error); }
  });
  router.put('/users/:uid/role', async (req, res, next) => {
    try {
      const { db, auth, user } = await staff(req, 'admin');
      const uid = z.string().min(1).max(128).regex(/^[^/]+$/).parse(req.params.uid);
      const role = z.enum(['learner', 'editor', 'admin']).parse(req.body?.role);
      if (uid === user.uid || uid === bootstrapUid()) throw new RequestError(400, 'This account role cannot be changed here.');
      const target = await auth.getUser(uid);
      if (role !== 'learner' && (!target.emailVerified || target.disabled)) {
        throw new RequestError(400, 'Staff accounts must be verified and enabled.');
      }
      const batch = db.batch();
      const ref = db.collection(rolesCollection).doc(uid);
      if (role === 'learner') batch.delete(ref);
      else batch.set(ref, { role });
      batch.set(db.collection(auditCollection).doc(), audit(user.uid, `role:${role}`, uid));
      await batch.commit();
      res.json({ role });
    } catch (error) { next(error); }
  });
  router.get('/activity', async (req, res, next) => {
    try {
      const { db } = await staff(req, 'admin');
      const activity = await db.collection(auditCollection).orderBy('date', 'desc').limit(50).get();
      res.json(activity.docs.map((doc) => ({ id: doc.id, ...doc.data() })));
    } catch (error) { next(error); }
  });
  router.use((error: unknown, _req: Request, res: import('express').Response, _next: import('express').NextFunction) => {
    if (error instanceof RequestError) return res.status(error.status).json({ error: error.message });
    if (error instanceof z.ZodError) return res.status(400).json({ error: 'Check the submitted fields and try again.' });
    console.error('Catalog request failed', (error as { code?: string })?.code ?? 'unknown');
    return res.status(503).json({ error: 'The catalog service is unavailable.' });
  });
  return router;
}
