import { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  BookOpen,
  BookText,
  CheckCircle2,
  Eye,
  EyeOff,
  Keyboard,
  Loader2,
  PenLine,
  RotateCcw,
  Sparkles,
  Square,
  Volume2,
  X,
  XCircle,
} from 'lucide-react';
import { useAppData } from '../context/AppDataContext';
import type { CEFRLevel, ReadingStory, VocabularyItem } from '../types/vocab';
import { PronunciationButton } from '../components/PronunciationButton';
import { getUIStrings } from '../utils/i18n';
import {
  scoreReadingQuiz,
  STARTER_READING_STORY,
  tokenizeParagraphWithTargets,
} from '../utils/readingUtils';
import { speakText, stopSpeaking } from '../utils/speech';

const STORY_THEMES = [
  'Urban Life in Cambodia',
  'University & Student Life',
  'Workplace & Career Growth',
  'Travel & Cultural Heritage',
  'Environment & Future Cities',
];

const CEFR_LEVELS: CEFRLevel[] = ['A1', 'A2', 'B1', 'B2', 'C1'];

export function ReadingPage() {
  const {
    vocabulary,
    lessons,
    practiceLessonId,
    setPracticeLessonId,
    readingStories,
    addReadingStory,
    logStudyActivity,
    setTypingPresetWordIds,
    setWritingPresetVocabId,
    setPage,
    settings,
    uiLanguage,
    showToast,
  } = useAppData();

  const t = getUIStrings(uiLanguage);

  const [lessonFilter, setLessonFilter] = useState<string>(practiceLessonId || lessons[0]?.id || 'all');
  const [targetLevel, setTargetLevel] = useState<CEFRLevel>('B2');
  const [theme, setTheme] = useState<string>(STORY_THEMES[0]);

  const [activeStoryId, setActiveStoryId] = useState<string>(
    readingStories[0]?.id || STARTER_READING_STORY.id
  );
  const [showKhmer, setShowKhmer] = useState<boolean>(false);
  const [inspectedVocabId, setInspectedVocabId] = useState<string | null>(null);
  const [speakingStory, setSpeakingStory] = useState<boolean>(false);

  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  // Comprehension quiz state
  const [selectedAnswers, setSelectedAnswers] = useState<Record<number, number>>({});
  const [quizSubmitted, setQuizSubmitted] = useState<boolean>(false);

  useEffect(() => {
    return () => {
      stopSpeaking();
    };
  }, []);

  const activeStory: ReadingStory = useMemo(() => {
    return (
      readingStories.find((s) => s.id === activeStoryId) ||
      readingStories[0] ||
      STARTER_READING_STORY
    );
  }, [readingStories, activeStoryId]);

  const lessonWords = useMemo(() => {
    const base =
      lessonFilter === 'all'
        ? vocabulary
        : vocabulary.filter((v) => v.lessonIds.includes(lessonFilter));
    return base.slice(0, 10);
  }, [vocabulary, lessonFilter]);

  const vocabById = useMemo(
    () => new Map(vocabulary.map((v) => [v.id, v])),
    [vocabulary]
  );

  // Resolve vocabulary items that correspond to this story's target words (plus any matching saved words)
  const storyMatchPool = useMemo(() => {
    const targetLower = new Set(activeStory.targetWords.map((w) => w.toLowerCase()));
    const prioritized = vocabulary.filter((v) => targetLower.has(v.word.toLowerCase()));
    return prioritized.length > 0 ? prioritized : vocabulary.slice(0, 20);
  }, [vocabulary, activeStory.targetWords]);

  const inspectedItem: VocabularyItem | null = useMemo(() => {
    if (inspectedVocabId && vocabById.has(inspectedVocabId)) {
      return vocabById.get(inspectedVocabId) || null;
    }
    return null;
  }, [inspectedVocabId, vocabById]);

  const quizScore = useMemo(
    () => scoreReadingQuiz(activeStory.questions, selectedAnswers),
    [activeStory.questions, selectedAnswers]
  );

  const handleSelectStory = (story: ReadingStory) => {
    stopSpeaking();
    setSpeakingStory(false);
    setActiveStoryId(story.id);
    setSelectedAnswers({});
    setQuizSubmitted(false);
    setInspectedVocabId(null);
    setError(null);
  };

  const handleGenerateStory = async () => {
    if (lessonWords.length < 2) {
      setError('Select a lesson or library with at least 2 vocabulary words to generate a story.');
      return;
    }

    stopSpeaking();
    setSpeakingStory(false);
    setLoading(true);
    setError(null);

    try {
      const resp = await fetch('/api/ai/reading-story', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          words: lessonWords.map((w) => ({
            word: w.word,
            partOfSpeech: w.partOfSpeech,
            khmerMeaning: w.khmerMeaning,
          })),
          level: targetLevel,
          theme,
        }),
      });
      const data = await resp.json();
      if (!resp.ok || !data.story) {
        throw new Error(data.error || 'Could not generate a reading story right now.');
      }

      const created: ReadingStory = {
        id: `story-${Date.now()}`,
        title: data.story.title,
        level: data.story.level || targetLevel,
        theme: data.story.theme || theme,
        targetWords: data.story.targetWords || lessonWords.map((w) => w.word),
        paragraphs: data.story.paragraphs || [],
        khmerTranslation: data.story.khmerTranslation || [],
        questions: data.story.questions || [],
        source: 'ai',
        createdAt: new Date().toISOString(),
      };

      addReadingStory(created);
      handleSelectStory(created);
      showToast(
        data.cached
          ? 'Loaded cached reading story to save AI quota.'
          : `Created new ${created.level} reading story "${created.title}".`,
        'success'
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Story generation failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleToggleStoryAudio = () => {
    if (speakingStory) {
      stopSpeaking();
      setSpeakingStory(false);
      return;
    }
    const fullText = `${activeStory.title}. ${activeStory.paragraphs.join(' ')}`;
    setSpeakingStory(true);
    const ok = speakText(fullText, {
      accent: settings.defaultAccent,
      rate: settings.speechRate,
      onEnd: () => setSpeakingStory(false),
      onError: () => setSpeakingStory(false),
    });
    if (!ok) {
      setSpeakingStory(false);
    }
  };

  const handleSubmitQuiz = async () => {
    if (!quizScore.answeredAll) {
      showToast('Please answer all comprehension questions before checking.', 'info');
      return;
    }
    setQuizSubmitted(true);
    await logStudyActivity({
      type: 'quiz',
      durationSeconds: 90,
      itemsPracticed: activeStory.questions.length,
      correctCount: quizScore.correct,
      incorrectCount: quizScore.total - quizScore.correct,
      details: `Reading Story: "${activeStory.title}"`,
    });
    showToast(
      `Comprehension score: ${quizScore.correct}/${quizScore.total} (${quizScore.percentage}%).`,
      quizScore.percentage >= 67 ? 'success' : 'info'
    );
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div>
        <h1
          className={`text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-slate-100 ${
            uiLanguage === 'km' ? 'font-khmer' : ''
          }`}
        >
          {t.readingStudioTitle}
        </h1>
        <p
          className={`mt-1 text-sm text-slate-600 dark:text-slate-400 ${
            uiLanguage === 'km' ? 'font-khmer' : ''
          }`}
        >
          {t.readingStudioSubtitle}
        </p>
      </div>

      {/* Story Generator Toolbar */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 items-end">
          <div>
            <label
              htmlFor="reading-lesson-select"
              className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1"
            >
              Vocabulary Source
            </label>
            <select
              id="reading-lesson-select"
              value={lessonFilter}
              onChange={(e) => {
                setPracticeLessonId(null);
                setLessonFilter(e.target.value);
              }}
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
            >
              <option value="all">All Vocabulary (up to 10 words)</option>
              {lessons.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="reading-level-select"
              className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1"
            >
              CEFR Reading Level
            </label>
            <select
              id="reading-level-select"
              value={targetLevel}
              onChange={(e) => setTargetLevel(e.target.value as CEFRLevel)}
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
            >
              {CEFR_LEVELS.map((lvl) => (
                <option key={lvl} value={lvl}>
                  CEFR {lvl}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="reading-theme-select"
              className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1"
            >
              Story Theme
            </label>
            <select
              id="reading-theme-select"
              value={theme}
              onChange={(e) => setTheme(e.target.value)}
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
            >
              {STORY_THEMES.map((item) => (
                <option key={item} value={item}>
                  {item}
                </option>
              ))}
            </select>
          </div>

          <button
            type="button"
            onClick={handleGenerateStory}
            disabled={loading}
            className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-sky-600 hover:bg-sky-700 disabled:opacity-60 text-white text-sm font-medium whitespace-nowrap h-[38px]"
          >
            {loading ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Sparkles className="w-4 h-4" />
            )}
            <span className={uiLanguage === 'km' ? 'font-khmer' : ''}>
              {loading ? t.generatingStory : t.generateStory}
            </span>
          </button>
        </div>

        {error && (
          <div
            role="alert"
            className="rounded-lg border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/40 px-4 py-3 text-sm text-red-700 dark:text-red-300 flex items-start gap-2.5"
          >
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}
      </section>

      {/* Main Two-Zone Reading Stage & Sticky Word Inspector */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left 8 columns: Reading Passage + Comprehension Check */}
        <div className="lg:col-span-8 space-y-6">
          <article className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 sm:p-8 space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 pb-5 border-b border-slate-100 dark:border-slate-800">
              <div>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  CEFR {activeStory.level} · {activeStory.theme} ·{' '}
                  <span className="font-mono-num">{activeStory.targetWords.length}</span> target words
                </p>
                <h2 className="mt-1 text-xl sm:text-2xl font-bold text-slate-900 dark:text-slate-100">
                  {activeStory.title}
                </h2>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={handleToggleStoryAudio}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
                >
                  {speakingStory ? (
                    <>
                      <Square className="w-3.5 h-3.5 text-red-600" />
                      {t.stopAudio}
                    </>
                  ) : (
                    <>
                      <Volume2 className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
                      {t.listenStory}
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => setShowKhmer((prev) => !prev)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
                >
                  {showKhmer ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                  <span className={uiLanguage === 'km' ? 'font-khmer' : ''}>
                    {showKhmer ? t.hideKhmer : t.showKhmer}
                  </span>
                </button>
              </div>
            </div>

            {/* Mobile inline Word Inspector so tapping a word gives immediate Khmer feedback */}
            {inspectedItem && (
              <div
                aria-label="Mobile word inspector"
                className="lg:hidden rounded-xl border border-sky-200 dark:border-sky-800 bg-sky-50/70 dark:bg-sky-950/40 p-4 space-y-2.5"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {inspectedItem.partOfSpeech} · CEFR {inspectedItem.difficultyLevel}
                    </p>
                    <h4 className="text-lg font-bold text-slate-900 dark:text-slate-100">
                      {inspectedItem.word}
                    </h4>
                    <p className="text-xs font-mono-num text-slate-500 dark:text-slate-400">
                      US {inspectedItem.ipa.us} · UK {inspectedItem.ipa.uk}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <PronunciationButton
                      text={inspectedItem.word}
                      accent={settings.defaultAccent}
                    />
                    <button
                      type="button"
                      onClick={() => setInspectedVocabId(null)}
                      aria-label="Close word inspector"
                      className="p-1.5 rounded-lg text-slate-500 hover:bg-white/70 dark:hover:bg-slate-800"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                </div>
                <p className="text-sm font-khmer font-medium text-sky-800 dark:text-sky-300">
                  {inspectedItem.khmerMeaning}
                </p>
                <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                  {inspectedItem.simpleEnglishDefinition}
                </p>
                <div className="flex flex-wrap gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      setTypingPresetWordIds([inspectedItem.id]);
                      setPage('typing');
                    }}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium text-slate-700 dark:text-slate-200 whitespace-nowrap"
                  >
                    <Keyboard className="w-3.5 h-3.5" />
                    Type Word
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setWritingPresetVocabId(inspectedItem.id);
                      setPage('writing');
                    }}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-xs font-medium whitespace-nowrap"
                  >
                    <PenLine className="w-3.5 h-3.5" />
                    Write Sentence
                  </button>
                </div>
              </div>
            )}

            {/* Interactive Paragraphs */}
            <div className="space-y-5">
              {activeStory.paragraphs.map((paragraph, pIdx) => {
                const tokens = tokenizeParagraphWithTargets(paragraph, storyMatchPool);
                const khmerPara = activeStory.khmerTranslation[pIdx];
                return (
                  <div key={pIdx} className="space-y-2.5">
                    <p className="text-base leading-8 text-slate-800 dark:text-slate-200">
                      {tokens.map((tok, tIdx) =>
                        tok.matchedVocabId ? (
                          <button
                            key={tIdx}
                            type="button"
                            onClick={() => setInspectedVocabId(tok.matchedVocabId)}
                            className={`inline font-semibold underline decoration-sky-500/70 decoration-2 underline-offset-4 rounded px-0.5 transition-colors cursor-pointer ${
                              inspectedVocabId === tok.matchedVocabId
                                ? 'bg-sky-100 dark:bg-sky-900/70 text-sky-900 dark:text-sky-200'
                                : 'text-sky-700 dark:text-sky-300 hover:bg-sky-50 dark:hover:bg-sky-950/60'
                            }`}
                          >
                            {tok.text}
                          </button>
                        ) : (
                          <span key={tIdx}>{tok.text}</span>
                        )
                      )}
                    </p>

                    {showKhmer && khmerPara && (
                      <p className="text-sm font-khmer text-slate-600 dark:text-slate-300 bg-slate-50 dark:bg-slate-800/50 rounded-lg px-4 py-3 leading-relaxed">
                        {khmerPara}
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
          </article>

          {/* Comprehension Check */}
          <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3
                  className={`text-base font-semibold text-slate-900 dark:text-slate-100 ${
                    uiLanguage === 'km' ? 'font-khmer' : ''
                  }`}
                >
                  {t.comprehensionTitle}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Answer all {activeStory.questions.length} questions to test your reading understanding.
                </p>
              </div>
              {quizSubmitted && (
                <p className="text-sm font-semibold font-mono-num text-sky-700 dark:text-sky-400">
                  Score: {quizScore.correct}/{quizScore.total} ({quizScore.percentage}%)
                </p>
              )}
            </div>

            <div className="space-y-6">
              {activeStory.questions.map((q, qIdx) => {
                const picked = selectedAnswers[qIdx];
                return (
                  <div
                    key={qIdx}
                    className="space-y-2.5 pt-4 first:pt-0 border-t first:border-t-0 border-slate-100 dark:border-slate-800"
                  >
                    <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                      {qIdx + 1}. {q.question}
                    </p>
                    <div className="grid grid-cols-1 gap-2">
                      {q.options.map((opt, oIdx) => {
                        const isSelected = picked === oIdx;
                        const isCorrectOpt = oIdx === q.correctIndex;
                        let styleClass =
                          'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800';
                        if (quizSubmitted) {
                          if (isCorrectOpt) {
                            styleClass =
                              'border-emerald-500 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-900 dark:text-emerald-200';
                          } else if (isSelected && !isCorrectOpt) {
                            styleClass =
                              'border-red-400 bg-red-50 dark:bg-red-950/40 text-red-900 dark:text-red-200';
                          }
                        } else if (isSelected) {
                          styleClass =
                            'border-sky-600 bg-sky-50 dark:bg-sky-950/50 text-sky-900 dark:text-sky-100';
                        }

                        return (
                          <button
                            key={oIdx}
                            type="button"
                            disabled={quizSubmitted}
                            onClick={() =>
                              setSelectedAnswers((prev) => ({ ...prev, [qIdx]: oIdx }))
                            }
                            className={`w-full px-3.5 py-2.5 rounded-lg border text-left text-sm transition-colors flex items-center justify-between gap-2 ${styleClass}`}
                          >
                            <span>{opt}</span>
                            {quizSubmitted && isCorrectOpt && (
                              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                            )}
                            {quizSubmitted && isSelected && !isCorrectOpt && (
                              <XCircle className="w-4 h-4 text-red-600 shrink-0" />
                            )}
                          </button>
                        );
                      })}
                    </div>

                    {quizSubmitted && (
                      <p className="text-xs font-khmer text-slate-600 dark:text-slate-300 bg-slate-50 dark:bg-slate-800/60 rounded-lg px-3.5 py-2.5">
                        {q.explanationKhmer}
                      </p>
                    )}
                  </div>
                );
              })}
            </div>

            <div className="pt-2 flex flex-wrap items-center gap-3">
              {!quizSubmitted ? (
                <button
                  type="button"
                  onClick={handleSubmitQuiz}
                  className="px-4 py-2 rounded-lg bg-slate-900 dark:bg-sky-600 hover:bg-slate-800 dark:hover:bg-sky-700 text-white text-sm font-medium whitespace-nowrap"
                >
                  <span className={uiLanguage === 'km' ? 'font-khmer' : ''}>{t.checkAnswers}</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setSelectedAnswers({});
                    setQuizSubmitted(false);
                  }}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
                >
                  <RotateCcw className="w-4 h-4" />
                  <span className={uiLanguage === 'km' ? 'font-khmer' : ''}>{t.resetQuiz}</span>
                </button>
              )}
            </div>
          </section>
        </div>

        {/* Right 4 columns: Sticky Word Inspector + Saved Stories */}
        <aside className="lg:col-span-4 space-y-6 lg:sticky lg:top-6">
          <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
            <div className="flex items-center gap-2">
              <BookOpen className="w-4 h-4 text-sky-600 dark:text-sky-400" />
              <h3
                className={`text-sm font-semibold text-slate-900 dark:text-slate-100 ${
                  uiLanguage === 'km' ? 'font-khmer' : ''
                }`}
              >
                {t.wordInspectorTitle}
              </h3>
            </div>

            {inspectedItem ? (
              <div className="space-y-3.5">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {inspectedItem.partOfSpeech} · CEFR {inspectedItem.difficultyLevel}
                    </p>
                    <h4 className="text-xl font-bold text-slate-900 dark:text-slate-100">
                      {inspectedItem.word}
                    </h4>
                    <p className="text-xs font-mono-num text-slate-500 dark:text-slate-400 mt-0.5">
                      US {inspectedItem.ipa.us} · UK {inspectedItem.ipa.uk}
                    </p>
                  </div>
                  <PronunciationButton
                    text={inspectedItem.word}
                    accent={settings.defaultAccent}
                  />
                </div>

                <p className="text-base font-khmer font-medium text-sky-800 dark:text-sky-300">
                  {inspectedItem.khmerMeaning}
                </p>

                <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
                  {inspectedItem.simpleEnglishDefinition}
                </p>

                {inspectedItem.exampleSentences[0] && (
                  <div className="pt-3 border-t border-slate-100 dark:border-slate-800">
                    <p className="text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                      Example
                    </p>
                    <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                      {inspectedItem.exampleSentences[0]}
                    </p>
                  </div>
                )}

                <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setTypingPresetWordIds([inspectedItem.id]);
                      setPage('typing');
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
                  >
                    <Keyboard className="w-3.5 h-3.5" />
                    Type Word
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setWritingPresetVocabId(inspectedItem.id);
                      setPage('writing');
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-xs font-medium whitespace-nowrap"
                  >
                    <PenLine className="w-3.5 h-3.5" />
                    Write Sentence
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-3">
                <p
                  className={`text-xs text-slate-500 dark:text-slate-400 leading-relaxed ${
                    uiLanguage === 'km' ? 'font-khmer' : ''
                  }`}
                >
                  {t.wordInspectorHint}
                </p>
                {storyMatchPool.length > 0 && (
                  <div className="pt-2 border-t border-slate-100 dark:border-slate-800">
                    <p className="text-xs font-medium text-slate-500 dark:text-slate-400 mb-2">
                      Target words in this story
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {storyMatchPool.slice(0, 10).map((item) => (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => setInspectedVocabId(item.id)}
                          className="px-2.5 py-1 rounded-md bg-slate-100 dark:bg-slate-800 hover:bg-sky-50 dark:hover:bg-sky-950/60 text-xs font-medium text-slate-700 dark:text-slate-200 transition-colors"
                        >
                          {item.word}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </section>

          {/* Saved Story Library */}
          <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
            <div className="flex items-center gap-2">
              <BookText className="w-4 h-4 text-slate-500 dark:text-slate-400" />
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Reading Library ({readingStories.length})
              </h3>
            </div>
            <ul className="divide-y divide-slate-100 dark:divide-slate-800">
              {readingStories.map((story) => {
                const isActive = story.id === activeStory.id;
                return (
                  <li key={story.id}>
                    <button
                      type="button"
                      onClick={() => handleSelectStory(story)}
                      className={`w-full py-2.5 text-left transition-colors ${
                        isActive
                          ? 'text-sky-700 dark:text-sky-300 font-semibold'
                          : 'text-slate-700 dark:text-slate-300 hover:text-sky-600 dark:hover:text-sky-400'
                      }`}
                    >
                      <p className="text-sm truncate">{story.title}</p>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                        CEFR {story.level} · {story.theme}
                      </p>
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>
        </aside>
      </div>
    </div>
  );
}
