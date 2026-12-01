import { useMemo, useState } from 'react';
import {
  CheckCircle2,
  ClipboardCheck,
  Keyboard,
  Loader2,
  PenLine,
  RotateCcw,
  Sparkles,
  Volume2,
  XCircle,
} from 'lucide-react';
import { useAppData } from '../context/AppDataContext';
import type { QuizMode, VocabularyItem } from '../types/vocab';
import { VocabImage } from '../components/VocabImage';
import { speakText } from '../utils/speech';

const QUIZ_MODES: Array<{ id: QuizMode; label: string }> = [
  { id: 'multiple-choice', label: 'Multiple Choice' },
  { id: 'picture-to-word', label: 'Picture to Word' },
  { id: 'english-to-word', label: 'English Meaning to Word' },
  { id: 'khmer-to-word', label: 'Khmer Meaning to Word' },
  { id: 'listening-dictation', label: 'Listening Dictation' },
  { id: 'fill-blank', label: 'Fill in the Blank' },
  { id: 'sentence-completion', label: 'Sentence Completion' },
  { id: 'match-meanings', label: 'Match Words' },
  { id: 'synonym-quiz', label: 'Synonym Quiz' },
  { id: 'antonym-quiz', label: 'Antonym Quiz' },
];

interface AIBlankQuestion {
  word: string;
  sentenceWithBlank: string;
  hintKhmer: string;
  explanation: string;
}

function makeBlankSentence(item: VocabularyItem): string {
  const sentence = item.exampleSentences[0];
  if (!sentence) return `Use the word meaning "${item.simpleEnglishDefinition}" in: _____`;
  const regex = new RegExp(`\\b${item.word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}[a-z]*\\b`, 'i');
  if (regex.test(sentence)) {
    return sentence.replace(regex, '_____');
  }
  return `${sentence} (Target: _____)`;
}

