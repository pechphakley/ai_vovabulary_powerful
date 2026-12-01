import { useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  Eye,
  Pause,
  Play,
  RotateCcw,
  Save,
  Trash2,
  Volume2,
  XCircle,
} from 'lucide-react';
import { useAppData } from '../context/AppDataContext';
import type { TypingMode, TypingSession, TypingSettings, VocabularyItem } from '../types/vocab';
import {
  computeTypingMetrics,
  createTypingSession,
  DEFAULT_TYPING_SETTINGS,
  evaluateTypingAttempt,
  TYPING_TARGET_PRESETS,
  validateRepetitionTarget,
} from '../utils/typingEngine';
import { VocabImage } from '../components/VocabImage';
import { playFeedbackTone, speakText } from '../utils/speech';

const MODE_OPTIONS: Array<{ id: TypingMode; name: string; desc: string }> = [
  { id: 'copy', name: 'Mode A · Copy Typing', desc: 'Word stays visible while you build muscle memory.' },
  { id: 'memory', name: 'Mode B · Memory Typing', desc: 'Word flashes briefly, then hides for recall.' },
  { id: 'listening', name: 'Mode C · Listening Typing', desc: 'Hear pronunciation only and type from audio.' },
  { id: 'image', name: 'Mode D · Image Typing', desc: 'See the vocabulary image and type the matching word.' },
];

