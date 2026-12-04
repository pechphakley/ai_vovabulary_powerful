import { useEffect, useState, type FormEvent } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { auth, signInWithGoogle, signOutUser } from '../lib/firebase';
import { catalogPages, catalogRequest } from './api';
import { levels, type AuditEntry, type CatalogContent, type CatalogEntry, type ManagedUser, type StaffRole } from './catalog';

type Tab = 'Dashboard' | 'Vocabulary' | 'Lessons' | 'Users' | 'Activity';
type Action = 'submit' | 'publish' | 'archive' | 'return';

const labels: Record<Action, string> = {
  submit: 'Submit for review', publish: 'Publish', archive: 'Unpublish', return: 'Return to draft',
};
const button = 'rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium hover:bg-slate-100 disabled:opacity-50';
const primary = 'rounded-lg bg-indigo-700 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-800 disabled:opacity-50';
const field = 'w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm';
const panel = 'rounded-xl border border-slate-200 bg-white p-5';
const statusLabel = { draft: 'Draft', review: 'In Review', published: 'Published', archived: 'Unpublished' };

function newEntry(kind: CatalogContent['kind']): CatalogEntry {
  const base = { title: '', category: '', level: 'B1' as const };
  return {
    id: crypto.randomUUID(), revision: 0, status: 'draft', live: false,
    content: kind === 'word'
      ? { ...base, kind, khmer: '', definition: '', partOfSpeech: 'noun', example: '', image: '' }
      : { ...base, kind, description: '', wordIds: [] },
  };
}