export function QuizPage() {
  const {
    vocabulary,
    lessons,
    practiceLessonId,
    setPracticeLessonId,
    setPage,
    recordMistake,
    logStudyActivity,
    settings,
    showToast,
  } = useAppData();

  const [mode, setMode] = useState<QuizMode>('multiple-choice');
  const [lessonFilter, setLessonFilter] = useState<string>(practiceLessonId || 'all');
  const [questionIdx, setQuestionIdx] = useState(0);
  const [score, setScore] = useState({ correct: 0, total: 0 });
  const [typedAnswer, setTypedAnswer] = useState('');
  const [selectedChoice, setSelectedChoice] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{
    correct: boolean;
    expected: string;
    explanation: string;
  } | null>(null);

  // AI cached fill-in-the-blank enrichment
  const [aiBlanks, setAiBlanks] = useState<Record<string, AIBlankQuestion>>({});
  const [loadingAI, setLoadingAI] = useState(false);

  // Match mode state
  const [selectedMatchWordId, setSelectedMatchWordId] = useState<string | null>(null);
  const [matchedIds, setMatchedIds] = useState<Set<string>>(new Set());
  const [matchErrorId, setMatchErrorId] = useState<string | null>(null);

  const pool = useMemo(() => {
    const base =
      lessonFilter === 'all'
        ? vocabulary
        : vocabulary.filter((v) => v.lessonIds.includes(lessonFilter));
    if (mode === 'synonym-quiz') return base.filter((v) => v.synonyms.length > 0);
    if (mode === 'antonym-quiz') return base.filter((v) => v.antonyms.length > 0);
    if (mode === 'picture-to-word') return base.filter((v) => Boolean(v.imageUrl));
    return base;
  }, [vocabulary, lessonFilter, mode]);

  const current: VocabularyItem | null = pool[questionIdx % Math.max(1, pool.length)] || null;

  // Deterministic choice options per question index
  const choices = useMemo(() => {
    if (!current) return [];
    const distractors = vocabulary
      .filter((v) => v.id !== current.id)
      .sort((a, b) =>
        ((a.word.charCodeAt(0) + questionIdx * 7) % 19) -
        ((b.word.charCodeAt(0) + questionIdx * 7) % 19)
      )
      .slice(0, 3);

    const list = [current, ...distractors];
    list.sort((a, b) => a.word.localeCompare(b.word));
    return list;
  }, [current, vocabulary, questionIdx]);

  // Match board pairs (up to 5)
  const matchItems = useMemo(() => pool.slice(0, 5), [pool]);
  const shuffledDefinitions = useMemo(() => {
    return [...matchItems].sort((a, b) => a.khmerMeaning.localeCompare(b.khmerMeaning));
  }, [matchItems]);

  const resetQuestionState = () => {
    setTypedAnswer('');
    setSelectedChoice(null);
    setFeedback(null);
  };

  const handleSwitchMode = (next: QuizMode) => {
    setMode(next);
    setQuestionIdx(0);
    setScore({ correct: 0, total: 0 });
    setMatchedIds(new Set());
    setSelectedMatchWordId(null);
    resetQuestionState();
  };

  const handleLoadAIBlanks = async () => {
    if (pool.length === 0) return;
    setLoadingAI(true);
    try {
      const subset = pool.slice(0, 10).map((w) => ({
        word: w.word,
        partOfSpeech: w.partOfSpeech,
        definition: w.simpleEnglishDefinition,
      }));
      const resp = await fetch('/api/ai/quiz-questions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ words: subset }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || 'Could not generate AI sentences.');
      const nextMap: Record<string, AIBlankQuestion> = {};
      for (const q of (data.questions || []) as AIBlankQuestion[]) {
        nextMap[q.word.toLowerCase()] = q;
      }
      setAiBlanks(nextMap);
      showToast(
        data.cached
          ? 'Loaded cached AI context sentences.'
          : 'Generated fresh Gemini AI fill-in-the-blank sentences.',
        'success'
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'AI quiz generation failed.', 'error');
    } finally {
      setLoadingAI(false);
    }
  };

  const evaluateAnswer = async (submitted: string, expected: string, explanation: string) => {
    if (!current) return;
    const isCorrect = submitted.trim().toLowerCase() === expected.trim().toLowerCase();
    setScore((s) => ({ correct: s.correct + (isCorrect ? 1 : 0), total: s.total + 1 }));
    setFeedback({ correct: isCorrect, expected, explanation });

    await logStudyActivity({
      type: 'quiz',
      durationSeconds: 15,
      itemsPracticed: 1,
      correctCount: isCorrect ? 1 : 0,
      incorrectCount: isCorrect ? 0 : 1,
      details: `${mode} quiz: "${current.word}"`,
    });

    if (!isCorrect) {
      await recordMistake({
        source: 'quiz',
        vocabId: current.id,
        relatedWord: current.word,
        originalMistake: submitted.trim() || '(blank)',
        correctAnswer: expected,
        explanation,
      });
    }
  };

  const handleChoiceClick = async (choiceWord: string) => {
    if (!current || feedback) return;
    setSelectedChoice(choiceWord);
    const expected =
      mode === 'synonym-quiz'
        ? current.synonyms[0]
        : mode === 'antonym-quiz'
          ? current.antonyms[0]
          : current.word;
    const explanation = `${current.word} (${current.partOfSpeech}): ${current.simpleEnglishDefinition} · ${current.khmerMeaning}`;
    await evaluateAnswer(choiceWord, expected, explanation);
  };

  const handleTypedSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!current || feedback || !typedAnswer.trim()) return;
    const aiInfo = aiBlanks[current.word.toLowerCase()];
    const explanation = aiInfo
      ? `${aiInfo.explanation} (${current.khmerMeaning})`
      : `${current.word}: ${current.simpleEnglishDefinition} (${current.khmerMeaning})`;
    await evaluateAnswer(typedAnswer, current.word, explanation);
  };

  const handleMatchDefinitionClick = async (defItem: VocabularyItem) => {
    if (!selectedMatchWordId) return;
    if (selectedMatchWordId === defItem.id) {
      setMatchedIds((prev) => new Set(prev).add(defItem.id));
      setSelectedMatchWordId(null);
      setMatchErrorId(null);
      setScore((s) => ({ correct: s.correct + 1, total: s.total + 1 }));
      await logStudyActivity({
        type: 'quiz',
        durationSeconds: 10,
        itemsPracticed: 1,
        correctCount: 1,
        incorrectCount: 0,
        details: `Matched "${defItem.word}" with its meaning`,
      });
    } else {
      const attemptedWord = matchItems.find((w) => w.id === selectedMatchWordId);
      setMatchErrorId(defItem.id);
      setScore((s) => ({ ...s, total: s.total + 1 }));
      if (attemptedWord) {
        await recordMistake({
          source: 'quiz',
          vocabId: attemptedWord.id,
          relatedWord: attemptedWord.word,
          originalMistake: defItem.khmerMeaning,
          correctAnswer: attemptedWord.khmerMeaning,
          explanation: `Confused meaning of "${attemptedWord.word}" with "${defItem.word}".`,
        });
      }
      setTimeout(() => setMatchErrorId(null), 700);
    }
  };

  // Synonym / Antonym multiple choice options
  const lexicalOptions = useMemo(() => {
    if (!current || (mode !== 'synonym-quiz' && mode !== 'antonym-quiz')) return [];
    const target = mode === 'synonym-quiz' ? current.synonyms[0] : current.antonyms[0];
    if (!target) return [];
    const others = vocabulary
      .filter((v) => v.id !== current.id)
      .flatMap((v) => (mode === 'synonym-quiz' ? v.synonyms : v.antonyms))
      .filter((w) => w.toLowerCase() !== target.toLowerCase());
    const uniqueOthers = Array.from(new Set(others)).slice(0, 3);
    return [target, ...uniqueOthers].sort((a, b) => a.localeCompare(b));
  }, [current, mode, vocabulary]);

  const isTypingQuizMode =
    mode === 'english-to-word' ||
    mode === 'khmer-to-word' ||
    mode === 'listening-dictation' ||
    mode === 'fill-blank' ||
    mode === 'sentence-completion';

  return (
    <div className="space-y-6 max-w-5xl mx-auto">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            Vocabulary Practice Center
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            10 interactive quiz modes generated from your saved vocabulary, plus direct links to
            writing and typing drills.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setPage('writing')}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
          >
            <PenLine className="w-3.5 h-3.5" />
            Sentence Writing
          </button>
          <button
            type="button"
            onClick={() => setPage('typing')}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
          >
            <Keyboard className="w-3.5 h-3.5" />
            Repeated Typing
          </button>
        </div>
      </div>

      {/* Mode Selector Bar */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap gap-1.5">
            {QUIZ_MODES.map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => handleSwitchMode(m.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
                  mode === m.id
                    ? 'bg-sky-600 text-white'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>
        </div>

        <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <label htmlFor="quiz-lesson-select" className="text-xs text-slate-500">
              Lesson:
            </label>
            <select
              id="quiz-lesson-select"
              value={lessonFilter}
              onChange={(e) => {
                setPracticeLessonId(null);
                setLessonFilter(e.target.value);
                setQuestionIdx(0);
                resetQuestionState();
              }}
              className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-1.5 text-xs font-medium"
            >
              <option value="all">All Vocabulary ({vocabulary.length})</option>
              {lessons.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.name}
                </option>
              ))}
            </select>

            {(mode === 'fill-blank' || mode === 'sentence-completion') && (
              <button
                type="button"
                onClick={handleLoadAIBlanks}
                disabled={loadingAI || pool.length === 0}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-sky-200 dark:border-sky-800 text-sky-700 dark:text-sky-300 text-xs font-medium hover:bg-sky-50 dark:hover:bg-sky-950/40 whitespace-nowrap"
              >
                {loadingAI ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Sparkles className="w-3.5 h-3.5" />
                )}
                Generate AI Context Sentences
              </button>
            )}
          </div>

          <div className="text-xs font-mono-num text-slate-600 dark:text-slate-400">
            Session Score: {score.correct} / {score.total}
          </div>
        </div>
      </div>

      {/* Empty pool notice */}
      {pool.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-300 dark:border-slate-700 p-10 text-center text-sm text-slate-500">
          Not enough eligible words for this mode in the selected lesson. Try switching to All
          Vocabulary or another practice mode.
        </div>
      ) : mode === 'match-meanings' ? (
        /* Interactive Match Words with Meanings Board */
        <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-5">
          <div className="flex items-center justify-between">
            <p className="text-sm text-slate-600 dark:text-slate-400">
              Select an English word on the left, then click its matching Khmer & English meaning on
              the right.
            </p>
            <button
              type="button"
              onClick={() => {
                setMatchedIds(new Set());
                setSelectedMatchWordId(null);
              }}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-sky-600 hover:underline"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Reset Board
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-2.5">
              {matchItems.map((item) => {
                const isMatched = matchedIds.has(item.id);
                const isSelected = selectedMatchWordId === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    disabled={isMatched}
                    onClick={() => setSelectedMatchWordId(item.id)}
                    className={`w-full p-4 rounded-xl border text-left transition-colors ${
                      isMatched
                        ? 'border-emerald-200 dark:border-emerald-900 bg-emerald-50/60 dark:bg-emerald-950/30 text-emerald-700 dark:text-emerald-400'
                        : isSelected
                          ? 'border-sky-600 bg-sky-50 dark:bg-sky-950/40 text-sky-900 dark:text-sky-100'
                          : 'border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800'
                    }`}
                  >
                    <span className="font-semibold text-base">{item.word}</span>
                    <span className="ml-2 text-xs text-slate-500">({item.partOfSpeech})</span>
                  </button>
                );
              })}
            </div>

            <div className="space-y-2.5">
              {shuffledDefinitions.map((item) => {
                const isMatched = matchedIds.has(item.id);
                const isError = matchErrorId === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    disabled={isMatched}
                    onClick={() => handleMatchDefinitionClick(item)}
                    className={`w-full p-4 rounded-xl border text-left transition-colors ${
                      isMatched
                        ? 'border-emerald-200 dark:border-emerald-900 bg-emerald-50/60 dark:bg-emerald-950/30 text-emerald-700 dark:text-emerald-400'
                        : isError
                          ? 'border-red-500 bg-red-50 dark:bg-red-950/40'
                          : 'border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800'
                    }`}
                  >
                    <p className="text-sm font-khmer font-medium text-sky-800 dark:text-sky-300">
                      {item.khmerMeaning}
                    </p>
                    <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5 line-clamp-1">
                      {item.simpleEnglishDefinition}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>

          {matchedIds.size === matchItems.length && matchItems.length > 0 && (
            <div className="rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 p-4 text-sm text-emerald-800 dark:text-emerald-300 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4" />
              All {matchItems.length} word pairs matched!
            </div>
          )}
        </section>
      ) : (
        current && (
          /* Standard Single-Question Arena */
          <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 sm:p-8 space-y-6">
            <div className="flex items-center justify-between text-xs text-slate-500 font-mono-num">
              <span>
                Question {(questionIdx % pool.length) + 1} of {pool.length}
              </span>
              <span>CEFR {current.difficultyLevel}</span>
            </div>

            {/* Prompt Area */}
            <div className="space-y-4 text-center max-w-2xl mx-auto">
              {mode === 'picture-to-word' && (
                <>
                  <p className="text-xs text-slate-500">Choose the English word for this image</p>
                  <div className="max-w-sm mx-auto rounded-xl overflow-hidden border border-slate-200 dark:border-slate-700">
                    <VocabImage
                      src={current.imageUrl}
                      alt="Vocabulary picture quiz"
                      word="?"
                      className="h-52 w-full"
                    />
                  </div>
                </>
              )}

              {mode === 'multiple-choice' && (
                <>
                  <p className="text-xs text-slate-500">
                    Select the word matching this definition and Khmer meaning
                  </p>
                  <p className="text-lg font-medium text-slate-900 dark:text-slate-100 leading-relaxed">
                    {current.simpleEnglishDefinition}
                  </p>
                  <p className="text-base font-khmer text-sky-700 dark:text-sky-300">
                    {current.khmerMeaning}
                  </p>
                </>
              )}

              {mode === 'english-to-word' && (
                <>
                  <p className="text-xs text-slate-500">Type the English word for this definition</p>
                  <p className="text-lg font-medium text-slate-900 dark:text-slate-100">
                    {current.simpleEnglishDefinition}
                  </p>
                  <p className="text-xs text-slate-500">Part of speech: {current.partOfSpeech}</p>
                </>
              )}

              {mode === 'khmer-to-word' && (
                <>
                  <p className="text-xs text-slate-500">Type the English word for this Khmer meaning</p>
                  <p className="text-2xl font-khmer font-semibold text-sky-800 dark:text-sky-300">
                    {current.khmerMeaning}
                  </p>
                  <p className="text-xs text-slate-500">Part of speech: {current.partOfSpeech}</p>
                </>
              )}

              {mode === 'listening-dictation' && (
                <div className="space-y-3">
                  <p className="text-xs text-slate-500">Listen and type the vocabulary word</p>
                  <button
                    type="button"
                    onClick={() => speakText(current.word, { accent: settings.defaultAccent })}
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-sm font-medium"
                  >
                    <Volume2 className="w-4 h-4" />
                    Play Pronunciation
                  </button>
                </div>
              )}

              {(mode === 'fill-blank' || mode === 'sentence-completion') && (
                <>
                  <p className="text-xs text-slate-500">
                    {mode === 'fill-blank'
                      ? 'Type the missing vocabulary word'
                      : 'Complete the sentence with the correct target word'}
                  </p>
                  <p className="text-lg font-medium text-slate-900 dark:text-slate-100 leading-relaxed">
                    {aiBlanks[current.word.toLowerCase()]?.sentenceWithBlank ||
                      makeBlankSentence(current)}
                  </p>
                  <p className="text-sm font-khmer text-sky-700 dark:text-sky-300">
                    Hint: {aiBlanks[current.word.toLowerCase()]?.hintKhmer || current.khmerMeaning}
                  </p>
                </>
              )}

              {mode === 'synonym-quiz' && (
                <>
                  <p className="text-xs text-slate-500">Choose the closest synonym for:</p>
                  <p className="text-3xl font-bold text-slate-900 dark:text-slate-100">
                    {current.word}
                  </p>
                  <p className="text-sm font-khmer text-slate-500">{current.khmerMeaning}</p>
                </>
              )}

              {mode === 'antonym-quiz' && (
                <>
                  <p className="text-xs text-slate-500">Choose the opposite (antonym) of:</p>
                  <p className="text-3xl font-bold text-slate-900 dark:text-slate-100">
                    {current.word}
                  </p>
                  <p className="text-sm font-khmer text-slate-500">{current.khmerMeaning}</p>
                </>
              )}
            </div>

            {/* Answer Controls */}
            {isTypingQuizMode ? (
              <form onSubmit={handleTypedSubmit} className="max-w-md mx-auto flex gap-2">
                <input
                  type="text"
                  value={typedAnswer}
                  onChange={(e) => setTypedAnswer(e.target.value)}
                  disabled={Boolean(feedback)}
                  placeholder="Type your answer and press Enter..."
                  aria-label="Quiz answer input"
                  className="flex-1 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-4 py-2.5 text-sm"
                />
                <button
                  type="submit"
                  disabled={Boolean(feedback)}
                  className="px-4 py-2.5 rounded-xl bg-sky-600 hover:bg-sky-700 disabled:opacity-50 text-white text-sm font-medium whitespace-nowrap"
                >
                  Check
                </button>
              </form>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-w-xl mx-auto">
                {(mode === 'synonym-quiz' || mode === 'antonym-quiz'
                  ? lexicalOptions
                  : choices.map((c) => c.word)
                ).map((opt) => {
                  const isPicked = selectedChoice === opt;
                  return (
                    <button
                      key={opt}
                      type="button"
                      disabled={Boolean(feedback)}
                      onClick={() => handleChoiceClick(opt)}
                      className={`p-3.5 rounded-xl border text-sm font-medium transition-colors ${
                        isPicked
                          ? feedback?.correct
                            ? 'border-emerald-500 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300'
                            : 'border-red-500 bg-red-50 dark:bg-red-950/40 text-red-800 dark:text-red-300'
                          : 'border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-900 dark:text-slate-100'
                      }`}
                    >
                      {opt}
                    </button>
                  );
                })}
              </div>
            )}

            {/* Immediate Feedback */}
            {feedback && (
              <div
                className={`max-w-xl mx-auto rounded-xl p-4 text-sm space-y-2 border ${
                  feedback.correct
                    ? 'border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/30 text-emerald-800 dark:text-emerald-300'
                    : 'border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/30 text-red-800 dark:text-red-300'
                }`}
              >
                <div className="flex items-center gap-2 font-semibold">
                  {feedback.correct ? (
                    <CheckCircle2 className="w-4 h-4" />
                  ) : (
                    <XCircle className="w-4 h-4" />
                  )}
                  <span>
                    {feedback.correct
                      ? 'Correct!'
                      : `Incorrect — correct answer: "${feedback.expected}"`}
                  </span>
                </div>
                <p className="text-xs leading-relaxed font-khmer">{feedback.explanation}</p>
                <div className="pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      setQuestionIdx((i) => i + 1);
                      resetQuestionState();
                    }}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-slate-900 dark:bg-sky-600 text-white text-xs font-medium"
                  >
                    <ClipboardCheck className="w-3.5 h-3.5" />
                    Next Question
                  </button>
                </div>
              </div>
            )}
          </section>
        )
      )}
    </div>
  );
}
