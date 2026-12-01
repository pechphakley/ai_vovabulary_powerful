import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  auth,
  db,
  handleFirestoreError,
  isFirebaseConfigured,
  OperationType,
  signInWithGoogle,
  signOutUser,
} from '../lib/firebase';
import {
  DEFAULT_USER_SETTINGS,
  STARTER_LESSONS,
  STARTER_VOCABULARY,
} from '../data/starterData';
import type {
  Lesson,
  MistakeRecord,
  MistakeSource,
  NavPage,
  ReadingStory,
  SRSRating,
  StudyActivityLog,
  TutorMessage,
  TypingSession,
  UILanguage,
  UserSettings,
  VocabularyItem,
  WritingSubmission,
} from '../types/vocab';
import { reviewCard } from '../utils/srs';
import { STARTER_READING_STORY } from '../utils/readingUtils';
import type { ShareableLessonPack, WorkspaceBackupPayload } from '../utils/lessonPack';
import { findDuplicateVocabulary } from '../utils/vocabUtils';

const STORAGE_PREFIX = 'vocabmaster_ai_v1_';

function loadLocal<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(STORAGE_PREFIX + key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function saveLocal<T>(key: string, value: T): void {
  try {
    localStorage.setItem(STORAGE_PREFIX + key, JSON.stringify(value));
  } catch {
    // Ignore storage quota errors gracefully
  }
}

export interface ToastMessage {
  id: string;
  kind: 'success' | 'error' | 'info';
  text: string;
}

export interface ConfirmOptions {
  title: string;
  message: string;
  confirmLabel?: string;
  destructive?: boolean;
  onConfirm: () => void | Promise<void>;
}

interface AppDataContextValue {
  // Navigation & cross-page launch state
  page: NavPage;
  setPage: (p: NavPage) => void;
  selectedVocabId: string | null;
  setSelectedVocabId: (id: string | null) => void;
  practiceLessonId: string | null;
  setPracticeLessonId: (id: string | null) => void;
  typingPresetWordIds: string[] | null;
  setTypingPresetWordIds: (ids: string[] | null) => void;
  writingPresetVocabId: string | null;
  setWritingPresetVocabId: (id: string | null) => void;

  // Auth & persistence mode
  user: User | null;
  authReady: boolean;
  cloudSyncActive: boolean;
  firebaseAvailable: boolean;
  signInGoogle: () => Promise<void>;
  signOut: () => Promise<void>;

  // Core data
  lessons: Lesson[];
  vocabulary: VocabularyItem[];
  typingSessions: TypingSession[];
  writingSubmissions: WritingSubmission[];
  mistakes: MistakeRecord[];
  activities: StudyActivityLog[];
  tutorMessages: TutorMessage[];
  settings: UserSettings;

  // Lesson CRUD
  addLesson: (lesson: Omit<Lesson, 'id' | 'createdAt' | 'updatedAt'>) => Promise<Lesson>;
  updateLesson: (id: string, patch: Partial<Pick<Lesson, 'name' | 'description' | 'category' | 'difficultyLevel'>>) => Promise<void>;
  deleteLesson: (id: string) => Promise<void>;

  // Vocabulary CRUD
  addVocabulary: (item: Omit<VocabularyItem, 'id' | 'createdAt' | 'updatedAt' | 'srs'> & { srs?: VocabularyItem['srs'] }) => Promise<VocabularyItem>;
  addManyVocabulary: (items: VocabularyItem[]) => Promise<void>;
  updateVocabulary: (id: string, patch: Partial<VocabularyItem>) => Promise<void>;
  deleteVocabulary: (ids: string[]) => Promise<void>;
  moveVocabularyToLesson: (vocabIds: string[], targetLessonId: string, replaceExisting?: boolean) => Promise<void>;
  rateVocabularySRS: (vocabId: string, rating: SRSRating, durationSeconds?: number) => Promise<void>;

  // Typing sessions
  saveTypingSession: (session: TypingSession) => Promise<void>;
  deleteTypingSession: (id: string) => Promise<void>;

  // Writing submissions
  saveWritingSubmission: (sub: WritingSubmission) => Promise<void>;

  // Mistakes
  recordMistake: (params: {
    source: MistakeSource;
    vocabId: string | null;
    relatedWord: string;
    originalMistake: string;
    correctAnswer: string;
    explanation: string;
  }) => Promise<void>;
  toggleMistakeResolved: (id: string) => Promise<void>;
  deleteMistake: (id: string) => Promise<void>;

  // Study activity
  logStudyActivity: (params: {
    type: StudyActivityLog['type'];
    durationSeconds: number;
    itemsPracticed: number;
    correctCount: number;
    incorrectCount: number;
    details: string;
  }) => Promise<void>;

  // Tutor chat, reading stories, language & settings
  setTutorMessages: React.Dispatch<React.SetStateAction<TutorMessage[]>>;
  readingStories: ReadingStory[];
  addReadingStory: (story: ReadingStory) => void;
  uiLanguage: UILanguage;
  setUiLanguage: (lang: UILanguage) => void;
  importLessonPack: (pack: ShareableLessonPack) => Promise<{ lesson: Lesson; addedCount: number }>;
  restoreWorkspaceBackup: (payload: WorkspaceBackupPayload) => void;
  updateSettings: (patch: Partial<UserSettings>) => Promise<void>;
  resetLocalStarterData: () => void;

  // UI feedback
  toasts: ToastMessage[];
  showToast: (text: string, kind?: ToastMessage['kind']) => void;
  dismissToast: (id: string) => void;
  confirmDialog: ConfirmOptions | null;
  openConfirm: (opts: ConfirmOptions) => void;
  closeConfirm: () => void;
}

const AppDataContext = createContext<AppDataContextValue | null>(null);

function makeId(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function getTodayYMD(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
    d.getDate()
  ).padStart(2, '0')}`;
}

function stripUndefined<T extends Record<string, unknown>>(obj: T): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v !== undefined) {
      out[k] = v;
    }
  }
  return out;
}

export function AppDataProvider({ children }: { children: React.ReactNode }) {
  const [page, setPage] = useState<NavPage>('dashboard');
  const [selectedVocabId, setSelectedVocabId] = useState<string | null>(null);
  const [practiceLessonId, setPracticeLessonId] = useState<string | null>(null);
  const [typingPresetWordIds, setTypingPresetWordIds] = useState<string[] | null>(null);
  const [writingPresetVocabId, setWritingPresetVocabId] = useState<string | null>(null);

  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(!isFirebaseConfigured);

  const [lessons, setLessons] = useState<Lesson[]>(() =>
    loadLocal('lessons', STARTER_LESSONS)
  );
  const [vocabulary, setVocabulary] = useState<VocabularyItem[]>(() =>
    loadLocal('vocabulary', STARTER_VOCABULARY)
  );
  const [typingSessions, setTypingSessions] = useState<TypingSession[]>(() =>
    loadLocal('typingSessions', [])
  );
  const [writingSubmissions, setWritingSubmissions] = useState<WritingSubmission[]>(() =>
    loadLocal('writingSubmissions', [])
  );
  const [mistakes, setMistakes] = useState<MistakeRecord[]>(() =>
    loadLocal('mistakes', [])
  );
  const [activities, setActivities] = useState<StudyActivityLog[]>(() =>
    loadLocal('activities', [])
  );
  const [tutorMessages, setTutorMessages] = useState<TutorMessage[]>(() =>
    loadLocal('tutorMessages', [])
  );
  const [readingStories, setReadingStories] = useState<ReadingStory[]>(() =>
    loadLocal('readingStories', [STARTER_READING_STORY])
  );
  const [uiLanguage, setUiLanguageState] = useState<UILanguage>(() => {
    const saved = loadLocal<string>('uiLanguage', 'en');
    return saved === 'km' ? 'km' : 'en';
  });
  const [settings, setSettings] = useState<UserSettings>(() =>
    loadLocal('settings', DEFAULT_USER_SETTINGS)
  );

  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const [confirmDialog, setConfirmDialog] = useState<ConfirmOptions | null>(null);

  const cloudSyncActive = Boolean(isFirebaseConfigured && db && user && user.emailVerified);
  const cloudInitializedRef = useRef<string | null>(null);

  const showToast = useCallback((text: string, kind: ToastMessage['kind'] = 'info') => {
    const id = makeId('toast');
    setToasts((prev) => [...prev.slice(-3), { id, kind, text }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4200);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const openConfirm = useCallback((opts: ConfirmOptions) => {
    setConfirmDialog(opts);
  }, []);

  const closeConfirm = useCallback(() => {
    setConfirmDialog(null);
  }, []);

  // Sync light/dark theme class on <html>
  useEffect(() => {
    const root = document.documentElement;
    if (settings.theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
  }, [settings.theme]);

  // Persist local mode whenever state changes and user is not in cloud mode
  useEffect(() => {
    if (!cloudSyncActive) saveLocal('lessons', lessons);
  }, [lessons, cloudSyncActive]);

  useEffect(() => {
    if (!cloudSyncActive) saveLocal('vocabulary', vocabulary);
  }, [vocabulary, cloudSyncActive]);

  useEffect(() => {
    if (!cloudSyncActive) saveLocal('typingSessions', typingSessions);
  }, [typingSessions, cloudSyncActive]);

  useEffect(() => {
    if (!cloudSyncActive) saveLocal('writingSubmissions', writingSubmissions);
  }, [writingSubmissions, cloudSyncActive]);

  useEffect(() => {
    if (!cloudSyncActive) saveLocal('mistakes', mistakes);
  }, [mistakes, cloudSyncActive]);

  useEffect(() => {
    if (!cloudSyncActive) saveLocal('activities', activities);
  }, [activities, cloudSyncActive]);

  useEffect(() => {
    saveLocal('tutorMessages', tutorMessages);
  }, [tutorMessages]);

  useEffect(() => {
    saveLocal('readingStories', readingStories);
  }, [readingStories]);

  useEffect(() => {
    saveLocal('uiLanguage', uiLanguage);
  }, [uiLanguage]);

  useEffect(() => {
    if (!cloudSyncActive) saveLocal('settings', settings);
  }, [settings, cloudSyncActive]);

  // Listen for Firebase Auth state
  useEffect(() => {
    if (!auth) {
      setAuthReady(true);
      return;
    }
    const unsub = onAuthStateChanged(auth, (fbUser) => {
      setUser(fbUser);
      setAuthReady(true);
      if (!fbUser) {
        cloudInitializedRef.current = null;
        // Restore local study workspace cleanly on sign-out
        setLessons(loadLocal('lessons', STARTER_LESSONS));
        setVocabulary(loadLocal('vocabulary', STARTER_VOCABULARY));
        setTypingSessions(loadLocal('typingSessions', []));
        setWritingSubmissions(loadLocal('writingSubmissions', []));
        setMistakes(loadLocal('mistakes', []));
        setActivities(loadLocal('activities', []));
        setSettings(loadLocal('settings', DEFAULT_USER_SETTINGS));
      }
    });
    return () => unsub();
  }, []);

  // Bootstrap Firestore profile & attach private onSnapshot listeners when signed in
  useEffect(() => {
    if (!cloudSyncActive || !db || !user) return;
    const firestore = db;
    const uid = user.uid;
    let active = true;
    const unsubs: Array<() => void> = [];

    const initCloud = async () => {
      try {
        const userRef = doc(firestore, 'users', uid);
        const profileSnap = await getDoc(userRef);
        if (!profileSnap.exists()) {
          await setDoc(userRef, {
            ownerId: uid,
            displayName: (user.displayName || 'Learner').slice(0, 120),
            email: (user.email || '').slice(0, 200),
            ...DEFAULT_USER_SETTINGS,
            serverCreatedAt: serverTimestamp(),
            serverUpdatedAt: serverTimestamp(),
          });

          // Seed initial Urban Tales and Planning lesson + 10 starter words once for new user
          const batch = writeBatch(firestore);
          for (const lesson of STARTER_LESSONS) {
            batch.set(doc(firestore, 'users', uid, 'lessons', lesson.id), {
              ...lesson,
              ownerId: uid,
              serverCreatedAt: serverTimestamp(),
              serverUpdatedAt: serverTimestamp(),
            });
          }
          for (const item of STARTER_VOCABULARY) {
            batch.set(doc(firestore, 'users', uid, 'vocabulary', item.id), {
              ...item,
              ownerId: uid,
              serverCreatedAt: serverTimestamp(),
              serverUpdatedAt: serverTimestamp(),
            });
          }
          await batch.commit();
        } else {
          const data = profileSnap.data();
          if (active && data) {
            setSettings({
              theme: data.theme === 'dark' ? 'dark' : 'light',
              dailyStudyGoalMinutes: Number(data.dailyStudyGoalMinutes || 20),
              dailyWordGoal: Number(data.dailyWordGoal || 10),
              defaultAccent: data.defaultAccent === 'en-GB' ? 'en-GB' : 'en-US',
              speechRate: Number(data.speechRate || 1.0),
              showIpaOnFlashcardFront: Boolean(data.showIpaOnFlashcardFront ?? true),
              autoPlayFlashcardAudio: Boolean(data.autoPlayFlashcardAudio ?? false),
              showKhmerHints: Boolean(data.showKhmerHints ?? true),
            });
          }
        }

        if (!active) return;
        cloudInitializedRef.current = uid;

        const lessonsPath = `users/${uid}/lessons`;
        unsubs.push(
          onSnapshot(
            query(collection(firestore, lessonsPath), where('ownerId', '==', uid)),
            (snap) => {
              const list = snap.docs.map((d) => d.data() as Lesson);
              list.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
              setLessons(list);
            },
            (err) => handleFirestoreError(err, OperationType.LIST, lessonsPath)
          )
        );

        const vocabPath = `users/${uid}/vocabulary`;
        unsubs.push(
          onSnapshot(
            query(collection(firestore, vocabPath), where('ownerId', '==', uid)),
            (snap) => {
              const list = snap.docs.map((d) => d.data() as VocabularyItem);
              list.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
              setVocabulary(list);
            },
            (err) => handleFirestoreError(err, OperationType.LIST, vocabPath)
          )
        );

        const typingPath = `users/${uid}/typingSessions`;
        unsubs.push(
          onSnapshot(
            query(collection(firestore, typingPath), where('ownerId', '==', uid)),
            (snap) => {
              const list = snap.docs.map((d) => d.data() as TypingSession);
              list.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
              setTypingSessions(list);
            },
            (err) => handleFirestoreError(err, OperationType.LIST, typingPath)
          )
        );

        const writingPath = `users/${uid}/writingSubmissions`;
        unsubs.push(
          onSnapshot(
            query(collection(firestore, writingPath), where('ownerId', '==', uid)),
            (snap) => {
              const list = snap.docs.map((d) => d.data() as WritingSubmission);
              list.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
              setWritingSubmissions(list);
            },
            (err) => handleFirestoreError(err, OperationType.LIST, writingPath)
          )
        );

        const mistakesPath = `users/${uid}/mistakes`;
        unsubs.push(
          onSnapshot(
            query(collection(firestore, mistakesPath), where('ownerId', '==', uid)),
            (snap) => {
              const list = snap.docs.map((d) => d.data() as MistakeRecord);
              list.sort((a, b) => b.lastMistakeAt.localeCompare(a.lastMistakeAt));
              setMistakes(list);
            },
            (err) => handleFirestoreError(err, OperationType.LIST, mistakesPath)
          )
        );

        const activityPath = `users/${uid}/studyActivity`;
        unsubs.push(
          onSnapshot(
            query(collection(firestore, activityPath), where('ownerId', '==', uid)),
            (snap) => {
              const list = snap.docs.map((d) => d.data() as StudyActivityLog);
              list.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
              setActivities(list);
            },
            (err) => handleFirestoreError(err, OperationType.LIST, activityPath)
          )
        );
      } catch (err) {
        console.error('Cloud Firestore sync error:', err);
        showToast(
          'Could not connect to Cloud Firestore right now. Continuing in local mode.',
          'error'
        );
      }
    };

    void initCloud();

    return () => {
      active = false;
      unsubs.forEach((u) => u());
    };
  }, [cloudSyncActive, user, showToast]);

  const signInGoogle = useCallback(async () => {
    try {
      await signInWithGoogle();
      showToast('Signed in with Google. Your private cloud library is syncing.', 'success');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Google sign-in cancelled.';
      showToast(msg, 'error');
    }
  }, [showToast]);

  const signOut = useCallback(async () => {
    try {
      await signOutUser();
      showToast('Signed out. Switched back to Local Study Mode.', 'info');
    } catch {
      showToast('Failed to sign out cleanly.', 'error');
    }
  }, [showToast]);

  // --- Lesson CRUD ---
  const addLesson = useCallback(
    async (input: Omit<Lesson, 'id' | 'createdAt' | 'updatedAt'>): Promise<Lesson> => {
      const nowIso = new Date().toISOString();
      const newLesson: Lesson = {
        ...input,
        id: makeId('lesson'),
        name: input.name.trim().slice(0, 140),
        description: input.description.trim().slice(0, 1000),
        category: (input.category || 'General').trim().slice(0, 80),
        isStarter: false,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      if (cloudSyncActive && db && user) {
        const pathStr = `users/${user.uid}/lessons/${newLesson.id}`;
        try {
          await setDoc(doc(db, 'users', user.uid, 'lessons', newLesson.id), {
            ...newLesson,
            ownerId: user.uid,
            serverCreatedAt: serverTimestamp(),
            serverUpdatedAt: serverTimestamp(),
          });
        } catch (err) {
          handleFirestoreError(err, OperationType.CREATE, pathStr);
        }
      } else {
        setLessons((prev) => [...prev, newLesson]);
      }
      return newLesson;
    },
    [cloudSyncActive, user]
  );

  const updateLesson = useCallback(
    async (
      id: string,
      patch: Partial<Pick<Lesson, 'name' | 'description' | 'category' | 'difficultyLevel'>>
    ) => {
      const nowIso = new Date().toISOString();
      if (cloudSyncActive && db && user) {
        const pathStr = `users/${user.uid}/lessons/${id}`;
        try {
          await updateDoc(doc(db, 'users', user.uid, 'lessons', id), {
            ...patch,
            updatedAt: nowIso,
            serverUpdatedAt: serverTimestamp(),
          });
        } catch (err) {
          handleFirestoreError(err, OperationType.UPDATE, pathStr);
        }
      } else {
        setLessons((prev) =>
          prev.map((l) => (l.id === id ? { ...l, ...patch, updatedAt: nowIso } : l))
        );
      }
    },
    [cloudSyncActive, user]
  );

  const deleteLesson = useCallback(
    async (id: string) => {
      if (cloudSyncActive && db && user) {
        const pathStr = `users/${user.uid}/lessons/${id}`;
        const nowIso = new Date().toISOString();
        try {
          const batch = writeBatch(db);
          batch.delete(doc(db, 'users', user.uid, 'lessons', id));
          vocabulary
            .filter((v) => v.lessonIds.includes(id))
            .forEach((v) => {
              batch.update(doc(db!, 'users', user.uid, 'vocabulary', v.id), {
                lessonIds: v.lessonIds.filter((lid) => lid !== id),
                updatedAt: nowIso,
                serverUpdatedAt: serverTimestamp(),
              });
            });
          await batch.commit();
        } catch (err) {
          handleFirestoreError(err, OperationType.DELETE, pathStr);
        }
      } else {
        setLessons((prev) => prev.filter((l) => l.id !== id));
        setVocabulary((prev) =>
          prev.map((v) => ({
            ...v,
            lessonIds: v.lessonIds.filter((lid) => lid !== id),
          }))
        );
      }
    },
    [cloudSyncActive, user, vocabulary]
  );

  // --- Vocabulary CRUD ---
  const addVocabulary = useCallback(
    async (
      input: Omit<VocabularyItem, 'id' | 'createdAt' | 'updatedAt' | 'srs'> & {
        srs?: VocabularyItem['srs'];
      }
    ): Promise<VocabularyItem> => {
      const nowIso = new Date().toISOString();
      const item: VocabularyItem = {
        ...input,
        id: makeId('vocab'),
        word: input.word.trim().slice(0, 120),
        senseLabel: (input.senseLabel || '').slice(0, 120),
        partOfSpeech: (input.partOfSpeech || 'noun').trim().slice(0, 60),
        simpleEnglishDefinition: input.simpleEnglishDefinition.slice(0, 1000),
        khmerMeaning: input.khmerMeaning.slice(0, 1000),
        imageDescription: (input.imageDescription || input.word).slice(0, 500),
        category: (input.category || 'General').slice(0, 80),
        exampleSentences: input.exampleSentences.slice(0, 20),
        synonyms: input.synonyms.slice(0, 25),
        antonyms: input.antonyms.slice(0, 25),
        wordFamily: input.wordFamily.slice(0, 25),
        commonCollocations: input.commonCollocations.slice(0, 25),
        commonMistakes: input.commonMistakes.slice(0, 15),
        lessonIds: input.lessonIds.slice(0, 50),
        isStarter: false,
        srs: input.srs ?? {
          status: 'new',
          intervalDays: 0,
          easeFactor: 2.5,
          repetitions: 0,
          lapses: 0,
          nextReviewAt: nowIso,
          lastReviewedAt: null,
          history: [],
        },
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      if (cloudSyncActive && db && user) {
        const pathStr = `users/${user.uid}/vocabulary/${item.id}`;
        try {
          await setDoc(doc(db, 'users', user.uid, 'vocabulary', item.id), {
            ...item,
            ownerId: user.uid,
            serverCreatedAt: serverTimestamp(),
            serverUpdatedAt: serverTimestamp(),
          });
        } catch (err) {
          handleFirestoreError(err, OperationType.CREATE, pathStr);
        }
      } else {
        setVocabulary((prev) => [item, ...prev]);
      }
      return item;
    },
    [cloudSyncActive, user]
  );

  const addManyVocabulary = useCallback(
    async (items: VocabularyItem[]) => {
      if (items.length === 0) return;
      if (cloudSyncActive && db && user) {
        const batch = writeBatch(db);
        for (const item of items) {
          batch.set(
            doc(db, 'users', user.uid, 'vocabulary', item.id),
            stripUndefined({
              ...item,
              ownerId: user.uid,
              serverCreatedAt: serverTimestamp(),
              serverUpdatedAt: serverTimestamp(),
            })
          );
        }
        try {
          await batch.commit();
        } catch (err) {
          handleFirestoreError(err, OperationType.WRITE, `users/${user.uid}/vocabulary`);
        }
      } else {
        setVocabulary((prev) => [...items, ...prev]);
      }
    },
    [cloudSyncActive, user]
  );

  const updateVocabulary = useCallback(
    async (id: string, patch: Partial<VocabularyItem>) => {
      const nowIso = new Date().toISOString();
      if (cloudSyncActive && db && user) {
        const pathStr = `users/${user.uid}/vocabulary/${id}`;
        const safePatch: Record<string, unknown> = stripUndefined({ ...patch });
        delete safePatch.id;
        delete safePatch.ownerId;
        delete safePatch.createdAt;
        delete safePatch.isStarter;
        delete safePatch.serverCreatedAt;
        delete safePatch.serverUpdatedAt;
        delete safePatch.imageAttribution;
        try {
          await updateDoc(doc(db, 'users', user.uid, 'vocabulary', id), {
            ...safePatch,
            updatedAt: nowIso,
            serverUpdatedAt: serverTimestamp(),
          });
        } catch (err) {
          handleFirestoreError(err, OperationType.UPDATE, pathStr);
        }
      } else {
        setVocabulary((prev) =>
          prev.map((v) => (v.id === id ? { ...v, ...patch, updatedAt: nowIso } : v))
        );
      }
    },
    [cloudSyncActive, user]
  );

  const deleteVocabulary = useCallback(
    async (ids: string[]) => {
      if (ids.length === 0) return;
      if (cloudSyncActive && db && user) {
        const batch = writeBatch(db);
        ids.forEach((id) => batch.delete(doc(db!, 'users', user.uid, 'vocabulary', id)));
        try {
          await batch.commit();
        } catch (err) {
          handleFirestoreError(err, OperationType.DELETE, `users/${user.uid}/vocabulary`);
        }
      } else {
        const idSet = new Set(ids);
        setVocabulary((prev) => prev.filter((v) => !idSet.has(v.id)));
      }
    },
    [cloudSyncActive, user]
  );

  const moveVocabularyToLesson = useCallback(
    async (vocabIds: string[], targetLessonId: string, replaceExisting = false) => {
      const nowIso = new Date().toISOString();
      const idSet = new Set(vocabIds);
      if (cloudSyncActive && db && user) {
        const batch = writeBatch(db);
        vocabulary
          .filter((v) => idSet.has(v.id))
          .forEach((v) => {
            const nextLessons = replaceExisting
              ? [targetLessonId]
              : Array.from(new Set([...v.lessonIds, targetLessonId]));
            batch.update(doc(db!, 'users', user.uid, 'vocabulary', v.id), {
              lessonIds: nextLessons,
              updatedAt: nowIso,
              serverUpdatedAt: serverTimestamp(),
            });
          });
        try {
          await batch.commit();
        } catch (err) {
          handleFirestoreError(err, OperationType.UPDATE, `users/${user.uid}/vocabulary`);
        }
      } else {
        setVocabulary((prev) =>
          prev.map((v) => {
            if (!idSet.has(v.id)) return v;
            const nextLessons = replaceExisting
              ? [targetLessonId]
              : Array.from(new Set([...v.lessonIds, targetLessonId]));
            return { ...v, lessonIds: nextLessons, updatedAt: nowIso };
          })
        );
      }
    },
    [cloudSyncActive, user, vocabulary]
  );

  const logStudyActivity = useCallback(
    async (params: {
      type: StudyActivityLog['type'];
      durationSeconds: number;
      itemsPracticed: number;
      correctCount: number;
      incorrectCount: number;
      details: string;
    }) => {
      const nowIso = new Date().toISOString();
      const entry: StudyActivityLog = {
        id: makeId('act'),
        date: getTodayYMD(),
        type: params.type,
        durationSeconds: Math.max(0, Math.round(params.durationSeconds)),
        itemsPracticed: Math.max(0, params.itemsPracticed),
        correctCount: Math.max(0, params.correctCount),
        incorrectCount: Math.max(0, params.incorrectCount),
        details: params.details.slice(0, 500),
        createdAt: nowIso,
      };
      if (cloudSyncActive && db && user) {
        const pathStr = `users/${user.uid}/studyActivity/${entry.id}`;
        try {
          await setDoc(doc(db, 'users', user.uid, 'studyActivity', entry.id), {
            ...entry,
            ownerId: user.uid,
            serverCreatedAt: serverTimestamp(),
          });
        } catch (err) {
          handleFirestoreError(err, OperationType.CREATE, pathStr);
        }
      } else {
        setActivities((prev) => [entry, ...prev].slice(0, 500));
      }
    },
    [cloudSyncActive, user]
  );

  const rateVocabularySRS = useCallback(
    async (vocabId: string, rating: SRSRating, durationSeconds = 15) => {
      const target = vocabulary.find((v) => v.id === vocabId);
      if (!target) return;
      const nextSRS = reviewCard(target.srs, rating);
      const isDifficult = rating === 'again' ? true : rating === 'easy' ? false : target.isDifficult;

      await updateVocabulary(vocabId, { srs: nextSRS, isDifficult });
      await logStudyActivity({
        type: 'review',
        durationSeconds,
        itemsPracticed: 1,
        correctCount: rating === 'again' ? 0 : 1,
        incorrectCount: rating === 'again' ? 1 : 0,
        details: `Reviewed "${target.word}" (${rating})`,
      });
    },
    [vocabulary, updateVocabulary, logStudyActivity]
  );

  // --- Typing Sessions ---
  const saveTypingSession = useCallback(
    async (session: TypingSession) => {
      const existing = typingSessions.find((s) => s.id === session.id);
      if (cloudSyncActive && db && user) {
        const pathStr = `users/${user.uid}/typingSessions/${session.id}`;
        try {
          if (!existing) {
            await setDoc(doc(db, 'users', user.uid, 'typingSessions', session.id), {
              ...session,
              ownerId: user.uid,
              serverCreatedAt: serverTimestamp(),
              serverUpdatedAt: serverTimestamp(),
            });
          } else if (existing.status !== 'completed') {
            await updateDoc(doc(db, 'users', user.uid, 'typingSessions', session.id), {
              wordProgress: session.wordProgress,
              currentWordIndex: session.currentWordIndex,
              totalCorrect: session.totalCorrect,
              totalIncorrect: session.totalIncorrect,
              elapsedSeconds: session.elapsedSeconds,
              updatedAt: session.updatedAt,
              completedAt: session.completedAt,
              status: session.status,
              settings: session.settings,
              serverUpdatedAt: serverTimestamp(),
            });
          }
        } catch (err) {
          handleFirestoreError(err, OperationType.WRITE, pathStr);
        }
      } else {
        setTypingSessions((prev) => {
          const exists = prev.some((s) => s.id === session.id);
          if (exists) {
            return prev.map((s) => (s.id === session.id ? session : s));
          }
          return [session, ...prev].slice(0, 100);
        });
      }
    },
    [cloudSyncActive, user, typingSessions]
  );

  const deleteTypingSession = useCallback(
    async (id: string) => {
      if (cloudSyncActive && db && user) {
        try {
          await deleteDoc(doc(db, 'users', user.uid, 'typingSessions', id));
        } catch (err) {
          handleFirestoreError(err, OperationType.DELETE, `users/${user.uid}/typingSessions/${id}`);
        }
      } else {
        setTypingSessions((prev) => prev.filter((s) => s.id !== id));
      }
    },
    [cloudSyncActive, user]
  );

  // --- Writing Submissions ---
  const saveWritingSubmission = useCallback(
    async (sub: WritingSubmission) => {
      const existing = writingSubmissions.find((s) => s.id === sub.id);
      if (cloudSyncActive && db && user) {
        const pathStr = `users/${user.uid}/writingSubmissions/${sub.id}`;
        try {
          if (!existing) {
            await setDoc(doc(db, 'users', user.uid, 'writingSubmissions', sub.id), {
              ...sub,
              ownerId: user.uid,
              serverCreatedAt: serverTimestamp(),
              serverUpdatedAt: serverTimestamp(),
            });
          } else {
            await updateDoc(doc(db, 'users', user.uid, 'writingSubmissions', sub.id), {
              rewrites: sub.rewrites,
              updatedAt: sub.updatedAt,
              serverUpdatedAt: serverTimestamp(),
            });
          }
        } catch (err) {
          handleFirestoreError(err, OperationType.WRITE, pathStr);
        }
      } else {
        setWritingSubmissions((prev) => {
          const exists = prev.some((s) => s.id === sub.id);
          return exists ? prev.map((s) => (s.id === sub.id ? sub : s)) : [sub, ...prev];
        });
      }
    },
    [cloudSyncActive, user, writingSubmissions]
  );

  // --- Mistake Notebook ---
  const recordMistake = useCallback(
    async (params: {
      source: MistakeSource;
      vocabId: string | null;
      relatedWord: string;
      originalMistake: string;
      correctAnswer: string;
      explanation: string;
    }) => {
      const nowIso = new Date().toISOString();
      const normMistake = params.originalMistake.trim().toLowerCase();
      const normWord = params.relatedWord.trim().toLowerCase();
      const existing = mistakes.find(
        (m) =>
          m.source === params.source &&
          m.relatedWord.trim().toLowerCase() === normWord &&
          m.originalMistake.trim().toLowerCase() === normMistake
      );

      if (existing) {
        if (cloudSyncActive && db && user) {
          const pathStr = `users/${user.uid}/mistakes/${existing.id}`;
          try {
            await updateDoc(doc(db, 'users', user.uid, 'mistakes', existing.id), {
              repeatCount: existing.repeatCount + 1,
              lastMistakeAt: nowIso,
              resolved: false,
              explanation: params.explanation.slice(0, 1500),
              serverUpdatedAt: serverTimestamp(),
            });
          } catch (err) {
            handleFirestoreError(err, OperationType.UPDATE, pathStr);
          }
        } else {
          setMistakes((prev) =>
            prev.map((m) =>
              m.id === existing.id
                ? {
                    ...m,
                    repeatCount: m.repeatCount + 1,
                    lastMistakeAt: nowIso,
                    resolved: false,
                    explanation: params.explanation,
                  }
                : m
            )
          );
        }
        return;
      }

      const item: MistakeRecord = {
        id: makeId('mstk'),
        source: params.source,
        vocabId: params.vocabId,
        relatedWord: params.relatedWord.slice(0, 120),
        originalMistake: params.originalMistake.slice(0, 1000),
        correctAnswer: params.correctAnswer.slice(0, 1000),
        explanation: params.explanation.slice(0, 1500),
        repeatCount: 1,
        lastMistakeAt: nowIso,
        resolved: false,
      };
      if (cloudSyncActive && db && user) {
        const pathStr = `users/${user.uid}/mistakes/${item.id}`;
        try {
          await setDoc(doc(db, 'users', user.uid, 'mistakes', item.id), {
            ...item,
            ownerId: user.uid,
            serverCreatedAt: serverTimestamp(),
            serverUpdatedAt: serverTimestamp(),
          });
        } catch (err) {
          handleFirestoreError(err, OperationType.CREATE, pathStr);
        }
      } else {
        setMistakes((prev) => [item, ...prev].slice(0, 300));
      }
    },
    [mistakes, cloudSyncActive, user]
  );

  const toggleMistakeResolved = useCallback(
    async (id: string) => {
      const target = mistakes.find((m) => m.id === id);
      if (!target) return;
      if (cloudSyncActive && db && user) {
        try {
          await updateDoc(doc(db, 'users', user.uid, 'mistakes', id), {
            resolved: !target.resolved,
            serverUpdatedAt: serverTimestamp(),
          });
        } catch (err) {
          handleFirestoreError(err, OperationType.UPDATE, `users/${user.uid}/mistakes/${id}`);
        }
      } else {
        setMistakes((prev) =>
          prev.map((m) => (m.id === id ? { ...m, resolved: !m.resolved } : m))
        );
      }
    },
    [mistakes, cloudSyncActive, user]
  );

  const deleteMistake = useCallback(
    async (id: string) => {
      if (cloudSyncActive && db && user) {
        try {
          await deleteDoc(doc(db, 'users', user.uid, 'mistakes', id));
        } catch (err) {
          handleFirestoreError(err, OperationType.DELETE, `users/${user.uid}/mistakes/${id}`);
        }
      } else {
        setMistakes((prev) => prev.filter((m) => m.id !== id));
      }
    },
    [cloudSyncActive, user]
  );

  // --- Settings ---
  const updateSettings = useCallback(
    async (patch: Partial<UserSettings>) => {
      const next = { ...settings, ...patch };
      setSettings(next);
      if (cloudSyncActive && db && user) {
        const pathStr = `users/${user.uid}`;
        try {
          await updateDoc(doc(db, 'users', user.uid), {
            ...patch,
            serverUpdatedAt: serverTimestamp(),
          });
        } catch (err) {
          handleFirestoreError(err, OperationType.UPDATE, pathStr);
        }
      }
    },
    [settings, cloudSyncActive, user]
  );

  const setUiLanguage = useCallback((lang: UILanguage) => {
    setUiLanguageState(lang === 'km' ? 'km' : 'en');
  }, []);

  const addReadingStory = useCallback((story: ReadingStory) => {
    setReadingStories((prev) => [story, ...prev.filter((s) => s.id !== story.id)].slice(0, 15));
  }, []);

  const importLessonPack = useCallback(
    async (pack: ShareableLessonPack): Promise<{ lesson: Lesson; addedCount: number }> => {
      const existingLesson = lessons.find(
        (l) => l.name.trim().toLowerCase() === pack.lesson.name.trim().toLowerCase()
      );
      const targetLesson =
        existingLesson ??
        (await addLesson({
          name: pack.lesson.name,
          description: pack.lesson.description,
          category: pack.lesson.category,
          difficultyLevel: pack.lesson.difficultyLevel,
        }));

      const nowIso = new Date().toISOString();
      const newItems: VocabularyItem[] = [];
      const existingToLink: VocabularyItem[] = [];

      for (const w of pack.words) {
        const dup = findDuplicateVocabulary(vocabulary, w.word, w.partOfSpeech, w.senseLabel);
        if (dup) {
          if (!dup.lessonIds.includes(targetLesson.id)) {
            existingToLink.push(dup);
          }
          continue;
        }
        newItems.push({
          ...w,
          id: makeId('vocab'),
          lessonIds: [targetLesson.id],
          isStarter: false,
          srs: {
            status: 'new',
            intervalDays: 0,
            easeFactor: 2.5,
            repetitions: 0,
            lapses: 0,
            nextReviewAt: nowIso,
            lastReviewedAt: null,
            history: [],
          },
          createdAt: nowIso,
          updatedAt: nowIso,
        });
      }

      if (newItems.length > 0) {
        await addManyVocabulary(newItems);
      }
      if (existingToLink.length > 0) {
        await moveVocabularyToLesson(
          existingToLink.map((v) => v.id),
          targetLesson.id,
          false
        );
      }

      return { lesson: targetLesson, addedCount: newItems.length };
    },
    [lessons, vocabulary, addLesson, addManyVocabulary, moveVocabularyToLesson]
  );

  const restoreWorkspaceBackup = useCallback(
    (payload: WorkspaceBackupPayload) => {
      if (cloudSyncActive) {
        showToast(
          'Sign out to Local Study Mode first to restore a full workspace JSON backup.',
          'info'
        );
        return;
      }
      setLessons(payload.lessons);
      setVocabulary(payload.vocabulary);
      setMistakes(payload.mistakes);
      setWritingSubmissions(payload.writingSubmissions);
      setTypingSessions(payload.typingSessions);
      setActivities(payload.activities);
      setSettings(payload.settings);
      showToast(
        `Restored ${payload.lessons.length} lessons and ${payload.vocabulary.length} vocabulary words from backup.`,
        'success'
      );
    },
    [cloudSyncActive, showToast]
  );

  const resetLocalStarterData = useCallback(() => {
    setLessons(STARTER_LESSONS);
    setVocabulary(STARTER_VOCABULARY);
    setTypingSessions([]);
    setWritingSubmissions([]);
    setMistakes([]);
    setActivities([]);
    setTutorMessages([]);
    setReadingStories([STARTER_READING_STORY]);
    setSettings(DEFAULT_USER_SETTINGS);
    showToast('Workspace reset to initial Urban Tales and Planning starter lesson.', 'info');
  }, [showToast]);

  const value = useMemo<AppDataContextValue>(
    () => ({
      page,
      setPage,
      selectedVocabId,
      setSelectedVocabId,
      practiceLessonId,
      setPracticeLessonId,
      typingPresetWordIds,
      setTypingPresetWordIds,
      writingPresetVocabId,
      setWritingPresetVocabId,
      user,
      authReady,
      cloudSyncActive,
      firebaseAvailable: isFirebaseConfigured,
      signInGoogle,
      signOut,
      lessons,
      vocabulary,
      typingSessions,
      writingSubmissions,
      mistakes,
      activities,
      tutorMessages,
      settings,
      addLesson,
      updateLesson,
      deleteLesson,
      addVocabulary,
      addManyVocabulary,
      updateVocabulary,
      deleteVocabulary,
      moveVocabularyToLesson,
      rateVocabularySRS,
      saveTypingSession,
      deleteTypingSession,
      saveWritingSubmission,
      recordMistake,
      toggleMistakeResolved,
      deleteMistake,
      logStudyActivity,
      setTutorMessages,
      readingStories,
      addReadingStory,
      uiLanguage,
      setUiLanguage,
      importLessonPack,
      restoreWorkspaceBackup,
      updateSettings,
      resetLocalStarterData,
      toasts,
      showToast,
      dismissToast,
      confirmDialog,
      openConfirm,
      closeConfirm,
    }),
    [
      page,
      selectedVocabId,
      practiceLessonId,
      typingPresetWordIds,
      writingPresetVocabId,
      user,
      authReady,
      cloudSyncActive,
      signInGoogle,
      signOut,
      lessons,
      vocabulary,
      typingSessions,
      writingSubmissions,
      mistakes,
      activities,
      tutorMessages,
      readingStories,
      uiLanguage,
      settings,
      addLesson,
      updateLesson,
      deleteLesson,
      addVocabulary,
      addManyVocabulary,
      updateVocabulary,
      deleteVocabulary,
      moveVocabularyToLesson,
      rateVocabularySRS,
      saveTypingSession,
      deleteTypingSession,
      saveWritingSubmission,
      recordMistake,
      toggleMistakeResolved,
      deleteMistake,
      logStudyActivity,
      addReadingStory,
      setUiLanguage,
      importLessonPack,
      restoreWorkspaceBackup,
      updateSettings,
      resetLocalStarterData,
      toasts,
      showToast,
      dismissToast,
      confirmDialog,
      openConfirm,
      closeConfirm,
    ]
  );

  return <AppDataContext.Provider value={value}>{children}</AppDataContext.Provider>;
}

export function useAppData() {
  const ctx = useContext(AppDataContext);
  if (!ctx) {
    throw new Error('useAppData must be used inside AppDataProvider');
  }
  return ctx;
}