export function AdminPage() {
  const [user, setUser] = useState<User | null | undefined>(undefined);
  const [role, setRole] = useState<StaffRole>();
  const [entries, setEntries] = useState<CatalogEntry[]>([]);
  const [users, setUsers] = useState<ManagedUser[]>([]);
  const [userCursor, setUserCursor] = useState<string>();
  const [activity, setActivity] = useState<AuditEntry[]>([]);
  const [tab, setTab] = useState<Tab>('Dashboard');
  const [selected, setSelected] = useState<CatalogEntry>();
  const [search, setSearch] = useState('');
  const [level, setLevel] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [health, setHealth] = useState<{ geminiConfigured: boolean; usage: { aiErrors: number } }>();
  const savedSelection = entries.find((entry) => entry.id === selected?.id);
  const dirty = Boolean(selected && (!savedSelection || selected.content !== savedSelection.content));

  useEffect(() => {
    if (!role || tab !== 'Dashboard') return;
    const controller = new AbortController();
    fetch('/api/health', { signal: controller.signal })
      .then((response) => response.ok ? response.json() : undefined)
      .then((data) => { if (!controller.signal.aborted) setHealth(data); })
      .catch(() => { if (!controller.signal.aborted) setHealth(undefined); });
    return () => controller.abort();
  }, [role, tab]);

  async function run(operation: () => Promise<void>) {
    setBusy(true);
    setMessage('');
    try {
      await operation();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'The operation failed.');
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    if (!auth) {
      setUser(null);
      return;
    }
    return onAuthStateChanged(auth, setUser);
  }, []);

  useEffect(() => {
    setRole(undefined);
    setSelected(undefined);
    setEntries([]);
    setUsers([]);
    setActivity([]);
    setTab('Dashboard');
    if (!user) return;
    let active = true;
    setMessage('');
    void Promise.all([
      catalogRequest<{ role: StaffRole }>('session', user),
      catalogPages<CatalogEntry>('catalog', user),
    ]).then(([session, catalog]) => {
      if (!active) return;
      setRole(session.role);
      setEntries(catalog);
    }).catch((error: unknown) => {
      if (active) setMessage(error instanceof Error ? error.message : 'Could not load the admin workspace.');
    });
    return () => { active = false; };
  }, [user]);

  async function loadUsers(cursor?: string) {
    if (!user) return;
    const page = await catalogRequest<{ users: ManagedUser[]; next?: string }>(
      cursor ? `users?cursor=${encodeURIComponent(cursor)}` : 'users', user,
    );
    setUsers((current) => cursor ? [...current, ...page.users] : page.users);
    setUserCursor(page.next);
  }

  function openTab(value: Tab) {
    setSearch('');
    setLevel('');
    setSelected(undefined);
    setTab(value);
    if (value === 'Users') void run(() => loadUsers());
    if (value === 'Activity' && user) void run(async () => setActivity(await catalogRequest<AuditEntry[]>('activity', user)));
  }

  async function mutate(action: 'save' | Action) {
    if (!user || !selected) return;
    await run(async () => {
      const updated = await catalogRequest<CatalogEntry>(`catalog/${selected.id}`, user, {
        action, revision: selected.revision,
        ...(action === 'save' ? { content: selected.content } : {}),
      });
      setEntries((current) => [updated, ...current.filter((entry) => entry.id !== updated.id)]);
      setSelected(updated);
      setMessage(action === 'save' ? 'Draft saved.' : statusLabel[updated.status]);
    });
  }

  const tabs: Tab[] = role === 'admin'
    ? ['Dashboard', 'Vocabulary', 'Lessons', 'Users', 'Activity']
    : ['Dashboard', 'Vocabulary', 'Lessons'];
  const visibleEntries = entries.filter(({ content, status }) => {
    const matchesTab = tab === 'Dashboard' ? status === 'review' : content.kind === (tab === 'Vocabulary' ? 'word' : 'lesson');
    return matchesTab && (!level || content.level === level)
      && `${content.title} ${content.category}`.toLowerCase().includes(search.trim().toLowerCase());
  });

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <header className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 bg-white px-5 py-4">
        <a href="/admin" className="text-lg font-bold">VocabMaster Admin</a>
        <div className="flex items-center gap-4 text-sm">
          <a href="/" className="text-indigo-700 underline">Learner site</a>
          {user && <button className={button} onClick={() => void run(signOutUser)} disabled={busy}>Sign out</button>}
        </div>
      </header>
      <main className="mx-auto max-w-7xl px-4 py-6">
        {message && <p role="status" className="mb-4 rounded-lg bg-indigo-50 p-3 text-sm text-indigo-900">{message}</p>}
        {user === undefined && <p>Loading your session…</p>}
        {user === null && <button className={primary} disabled={busy || !auth} onClick={() => void run(async () => { await signInWithGoogle(); })}>Sign in with Google</button>}
        {user && !role && !message && <p>Checking workspace access…</p>}
        {user && role && <>
          <nav aria-label="Admin sections" className="mb-6 flex flex-wrap gap-2">
            {tabs.map((value) => <button key={value} disabled={busy} aria-current={tab === value ? 'page' : undefined} className={tab === value ? primary : button} onClick={() => openTab(value)}>{value}</button>)}
          </nav>
          {tab === 'Dashboard' && <div className="mb-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className={panel}>In review <strong className="block text-2xl">{entries.filter((entry) => entry.status === 'review').length}</strong></div>
            <div className={panel}>Published words <strong className="block text-2xl">{entries.filter((entry) => entry.live && entry.content.kind === 'word').length}</strong></div>
            <div className={panel}>Published lessons <strong className="block text-2xl">{entries.filter((entry) => entry.live && entry.content.kind === 'lesson').length}</strong></div>
            <div className={panel}>AI service
              <strong className="block text-xl">{health ? (health.geminiConfigured ? 'Configured' : 'Setup required') : 'Status unavailable'}</strong>
              {health && <p className="text-sm text-slate-600">{health.usage.aiErrors} errors in this server instance</p>}
            </div>
          </div>}
          {tab === 'Users' && <section className={panel}>
            <h1 className="mb-3 text-xl font-bold">Users</h1>
            <input className={field} aria-label="Filter loaded users" placeholder="Filter loaded users by email or UID" value={search} onChange={(event) => setSearch(event.target.value)} />
            <ul className="divide-y divide-slate-100">
              {users.filter((account) => `${account.email ?? ''} ${account.uid}`.toLowerCase().includes(search.toLowerCase())).map((account) =>
                <li key={account.uid} className="flex flex-wrap items-center justify-between gap-3 py-3">
                  <div><p>{account.email ?? account.uid}</p><p className="text-sm text-slate-600">{account.disabled ? 'Disabled' : account.verified ? 'Verified' : 'Unverified'}</p></div>
                  <select className={button} aria-label={`Role for ${account.email ?? account.uid}`} value={account.role}
                    disabled={busy || account.uid === user.uid || account.bootstrap} onChange={(event) => {
                      const nextRole = event.target.value as ManagedUser['role'];
                      void run(async () => {
                        await catalogRequest(`users/${encodeURIComponent(account.uid)}/role`, user, { role: nextRole }, 'PUT');
                        setUsers((current) => current.map((item) => item.uid === account.uid ? { ...item, role: nextRole } : item));
                        setMessage('Role updated.');
                      });
                    }}>
                    <option value="learner">Learner</option><option value="editor">Editor</option><option value="admin">Admin</option>
                  </select>
                </li>)}
            </ul>
            {userCursor && <button className={button} disabled={busy} onClick={() => void run(() => loadUsers(userCursor))}>Load more</button>}
          </section>}
          {tab === 'Activity' && <section className={panel}>
            <h1 className="mb-3 text-xl font-bold">Recent activity</h1>
            {activity.length === 0 && !busy && <p>No activity recorded.</p>}
            <ul className="divide-y divide-slate-100">{activity.map((entry) => <li key={entry.id} className="py-3">
              <p className="font-medium">{entry.action} · {entry.target}</p>
              <p className="break-all text-sm text-slate-600">{new Date(entry.date).toLocaleString()} · {entry.actor}</p>
            </li>)}</ul>
          </section>}
          {tab !== 'Users' && tab !== 'Activity' && <div className="grid items-start gap-5 lg:grid-cols-[minmax(260px,1fr)_minmax(0,2fr)]">
            <section className={panel}>
              <h1 className="mb-3 text-xl font-bold">{tab === 'Dashboard' ? 'Review queue' : tab}</h1>
              {tab !== 'Dashboard' && <button className={primary} disabled={busy} onClick={() => setSelected(newEntry(tab === 'Vocabulary' ? 'word' : 'lesson'))}>New {tab === 'Vocabulary' ? 'word' : 'lesson'}</button>}
              <div className="my-3 flex gap-2">
                <input className={field} aria-label="Search catalog" placeholder="Search title or topic" value={search} onChange={(event) => setSearch(event.target.value)} />
                <select className={button} aria-label="Filter by level" value={level} onChange={(event) => setLevel(event.target.value)}>
                  <option value="">All levels</option>{levels.map((value) => <option key={value}>{value}</option>)}
                </select>
              </div>
              <button className={button} disabled={busy} onClick={() => void run(async () => {
                setEntries(await catalogPages<CatalogEntry>('catalog', user));
                setSelected(undefined);
              })}>Reload catalog</button>
              {visibleEntries.length === 0 && <p className="mt-3 text-sm text-slate-600">No matching entries.</p>}
              <ul className="mt-3 divide-y divide-slate-100">
                {visibleEntries.map((entry) => <li key={entry.id}>
                  <button disabled={busy} aria-pressed={selected?.id === entry.id} className="w-full rounded-lg px-2 py-3 text-left hover:bg-indigo-50 aria-pressed:bg-indigo-50" onClick={() => setSelected(entry)}>
                    <strong className="block">{entry.content.title}</strong>
                    <span className="text-sm text-slate-600">{entry.content.level} · {entry.content.category} · {statusLabel[entry.status]}{entry.live && entry.status !== 'published' ? ' · Previous version live' : ''}</span>
                  </button>
                </li>)}
              </ul>
            </section>
            {selected && <CatalogEditor entry={selected} words={entries.filter((entry) => entry.content.kind === 'word' && entry.live)}
              busy={busy} dirty={dirty} role={role} change={(content) => setSelected({ ...selected, content })}
              save={(event) => { event.preventDefault(); void mutate('save'); }} act={(action) => void mutate(action)}
              suggest={(title) => run(async () => {
                if (selected.content.kind !== 'word') return;
                const response = await fetch('/api/ai/vocabulary', {
                  method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ words: [title] }),
                });
                const data = await response.json();
                const suggestion = data.entries?.[0];
                if (!response.ok || !suggestion) throw new Error(data.error || 'AI could not suggest a definition.');
                setSelected({ ...selected, content: {
                  ...selected.content,
                  khmer: suggestion.khmerMeaning ?? '',
                  definition: suggestion.simpleEnglishDefinition ?? '',
                  partOfSpeech: suggestion.partOfSpeech ?? selected.content.partOfSpeech,
                  example: suggestion.exampleSentences?.[0] ?? '',
                } });
                setMessage('AI suggestion added to the form. Review it before saving.');
              })}
            />}
          </div>}
        </>}
      </main>
    </div>
  );
}

