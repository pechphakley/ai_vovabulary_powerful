import { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Loader2,
  PenLine,
  RefreshCw,
  Send,
  XCircle,
} from 'lucide-react';
import { useAppData } from '../context/AppDataContext';
import type { SentenceFeedback, WritingSubmission } from '../types/vocab';
import { PronunciationButton } from '../components/PronunciationButton';

export function WritingPage() {
  const {
    vocabulary,
    writingSubmissions,
    writingPresetVocabId,
    setWritingPresetVocabId,
    saveWritingSubmission,
    recordMistake,
    logStudyActivity,
    settings,
    showToast,
  } = useAppData();

  const [selectedVocabId, setSelectedVocabId] = useState<string>(
    writingPresetVocabId || vocabulary[0]?.id || ''
  );
  const [sentence, setSentence] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [activeSubmission, setActiveSubmission] = useState<WritingSubmission | null>(
    writingSubmissions[0] || null
  );
  const [rewriteText, setRewriteText] = useState('');
  const [rewriting, setRewriting] = useState(false);

  useEffect(() => {
    if (writingPresetVocabId) {
      setSelectedVocabId(writingPresetVocabId);
      setWritingPresetVocabId(null);
    }
  }, [writingPresetVocabId, setWritingPresetVocabId]);

  const targetVocab = useMemo(
    () => vocabulary.find((v) => v.id === selectedVocabId) || vocabulary[0] || null,
    [vocabulary, selectedVocabId]
  );

  const requestFeedback = async (userSentence: string): Promise<SentenceFeedback> => {
    if (!targetVocab) throw new Error('Select a target vocabulary word first.');
    const resp = await fetch('/api/ai/sentence-feedback', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        word: targetVocab.word,
        partOfSpeech: targetVocab.partOfSpeech,
        definition: targetVocab.simpleEnglishDefinition,
        sentence: userSentence.trim(),
      }),
    });
    const data = await resp.json();
    if (!resp.ok || !data.feedback) {
      throw new Error(data.error || 'Could not evaluate sentence right now.');
    }
    return data.feedback as SentenceFeedback;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!targetVocab || !sentence.trim()) {
      setError('Please write a sentence using the selected target word.');
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const fb = await requestFeedback(sentence);
      const nowIso = new Date().toISOString();
      const sub: WritingSubmission = {
        id: `write-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        vocabId: targetVocab.id,
        targetWord: targetVocab.word,
        originalSentence: sentence.trim(),
        feedback: fb,
        rewrites: [],
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      await saveWritingSubmission(sub);
      setActiveSubmission(sub);
      setRewriteText(fb.isCorrect ? '' : sentence.trim());

      await logStudyActivity({
        type: 'writing',
        durationSeconds: 45,
        itemsPracticed: 1,
        correctCount: fb.isCorrect ? 1 : 0,
        incorrectCount: fb.isCorrect ? 0 : 1,
        details: `Sentence writing with "${targetVocab.word}"`,
      });

      if (!fb.isCorrect) {
        await recordMistake({
          source: 'writing',
          vocabId: targetVocab.id,
          relatedWord: targetVocab.word,
          originalMistake: sentence.trim(),
          correctAnswer: fb.correctedSentence,
          explanation: fb.grammarExplanationKhmer || fb.grammarRule,
        });
      }
      showToast(
        fb.isCorrect ? 'Great sentence! Feedback saved.' : 'AI grammar feedback ready.',
        fb.isCorrect ? 'success' : 'info'
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sentence analysis failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleRewriteSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeSubmission || !rewriteText.trim()) return;
    setRewriting(true);
    setError(null);
    try {
      const resp = await fetch('/api/ai/sentence-feedback', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          word: activeSubmission.targetWord,
          partOfSpeech: targetVocab?.partOfSpeech || '',
          definition: targetVocab?.simpleEnglishDefinition || '',
          sentence: rewriteText.trim(),
        }),
      });
      const data = await resp.json();
      if (!resp.ok || !data.feedback) {
        throw new Error(data.error || 'Could not evaluate your rewrite.');
      }
      const fb = data.feedback as SentenceFeedback;
      const nowIso = new Date().toISOString();
      const updated: WritingSubmission = {
        ...activeSubmission,
        rewrites: [
          ...activeSubmission.rewrites,
          { sentence: rewriteText.trim(), feedback: fb, submittedAt: nowIso },
        ],
        updatedAt: nowIso,
      };
      await saveWritingSubmission(updated);
      setActiveSubmission(updated);
      await logStudyActivity({
        type: 'writing',
        durationSeconds: 30,
        itemsPracticed: 1,
        correctCount: fb.isCorrect ? 1 : 0,
        incorrectCount: fb.isCorrect ? 0 : 1,
        details: `Rewrote sentence for "${activeSubmission.targetWord}"`,
      });
      showToast(
        fb.isCorrect ? 'Your rewritten sentence is correct!' : 'Rewrite evaluated.',
        fb.isCorrect ? 'success' : 'info'
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Rewrite evaluation failed.');
    } finally {
      setRewriting(false);
    }
  };

  const latestFeedback =
    activeSubmission && activeSubmission.rewrites.length > 0
      ? activeSubmission.rewrites[activeSubmission.rewrites.length - 1].feedback
      : activeSubmission?.feedback || null;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
          AI Sentence Writing Tutor
        </h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
          Write your own English sentence using any vocabulary word. Gemini AI checks grammar,
          explains rules in Khmer, and helps you rewrite accurately.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left: Composer & Feedback */}
        <div className="lg:col-span-8 space-y-6">
          <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
            <div>
              <label
                htmlFor="writing-target-word"
                className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1"
              >
                Target Vocabulary Word
              </label>
              <select
                id="writing-target-word"
                value={selectedVocabId}
                onChange={(e) => setSelectedVocabId(e.target.value)}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3.5 py-2.5 text-sm font-medium"
              >
                {vocabulary.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.word} ({v.partOfSpeech}) — {v.khmerMeaning}
                  </option>
                ))}
              </select>
            </div>

            {targetVocab && (
              <div className="rounded-xl bg-slate-50 dark:bg-slate-800/60 p-4 text-sm space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-slate-900 dark:text-slate-100">
                    {targetVocab.word}{' '}
                    <span className="font-normal text-slate-500">({targetVocab.partOfSpeech})</span>
                  </span>
                  <PronunciationButton text={targetVocab.word} accent={settings.defaultAccent} />
                </div>
                <p className="text-slate-700 dark:text-slate-300">
                  {targetVocab.simpleEnglishDefinition}
                </p>
                <p className="font-khmer text-sky-800 dark:text-sky-300">
                  {targetVocab.khmerMeaning}
                </p>
                {targetVocab.commonCollocations.length > 0 && (
                  <p className="text-xs text-slate-500 pt-1">
                    Collocations: {targetVocab.commonCollocations.join(' · ')}
                  </p>
                )}
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-3">
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label
                    htmlFor="writing-sentence-input"
                    className="block text-sm font-medium text-slate-700 dark:text-slate-300"
                  >
                    Your Sentence
                  </label>
                  {targetVocab?.word.toLowerCase() === 'renovate' && (
                    <button
                      type="button"
                      onClick={() =>
                        setSentence('The government should renovates the old road.')
                      }
                      className="text-xs text-sky-600 dark:text-sky-400 hover:underline"
                    >
                      Try sample mistake
                    </button>
                  )}
                </div>
                <textarea
                  id="writing-sentence-input"
                  rows={3}
                  value={sentence}
                  onChange={(e) => setSentence(e.target.value)}
                  placeholder={
                    targetVocab
                      ? `Write a natural English sentence using "${targetVocab.word}"...`
                      : 'Write your sentence here...'
                  }
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-4 py-3 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500"
                />
              </div>

              {error && (
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded-lg border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/40 px-3.5 py-2.5 text-sm text-red-700 dark:text-red-300"
                >
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{error}</span>
                </div>
              )}

              <button
                type="submit"
                disabled={loading || !targetVocab}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-sky-600 hover:bg-sky-700 disabled:opacity-60 text-white text-sm font-medium"
              >
                {loading ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Send className="w-4 h-4" />
                )}
                {loading ? 'Analyzing with Gemini AI...' : 'Check Sentence with AI'}
              </button>
            </form>
          </section>

          {/* AI Evaluation Result */}
          {activeSubmission && latestFeedback && (
            <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  {latestFeedback.isCorrect ? (
                    <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
                  ) : (
                    <XCircle className="w-5 h-5 text-red-600 dark:text-red-400" />
                  )}
                  <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                    {latestFeedback.isCorrect
                      ? 'Grammatically Correct Sentence'
                      : 'Grammar & Usage Feedback'}
                  </h2>
                </div>
                <span className="text-xs text-slate-500 font-mono-num">
                  Target: {activeSubmission.targetWord} · Suggested CEFR{' '}
                  {latestFeedback.suggestedDifficulty}
                </span>
              </div>

              <div className="space-y-3 text-sm">
                <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 flex items-start justify-between gap-3">
                  <div>
                    <p className="text-xs font-medium text-slate-500">Your Sentence</p>
                    <p className="mt-0.5 text-slate-900 dark:text-slate-100">
                      {latestFeedback.originalSentence}
                    </p>
                  </div>
                  <PronunciationButton
                    text={latestFeedback.originalSentence}
                    accent={settings.defaultAccent}
                  />
                </div>

                {!latestFeedback.isCorrect && (
                  <div className="p-3.5 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900 flex items-start justify-between gap-3">
                    <div>
                      <p className="text-xs font-medium text-emerald-700 dark:text-emerald-400">
                        Corrected Sentence
                      </p>
                      <p className="mt-0.5 font-medium text-emerald-900 dark:text-emerald-200">
                        {latestFeedback.correctedSentence}
                      </p>
                    </div>
                    <PronunciationButton
                      text={latestFeedback.correctedSentence}
                      accent={settings.defaultAccent}
                    />
                  </div>
                )}

                {latestFeedback.highlightedErrors.length > 0 && (
                  <div className="space-y-2">
                    <p className="text-xs font-medium text-slate-500">Highlighted Errors</p>
                    {latestFeedback.highlightedErrors.map((errItem, idx) => (
                      <div
                        key={idx}
                        className="p-3 rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50/40 dark:bg-red-950/20 text-xs space-y-1"
                      >
                        <p>
                          <span className="line-through text-red-700 dark:text-red-400 font-medium">
                            {errItem.wrong}
                          </span>{' '}
                          →{' '}
                          <span className="text-emerald-700 dark:text-emerald-400 font-semibold">
                            {errItem.fix}
                          </span>
                        </p>
                        <p className="text-slate-600 dark:text-slate-400">{errItem.reason}</p>
                      </div>
                    ))}
                  </div>
                )}

                <div className="p-4 rounded-xl bg-sky-50/60 dark:bg-sky-950/30 border border-sky-200 dark:border-sky-900 space-y-1.5">
                  <p className="text-xs font-medium text-sky-800 dark:text-sky-300">
                    Grammar Explanation in Khmer (ការពន្យល់វេយ្យាករណ៍)
                  </p>
                  <p className="font-khmer text-slate-800 dark:text-slate-200 leading-relaxed">
                    {latestFeedback.grammarExplanationKhmer}
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 space-y-1">
                    <p className="font-medium text-slate-500">Natural Alternative</p>
                    <p className="text-sm text-slate-900 dark:text-slate-100">
                      {latestFeedback.naturalAlternative}
                    </p>
                  </div>
                  <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 space-y-1">
                    <p className="font-medium text-slate-500">Additional Example</p>
                    <p className="text-sm text-slate-900 dark:text-slate-100">
                      {latestFeedback.additionalExample}
                    </p>
                  </div>
                </div>

                <div className="space-y-1 text-xs text-slate-600 dark:text-slate-400">
                  <p>
                    <strong className="text-slate-800 dark:text-slate-200">Grammar Rule:</strong>{' '}
                    {latestFeedback.grammarRule}
                  </p>
                  <p>
                    <strong className="text-slate-800 dark:text-slate-200">
                      Vocabulary Usage:
                    </strong>{' '}
                    {latestFeedback.vocabularyUsageFeedback}
                  </p>
                  <p>
                    <strong className="text-slate-800 dark:text-slate-200">
                      Follow-up Practice:
                    </strong>{' '}
                    {latestFeedback.followUpTask}
                  </p>
                </div>
              </div>

              {/* Rewrite & Resubmit Form */}
              <form
                onSubmit={handleRewriteSubmit}
                className="pt-4 border-t border-slate-100 dark:border-slate-800 space-y-2.5"
              >
                <label
                  htmlFor="rewrite-sentence-input"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                >
                  Rewrite & Resubmit to Improve
                </label>
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    id="rewrite-sentence-input"
                    type="text"
                    value={rewriteText}
                    onChange={(e) => setRewriteText(e.target.value)}
                    placeholder="Type your improved version here..."
                    className="flex-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3.5 py-2 text-sm"
                  />
                  <button
                    type="submit"
                    disabled={rewriting || !rewriteText.trim()}
                    className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-slate-900 dark:bg-sky-600 hover:bg-slate-800 dark:hover:bg-sky-700 disabled:opacity-50 text-white text-xs font-medium whitespace-nowrap"
                  >
                    {rewriting ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <RefreshCw className="w-3.5 h-3.5" />
                    )}
                    Submit Rewrite
                  </button>
                </div>
              </form>
            </section>
          )}
        </div>

        {/* Right: Improvement History */}
        <aside className="lg:col-span-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4 h-fit">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Writing History ({writingSubmissions.length})
          </h2>

          {writingSubmissions.length === 0 ? (
            <div className="py-8 text-center text-xs text-slate-500 space-y-2">
              <PenLine className="w-6 h-6 mx-auto opacity-50" />
              <p>Your submitted sentences, corrections, and rewrites will be saved here.</p>
            </div>
          ) : (
            <ul className="space-y-2.5 max-h-[540px] overflow-y-auto">
              {writingSubmissions.map((sub) => {
                const latest =
                  sub.rewrites.length > 0
                    ? sub.rewrites[sub.rewrites.length - 1].feedback
                    : sub.feedback;
                const isSelected = activeSubmission?.id === sub.id;
                return (
                  <li key={sub.id}>
                    <button
                      type="button"
                      onClick={() => {
                        setActiveSubmission(sub);
                        setRewriteText(latest.originalSentence);
                      }}
                      className={`w-full text-left p-3 rounded-xl border transition-colors ${
                        isSelected
                          ? 'border-sky-500 bg-sky-50/60 dark:bg-sky-950/40'
                          : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/50'
                      }`}
                    >
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-semibold text-slate-900 dark:text-slate-100">
                          {sub.targetWord}
                        </span>
                        <span
                          className={
                            latest.isCorrect
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : 'text-amber-700 dark:text-amber-400'
                          }
                        >
                          {latest.isCorrect ? 'Correct' : 'Revised'} · {sub.rewrites.length} rewrites
                        </span>
                      </div>
                      <p className="mt-1 text-xs text-slate-600 dark:text-slate-400 line-clamp-2">
                        {sub.originalSentence}
                      </p>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </aside>
      </div>
    </div>
  );
}
