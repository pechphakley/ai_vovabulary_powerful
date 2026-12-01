import { useMemo, useState } from 'react';
import { CheckCircle2, Keyboard, RotateCcw, Trash2 } from 'lucide-react';
import { useAppData } from '../context/AppDataContext';
import type { MistakeSource } from '../types/vocab';

export function MistakesPage() {
  const {
    mistakes,
    toggleMistakeResolved,
    deleteMistake,
    setTypingPresetWordIds,
    setPage,
    showToast,
  } = useAppData();

  const [sourceFilter, setSourceFilter] = useState<'all' | MistakeSource>('all');
  const [showResolved, setShowResolved] = useState(false);

  const filtered = useMemo(() => {
    return mistakes.filter((m) => {
      if (!showResolved && m.resolved) return false;
      if (sourceFilter !== 'all' && m.source !== sourceFilter) return false;
      return true;
    });
  }, [mistakes, sourceFilter, showResolved]);

  const practiceableWordIds = useMemo(() => {
    const ids = new Set<string>();
    filtered.forEach((m) => {
      if (m.vocabId) ids.add(m.vocabId);
    });
    return Array.from(ids);
  }, [filtered]);

  const handlePracticeMistakes = () => {
    if (practiceableWordIds.length === 0) {
      showToast('No linked vocabulary words found in your current mistake filter.', 'info');
      return;
    }
    setTypingPresetWordIds(practiceableWordIds);
    setPage('typing');
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            Mistake Notebook
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Automatically tracks mistakes from Typing, Listening, Quizzes, and Sentence Writing so
            you can fix weak spots directly.
          </p>
        </div>

        <button
          type="button"
          onClick={handlePracticeMistakes}
          disabled={practiceableWordIds.length === 0}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-sky-600 hover:bg-sky-700 disabled:opacity-50 text-white text-sm font-medium whitespace-nowrap shrink-0"
        >
          <Keyboard className="w-4 h-4" />
          Practice My Mistakes ({practiceableWordIds.length})
        </button>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex flex-wrap gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800">
          {(['all', 'typing', 'listening', 'quiz', 'writing', 'grammar'] as const).map((src) => (
            <button
              key={src}
              type="button"
              onClick={() => setSourceFilter(src)}
              className={`px-3 py-1.5 rounded-md text-xs font-medium capitalize transition-colors ${
                sourceFilter === src
                  ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              {src}
            </button>
          ))}
        </div>

        <label className="inline-flex items-center gap-2 text-xs text-slate-600 dark:text-slate-400 cursor-pointer">
          <input
            type="checkbox"
            checked={showResolved}
            onChange={(e) => setShowResolved(e.target.checked)}
          />
          <span>Show resolved mistakes</span>
        </label>
      </div>

      {filtered.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-300 dark:border-slate-700 p-12 text-center space-y-2">
          <p className="text-base font-medium text-slate-800 dark:text-slate-200">
            No mistakes recorded here yet
          </p>
          <p className="text-sm text-slate-500 dark:text-slate-400 max-w-md mx-auto">
            Whenever you misspell a word in Typing Practice, miss a quiz item, or receive a grammar
            correction in Sentence Writing, it is saved here automatically.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map((m) => (
            <article
              key={m.id}
              className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 flex flex-col sm:flex-row sm:items-start justify-between gap-4"
            >
              <div className="space-y-2 text-sm flex-1 min-w-0">
                <p className="text-xs text-slate-500 dark:text-slate-400 font-mono-num">
                  <span className="capitalize font-sans font-medium text-slate-700 dark:text-slate-300">
                    {m.source}
                  </span>{' '}
                  · Word: {m.relatedWord} · Repeated {m.repeatCount}x ·{' '}
                  {new Date(m.lastMistakeAt).toLocaleDateString()}
                  {m.resolved ? ' · Resolved' : ''}
                </p>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="p-3 rounded-lg bg-red-50/60 dark:bg-red-950/20 border border-red-200 dark:border-red-900/60">
                    <span className="block text-[11px] font-medium text-red-700 dark:text-red-400">
                      Original Mistake
                    </span>
                    <span className="text-slate-900 dark:text-slate-100 break-words">
                      {m.originalMistake}
                    </span>
                  </div>
                  <div className="p-3 rounded-lg bg-emerald-50/60 dark:bg-emerald-950/20 border border-emerald-200 dark:border-emerald-900/60">
                    <span className="block text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
                      Correct Answer
                    </span>
                    <span className="text-slate-900 dark:text-slate-100 break-words">
                      {m.correctAnswer}
                    </span>
                  </div>
                </div>

                {m.explanation && (
                  <p className="text-xs text-slate-600 dark:text-slate-400 font-khmer leading-relaxed">
                    {m.explanation}
                  </p>
                )}
              </div>

              <div className="flex sm:flex-col items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => toggleMistakeResolved(m.id)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
                >
                  {m.resolved ? (
                    <>
                      <RotateCcw className="w-3.5 h-3.5" /> Reopen
                    </>
                  ) : (
                    <>
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" /> Mark Resolved
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => deleteMistake(m.id)}
                  aria-label={`Delete mistake for ${m.relatedWord}`}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
