import type {
  TypingMode,
  TypingSession,
  TypingSettings,
  VocabularyItem,
  WordTypingProgress,
} from '../types/vocab';

export const TYPING_TARGET_PRESETS = [5, 10, 20, 30, 50, 70, 100] as const;
export const MIN_REPETITIONS = 1;
export const MAX_REPETITIONS = 1000;

export const DEFAULT_TYPING_SETTINGS: TypingSettings = {
  caseSensitive: false,
  showWord: true,
  autoPlayAudio: false,
  randomOrder: false,
  soundFeedback: true,
  disablePaste: true,
  accent: 'en-US',
};

export function validateRepetitionTarget(raw: number): { valid: boolean; value: number; error?: string } {
  if (!Number.isFinite(raw) || !Number.isInteger(raw)) {
    return { valid: false, value: 10, error: 'Repetition target must be a whole number.' };
  }
  if (raw < MIN_REPETITIONS || raw > MAX_REPETITIONS) {
    return {
      valid: false,
      value: Math.min(MAX_REPETITIONS, Math.max(MIN_REPETITIONS, raw)),
      error: `Repetition target must be between ${MIN_REPETITIONS} and ${MAX_REPETITIONS}.`,
    };
  }
  return { valid: true, value: raw };
}

export function createTypingSession(params: {
  id: string;
  words: VocabularyItem[];
  targetPerWord: number;
  mode: TypingMode;
  settings: TypingSettings;
  now?: Date;
}): TypingSession {
  const { id, words, targetPerWord, mode, settings, now = new Date() } = params;
  const validated = validateRepetitionTarget(targetPerWord);
  const safeTarget = validated.valid ? validated.value : 10;

  let orderedWords = [...words];
  if (settings.randomOrder && orderedWords.length > 1) {
    for (let i = orderedWords.length - 1; i > 0; i -= 1) {
      const j = Math.floor(Math.random() * (i + 1));
      [orderedWords[i], orderedWords[j]] = [orderedWords[j], orderedWords[i]];
    }
  }

  const wordProgress: WordTypingProgress[] = orderedWords.map((item) => ({
    vocabId: item.id,
    word: item.word,
    target: safeTarget,
    correctCount: 0,
    incorrectCount: 0,
    completed: false,
  }));

  const iso = now.toISOString();
  return {
    id,
    mode,
    targetPerWord: safeTarget,
    wordProgress,
    currentWordIndex: 0,
    totalCorrect: 0,
    totalIncorrect: 0,
    elapsedSeconds: 0,
    startedAt: iso,
    updatedAt: iso,
    completedAt: null,
    status: 'active',
    settings,
  };
}

export interface TypingAttemptResult {
  isCorrect: boolean;
  expectedWord: string;
  submittedText: string;
  wordJustCompleted: boolean;
  sessionJustCompleted: boolean;
  nextSession: TypingSession;
}

export function evaluateTypingAttempt(
  session: TypingSession,
  rawInput: string,
  now: Date = new Date()
): TypingAttemptResult {
  const current = session.wordProgress[session.currentWordIndex];
  const submittedText = rawInput.trim();
  const expectedWord = current.word.trim();

  const isCorrect = session.settings.caseSensitive
    ? submittedText === expectedWord
    : submittedText.toLowerCase() === expectedWord.toLowerCase();

  const updatedProgress = session.wordProgress.map((wp, idx) => {
    if (idx !== session.currentWordIndex) return wp;
    if (isCorrect) {
      const nextCorrect = wp.correctCount + 1;
      return {
        ...wp,
        correctCount: nextCorrect,
        completed: nextCorrect >= wp.target,
      };
    }
    return {
      ...wp,
      incorrectCount: wp.incorrectCount + 1,
    };
  });

  const updatedCurrent = updatedProgress[session.currentWordIndex];
  const wordJustCompleted = isCorrect && updatedCurrent.completed;

  let nextWordIndex = session.currentWordIndex;
  let sessionJustCompleted = false;

  if (wordJustCompleted) {
    const nextIncompleteIndex = updatedProgress.findIndex((wp, idx) => idx > session.currentWordIndex && !wp.completed);
    const wrapIncompleteIndex =
      nextIncompleteIndex !== -1
        ? nextIncompleteIndex
        : updatedProgress.findIndex((wp) => !wp.completed);

    if (wrapIncompleteIndex === -1) {
      sessionJustCompleted = true;
    } else {
      nextWordIndex = wrapIncompleteIndex;
    }
  }

  const nowIso = now.toISOString();

  const nextSession: TypingSession = {
    ...session,
    wordProgress: updatedProgress,
    currentWordIndex: nextWordIndex,
    totalCorrect: session.totalCorrect + (isCorrect ? 1 : 0),
    totalIncorrect: session.totalIncorrect + (isCorrect ? 0 : 1),
    updatedAt: nowIso,
    completedAt: sessionJustCompleted ? nowIso : session.completedAt,
    status: sessionJustCompleted ? 'completed' : session.status,
  };

  return {
    isCorrect,
    expectedWord,
    submittedText,
    wordJustCompleted,
    sessionJustCompleted,
    nextSession,
  };
}

export function computeTypingMetrics(session: TypingSession) {
  const totalTarget = session.wordProgress.reduce((sum, wp) => sum + wp.target, 0);
  const totalAttempts = session.totalCorrect + session.totalIncorrect;
  const remainingTotal = Math.max(0, totalTarget - session.totalCorrect);
  const accuracyPercent =
    totalAttempts === 0 ? 100 : Math.round((session.totalCorrect / totalAttempts) * 100);
  const progressPercent =
    totalTarget === 0 ? 0 : Math.min(100, Math.round((session.totalCorrect / totalTarget) * 100));

  const elapsedMinutes = Math.max(session.elapsedSeconds / 60, 1 / 60);
  const wordsPerMinute =
    session.elapsedSeconds < 2 || session.totalCorrect === 0
      ? 0
      : Math.round(session.totalCorrect / elapsedMinutes);

  const currentWord = session.wordProgress[session.currentWordIndex] ?? null;
  const currentRemaining = currentWord
    ? Math.max(0, currentWord.target - currentWord.correctCount)
    : 0;
  const currentProgressPercent = currentWord
    ? Math.min(100, Math.round((currentWord.correctCount / currentWord.target) * 100))
    : 0;

  return {
    totalTarget,
    totalAttempts,
    remainingTotal,
    accuracyPercent,
    progressPercent,
    wordsPerMinute,
    currentWord,
    currentRemaining,
    currentProgressPercent,
  };
}