function formatDuration(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function TypingPracticePage() {
  const {
    vocabulary,
    lessons,
    mistakes,
    typingSessions,
    typingPresetWordIds,
    setTypingPresetWordIds,
    saveTypingSession,
    deleteTypingSession,
    recordMistake,
    logStudyActivity,
    showToast,
    settings: userSettings,
  } = useAppData();

  // Setup configuration state
  const [sourceType, setSourceType] = useState<'single' | 'multi' | 'lesson' | 'difficult' | 'incorrect'>('single');
  const [singleWordId, setSingleWordId] = useState<string>(vocabulary[1]?.id || vocabulary[0]?.id || '');
  const [multiWordIds, setMultiWordIds] = useState<string[]>(() =>
    typingPresetWordIds && typingPresetWordIds.length > 0
      ? typingPresetWordIds
      : vocabulary.slice(0, 3).map((v) => v.id)
  );
  const [selectedLessonId, setSelectedLessonId] = useState<string>(lessons[0]?.id || '');
  const [targetInput, setTargetInput] = useState<string>('50');
  const [mode, setMode] = useState<TypingMode>('copy');
  const [typingSettings, setTypingSettings] = useState<TypingSettings>({
    ...DEFAULT_TYPING_SETTINGS,
    accent: userSettings.defaultAccent,
  });

  // Active session state
  const [activeSession, setActiveSession] = useState<TypingSession | null>(null);
  const [typedValue, setTypedValue] = useState('');
  const [lastFeedback, setLastFeedback] = useState<{
    kind: 'correct' | 'incorrect';
    text: string;
  } | null>(null);
  const [memoryVisible, setMemoryVisible] = useState(true);

  const inputRef = useRef<HTMLInputElement>(null);

  // Honor preset words pushed from Lessons, Vocabulary, or Mistake Notebook
  useEffect(() => {
    if (typingPresetWordIds && typingPresetWordIds.length > 0) {
      if (typingPresetWordIds.length === 1) {
        setSourceType('single');
        setSingleWordId(typingPresetWordIds[0]);
      } else {
        setSourceType('multi');
        setMultiWordIds(typingPresetWordIds);
      }
      setTypingPresetWordIds(null);
    }
  }, [typingPresetWordIds, setTypingPresetWordIds]);

  const vocabById = useMemo(
    () => new Map(vocabulary.map((v) => [v.id, v])),
    [vocabulary]
  );

  useEffect(() => {
    if (vocabulary.length > 0 && !vocabById.has(singleWordId)) {
      setSingleWordId(vocabulary[0].id);
    }
  }, [vocabulary, vocabById, singleWordId]);

  useEffect(() => {
    if (lessons.length > 0 && !lessons.some((l) => l.id === selectedLessonId)) {
      setSelectedLessonId(lessons[0].id);
    }
  }, [lessons, selectedLessonId]);

  const unfinishedSessions = useMemo(
    () => typingSessions.filter((s) => s.status === 'active' || s.status === 'paused'),
    [typingSessions]
  );

  const completedSessions = useMemo(
    () => typingSessions.filter((s) => s.status === 'completed').slice(0, 8),
    [typingSessions]
  );

  const incorrectVocabIds = useMemo(() => {
    const ids = new Set<string>();
    mistakes.forEach((m) => {
      if (m.vocabId) ids.add(m.vocabId);
    });
    return Array.from(ids);
  }, [mistakes]);

  const resolvedSelectedWords: VocabularyItem[] = useMemo(() => {
    if (sourceType === 'single') {
      const found = vocabById.get(singleWordId);
      return found ? [found] : [];
    }
    if (sourceType === 'multi') {
      return multiWordIds.map((id) => vocabById.get(id)).filter(Boolean) as VocabularyItem[];
    }
    if (sourceType === 'lesson') {
      return vocabulary.filter((v) => v.lessonIds.includes(selectedLessonId));
    }
    if (sourceType === 'difficult') {
      return vocabulary.filter((v) => v.isDifficult || v.srs.lapses >= 2);
    }
    if (sourceType === 'incorrect') {
      return incorrectVocabIds.map((id) => vocabById.get(id)).filter(Boolean) as VocabularyItem[];
    }
    return [];
  }, [sourceType, singleWordId, multiWordIds, selectedLessonId, vocabulary, vocabById, incorrectVocabIds]);

  const parsedTarget = validateRepetitionTarget(Number(targetInput));

  // Live timer for active (unpaused) session
  useEffect(() => {
    if (!activeSession || activeSession.status !== 'active') return;
    const timer = setInterval(() => {
      setActiveSession((prev) => {
        if (!prev || prev.status !== 'active') return prev;
        return { ...prev, elapsedSeconds: prev.elapsedSeconds + 1 };
      });
    }, 1000);
    return () => clearInterval(timer);
  }, [activeSession?.id, activeSession?.status]);

  // Memory mode flash & Listening/Auto-play audio trigger on word change
  const activeCurrentWord = activeSession
    ? activeSession.wordProgress[activeSession.currentWordIndex]
    : null;

  useEffect(() => {
    if (!activeSession || activeSession.status !== 'active' || !activeCurrentWord) return;

    if (activeSession.mode === 'memory') {
      setMemoryVisible(true);
      const t = setTimeout(() => setMemoryVisible(false), 2400);
      return () => clearTimeout(t);
    }

    if (activeSession.mode === 'listening' || activeSession.settings.autoPlayAudio) {
      speakText(activeCurrentWord.word, { accent: activeSession.settings.accent });
    }
  }, [
    activeSession?.id,
    activeSession?.currentWordIndex,
    activeSession?.mode,
    activeSession?.status,
    activeCurrentWord?.word,
    activeSession?.settings.autoPlayAudio,
    activeSession?.settings.accent,
  ]);

  // Keep keyboard focus on input during active practice
  useEffect(() => {
    if (activeSession?.status === 'active') {
      inputRef.current?.focus();
    }
  }, [activeSession?.id, activeSession?.status, activeSession?.currentWordIndex]);

  const handleStartSession = async () => {
    if (resolvedSelectedWords.length === 0) {
      showToast('Select at least one vocabulary word to practice.', 'error');
      return;
    }
    if (!parsedTarget.valid) {
      showToast(parsedTarget.error || 'Enter a target between 1 and 1000.', 'error');
      return;
    }

    const session = createTypingSession({
      id: `typing-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      words: resolvedSelectedWords,
      targetPerWord: parsedTarget.value,
      mode,
      settings: typingSettings,
    });

    setActiveSession(session);
    setTypedValue('');
    setLastFeedback(null);
    await saveTypingSession(session);
    setTimeout(() => inputRef.current?.focus(), 40);
  };

  const handleResumeSession = (session: TypingSession) => {
    const resumed: TypingSession = {
      ...session,
      status: 'active',
      updatedAt: new Date().toISOString(),
    };
    setActiveSession(resumed);
    setTypedValue('');
    setLastFeedback(null);
    void saveTypingSession(resumed);
    setTimeout(() => inputRef.current?.focus(), 40);
  };

  const handlePauseToggle = async () => {
    if (!activeSession || activeSession.status === 'completed') return;
    const nextStatus = activeSession.status === 'active' ? 'paused' : 'active';
    const next: TypingSession = {
      ...activeSession,
      status: nextStatus,
      updatedAt: new Date().toISOString(),
    };
    setActiveSession(next);
    await saveTypingSession(next);
    if (nextStatus === 'active') {
      setTimeout(() => inputRef.current?.focus(), 40);
    }
  };

  const handleSaveAndExit = async () => {
    if (!activeSession) return;
    if (activeSession.status !== 'completed') {
      const paused: TypingSession = {
        ...activeSession,
        status: 'paused',
        updatedAt: new Date().toISOString(),
      };
      await saveTypingSession(paused);
      showToast('Typing progress saved. You can resume anytime.', 'info');
    }
    setActiveSession(null);
  };

  const handleSubmitTyping = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeSession || activeSession.status !== 'active') return;
    if (!typedValue.trim()) return;

    const result = evaluateTypingAttempt(activeSession, typedValue);
    setActiveSession(result.nextSession);

    if (result.isCorrect) {
      setTypedValue('');
      setLastFeedback({
        kind: 'correct',
        text: result.wordJustCompleted
          ? `Completed "${result.expectedWord}"!`
          : `Correct (${result.nextSession.wordProgress[activeSession.currentWordIndex].correctCount}/${result.nextSession.wordProgress[activeSession.currentWordIndex].target})`,
      });
      if (activeSession.settings.soundFeedback) {
        playFeedbackTone('correct');
      }
      if (activeSession.settings.autoPlayAudio && !result.sessionJustCompleted) {
        const nextWp = result.nextSession.wordProgress[result.nextSession.currentWordIndex];
        if (nextWp) {
          speakText(nextWp.word, { accent: activeSession.settings.accent });
        }
      }
    } else {
      setLastFeedback({
        kind: 'incorrect',
        text: `Incorrect: "${result.submittedText}" — expected "${result.expectedWord}". Does not count toward target.`,
      });
      if (activeSession.settings.soundFeedback) {
        playFeedbackTone('incorrect');
      }
      const currentWp = activeSession.wordProgress[activeSession.currentWordIndex];
      await recordMistake({
        source: 'typing',
        vocabId: currentWp.vocabId,
        relatedWord: currentWp.word,
        originalMistake: result.submittedText,
        correctAnswer: currentWp.word,
        explanation: `Typing spelling mismatch during ${activeSession.mode} typing practice.`,
      });
    }

    await saveTypingSession(result.nextSession);

    if (result.sessionJustCompleted) {
      const firstLessonIds = vocabById.get(result.nextSession.wordProgress[0]?.vocabId)?.lessonIds ?? [];
      const sharedLessonId = firstLessonIds.find((lid) =>
        result.nextSession.wordProgress.every((wp) =>
          (vocabById.get(wp.vocabId)?.lessonIds ?? []).includes(lid)
        )
      );
      const sharedLessonName = sharedLessonId
        ? lessons.find((l) => l.id === sharedLessonId)?.name
        : null;
      const drillLabel =
        sharedLessonName ||
        result.nextSession.wordProgress
          .map((w) => w.word)
          .slice(0, 3)
          .join(', ');

      await logStudyActivity({
        type: 'typing',
        durationSeconds: Math.max(10, result.nextSession.elapsedSeconds),
        itemsPracticed: result.nextSession.totalCorrect,
        correctCount: result.nextSession.totalCorrect,
        incorrectCount: result.nextSession.totalIncorrect,
        details: `Completed typing practice for ${drillLabel}`,
      });
      showToast('Typing practice session completed and saved!', 'success');
    } else {
      // Keep keyboard focus firmly on input field
      inputRef.current?.focus();
    }
  };

  // --- ACTIVE OR COMPLETED PRACTICE SCREEN ---
  if (activeSession) {
    const metrics = computeTypingMetrics(activeSession);
    const currentVocab = metrics.currentWord
      ? vocabById.get(metrics.currentWord.vocabId) || null
      : null;

    if (activeSession.status === 'completed') {
      return (
        <div className="max-w-3xl mx-auto space-y-6">
          <div className="rounded-2xl border border-emerald-200 dark:border-emerald-900 bg-white dark:bg-slate-900 p-8 text-center space-y-4">
            <CheckCircle2 className="w-12 h-12 text-emerald-600 dark:text-emerald-400 mx-auto" />
            <h1 className="text-2xl sm:text-3xl font-bold text-slate-900 dark:text-slate-100">
              Typing Session Completed
            </h1>
            <p className="text-sm text-slate-600 dark:text-slate-400">
              Your actual session results have been saved to your learning history.
            </p>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pt-4 text-left">
              <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/60">
                <p className="text-xs text-slate-500">Correct Repetitions</p>
                <p className="mt-1 text-2xl font-bold font-mono-num text-emerald-700 dark:text-emerald-400">
                  {activeSession.totalCorrect}
                </p>
              </div>
              <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/60">
                <p className="text-xs text-slate-500">Incorrect Attempts</p>
                <p className="mt-1 text-2xl font-bold font-mono-num text-red-700 dark:text-red-400">
                  {activeSession.totalIncorrect}
                </p>
              </div>
              <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/60">
                <p className="text-xs text-slate-500">Accuracy</p>
                <p className="mt-1 text-2xl font-bold font-mono-num text-slate-900 dark:text-slate-100">
                  {metrics.accuracyPercent}%
                </p>
              </div>
              <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/60">
                <p className="text-xs text-slate-500">Time & Speed</p>
                <p className="mt-1 text-xl font-bold font-mono-num text-slate-900 dark:text-slate-100">
                  {formatDuration(activeSession.elapsedSeconds)} · {metrics.wordsPerMinute} wpm
                </p>
              </div>
            </div>

            <div className="pt-4 text-left space-y-2">
              <p className="text-xs font-medium text-slate-500">Per-Word Breakdown</p>
              <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl">
                {activeSession.wordProgress.map((wp) => (
                  <div
                    key={wp.vocabId}
                    className="px-4 py-2.5 flex items-center justify-between text-sm"
                  >
                    <span className="font-medium text-slate-900 dark:text-slate-100">
                      {wp.word}
                    </span>
                    <span className="font-mono-num text-xs text-slate-600 dark:text-slate-400">
                      {wp.correctCount}/{wp.target} correct · {wp.incorrectCount} missed
                    </span>
                  </div>
                ))}
              </div>
            </div>

            <div className="pt-4 flex justify-center gap-3">
              <button
                type="button"
                onClick={() => setActiveSession(null)}
                className="px-5 py-2.5 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-sm font-medium"
              >
                Start Another Drill
              </button>
            </div>
          </div>
        </div>
      );
    }

    const showTargetWord =
      activeSession.mode === 'copy'
        ? activeSession.settings.showWord
        : activeSession.mode === 'memory'
          ? memoryVisible
          : false;

    return (
      <div className="max-w-4xl mx-auto space-y-6">
        {/* Session Header */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-xs text-slate-500 dark:text-slate-400 capitalize">
              {activeSession.mode} Typing Mode · Target {activeSession.targetPerWord} reps/word ·{' '}
              {activeSession.status === 'paused' ? 'Paused' : 'In Progress'}
            </p>
            <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100">
              Repeated Vocabulary Typing Practice
            </h1>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handlePauseToggle}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
            >
              {activeSession.status === 'paused' ? (
                <>
                  <Play className="w-3.5 h-3.5" /> Resume
                </>
              ) : (
                <>
                  <Pause className="w-3.5 h-3.5" /> Pause
                </>
              )}
            </button>
            <button
              type="button"
              onClick={handleSaveAndExit}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
            >
              <Save className="w-3.5 h-3.5" />
              Save & Exit
            </button>
          </div>
        </div>

        {/* Live Statistics Strip */}
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5">
            <p className="text-xs text-slate-500">Correct</p>
            <p
              data-testid="typing-correct-count"
              className="mt-1 text-xl font-bold font-mono-num text-emerald-700 dark:text-emerald-400"
            >
              {metrics.currentWord?.correctCount ?? 0} / {metrics.currentWord?.target ?? 0}
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5">
            <p className="text-xs text-slate-500">Incorrect</p>
            <p
              data-testid="typing-incorrect-count"
              className="mt-1 text-xl font-bold font-mono-num text-red-700 dark:text-red-400"
            >
              {activeSession.totalIncorrect}
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5">
            <p className="text-xs text-slate-500">Remaining</p>
            <p
              data-testid="typing-remaining-count"
              className="mt-1 text-xl font-bold font-mono-num text-slate-900 dark:text-slate-100"
            >
              {metrics.currentRemaining}
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5">
            <p className="text-xs text-slate-500">Accuracy</p>
            <p
              data-testid="typing-accuracy"
              className="mt-1 text-xl font-bold font-mono-num text-slate-900 dark:text-slate-100"
            >
              {metrics.accuracyPercent}%
            </p>
          </div>
          <div className="col-span-2 sm:col-span-1 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5">
            <p className="text-xs text-slate-500">Duration · Speed</p>
            <p className="mt-1 text-lg font-bold font-mono-num text-slate-900 dark:text-slate-100">
              {formatDuration(activeSession.elapsedSeconds)} · {metrics.wordsPerMinute}wpm
            </p>
          </div>
        </div>

        {/* Main Typing Stage */}
        <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 sm:p-8 space-y-6">
          {/* Progress bar */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs text-slate-500 font-mono-num">
              <span>
                Overall Progress: {activeSession.totalCorrect} / {metrics.totalTarget}
              </span>
              <span>{metrics.progressPercent}%</span>
            </div>
            <div className="h-2.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
              <div
                className="h-full bg-sky-600 dark:bg-sky-500 transition-all duration-150"
                style={{ width: `${metrics.progressPercent}%` }}
              />
            </div>
          </div>

          {/* Prompt area based on mode */}
          <div className="text-center space-y-4 py-4">
            {activeSession.mode === 'image' && currentVocab && (
              <div className="max-w-xs mx-auto rounded-xl overflow-hidden border border-slate-200 dark:border-slate-700">
                <VocabImage
                  src={currentVocab.imageUrl}
                  alt="Identify and type this vocabulary word"
                  word="?"
                  className="h-44 w-full"
                />
              </div>
            )}

            {showTargetWord ? (
              <div>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {currentVocab?.partOfSpeech} · {currentVocab?.ipa.us}
                </p>
                <p className="mt-1 text-3xl sm:text-5xl font-bold tracking-tight text-slate-900 dark:text-slate-100 select-none">
                  {metrics.currentWord?.word}
                </p>
              </div>
            ) : (
              <div className="space-y-2">
                <p className="text-base font-medium text-slate-600 dark:text-slate-400">
                  {activeSession.mode === 'listening'
                    ? 'Listen to the pronunciation and type the word'
                    : activeSession.mode === 'image'
                      ? 'Type the English word shown in the image'
                      : 'Word hidden — type from memory'}
                </p>
                <div className="flex items-center justify-center gap-2">
                  {metrics.currentWord && (
                    <button
                      type="button"
                      onClick={() =>
                        speakText(metrics.currentWord!.word, {
                          accent: activeSession.settings.accent,
                        })
                      }
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800"
                    >
                      <Volume2 className="w-3.5 h-3.5" />
                      Play Audio
                    </button>
                  )}
                  {activeSession.mode === 'memory' && (
                    <button
                      type="button"
                      onClick={() => {
                        setMemoryVisible(true);
                        setTimeout(() => setMemoryVisible(false), 1800);
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      Peek Briefly
                    </button>
                  )}
                </div>
              </div>
            )}

            {currentVocab && (
              <p className="text-sm font-khmer text-sky-800 dark:text-sky-300">
                {currentVocab.khmerMeaning}
              </p>
            )}
          </div>

          {/* Keyboard-First Submission Form */}
          <form onSubmit={handleSubmitTyping} className="max-w-xl mx-auto space-y-3">
            <label htmlFor="typing-practice-input" className="sr-only">
              Type the target English vocabulary word and press Enter
            </label>
            <div className="flex gap-2">
              <input
                ref={inputRef}
                id="typing-practice-input"
                type="text"
                autoComplete="off"
                autoCorrect="off"
                autoCapitalize="off"
                spellCheck={false}
                disabled={activeSession.status !== 'active'}
                value={typedValue}
                onChange={(e) => setTypedValue(e.target.value)}
                onPaste={(e) => {
                  if (activeSession.settings.disablePaste) {
                    e.preventDefault();
                    showToast('Paste is disabled during typing practice.', 'info');
                  }
                }}
                placeholder={
                  activeSession.status === 'paused'
                    ? 'Session paused — click Resume to continue'
                    : 'Type the word and press Enter...'
                }
                className="flex-1 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-4 py-3.5 text-lg font-mono-num text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500"
              />
              <button
                type="submit"
                disabled={activeSession.status !== 'active'}
                className="px-5 py-3.5 rounded-xl bg-sky-600 hover:bg-sky-700 disabled:opacity-50 text-white text-sm font-medium whitespace-nowrap"
              >
                Submit
              </button>
            </div>

            <p className="text-xs text-center text-slate-500 dark:text-slate-400">
              Press <kbd className="px-1.5 py-0.5 rounded border border-slate-300 dark:border-slate-700 font-mono-num">Enter</kbd> to submit without moving your hands from the keyboard.
              {activeSession.settings.caseSensitive ? ' Case-sensitive matching is ON.' : ''}
            </p>
          </form>

          {/* Immediate Feedback Banner */}
          {lastFeedback && (
            <div
              role="status"
              data-testid="typing-feedback"
              className={`max-w-xl mx-auto rounded-xl px-4 py-3 text-sm flex items-center gap-2.5 ${
                lastFeedback.kind === 'correct'
                  ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-900'
                  : 'bg-red-50 dark:bg-red-950/40 text-red-800 dark:text-red-300 border border-red-200 dark:border-red-900'
              }`}
            >
              {lastFeedback.kind === 'correct' ? (
                <CheckCircle2 className="w-4 h-4 shrink-0" />
              ) : (
                <XCircle className="w-4 h-4 shrink-0" />
              )}
              <span>{lastFeedback.text}</span>
            </div>
          )}

          {/* Multi-word progress queue */}
          {activeSession.wordProgress.length > 1 && (
            <div className="pt-4 border-t border-slate-100 dark:border-slate-800">
              <p className="text-xs font-medium text-slate-500 mb-2">Word Queue Progress</p>
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2">
                {activeSession.wordProgress.map((wp, idx) => (
                  <button
                    key={wp.vocabId}
                    type="button"
                    onClick={() =>
                      setActiveSession((prev) =>
                        prev ? { ...prev, currentWordIndex: idx } : prev
                      )
                    }
                    className={`flex items-center justify-between px-3 py-2 rounded-lg border text-xs text-left transition-colors ${
                      idx === activeSession.currentWordIndex
                        ? 'border-sky-500 bg-sky-50 dark:bg-sky-950/40 text-sky-900 dark:text-sky-200'
                        : wp.completed
                          ? 'border-emerald-200 dark:border-emerald-900 text-emerald-700 dark:text-emerald-400'
                          : 'border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    <span className="font-medium truncate">
                      {activeSession.mode === 'copy' || wp.completed ? wp.word : `Word #${idx + 1}`}
                    </span>
                    <span className="font-mono-num shrink-0 ml-2">
                      {wp.correctCount}/{wp.target}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </section>
      </div>
    );
  }

  // --- SESSION SETUP SCREEN ---
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
          Repeated Vocabulary Typing Practice
        </h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
          Build permanent spelling and recall through focused repetition drills (1 to 1,000 reps per word).
        </p>
      </div>

      {/* Unfinished Saved Sessions */}
      {unfinishedSessions.length > 0 && (
        <section className="rounded-xl border border-sky-200 dark:border-sky-900 bg-sky-50/50 dark:bg-sky-950/20 p-5 space-y-3">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Unfinished Sessions — Ready to Resume
          </h2>
          <div className="space-y-2">
            {unfinishedSessions.map((s) => {
              const totalTarget = s.wordProgress.reduce((sum, wp) => sum + wp.target, 0);
              return (
                <div
                  key={s.id}
                  className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 py-3"
                >
                  <div className="text-sm">
                    <p className="font-medium text-slate-900 dark:text-slate-100">
                      {s.wordProgress.map((w) => w.word).slice(0, 4).join(', ')}
                      {s.wordProgress.length > 4 ? ` +${s.wordProgress.length - 4}` : ''}
                    </p>
                    <p className="text-xs text-slate-500 font-mono-num">
                      {s.mode} mode · {s.totalCorrect}/{totalTarget} correct · {s.totalIncorrect}{' '}
                      incorrect · {formatDuration(s.elapsedSeconds)}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleResumeSession(s)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-xs font-medium"
                    >
                      <Play className="w-3.5 h-3.5" />
                      Resume
                    </button>
                    <button
                      type="button"
                      onClick={() => deleteTypingSession(s.id)}
                      aria-label="Delete saved typing session"
                      className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-slate-100 dark:hover:bg-slate-800"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Main Configuration Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-6">
          {/* 1. Word Selection */}
          <div className="space-y-3">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              1. Choose Vocabulary to Practice
            </h2>
            <div className="flex flex-wrap gap-1.5 p-1 rounded-lg bg-slate-100 dark:bg-slate-800">
              {(
                [
                  ['single', 'Single Word'],
                  ['multi', 'Multiple Words'],
                  ['lesson', 'Specific Lesson'],
                  ['difficult', 'Difficult Words'],
                  ['incorrect', 'Previously Incorrect'],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setSourceType(id)}
                  className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                    sourceType === id
                      ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-sm'
                      : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            {sourceType === 'single' && (
              <div>
                <label htmlFor="typing-single-word" className="block text-xs text-slate-500 mb-1">
                  Target Word
                </label>
                <select
                  id="typing-single-word"
                  value={singleWordId}
                  onChange={(e) => setSingleWordId(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3.5 py-2.5 text-sm"
                >
                  {vocabulary.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.word} — {v.khmerMeaning}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {sourceType === 'multi' && (
              <div className="max-h-48 overflow-y-auto rounded-lg border border-slate-200 dark:border-slate-700 p-3 grid grid-cols-1 sm:grid-cols-2 gap-2">
                {vocabulary.map((v) => {
                  const checked = multiWordIds.includes(v.id);
                  return (
                    <label
                      key={v.id}
                      className="flex items-center gap-2 text-sm cursor-pointer p-1.5 rounded hover:bg-slate-50 dark:hover:bg-slate-800"
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() =>
                          setMultiWordIds((prev) =>
                            checked ? prev.filter((id) => id !== v.id) : [...prev, v.id]
                          )
                        }
                      />
                      <span className="font-medium text-slate-800 dark:text-slate-200">
                        {v.word}
                      </span>
                    </label>
                  );
                })}
              </div>
            )}

            {sourceType === 'lesson' && (
              <select
                aria-label="Choose lesson for typing practice"
                value={selectedLessonId}
                onChange={(e) => setSelectedLessonId(e.target.value)}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3.5 py-2.5 text-sm"
              >
                {lessons.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.name} ({vocabulary.filter((v) => v.lessonIds.includes(l.id)).length} words)
                  </option>
                ))}
              </select>
            )}

            {(sourceType === 'difficult' || sourceType === 'incorrect') && (
              <p className="text-xs text-slate-600 dark:text-slate-400">
                {resolvedSelectedWords.length} matching words found:{' '}
                {resolvedSelectedWords.length > 0
                  ? resolvedSelectedWords.map((w) => w.word).join(', ')
                  : 'None yet — words you miss in practice or rate "Again" will appear here.'}
              </p>
            )}
          </div>

          {/* 2. Repetition Target */}
          <div className="space-y-3 pt-4 border-t border-slate-100 dark:border-slate-800">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              2. Repetition Target Per Word (1–1,000)
            </h2>
            <div className="flex flex-wrap gap-2">
              {TYPING_TARGET_PRESETS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setTargetInput(String(preset))}
                  className={`px-3.5 py-2 rounded-lg border text-xs font-mono-num font-medium transition-colors whitespace-nowrap ${
                    Number(targetInput) === preset
                      ? 'border-sky-600 bg-sky-50 dark:bg-sky-950/50 text-sky-700 dark:text-sky-300'
                      : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                  }`}
                >
                  {preset} times
                </button>
              ))}
            </div>

            <div className="flex items-center gap-3 pt-1">
              <label
                htmlFor="custom-rep-target"
                className="text-xs font-medium text-slate-600 dark:text-slate-400 whitespace-nowrap"
              >
                Custom target:
              </label>
              <input
                id="custom-rep-target"
                type="number"
                min={1}
                max={1000}
                value={targetInput}
                onChange={(e) => setTargetInput(e.target.value)}
                className="w-28 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-1.5 text-sm font-mono-num"
              />
              {!parsedTarget.valid && (
                <span className="text-xs text-red-600 dark:text-red-400">
                  {parsedTarget.error}
                </span>
              )}
            </div>
          </div>

          {/* 3. Typing Mode */}
          <div className="space-y-3 pt-4 border-t border-slate-100 dark:border-slate-800">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              3. Typing Practice Mode
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {MODE_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setMode(opt.id)}
                  className={`p-3.5 rounded-xl border text-left transition-colors ${
                    mode === opt.id
                      ? 'border-sky-600 bg-sky-50/70 dark:bg-sky-950/40'
                      : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/40'
                  }`}
                >
                  <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {opt.name}
                  </p>
                  <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">{opt.desc}</p>
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Right Column: Settings & Launch */}
        <div className="space-y-5">
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Practice Settings
            </h2>

            <div className="space-y-2.5 text-sm text-slate-700 dark:text-slate-300">
              <label className="flex items-center justify-between gap-2 cursor-pointer">
                <span>Case-sensitive checking</span>
                <input
                  type="checkbox"
                  checked={typingSettings.caseSensitive}
                  onChange={(e) =>
                    setTypingSettings((s) => ({ ...s, caseSensitive: e.target.checked }))
                  }
                />
              </label>
              <label className="flex items-center justify-between gap-2 cursor-pointer">
                <span>Show word (Copy mode)</span>
                <input
                  type="checkbox"
                  checked={typingSettings.showWord}
                  onChange={(e) =>
                    setTypingSettings((s) => ({ ...s, showWord: e.target.checked }))
                  }
                />
              </label>
              <label className="flex items-center justify-between gap-2 cursor-pointer">
                <span>Auto-play pronunciation</span>
                <input
                  type="checkbox"
                  checked={typingSettings.autoPlayAudio}
                  onChange={(e) =>
                    setTypingSettings((s) => ({ ...s, autoPlayAudio: e.target.checked }))
                  }
                />
              </label>
              <label className="flex items-center justify-between gap-2 cursor-pointer">
                <span>Random word order</span>
                <input
                  type="checkbox"
                  checked={typingSettings.randomOrder}
                  onChange={(e) =>
                    setTypingSettings((s) => ({ ...s, randomOrder: e.target.checked }))
                  }
                />
              </label>
              <label className="flex items-center justify-between gap-2 cursor-pointer">
                <span>Sound feedback</span>
                <input
                  type="checkbox"
                  checked={typingSettings.soundFeedback}
                  onChange={(e) =>
                    setTypingSettings((s) => ({ ...s, soundFeedback: e.target.checked }))
                  }
                />
              </label>
              <label className="flex items-center justify-between gap-2 cursor-pointer">
                <span>Disable paste during practice</span>
                <input
                  type="checkbox"
                  checked={typingSettings.disablePaste}
                  onChange={(e) =>
                    setTypingSettings((s) => ({ ...s, disablePaste: e.target.checked }))
                  }
                />
              </label>
            </div>

            <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2">
              <p className="text-xs text-slate-500 font-mono-num">
                Selected: {resolvedSelectedWords.length}{' '}
                {resolvedSelectedWords.length === 1 ? 'word' : 'words'} ×{' '}
                {parsedTarget.valid ? parsedTarget.value : '?'} reps ={' '}
                {parsedTarget.valid ? resolvedSelectedWords.length * parsedTarget.value : 0} total
              </p>
              <button
                type="button"
                onClick={handleStartSession}
                disabled={resolvedSelectedWords.length === 0 || !parsedTarget.valid}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-3 rounded-xl bg-sky-600 hover:bg-sky-700 disabled:opacity-50 text-white text-sm font-semibold"
              >
                <Play className="w-4 h-4" />
                Start Typing Practice
              </button>
            </div>
          </div>

          {/* Recent Completed Sessions */}
          {completedSessions.length > 0 && (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
              <h3 className="text-xs font-semibold text-slate-600 dark:text-slate-400">
                Recent Completed Drills
              </h3>
              <ul className="space-y-2 text-xs">
                {completedSessions.map((s) => {
                  const total = s.totalCorrect + s.totalIncorrect;
                  const acc = total === 0 ? 100 : Math.round((s.totalCorrect / total) * 100);
                  return (
                    <li
                      key={s.id}
                      className="flex items-center justify-between gap-2 pb-2 border-b border-slate-100 dark:border-slate-800 last:border-0 last:pb-0"
                    >
                      <span className="font-medium text-slate-800 dark:text-slate-200 truncate">
                        {s.wordProgress.map((w) => w.word).join(', ')}
                      </span>
                      <span className="font-mono-num text-slate-500 shrink-0">
                        {s.totalCorrect} reps · {acc}%
                      </span>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
