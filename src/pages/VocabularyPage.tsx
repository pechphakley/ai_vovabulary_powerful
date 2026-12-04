import { PublishedLibrary } from '../admin/PublishedLibrary';
import { useMemo, useState } from 'react';
import {
  ArrowLeft,
  Bookmark,
  Download,
  Edit3,
  FolderInput,
  Image as ImageIcon,
  Keyboard,
  LayoutGrid,
  List,
  PenLine,
  Plus,
  Search,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { useAppData } from '../context/AppDataContext';
import type { CEFRLevel, VocabularyItem } from '../types/vocab';
import { VocabImage } from '../components/VocabImage';
import { PronunciationButton } from '../components/PronunciationButton';
import { ImagePickerModal } from '../components/ImagePickerModal';
import {
  exportVocabularyToCSV,
  findDuplicateVocabulary,
  parseVocabularyImport,
} from '../utils/vocabUtils';

const CEFR_OPTIONS: CEFRLevel[] = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'];

export function VocabularyPage() {
  const {
    vocabulary,
    lessons,
    selectedVocabId,
    setSelectedVocabId,
    practiceLessonId,
    setPracticeLessonId,
    setTypingPresetWordIds,
    setWritingPresetVocabId,
    setPage,
    addVocabulary,
    addManyVocabulary,
    updateVocabulary,
    deleteVocabulary,
    moveVocabularyToLesson,
    showToast,
    openConfirm,
    settings,
  } = useAppData();

  const [viewMode, setViewMode] = useState<'grid' | 'table'>('grid');
  const [searchQuery, setSearchQuery] = useState('');
  const [filterDifficulty, setFilterDifficulty] = useState<string>('all');
  const [filterPos, setFilterPos] = useState<string>('all');
  const [filterLesson, setFilterLesson] = useState<string>(practiceLessonId || 'all');
  const [onlyBookmarked, setOnlyBookmarked] = useState(false);

  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [moveTargetLesson, setMoveTargetLesson] = useState<string>(lessons[0]?.id || '');

  // Manual Add / Edit modal state
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<VocabularyItem | null>(null);
  const [imagePickerOpen, setImagePickerOpen] = useState(false);
  const [importModalOpen, setImportModalOpen] = useState(false);
  const [importFormat, setImportFormat] = useState<'csv' | 'json'>('csv');
  const [importText, setImportText] = useState('');
  const [importBusy, setImportBusy] = useState(false);
  const [importError, setImportError] = useState('');

  const handleImportFile = async (file?: File) => {
    if (!file) return;
    setImportError('');
    if (!/\.(csv|json)$/i.test(file.name) || file.size > 2 * 1024 * 1024) {
      setImportError('Choose a CSV or JSON file smaller than 2 MB.');
      return;
    }
    setImportBusy(true);
    try {
      setImportText((await file.text()).replace(/^\uFEFF/, ''));
      setImportFormat(/\.json$/i.test(file.name) ? 'json' : 'csv');
    } catch {
      setImportError('Could not read this file. Please try again.');
    } finally {
      setImportBusy(false);
    }
  };

  // Form fields
  const [fWord, setFWord] = useState('');
  const [fSense, setFSense] = useState('');
  const [fPos, setFPos] = useState('noun');
  const [fIpaUs, setFIpaUs] = useState('');
  const [fIpaUk, setFIpaUk] = useState('');
  const [fSyllables, setFSyllables] = useState('');
  const [fStress, setFStress] = useState(1);
  const [fDef, setFDef] = useState('');
  const [fKhmer, setFKhmer] = useState('');
  const [fExamples, setFExamples] = useState('');
  const [fSynonyms, setFSynonyms] = useState('');
  const [fAntonyms, setFAntonyms] = useState('');
  const [fWordFamily, setFWordFamily] = useState('');
  const [fCollocations, setFCollocations] = useState('');
  const [fDifficulty, setFDifficulty] = useState<CEFRLevel>('B1');
  const [fCategory, setFCategory] = useState('General');
  const [fImageUrl, setFImageUrl] = useState<string | null>(null);
  const [fImageDesc, setFImageDesc] = useState('');
  const [fLessonIds, setFLessonIds] = useState<string[]>([]);

  const activeLessonFilter = practiceLessonId || filterLesson;

  const uniquePosList = useMemo(
    () => Array.from(new Set(vocabulary.map((v) => v.partOfSpeech.toLowerCase()))).sort(),
    [vocabulary]
  );

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return vocabulary.filter((item) => {
      if (filterDifficulty !== 'all' && item.difficultyLevel !== filterDifficulty) return false;
      if (filterPos !== 'all' && item.partOfSpeech.toLowerCase() !== filterPos) return false;
      if (activeLessonFilter !== 'all' && !item.lessonIds.includes(activeLessonFilter)) return false;
      if (onlyBookmarked && !item.bookmarked) return false;
      if (q) {
        const hay = `${item.word} ${item.simpleEnglishDefinition} ${item.khmerMeaning} ${item.category}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [vocabulary, searchQuery, filterDifficulty, filterPos, activeLessonFilter, onlyBookmarked]);

  const detailItem = useMemo(
    () => vocabulary.find((v) => v.id === selectedVocabId) || null,
    [vocabulary, selectedVocabId]
  );

  const openEditor = (item?: VocabularyItem) => {
    if (item) {
      setEditingItem(item);
      setFWord(item.word);
      setFSense(item.senseLabel || '');
      setFPos(item.partOfSpeech);
      setFIpaUs(item.ipa.us);
      setFIpaUk(item.ipa.uk);
      setFSyllables(item.syllables.join('-'));
      setFStress(item.stress || 1);
      setFDef(item.simpleEnglishDefinition);
      setFKhmer(item.khmerMeaning);
      setFExamples(item.exampleSentences.join('\n'));
      setFSynonyms(item.synonyms.join(', '));
      setFAntonyms(item.antonyms.join(', '));
      setFWordFamily(item.wordFamily.join(', '));
      setFCollocations(item.commonCollocations.join(', '));
      setFDifficulty(item.difficultyLevel);
      setFCategory(item.category);
      setFImageUrl(item.imageUrl);
      setFImageDesc(item.imageDescription);
      setFLessonIds(item.lessonIds);
    } else {
      setEditingItem(null);
      setFWord('');
      setFSense('');
      setFPos('noun');
      setFIpaUs('');
      setFIpaUk('');
      setFSyllables('');
      setFStress(1);
      setFDef('');
      setFKhmer('');
      setFExamples('');
      setFSynonyms('');
      setFAntonyms('');
      setFWordFamily('');
      setFCollocations('');
      setFDifficulty('B1');
      setFCategory('General');
      setFImageUrl(null);
      setFImageDesc('');
      setFLessonIds(lessons[0] ? [lessons[0].id] : []);
    }
    setEditorOpen(true);
  };

  const handleSaveEditor = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!fWord.trim() || !fDef.trim()) {
      showToast('Word and Simple English Definition are required.', 'error');
      return;
    }

    const splitComma = (s: string) =>
      s
        .split(',')
        .map((x) => x.trim())
        .filter(Boolean);
    const examples = fExamples
      .split(/\r?\n/)
      .map((x) => x.trim())
      .filter(Boolean);
    const syllables = fSyllables
      .split(/[-·\s]+/)
      .map((x) => x.trim())
      .filter(Boolean);

    if (editingItem) {
      await updateVocabulary(editingItem.id, {
        word: fWord.trim(),
        senseLabel: fSense.trim(),
        partOfSpeech: fPos.trim() || 'noun',
        ipa: { us: fIpaUs.trim(), uk: fIpaUk.trim() },
        syllables: syllables.length ? syllables : [fWord.trim()],
        stress: Math.max(1, Number(fStress) || 1),
        simpleEnglishDefinition: fDef.trim(),
        khmerMeaning: fKhmer.trim(),
        exampleSentences: examples,
        synonyms: splitComma(fSynonyms),
        antonyms: splitComma(fAntonyms),
        wordFamily: splitComma(fWordFamily),
        commonCollocations: splitComma(fCollocations),
        difficultyLevel: fDifficulty,
        category: fCategory.trim() || 'General',
        imageUrl: fImageUrl,
        imageDescription: fImageDesc.trim() || fWord.trim(),
        lessonIds: fLessonIds,
      });
      showToast(`Saved changes to "${fWord.trim()}".`, 'success');
    } else {
      const dup = findDuplicateVocabulary(vocabulary, fWord.trim(), fPos.trim(), fSense.trim());
      if (dup) {
        showToast(
          `"${fWord.trim()}" (${fPos}) already exists. Add a distinct Meaning Label or edit the existing word.`,
          'error'
        );
        return;
      }
      await addVocabulary({
        word: fWord.trim(),
        senseLabel: fSense.trim(),
        partOfSpeech: fPos.trim() || 'noun',
        ipa: { us: fIpaUs.trim(), uk: fIpaUk.trim() },
        syllables: syllables.length ? syllables : [fWord.trim()],
        stress: Math.max(1, Number(fStress) || 1),
        simpleEnglishDefinition: fDef.trim(),
        khmerMeaning: fKhmer.trim(),
        exampleSentences: examples,
        synonyms: splitComma(fSynonyms),
        antonyms: splitComma(fAntonyms),
        wordFamily: splitComma(fWordFamily),
        commonCollocations: splitComma(fCollocations),
        difficultyLevel: fDifficulty,
        category: fCategory.trim() || 'General',
        imageUrl: fImageUrl,
        imageDescription: fImageDesc.trim() || fWord.trim(),
        commonMistakes: [],
        lessonIds: fLessonIds,
        bookmarked: false,
        isDifficult: false,
      });
      showToast(`Added "${fWord.trim()}" to your vocabulary library.`, 'success');
    }

    setEditorOpen(false);
  };

  const handleExport = (format: 'csv' | 'json') => {
    const data = filtered.length > 0 ? filtered : vocabulary;
    const content =
      format === 'csv'
        ? exportVocabularyToCSV(data)
        : JSON.stringify(data, null, 2);
    const blob = new Blob([content], {
      type: format === 'csv' ? 'text/csv;charset=utf-8' : 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `vocabmaster-export.${format}`;
    a.click();
    URL.revokeObjectURL(url);
    showToast(`Exported ${data.length} vocabulary items to ${format.toUpperCase()}.`, 'success');
  };

  const handleImportSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (importBusy) return;
    setImportError('');
    const { items, errors } = parseVocabularyImport(
      importText,
      importFormat,
      lessons[0]?.id
    );
    if (errors.length > 0 || items.length === 0) {
      setImportError(errors[0] || 'No words found in this file.');
      return;
    }
    if (items.length > 200) {
      setImportError('Import up to 200 words at a time. Split larger files into smaller batches.');
      return;
    }
    const fresh: VocabularyItem[] = [];
    for (const item of items) {
      if (!findDuplicateVocabulary([...vocabulary, ...fresh], item.word, item.partOfSpeech, item.senseLabel)) fresh.push(item);
    }
    setImportBusy(true);
    try {
    await addManyVocabulary(fresh);
    showToast(
      `Imported ${fresh.length} new words${
        items.length - fresh.length > 0
          ? ` (${items.length - fresh.length} duplicates skipped)`
          : ''
      }.`,
      'success'
    );
    setImportText('');
    setImportModalOpen(false);
    } catch {
      setImportError('Could not save the words. Your import is still here; check your connection and try again.');
    } finally {
      setImportBusy(false);
    }
  };

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  // --- Detail Page View ---
  if (detailItem) {
    const lessonNames = lessons
      .filter((l) => detailItem.lessonIds.includes(l.id))
      .map((l) => l.name);

    return (
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => setSelectedVocabId(null)}
            className="inline-flex items-center gap-2 text-sm font-medium text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100"
          >
            <ArrowLeft className="w-4 h-4" />
            Back to Vocabulary Library
          </button>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => updateVocabulary(detailItem.id, { bookmarked: !detailItem.bookmarked })}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-medium whitespace-nowrap ${
                detailItem.bookmarked
                  ? 'border-amber-400 bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300'
                  : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
              }`}
            >
              <Bookmark className="w-3.5 h-3.5" />
              {detailItem.bookmarked ? 'Bookmarked' : 'Bookmark'}
            </button>
            <button
              type="button"
              onClick={() => {
                setTypingPresetWordIds([detailItem.id]);
                setPage('typing');
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-xs font-medium whitespace-nowrap"
            >
              <Keyboard className="w-3.5 h-3.5" />
              Practice Typing
            </button>
            <button
              type="button"
              onClick={() => {
                setWritingPresetVocabId(detailItem.id);
                setPage('writing');
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-medium whitespace-nowrap"
            >
              <PenLine className="w-3.5 h-3.5" />
              Write Sentence
            </button>
            <button
              type="button"
              onClick={() => openEditor(detailItem)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-medium whitespace-nowrap"
            >
              <Edit3 className="w-3.5 h-3.5" />
              Edit
            </button>
          </div>
        </div>

        {/* Hero split card */}
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden grid grid-cols-1 lg:grid-cols-5">
          <div className="lg:col-span-2 bg-slate-100 dark:bg-slate-800">
            <VocabImage
              src={detailItem.imageUrl}
              alt={detailItem.imageDescription || detailItem.word}
              word={detailItem.word}
              className="h-64 lg:h-full w-full"
            />
          </div>

          <div className="lg:col-span-3 p-6 sm:p-8 space-y-5">
            <div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {detailItem.partOfSpeech} · CEFR {detailItem.difficultyLevel} · {detailItem.category}
                {lessonNames.length > 0 ? ` · ${lessonNames.join(', ')}` : ''}
              </p>
              <h1 className="mt-1 text-3xl sm:text-4xl font-bold text-slate-900 dark:text-slate-100">
                {detailItem.word}
                {detailItem.senseLabel && (
                  <span className="ml-2 text-base font-normal text-slate-500">
                    ({detailItem.senseLabel})
                  </span>
                )}
              </h1>

              {/* Syllables & Stress */}
              <div className="mt-3 flex flex-wrap items-center gap-3 text-sm">
                <span className="font-mono-num text-slate-600 dark:text-slate-300">
                  US {detailItem.ipa.us || '—'}
                </span>
                <span className="text-slate-300 dark:text-slate-700">|</span>
                <span className="font-mono-num text-slate-600 dark:text-slate-300">
                  UK {detailItem.ipa.uk || '—'}
                </span>
                {detailItem.syllables.length > 0 && (
                  <>
                    <span className="text-slate-300 dark:text-slate-700">|</span>
                    <span className="text-slate-600 dark:text-slate-300">
                      Syllables:{' '}
                      {detailItem.syllables.map((syl, idx) => (
                        <span key={idx}>
                          {idx > 0 && '·'}
                          <span
                            className={
                              idx + 1 === detailItem.stress
                                ? 'font-bold text-sky-700 dark:text-sky-400 underline underline-offset-4'
                                : ''
                            }
                          >
                            {syl}
                          </span>
                        </span>
                      ))}
                    </span>
                  </>
                )}
              </div>

              {/* Pronunciation Audio Buttons */}
              <div className="mt-4 flex flex-wrap items-center gap-2">
                <PronunciationButton text={detailItem.word} accent="en-US" label="US Normal" />
                <PronunciationButton text={detailItem.word} accent="en-GB" label="UK Normal" />
                <PronunciationButton
                  text={detailItem.word}
                  accent={settings.defaultAccent}
                  rate={0.72}
                  label="Slow"
                />
                <PronunciationButton
                  text={detailItem.word}
                  accent={settings.defaultAccent}
                  repeat={3}
                  label="Repeat 3x"
                />
              </div>
            </div>

            <div className="pt-4 border-t border-slate-100 dark:border-slate-800 space-y-3">
              <div>
                <h2 className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  Simple English Definition
                </h2>
                <p className="mt-1 text-base text-slate-900 dark:text-slate-100 leading-relaxed">
                  {detailItem.simpleEnglishDefinition}
                </p>
              </div>
              <div>
                <h2 className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  Khmer Meaning (អត្ថន័យជាភាសាខ្មែរ)
                </h2>
                <p className="mt-1 text-lg font-medium font-khmer text-sky-800 dark:text-sky-300">
                  {detailItem.khmerMeaning || '—'}
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* Example sentences & Lexical relations */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Example Sentences
            </h2>
            <ul className="space-y-3">
              {detailItem.exampleSentences.map((sentence, idx) => (
                <li
                  key={idx}
                  className="flex items-start justify-between gap-3 pb-3 border-b border-slate-100 dark:border-slate-800 last:border-0 last:pb-0"
                >
                  <p className="text-sm text-slate-800 dark:text-slate-200 leading-relaxed">
                    {sentence}
                  </p>
                  <PronunciationButton
                    text={sentence}
                    accent={settings.defaultAccent}
                    size="sm"
                  />
                </li>
              ))}
            </ul>
          </section>

          <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Word Connections
            </h2>
            <dl className="space-y-3 text-sm">
              <div>
                <dt className="text-xs font-medium text-slate-500 dark:text-slate-400">Synonyms</dt>
                <dd className="mt-0.5 text-slate-800 dark:text-slate-200">
                  {detailItem.synonyms.length > 0 ? detailItem.synonyms.join(' · ') : 'None listed'}
                </dd>
              </div>
              <div>
                <dt className="text-xs font-medium text-slate-500 dark:text-slate-400">Antonyms</dt>
                <dd className="mt-0.5 text-slate-800 dark:text-slate-200">
                  {detailItem.antonyms.length > 0
                    ? detailItem.antonyms.join(' · ')
                    : 'No direct antonym'}
                </dd>
              </div>
              <div>
                <dt className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  Word Family
                </dt>
                <dd className="mt-0.5 text-slate-800 dark:text-slate-200">
                  {detailItem.wordFamily.length > 0 ? detailItem.wordFamily.join(' · ') : '—'}
                </dd>
              </div>
              <div>
                <dt className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  Common Collocations
                </dt>
                <dd className="mt-0.5 text-slate-800 dark:text-slate-200">
                  {detailItem.commonCollocations.length > 0
                    ? detailItem.commonCollocations.join(' · ')
                    : '—'}
                </dd>
              </div>
            </dl>
          </section>
        </div>

        {/* Common Grammar & Usage Mistakes */}
        {detailItem.commonMistakes.length > 0 && (
          <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Common Grammar & Usage Mistakes
            </h2>
            <div className="space-y-4">
              {detailItem.commonMistakes.map((m, i) => (
                <div
                  key={i}
                  className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/60 space-y-1.5 text-sm"
                >
                  <p className="text-red-700 dark:text-red-400">
                    <span className="font-semibold">Incorrect:</span> {m.incorrect}
                  </p>
                  <p className="text-emerald-700 dark:text-emerald-400">
                    <span className="font-semibold">Correct:</span> {m.correct}
                  </p>
                  <p className="text-slate-700 dark:text-slate-300 font-khmer pt-1">
                    {m.explanationKhmer}
                  </p>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* Editor Modal when launched from detail view */}
        {editorOpen && renderEditorModal()}
        {imagePickerOpen && (
          <ImagePickerModal
            initialQuery={fImageDesc || fWord || 'education'}
            currentUrl={fImageUrl}
            onSelect={(url) => setFImageUrl(url)}
            onClose={() => setImagePickerOpen(false)}
          />
        )}
      </div>
    );
  }

  function renderEditorModal() {
    return (
      <div
        className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4"
        role="dialog"
        aria-modal="true"
        aria-labelledby="vocab-editor-title"
      >
        <div className="w-full max-w-2xl rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xl flex flex-col max-h-[90vh]">
          <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 dark:border-slate-800">
            <h2 id="vocab-editor-title" className="text-lg font-semibold text-slate-900 dark:text-slate-100">
              {editingItem ? `Edit "${editingItem.word}"` : 'Add Vocabulary Manually'}
            </h2>
            <button
              type="button"
              onClick={() => setEditorOpen(false)}
              aria-label="Close vocabulary editor"
              className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <form onSubmit={handleSaveEditor} className="p-6 overflow-y-auto space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label htmlFor="v-word" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  English Word *
                </label>
                <input
                  id="v-word"
                  type="text"
                  required
                  value={fWord}
                  onChange={(e) => setFWord(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
                />
              </div>
              <div>
                <label htmlFor="v-pos" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Part of Speech
                </label>
                <input
                  id="v-pos"
                  type="text"
                  value={fPos}
                  onChange={(e) => setFPos(e.target.value)}
                  placeholder="verb, noun, adjective"
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
                />
              </div>
              <div>
                <label htmlFor="v-level" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  CEFR Level
                </label>
                <select
                  id="v-level"
                  value={fDifficulty}
                  onChange={(e) => setFDifficulty(e.target.value as CEFRLevel)}
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
                >
                  {CEFR_OPTIONS.map((l) => (
                    <option key={l} value={l}>
                      {l}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="v-def" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Simple English Definition *
                </label>
                <textarea
                  id="v-def"
                  rows={2}
                  required
                  value={fDef}
                  onChange={(e) => setFDef(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
                />
              </div>
              <div>
                <label htmlFor="v-khmer" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Khmer Meaning
                </label>
                <textarea
                  id="v-khmer"
                  rows={2}
                  value={fKhmer}
                  onChange={(e) => setFKhmer(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm font-khmer text-slate-900 dark:text-slate-100"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label htmlFor="v-ipa-us" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  IPA (US)
                </label>
                <input
                  id="v-ipa-us"
                  type="text"
                  value={fIpaUs}
                  onChange={(e) => setFIpaUs(e.target.value)}
                  placeholder="/ˈren.ə.veɪt/"
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm font-mono-num"
                />
              </div>
              <div>
                <label htmlFor="v-ipa-uk" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  IPA (UK)
                </label>
                <input
                  id="v-ipa-uk"
                  type="text"
                  value={fIpaUk}
                  onChange={(e) => setFIpaUk(e.target.value)}
                  placeholder="/ˈren.ə.veɪt/"
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm font-mono-num"
                />
              </div>
              <div>
                <label htmlFor="v-cat" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Category
                </label>
                <input
                  id="v-cat"
                  type="text"
                  value={fCategory}
                  onChange={(e) => setFCategory(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm"
                />
              </div>
            </div>

            <div>
              <label htmlFor="v-examples" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                Example Sentences (one per line)
              </label>
              <textarea
                id="v-examples"
                rows={3}
                value={fExamples}
                onChange={(e) => setFExamples(e.target.value)}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="v-syn" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Synonyms (comma separated)
                </label>
                <input
                  id="v-syn"
                  type="text"
                  value={fSynonyms}
                  onChange={(e) => setFSynonyms(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label htmlFor="v-ant" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Antonyms (comma separated)
                </label>
                <input
                  id="v-ant"
                  type="text"
                  value={fAntonyms}
                  onChange={(e) => setFAntonyms(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="v-family" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Word Family (comma separated)
                </label>
                <input
                  id="v-family"
                  type="text"
                  value={fWordFamily}
                  onChange={(e) => setFWordFamily(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label htmlFor="v-colloc" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Common Collocations (comma separated)
                </label>
                <input
                  id="v-colloc"
                  type="text"
                  value={fCollocations}
                  onChange={(e) => setFCollocations(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm"
                />
              </div>
            </div>

            {/* Image selector */}
            <div className="flex items-center justify-between gap-4 p-3 rounded-xl border border-slate-200 dark:border-slate-700">
              <div className="flex items-center gap-3 min-w-0">
                <VocabImage
                  src={fImageUrl}
                  alt={fImageDesc || fWord}
                  word={fWord || 'Preview'}
                  className="w-16 h-12 rounded-lg shrink-0"
                />
                <div className="min-w-0">
                  <p className="text-xs font-medium text-slate-900 dark:text-slate-100">
                    Vocabulary Image
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                    {fImageUrl || 'No image selected'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setImagePickerOpen(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium whitespace-nowrap hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                <ImageIcon className="w-3.5 h-3.5" />
                Change Image
              </button>
            </div>

            {/* Lesson assignment */}
            {lessons.length > 0 && (
              <div>
                <span className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
                  Assign to Lessons
                </span>
                <div className="flex flex-wrap gap-2">
                  {lessons.map((l) => {
                    const checked = fLessonIds.includes(l.id);
                    return (
                      <label
                        key={l.id}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs cursor-pointer"
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() =>
                            setFLessonIds((prev) =>
                              checked ? prev.filter((id) => id !== l.id) : [...prev, l.id]
                            )
                          }
                        />
                        <span>{l.name}</span>
                      </label>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="pt-3 border-t border-slate-200 dark:border-slate-800 flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => setEditorOpen(false)}
                className="px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-sm font-medium"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-sm font-medium"
              >
                {editingItem ? 'Save Changes' : 'Add Word'}
              </button>
            </div>
          </form>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Page header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            My Vocabulary
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            {filtered.length} of {vocabulary.length} words shown
            {practiceLessonId && (
              <>
                {' '}
                · Filtered to lesson{' '}
                <button
                  type="button"
                  onClick={() => {
                    setPracticeLessonId(null);
                    setFilterLesson('all');
                  }}
                  className="text-sky-600 dark:text-sky-400 underline ml-1"
                >
                  Clear lesson filter
                </button>
              </>
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setPage('generator')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-sm font-medium whitespace-nowrap"
          >
            <Sparkles className="w-4 h-4" />
            Generate with AI
          </button>
          <button
            type="button"
            onClick={() => openEditor()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 text-sm font-medium whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            Add Manually
          </button>
          <button
            type="button"
            onClick={() => setImportModalOpen(true)}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-medium whitespace-nowrap"
          >
            <Upload className="w-3.5 h-3.5" />
            Import
          </button>
          <button
            type="button"
            onClick={() => handleExport('csv')}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-medium whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            CSV
          </button>
          <button
            type="button"
            onClick={() => handleExport('json')}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-medium whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            JSON
          </button>
        </div>
      </div>

      <PublishedLibrary kind="word" />

      {/* Filter Toolbar */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3">
        <div className="flex flex-col md:flex-row gap-3">
          <div className="relative flex-1">
            <Search
              className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search English word, definition, or Khmer meaning..."
              aria-label="Search vocabulary"
              className="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Filter by lesson"
              value={activeLessonFilter}
              onChange={(e) => {
                setPracticeLessonId(null);
                setFilterLesson(e.target.value);
              }}
              className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200"
            >
              <option value="all">All Lessons</option>
              {lessons.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.name}
                </option>
              ))}
            </select>

            <select
              aria-label="Filter by difficulty"
              value={filterDifficulty}
              onChange={(e) => setFilterDifficulty(e.target.value)}
              className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200"
            >
              <option value="all">All Levels</option>
              {CEFR_OPTIONS.map((lvl) => (
                <option key={lvl} value={lvl}>
                  CEFR {lvl}
                </option>
              ))}
            </select>

            <select
              aria-label="Filter by part of speech"
              value={filterPos}
              onChange={(e) => setFilterPos(e.target.value)}
              className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200"
            >
              <option value="all">All Parts of Speech</option>
              {uniquePosList.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={() => setOnlyBookmarked((v) => !v)}
              className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border text-xs font-medium whitespace-nowrap ${
                onlyBookmarked
                  ? 'border-amber-400 bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300'
                  : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
              }`}
            >
              <Bookmark className="w-3.5 h-3.5" />
              Bookmarks
            </button>

            <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800">
              <button
                type="button"
                onClick={() => setViewMode('grid')}
                aria-label="Grid view"
                aria-pressed={viewMode === 'grid'}
                className={`p-1.5 rounded-md ${
                  viewMode === 'grid'
                    ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-500'
                }`}
              >
                <LayoutGrid className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setViewMode('table')}
                aria-label="Table view"
                aria-pressed={viewMode === 'table'}
                className={`p-1.5 rounded-md ${
                  viewMode === 'table'
                    ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-500'
                }`}
              >
                <List className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>

        {/* Bulk selection bar */}
        {selectedIds.length > 0 && (
          <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
            <span className="text-xs font-medium text-slate-700 dark:text-slate-300 font-mono-num">
              {selectedIds.length} selected
            </span>
            <div className="flex flex-wrap items-center gap-2">
              {lessons.length > 0 && (
                <>
                  <select
                    aria-label="Target lesson for move"
                    value={moveTargetLesson || lessons[0].id}
                    onChange={(e) => setMoveTargetLesson(e.target.value)}
                    className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5 text-xs"
                  >
                    {lessons.map((l) => (
                      <option key={l.id} value={l.id}>
                        {l.name}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={async () => {
                      const target = moveTargetLesson || lessons[0].id;
                      await moveVocabularyToLesson(selectedIds, target);
                      showToast(`Added ${selectedIds.length} words to lesson.`, 'success');
                      setSelectedIds([]);
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
                  >
                    <FolderInput className="w-3.5 h-3.5" />
                    Add to Lesson
                  </button>
                </>
              )}
              <button
                type="button"
                onClick={() => {
                  setTypingPresetWordIds(selectedIds);
                  setPage('typing');
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-xs font-medium whitespace-nowrap"
              >
                <Keyboard className="w-3.5 h-3.5" />
                Practice Typing
              </button>
              <button
                type="button"
                onClick={() =>
                  openConfirm({
                    title: `Delete ${selectedIds.length} vocabulary entries?`,
                    message: 'Deleted words cannot be undone.',
                    confirmLabel: 'Delete Selected',
                    destructive: true,
                    onConfirm: async () => {
                      await deleteVocabulary(selectedIds);
                      setSelectedIds([]);
                      showToast('Deleted selected vocabulary entries.', 'info');
                    },
                  })
                }
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-red-200 dark:border-red-900 text-red-600 dark:text-red-400 text-xs font-medium hover:bg-red-50 dark:hover:bg-red-950/40 whitespace-nowrap"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Delete
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Empty state */}
      {filtered.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-300 dark:border-slate-700 p-12 text-center">
          <p className="text-base font-medium text-slate-800 dark:text-slate-200">
            No matching vocabulary words
          </p>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Adjust your filters or generate new words with Gemini AI.
          </p>
        </div>
      ) : viewMode === 'grid' ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-5">
          {filtered.map((item) => {
            const isSelected = selectedIds.includes(item.id);
            return (
              <article
                key={item.id}
                className={`rounded-xl border bg-white dark:bg-slate-900 overflow-hidden flex flex-col transition-colors ${
                  isSelected
                    ? 'border-sky-500 ring-1 ring-sky-500'
                    : 'border-slate-200 dark:border-slate-800'
                }`}
              >
                <div className="relative">
                  <button
                    type="button"
                    onClick={() => setSelectedVocabId(item.id)}
                    className="block w-full text-left focus-visible:outline-2 focus-visible:outline-sky-600"
                    aria-label={`Open details for ${item.word}`}
                  >
                    <VocabImage
                      src={item.imageUrl}
                      alt={item.imageDescription || item.word}
                      word={item.word}
                      className="h-44 w-full"
                    />
                  </button>
                  <label className="absolute top-2.5 left-2.5 inline-flex items-center justify-center w-7 h-7 rounded-md bg-white/90 dark:bg-slate-900/90 border border-slate-200 dark:border-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={isSelected}
                      onChange={() => toggleSelect(item.id)}
                      aria-label={`Select ${item.word}`}
                      className="rounded"
                    />
                  </label>
                  <button
                    type="button"
                    onClick={() => updateVocabulary(item.id, { bookmarked: !item.bookmarked })}
                    aria-label={item.bookmarked ? `Remove bookmark for ${item.word}` : `Bookmark ${item.word}`}
                    className={`absolute top-2.5 right-2.5 p-1.5 rounded-md bg-white/90 dark:bg-slate-900/90 border border-slate-200 dark:border-slate-700 ${
                      item.bookmarked ? 'text-amber-500' : 'text-slate-500'
                    }`}
                  >
                    <Bookmark className="w-4 h-4" fill={item.bookmarked ? 'currentColor' : 'none'} />
                  </button>
                </div>

                <div className="p-5 flex-1 flex flex-col justify-between gap-4">
                  <div>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {item.partOfSpeech} · CEFR {item.difficultyLevel} · {item.srs.status}
                    </p>
                    <div className="mt-1 flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => setSelectedVocabId(item.id)}
                        className="text-lg font-bold text-slate-900 dark:text-slate-100 hover:text-sky-600 dark:hover:text-sky-400 text-left truncate"
                      >
                        {item.word}
                      </button>
                      <PronunciationButton text={item.word} accent={settings.defaultAccent} />
                    </div>
                    <p className="text-xs font-mono-num text-slate-500 dark:text-slate-400">
                      {item.ipa.us || item.ipa.uk}
                    </p>
                    <p className="mt-2 text-sm text-slate-700 dark:text-slate-300 line-clamp-2">
                      {item.simpleEnglishDefinition}
                    </p>
                    <p className="mt-1.5 text-sm font-medium font-khmer text-sky-800 dark:text-sky-300 line-clamp-1">
                      {item.khmerMeaning}
                    </p>
                  </div>

                  <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => setSelectedVocabId(item.id)}
                      className="text-xs font-medium text-sky-600 dark:text-sky-400 hover:underline"
                    >
                      View Details
                    </button>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => openEditor(item)}
                        aria-label={`Edit ${item.word}`}
                        className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          openConfirm({
                            title: `Delete "${item.word}"?`,
                            message: 'This vocabulary entry will be permanently removed.',
                            confirmLabel: 'Delete',
                            destructive: true,
                            onConfirm: async () => {
                              await deleteVocabulary([item.id]);
                              showToast(`Deleted "${item.word}".`, 'info');
                            },
                          })
                        }
                        aria-label={`Delete ${item.word}`}
                        className="p-1.5 rounded-lg text-slate-500 hover:text-red-600 dark:hover:text-red-400 hover:bg-slate-100 dark:hover:bg-slate-800"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      ) : (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
                <th className="py-3 px-4 w-10">
                  <input
                    type="checkbox"
                    aria-label="Select all visible words"
                    checked={selectedIds.length === filtered.length && filtered.length > 0}
                    onChange={(e) =>
                      setSelectedIds(e.target.checked ? filtered.map((f) => f.id) : [])
                    }
                  />
                </th>
                <th className="py-3 px-4 font-medium">Word</th>
                <th className="py-3 px-4 font-medium">Part of Speech</th>
                <th className="py-3 px-4 font-medium">Khmer Meaning</th>
                <th className="py-3 px-4 font-medium">Level</th>
                <th className="py-3 px-4 font-medium">Status</th>
                <th className="py-3 px-4 font-medium text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {filtered.map((item) => (
                <tr key={item.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                  <td className="py-3 px-4">
                    <input
                      type="checkbox"
                      checked={selectedIds.includes(item.id)}
                      onChange={() => toggleSelect(item.id)}
                      aria-label={`Select ${item.word}`}
                    />
                  </td>
                  <td className="py-3 px-4">
                    <button
                      type="button"
                      onClick={() => setSelectedVocabId(item.id)}
                      className="font-semibold text-slate-900 dark:text-slate-100 hover:text-sky-600 dark:hover:text-sky-400"
                    >
                      {item.word}
                    </button>
                    <div className="text-xs font-mono-num text-slate-500">{item.ipa.us}</div>
                  </td>
                  <td className="py-3 px-4 text-slate-600 dark:text-slate-400">{item.partOfSpeech}</td>
                  <td className="py-3 px-4 font-khmer text-slate-800 dark:text-slate-200">
                    {item.khmerMeaning}
                  </td>
                  <td className="py-3 px-4 font-mono-num text-xs text-slate-600 dark:text-slate-400">
                    {item.difficultyLevel}
                  </td>
                  <td className="py-3 px-4 text-xs capitalize text-slate-600 dark:text-slate-400">
                    {item.srs.status}
                  </td>
                  <td className="py-3 px-4 text-right whitespace-nowrap">
                    <div className="inline-flex items-center gap-1">
                      <PronunciationButton text={item.word} accent={settings.defaultAccent} />
                      <button
                        type="button"
                        onClick={() => openEditor(item)}
                        aria-label={`Edit ${item.word}`}
                        className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                      >
                        <Edit3 className="w-4 h-4" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {editorOpen && renderEditorModal()}

      {imagePickerOpen && (
        <ImagePickerModal
          initialQuery={fImageDesc || fWord || 'education'}
          currentUrl={fImageUrl}
          onSelect={(url) => setFImageUrl(url)}
          onClose={() => setImagePickerOpen(false)}
        />
      )}

      {/* Import Modal */}
      {importModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="import-modal-title"
        >
          <div className="w-full max-w-xl rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-xl space-y-4">
            <div className="flex items-center justify-between">
              <h2 id="import-modal-title" className="text-lg font-semibold text-slate-900 dark:text-slate-100">
                Import Vocabulary (CSV or JSON)
              </h2>
              <button
                type="button"
                onClick={() => setImportModalOpen(false)}
                aria-label="Close import modal"
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="inline-flex gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800">
              <button
                type="button"
                onClick={() => setImportFormat('csv')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md ${
                  importFormat === 'csv'
                    ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                CSV
              </button>
              <button
                type="button"
                onClick={() => setImportFormat('json')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md ${
                  importFormat === 'json'
                    ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                JSON
              </button>
            </div>

            <form onSubmit={handleImportSubmit} className="space-y-3">
              <p className="text-xs text-slate-600 dark:text-slate-400">
                Upload or paste up to 200 words. No AI calls or Gemini quota are used.
                Include meanings and examples in your file; missing details are not generated.
                CSV needs a word column; JSON accepts an array of word objects.
              </p>
              <label className="block text-sm">
                Upload CSV or JSON (maximum 2 MB)
                <input type="file" accept=".csv,.json" disabled={importBusy}
                  onChange={(e) => { void handleImportFile(e.target.files?.[0]); e.target.value = ''; }}
                  className="mt-2 block w-full text-xs" />
              </label>
              {importError && <p role="alert" className="text-sm text-red-600 dark:text-red-400">{importError}</p>}
              <textarea
                disabled={importBusy}
                rows={7}
                value={importText}
                onChange={(e) => setImportText(e.target.value)}
                placeholder={
                  importFormat === 'csv'
                    ? 'word,partOfSpeech,simpleEnglishDefinition,khmerMeaning\nSustainable,adjective,Able to continue over time without harming nature,ប្រកបដោយចីរភាព'
                    : '[{"word":"Sustainable","partOfSpeech":"adjective","simpleEnglishDefinition":"Able to continue without harming nature","khmerMeaning":"ប្រកបដោយចីរភាព"}]'
                }
                aria-label="Paste CSV or JSON content"
                required
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 p-3 text-xs font-mono-num"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setImportModalOpen(false)}
                  className="px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-sm font-medium"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={importBusy || !importText.trim()}
                  className="px-4 py-2 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-sm font-medium"
                >
                  {importBusy ? 'Please wait…' : 'Import Words — No AI'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
