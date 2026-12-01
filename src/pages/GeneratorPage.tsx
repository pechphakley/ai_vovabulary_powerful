import { useEffect, useState } from 'react';
import {
  AlertCircle,
  Check,
  Edit3,
  Eye,
  Image as ImageIcon,
  Loader2,
  RefreshCw,
  Save,
  Sparkles,
  X,
} from 'lucide-react';
import { useAppData } from '../context/AppDataContext';
import type { CEFRLevel, GeneratedVocabDraft } from '../types/vocab';
import { VocabImage } from '../components/VocabImage';
import { PronunciationButton } from '../components/PronunciationButton';
import { ImagePickerModal } from '../components/ImagePickerModal';
import { findDuplicateVocabulary, mergeVocabularyEntry } from '../utils/vocabUtils';

const EXAMPLE_BULK_WORDS = `Renovate
Infrastructure
Thriving
Consultation
Congestion`;

export function GeneratorPage() {
  const {
    vocabulary,
    lessons,
    addVocabulary,
    updateVocabulary,
    showToast,
    settings,
    setPage,
  } = useAppData();

  const [mode, setMode] = useState<'single' | 'bulk'>('single');
  const [singleWord, setSingleWord] = useState('');
  const [bulkText, setBulkText] = useState('');
  const [includeMultipleMeanings, setIncludeMultipleMeanings] = useState(true);
  const [selectedLessonId, setSelectedLessonId] = useState<string>(lessons[0]?.id || '');

  useEffect(() => {
    if (lessons.length > 0 && !lessons.some((l) => l.id === selectedLessonId)) {
      setSelectedLessonId(lessons[0].id);
    }
  }, [lessons, selectedLessonId]);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [errorCode, setErrorCode] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<GeneratedVocabDraft[]>([]);
  const [cachedNotice, setCachedNotice] = useState(false);
  const [fallbackNotice, setFallbackNotice] = useState(false);

  const [editingIndex, setEditingIndex] = useState<number | null>(null);
  const [previewIndex, setPreviewIndex] = useState<number | null>(null);
  const [imagePickerIndex, setImagePickerIndex] = useState<number | null>(null);
  const [savedIndices, setSavedIndices] = useState<Set<number>>(new Set());

  const parseInputWords = (): string[] => {
    if (mode === 'single') {
      return singleWord.trim() ? [singleWord.trim()] : [];
    }
    return bulkText
      .split(/[\n,;]+/)
      .map((w) => w.trim())
      .filter(Boolean)
      .slice(0, 15);
  };

  const runGeneration = async (bypassCache = false, overrideWords?: string[]) => {
    const words = overrideWords ?? parseInputWords();
    if (words.length === 0) {
      setError('Please enter at least one English word to generate.');
      return;
    }

    setLoading(true);
    setError(null);
    setErrorCode(null);
    setCachedNotice(false);
    setFallbackNotice(false);
    setEditingIndex(null);
    setPreviewIndex(null);

    try {
      const resp = await fetch('/api/ai/vocabulary', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          words,
          includeMultipleMeanings: mode === 'single' && includeMultipleMeanings,
          bypassCache,
        }),
      });
      const data = await resp.json();
      if (!resp.ok) {
        setErrorCode(data.code || null);
        throw new Error(data.error || 'Gemini AI vocabulary generation failed.');
      }
      setDrafts(data.entries || []);
      setSavedIndices(new Set());
      setCachedNotice(Boolean(data.cached));
      setFallbackNotice(Boolean(data.fallbackUsed));
      showToast(
        `Generated ${(data.entries || []).length} structured vocabulary ${
          (data.entries || []).length === 1 ? 'entry' : 'entries'
        }.`,
        'success'
      );
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Could not reach the Gemini AI vocabulary service.';
      setError(msg);
    } finally {
      setLoading(false);
    }
  };

  const handleRegenerateSingle = async (idx: number) => {
    const target = drafts[idx];
    if (!target) return;
    setLoading(true);
    setError(null);
    try {
      const resp = await fetch('/api/ai/vocabulary', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          words: [target.word],
          includeMultipleMeanings: false,
          bypassCache: true,
        }),
      });
      const data = await resp.json();
      if (!resp.ok || !data.entries?.[0]) {
        throw new Error(data.error || 'Regeneration failed.');
      }
      setDrafts((prev) => prev.map((d, i) => (i === idx ? data.entries[0] : d)));
      showToast(`Regenerated "${target.word}".`, 'success');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Regeneration failed.');
    } finally {
      setLoading(false);
    }
  };

  const updateDraft = (idx: number, patch: Partial<GeneratedVocabDraft>) => {
    setDrafts((prev) => prev.map((d, i) => (i === idx ? { ...d, ...patch } : d)));
  };

  const saveDraftItem = async (
    idx: number,
    options: { toLesson: boolean; strategy?: 'new' | 'merge' | 'separate' }
  ) => {
    const draft = drafts[idx];
    if (!draft) return;

    const lessonIds = options.toLesson && selectedLessonId ? [selectedLessonId] : [];
    const existing = findDuplicateVocabulary(
      vocabulary,
      draft.word,
      draft.partOfSpeech,
      draft.senseLabel
    );

    if (existing && options.strategy === 'merge') {
      const merged = mergeVocabularyEntry(existing, draft, lessonIds);
      await updateVocabulary(existing.id, merged);
      setSavedIndices((prev) => new Set(prev).add(idx));
      showToast(`Merged "${draft.word}" into your existing vocabulary entry.`, 'success');
      return;
    }

    const senseLabel =
      existing && options.strategy === 'separate'
        ? draft.senseLabel || `${draft.partOfSpeech} — meaning ${Date.now().toString().slice(-2)}`
        : draft.senseLabel || '';

    await addVocabulary({
      word: draft.word,
      senseLabel,
      partOfSpeech: draft.partOfSpeech,
      ipa: draft.ipa,
      syllables: draft.syllables,
      stress: draft.stress,
      simpleEnglishDefinition: draft.simpleEnglishDefinition,
      khmerMeaning: draft.khmerMeaning,
      exampleSentences: draft.exampleSentences,
      synonyms: draft.synonyms,
      antonyms: draft.antonyms,
      wordFamily: draft.wordFamily,
      commonCollocations: draft.commonCollocations,
      imageUrl: draft.imageUrl,
      imageDescription: draft.imageDescription,
      difficultyLevel: draft.difficultyLevel,
      category: draft.category,
      commonMistakes: draft.commonMistakes,
      lessonIds,
      bookmarked: false,
      isDifficult: false,
    });
    setSavedIndices((prev) => new Set(prev).add(idx));
    showToast(
      `Saved "${draft.word}"${options.toLesson && selectedLessonId ? ' to lesson' : ' to library'}.`,
      'success'
    );
  };

  const handleSaveAllUnsaved = async (toLesson: boolean) => {
    let savedCount = 0;
    for (let i = 0; i < drafts.length; i += 1) {
      if (savedIndices.has(i)) continue;
      const existing = findDuplicateVocabulary(
        vocabulary,
        drafts[i].word,
        drafts[i].partOfSpeech,
        drafts[i].senseLabel
      );
      await saveDraftItem(i, {
        toLesson,
        strategy: existing ? 'merge' : 'new',
      });
      savedCount += 1;
    }
    if (savedCount > 0) {
      showToast(`Saved ${savedCount} vocabulary entries.`, 'success');
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
          AI Vocabulary Generator
        </h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
          Enter one English word or a bulk list. Gemini AI generates IPA, syllables, Khmer
          translations, 3+ natural examples, collocations, and common grammar mistakes.
        </p>
      </div>

      {/* Input Panel */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800">
            <button
              type="button"
              onClick={() => {
                setMode('single');
                setError(null);
              }}
              className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                mode === 'single'
                  ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              Single Word
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('bulk');
                setError(null);
              }}
              className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                mode === 'bulk'
                  ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              Bulk Vocabulary (up to 15)
            </button>
          </div>

          {lessons.length > 0 && (
            <div className="flex items-center gap-2 text-xs">
              <label htmlFor="gen-target-lesson" className="text-slate-500 dark:text-slate-400">
                Save to Lesson:
              </label>
              <select
                id="gen-target-lesson"
                value={selectedLessonId}
                onChange={(e) => setSelectedLessonId(e.target.value)}
                className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5 text-xs font-medium text-slate-800 dark:text-slate-200"
              >
                {lessons.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.name}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void runGeneration(false);
          }}
          className="space-y-4"
        >
          {mode === 'single' ? (
            <div className="space-y-3">
              <div>
                <label
                  htmlFor="single-word-input"
                  className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                >
                  English Word
                </label>
                <input
                  id="single-word-input"
                  type="text"
                  value={singleWord}
                  onChange={(e) => setSingleWord(e.target.value)}
                  placeholder="e.g., Sustainable, Renovate, Resilience"
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-4 py-2.5 text-base text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500"
                />
              </div>

              <label className="inline-flex items-center gap-2 text-xs text-slate-600 dark:text-slate-400 cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeMultipleMeanings}
                  onChange={(e) => setIncludeMultipleMeanings(e.target.checked)}
                />
                <span>Detect and return separate meanings / parts of speech if applicable</span>
              </label>
            </div>
          ) : (
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label
                  htmlFor="bulk-words-input"
                  className="block text-sm font-medium text-slate-700 dark:text-slate-300"
                >
                  Word List (one per line or comma-separated, max 15)
                </label>
                <button
                  type="button"
                  onClick={() => setBulkText(EXAMPLE_BULK_WORDS)}
                  className="text-xs text-sky-600 dark:text-sky-400 hover:underline"
                >
                  Load sample words
                </button>
              </div>
              <textarea
                id="bulk-words-input"
                rows={5}
                value={bulkText}
                onChange={(e) => setBulkText(e.target.value)}
                placeholder={'Sustainable\nPedestrian\nRevitalize\nZoning\nAmenity'}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-4 py-2.5 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500"
              />
            </div>
          )}

          {error && (
            <div
              role="alert"
              className="rounded-lg border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/40 px-4 py-3 text-sm text-red-700 dark:text-red-300 space-y-2.5"
            >
              <div className="flex items-start gap-2.5">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
              {errorCode === 'QUOTA_EXHAUSTED' && (
                <div className="pl-6 space-y-2 text-xs text-red-700/90 dark:text-red-300/90">
                  <p>
                    You can increase your quota by selecting a billing-enabled Gemini API key in AI
                    Studio under <strong>Settings &gt; Secrets</strong>, or keep adding words
                    immediately without AI:
                  </p>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setPage('vocabulary')}
                      className="px-3 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-red-200 dark:border-red-800 text-red-800 dark:text-red-200 font-medium hover:bg-red-100/50 dark:hover:bg-red-900/30"
                    >
                      Add Manually or Import CSV
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="submit"
              disabled={loading}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-sky-600 hover:bg-sky-700 disabled:opacity-60 text-white text-sm font-medium whitespace-nowrap"
            >
              {loading ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Sparkles className="w-4 h-4" />
              )}
              {loading ? 'Generating with Gemini AI...' : 'Generate with AI'}
            </button>

            {drafts.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setDrafts([]);
                  setSavedIndices(new Set());
                  setError(null);
                }}
                className="px-4 py-2.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 text-sm font-medium whitespace-nowrap"
              >
                Cancel
              </button>
            )}
          </div>
        </form>
      </section>

      {/* Loading Skeleton */}
      {loading && (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4 animate-pulse">
          <div className="h-6 w-48 bg-slate-200 dark:bg-slate-800 rounded" />
          <div className="h-4 w-full bg-slate-200 dark:bg-slate-800 rounded" />
          <div className="h-4 w-3/4 bg-slate-200 dark:bg-slate-800 rounded" />
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-2">
            <div className="h-32 bg-slate-200 dark:bg-slate-800 rounded-xl" />
            <div className="h-32 md:col-span-2 bg-slate-200 dark:bg-slate-800 rounded-xl" />
          </div>
        </div>
      )}

      {/* Generated Drafts Review & Save */}
      {!loading && drafts.length > 0 && (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
                Generated Entries ({drafts.length})
              </h2>
              {cachedNotice && (
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Loaded from server cache to save AI quota. Click Regenerate on any word for a fresh response.
                </p>
              )}
              {!cachedNotice && fallbackNotice && (
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Generated with Gemini Flash Lite to preserve quota automatically.
                </p>
              )}
            </div>

            {drafts.length > 1 && (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleSaveAllUnsaved(false)}
                  className="px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
                >
                  Save All to Library
                </button>
                {selectedLessonId && (
                  <button
                    type="button"
                    onClick={() => handleSaveAllUnsaved(true)}
                    className="px-3.5 py-2 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-xs font-medium whitespace-nowrap"
                  >
                    Save All to Lesson
                  </button>
                )}
              </div>
            )}
          </div>

          {drafts.map((draft, idx) => {
            const isSaved = savedIndices.has(idx);
            const isEditing = editingIndex === idx;
            const duplicate = findDuplicateVocabulary(
              vocabulary,
              draft.word,
              draft.partOfSpeech,
              draft.senseLabel
            );

            return (
              <article
                key={`${draft.word}-${idx}`}
                className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden"
              >
                <div className="grid grid-cols-1 lg:grid-cols-12">
                  {/* Image column */}
                  <div className="lg:col-span-4 border-b lg:border-b-0 lg:border-r border-slate-200 dark:border-slate-800 flex flex-col">
                    <VocabImage
                      src={draft.imageUrl}
                      alt={draft.imageDescription || draft.word}
                      word={draft.word}
                      className="h-56 lg:h-64 w-full"
                    />
                    <div className="p-4 space-y-2 text-xs">
                      <p className="text-slate-600 dark:text-slate-400">
                        <span className="font-medium text-slate-800 dark:text-slate-200">
                          Visual prompt:
                        </span>{' '}
                        {draft.imageDescription}
                      </p>
                      {draft.imageAttribution && (
                        <p className="text-slate-500 dark:text-slate-400">
                          Source: {draft.imageAttribution}
                        </p>
                      )}
                      <button
                        type="button"
                        onClick={() => setImagePickerIndex(idx)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 font-medium"
                      >
                        <ImageIcon className="w-3.5 h-3.5" />
                        {draft.imageUrl ? 'Change Image' : 'Find / Upload Image'}
                      </button>
                    </div>
                  </div>

                  {/* Content column */}
                  <div className="lg:col-span-8 p-6 space-y-4">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          {draft.partOfSpeech} · CEFR {draft.difficultyLevel} · {draft.category}
                          {draft.senseLabel ? ` · ${draft.senseLabel}` : ''}
                        </p>
                        <h3 className="mt-0.5 text-2xl font-bold text-slate-900 dark:text-slate-100">
                          {draft.word}
                        </h3>
                        <p className="text-xs font-mono-num text-slate-500 dark:text-slate-400 mt-1">
                          US {draft.ipa.us} · UK {draft.ipa.uk} · Syllables:{' '}
                          {draft.syllables.join('·')} (stress #{draft.stress})
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        <PronunciationButton text={draft.word} accent={settings.defaultAccent} />
                        <button
                          type="button"
                          onClick={() => setPreviewIndex(previewIndex === idx ? null : idx)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          Preview
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingIndex(isEditing ? null : idx)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                          {isEditing ? 'Done' : 'Edit'}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleRegenerateSingle(idx)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
                        >
                          <RefreshCw className="w-3.5 h-3.5" />
                          Regenerate
                        </button>
                      </div>
                    </div>

                    {isEditing ? (
                      <div className="space-y-3 pt-2 border-t border-slate-100 dark:border-slate-800">
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                          <input
                            type="text"
                            value={draft.word}
                            onChange={(e) => updateDraft(idx, { word: e.target.value })}
                            aria-label="Edit word"
                            className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-1.5 text-sm"
                          />
                          <input
                            type="text"
                            value={draft.partOfSpeech}
                            onChange={(e) => updateDraft(idx, { partOfSpeech: e.target.value })}
                            aria-label="Edit part of speech"
                            className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-1.5 text-sm"
                          />
                          <select
                            value={draft.difficultyLevel}
                            onChange={(e) =>
                              updateDraft(idx, { difficultyLevel: e.target.value as CEFRLevel })
                            }
                            aria-label="Edit difficulty"
                            className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-1.5 text-sm"
                          >
                            {(['A1', 'A2', 'B1', 'B2', 'C1', 'C2'] as CEFRLevel[]).map((l) => (
                              <option key={l} value={l}>
                                {l}
                              </option>
                            ))}
                          </select>
                        </div>
                        <textarea
                          rows={2}
                          value={draft.simpleEnglishDefinition}
                          onChange={(e) =>
                            updateDraft(idx, { simpleEnglishDefinition: e.target.value })
                          }
                          aria-label="Edit English definition"
                          className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-1.5 text-sm"
                        />
                        <textarea
                          rows={2}
                          value={draft.khmerMeaning}
                          onChange={(e) => updateDraft(idx, { khmerMeaning: e.target.value })}
                          aria-label="Edit Khmer meaning"
                          className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-1.5 text-sm font-khmer"
                        />
                        <textarea
                          rows={3}
                          value={draft.exampleSentences.join('\n')}
                          onChange={(e) =>
                            updateDraft(idx, {
                              exampleSentences: e.target.value.split('\n').filter(Boolean),
                            })
                          }
                          aria-label="Edit example sentences"
                          className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-1.5 text-sm"
                        />
                      </div>
                    ) : (
                      <div className="space-y-3 text-sm">
                        <p className="text-slate-800 dark:text-slate-200 leading-relaxed">
                          {draft.simpleEnglishDefinition}
                        </p>
                        <p className="text-base font-medium font-khmer text-sky-800 dark:text-sky-300">
                          {draft.khmerMeaning}
                        </p>

                        {/* Example sentences on separate lines */}
                        <div className="pt-2 border-t border-slate-100 dark:border-slate-800">
                          <p className="text-xs font-medium text-slate-500 dark:text-slate-400 mb-1.5">
                            Example Sentences
                          </p>
                          <div className="space-y-1.5">
                            {draft.exampleSentences.map((ex, i) => (
                              <p key={i} className="text-slate-700 dark:text-slate-300">
                                {ex}
                              </p>
                            ))}
                          </div>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-slate-100 dark:border-slate-800 text-xs">
                          <div>
                            <span className="font-medium text-slate-500 dark:text-slate-400">
                              Synonyms:{' '}
                            </span>
                            <span className="text-slate-800 dark:text-slate-200">
                              {draft.synonyms.length ? draft.synonyms.join(', ') : 'None'}
                            </span>
                          </div>
                          <div>
                            <span className="font-medium text-slate-500 dark:text-slate-400">
                              Antonyms:{' '}
                            </span>
                            <span className="text-slate-800 dark:text-slate-200">
                              {draft.antonyms.length ? draft.antonyms.join(', ') : 'None'}
                            </span>
                          </div>
                          <div>
                            <span className="font-medium text-slate-500 dark:text-slate-400">
                              Word Family:{' '}
                            </span>
                            <span className="text-slate-800 dark:text-slate-200">
                              {draft.wordFamily.join(', ') || '—'}
                            </span>
                          </div>
                          <div>
                            <span className="font-medium text-slate-500 dark:text-slate-400">
                              Collocations:{' '}
                            </span>
                            <span className="text-slate-800 dark:text-slate-200">
                              {draft.commonCollocations.join(', ') || '—'}
                            </span>
                          </div>
                        </div>

                        {draft.commonMistakes.length > 0 && (
                          <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-2">
                            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                              Common Grammar / Usage Mistake
                            </p>
                            {draft.commonMistakes.map((m, mi) => (
                              <div
                                key={mi}
                                className="rounded-lg bg-slate-50 dark:bg-slate-800/60 p-3 text-xs space-y-1"
                              >
                                <p className="text-red-700 dark:text-red-400">
                                  Incorrect: {m.incorrect}
                                </p>
                                <p className="text-emerald-700 dark:text-emerald-400">
                                  Correct: {m.correct}
                                </p>
                                <p className="font-khmer text-slate-700 dark:text-slate-300">
                                  {m.explanationKhmer}
                                </p>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    )}

                    {/* Duplicate notice & Save controls */}
                    <div className="pt-4 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
                      {isSaved ? (
                        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-400">
                          <Check className="w-4 h-4" />
                          Saved to your library
                        </span>
                      ) : duplicate ? (
                        <div className="flex flex-wrap items-center gap-2 text-xs">
                          <span className="text-amber-700 dark:text-amber-400 font-medium">
                            "{draft.word}" already exists in your library:
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              saveDraftItem(idx, {
                                toLesson: Boolean(selectedLessonId),
                                strategy: 'merge',
                              })
                            }
                            className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-medium"
                          >
                            Merge with Existing
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              saveDraftItem(idx, {
                                toLesson: Boolean(selectedLessonId),
                                strategy: 'separate',
                              })
                            }
                            className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 font-medium"
                          >
                            Save as Separate Meaning
                          </button>
                        </div>
                      ) : (
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() => saveDraftItem(idx, { toLesson: false })}
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
                          >
                            <Save className="w-3.5 h-3.5" />
                            Save Vocabulary
                          </button>
                          {selectedLessonId && (
                            <button
                              type="button"
                              onClick={() => saveDraftItem(idx, { toLesson: true })}
                              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-xs font-medium whitespace-nowrap"
                            >
                              <Save className="w-3.5 h-3.5" />
                              Save to Lesson
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Flashcard Preview Modal */}
      {previewIndex !== null && drafts[previewIndex] && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="draft-preview-title"
        >
          <div className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden shadow-2xl">
            <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200 dark:border-slate-800">
              <h2 id="draft-preview-title" className="text-sm font-semibold">
                Card Preview
              </h2>
              <button
                type="button"
                onClick={() => setPreviewIndex(null)}
                aria-label="Close preview"
                className="p-1 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <VocabImage
              src={drafts[previewIndex].imageUrl}
              alt={drafts[previewIndex].word}
              word={drafts[previewIndex].word}
              className="h-52 w-full"
            />
            <div className="p-6 text-center space-y-2">
              <p className="text-xs text-slate-500">
                {drafts[previewIndex].partOfSpeech} · {drafts[previewIndex].difficultyLevel}
              </p>
              <p className="text-2xl font-bold">{drafts[previewIndex].word}</p>
              <p className="text-xs font-mono-num text-slate-500">
                {drafts[previewIndex].ipa.us}
              </p>
              <p className="text-sm text-slate-700 dark:text-slate-300 pt-2">
                {drafts[previewIndex].simpleEnglishDefinition}
              </p>
              <p className="text-base font-khmer font-medium text-sky-700 dark:text-sky-300">
                {drafts[previewIndex].khmerMeaning}
              </p>
            </div>
          </div>
        </div>
      )}

      {imagePickerIndex !== null && drafts[imagePickerIndex] && (
        <ImagePickerModal
          initialQuery={drafts[imagePickerIndex].imageDescription || drafts[imagePickerIndex].word}
          currentUrl={drafts[imagePickerIndex].imageUrl}
          onSelect={(url, attribution) => {
            updateDraft(imagePickerIndex, { imageUrl: url, imageAttribution: attribution });
          }}
          onClose={() => setImagePickerIndex(null)}
        />
      )}
    </div>
  );
}