function CatalogEditor({ entry, words, busy, dirty, role, change, save, act, suggest }: {
  entry: CatalogEntry; words: CatalogEntry[]; busy: boolean; dirty: boolean; role: StaffRole;
  change: (content: CatalogContent) => void; save: (event: FormEvent) => void;
  act: (action: Action) => void; suggest: (title: string) => void;
}) {
  const { content } = entry;
  const readOnly = busy || entry.status === 'review';
  const update = (patch: Partial<CatalogContent>) => change({ ...content, ...patch } as CatalogContent);
  const actions: Action[] = [];
  if (!dirty && entry.revision && entry.status === 'draft') actions.push('submit');
  if (role === 'admin' && entry.status === 'review') actions.push('return', 'publish');
  if (role === 'admin' && entry.live) actions.push('archive');

  return <section className={panel}>
    <h2 className="mb-4 text-lg font-bold">{entry.revision ? statusLabel[entry.status] : 'New draft'}</h2>
    <div className="grid gap-5 xl:grid-cols-2">
      <form onSubmit={save}>
        <fieldset disabled={readOnly} className="grid gap-3">
          <label>{content.kind === 'word' ? 'English word' : 'Lesson title'}<input className={field} required maxLength={120} value={content.title} onChange={(event) => update({ title: event.target.value })} /></label>
          <label>Topic<input className={field} required maxLength={80} value={content.category} onChange={(event) => update({ category: event.target.value })} /></label>
          <label>Level<select className={field} value={content.level} onChange={(event) => update({ level: event.target.value as CatalogContent['level'] })}>
            {levels.map((value) => <option key={value}>{value}</option>)}
          </select></label>
          {content.kind === 'word' ? <>
            <button type="button" className={button} disabled={!content.title.trim()} onClick={() => suggest(content.title.trim())}>Suggest with AI</button>
            <label>Part of speech<input className={field} required maxLength={60} value={content.partOfSpeech} onChange={(event) => update({ partOfSpeech: event.target.value })} /></label>
            <label>Khmer meaning<textarea className={field} required maxLength={1000} value={content.khmer} onChange={(event) => update({ khmer: event.target.value })} /></label>
            <label>English definition<textarea className={field} required maxLength={1000} value={content.definition} onChange={(event) => update({ definition: event.target.value })} /></label>
            <label>Example sentence<textarea className={field} maxLength={1000} value={content.example} onChange={(event) => update({ example: event.target.value })} /></label>
            <label>Image URL <span className="text-sm text-slate-600">(HTTPS)</span><input type="url" className={field} maxLength={1000} value={content.image} onChange={(event) => update({ image: event.target.value })} /></label>
          </> : <>
            <label>Description<textarea className={field} maxLength={1000} value={content.description} onChange={(event) => update({ description: event.target.value })} /></label>
            <label>Add published word<select className={field} value="" disabled={content.wordIds.length >= 40} onChange={(event) => update({ wordIds: [...content.wordIds, event.target.value] })}>
              <option value="" disabled>Choose a word</option>
              {words.filter((word) => !content.wordIds.includes(word.id)).map((word) => <option key={word.id} value={word.id}>{word.content.title}</option>)}
            </select></label>
            <ol className="grid gap-2">{content.wordIds.map((id, index) => <li key={id} className="flex flex-wrap items-center gap-2 text-sm">
              <span className="mr-auto">{index + 1}. {words.find((word) => word.id === id)?.content.title ?? 'Unavailable word'}</span>
              <button type="button" className={button} disabled={index === 0} onClick={() => {
                const wordIds = [...content.wordIds];
                [wordIds[index - 1], wordIds[index]] = [wordIds[index], wordIds[index - 1]];
                update({ wordIds });
              }}>Move up</button>
              <button type="button" className={button} onClick={() => update({ wordIds: content.wordIds.filter((wordId) => wordId !== id) })}>Remove</button>
            </li>)}</ol>
          </>}
          <button className={primary} type="submit">Save draft</button>
        </fieldset>
      </form>
      <aside className="space-y-2 rounded-lg bg-slate-50 p-4">
        <h3 className="text-sm font-medium text-slate-600">Learner preview</h3>
        <p className="break-words text-xl font-bold">{content.title}</p>
        <p className="text-sm">{content.level} · {content.category}</p>
        {content.kind === 'word' ? <>
          {content.image.startsWith('https://') && <img className="max-h-40 rounded-lg object-cover" src={content.image} alt={content.title} referrerPolicy="no-referrer" />}
          <p className="font-khmer" lang="km">{content.khmer}</p><p>{content.definition}</p><p>{content.example}</p>
        </> : <>
          <p>{content.description}</p>
          <ol className="list-inside list-decimal">{content.wordIds.map((id) => <li key={id}>{words.find((word) => word.id === id)?.content.title ?? 'Unavailable word'}</li>)}</ol>
        </>}
      </aside>
    </div>
    <div className="mt-5 flex flex-wrap gap-2">
      {actions.map((action) => <button key={action} disabled={busy} className={action === 'publish' ? primary : button} onClick={() => {
        if (action === 'archive' && !window.confirm('Unpublish this entry from the learner library?')) return;
        act(action);
      }}>{labels[action]}</button>)}
    </div>
  </section>;
}
