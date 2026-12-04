import { PublishedLibrary } from '../admin/PublishedLibrary';
import { useRef, useState } from 'react';
import {
  BookOpen,
  BookText,
  Check,
  ClipboardCheck,
  Download,
  Edit3,
  Keyboard,
  Layers,
  PackagePlus,
  Plus,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { useAppData } from '../context/AppDataContext';
import type { CEFRLevel, Lesson } from '../types/vocab';
import { getUIStrings } from '../utils/i18n';
import {
  CURATED_LESSON_PACKS,
  parseLessonPack,
  serializeLessonPack,
  type CuratedLessonPack,
} from '../utils/lessonPack';

const CEFR_LEVELS: CEFRLevel[] = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'];

export function LessonsPage() {
  const {
    lessons,
    vocabulary,
    addLesson,
    updateLesson,
    deleteLesson,
    importLessonPack,
    setPracticeLessonId,
    setTypingPresetWordIds,
    setPage,
    uiLanguage,
    showToast,
    openConfirm,
  } = useAppData();

  const t = getUIStrings(uiLanguage);
  const [modalOpen, setModalOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [importJson, setImportJson] = useState('');
  const [installingPackId, setInstallingPackId] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [editingLesson, setEditingLesson] = useState<Lesson | null>(null);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState('General');
  const [difficultyLevel, setDifficultyLevel] = useState<CEFRLevel>('B1');

  const openCreateModal = () => {
    setEditingLesson(null);
    setName('');
    setDescription('');
    setCategory('General');
    setDifficultyLevel('B1');
    setModalOpen(true);
  };

  const openEditModal = (lesson: Lesson) => {
    setEditingLesson(lesson);
    setName(lesson.name);
    setDescription(lesson.description);
    setCategory(lesson.category);
    setDifficultyLevel(lesson.difficultyLevel);
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      showToast('Please enter a lesson name.', 'error');
      return;
    }
    if (editingLesson) {
      await updateLesson(editingLesson.id, {
        name: name.trim(),
        description: description.trim(),
        category: category.trim() || 'General',
        difficultyLevel,
      });
      showToast(`Updated lesson "${name.trim()}".`, 'success');
    } else {
      await addLesson({
        name: name.trim(),
        description: description.trim(),
        category: category.trim() || 'General',
        difficultyLevel,
      });
      showToast(`Created lesson "${name.trim()}".`, 'success');
    }
    setModalOpen(false);
  };

  const handleDelete = (lesson: Lesson) => {
    openConfirm({
      title: `Delete "${lesson.name}"?`,
      message:
        'This removes the lesson folder. Vocabulary words inside it will remain safely in your main Vocabulary Library.',
      confirmLabel: 'Delete Lesson',
      destructive: true,
      onConfirm: async () => {
        await deleteLesson(lesson.id);
        showToast(`Deleted lesson "${lesson.name}".`, 'info');
      },
    });
  };

  const handleExportDeck = (lesson: Lesson) => {
    const words = vocabulary.filter((v) => v.lessonIds.includes(lesson.id));
    if (words.length === 0) {
      showToast('Add at least one vocabulary word before exporting this deck.', 'info');
      return;
    }
    const json = serializeLessonPack(lesson, words);
    const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    const safeName = lesson.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    link.href = url;
    link.download = `vocabmaster-deck-${safeName || 'lesson'}.json`;
    link.click();
    URL.revokeObjectURL(url);
    showToast(`Exported "${lesson.name}" (${words.length} words) as shareable JSON.`, 'success');
  };

  const handleImportSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!importJson.trim()) {
      showToast('Paste a lesson pack JSON or select a JSON file first.', 'error');
      return;
    }
    try {
      const pack = parseLessonPack(importJson);
      const { lesson, addedCount } = await importLessonPack(pack);
      showToast(
        `Imported "${lesson.name}" with ${addedCount} new vocabulary ${addedCount === 1 ? 'word' : 'words'}.`,
        'success'
      );
      setImportJson('');
      setImportOpen(false);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not import lesson pack.', 'error');
    }
  };

  const handleInstallCuratedPack = async (pack: CuratedLessonPack) => {
    setInstallingPackId(pack.id);
    try {
      const { lesson, addedCount } = await importLessonPack({
        schemaVersion: 1,
        kind: 'vocabmaster-lesson-pack',
        exportedAt: new Date().toISOString(),
        lesson: pack.lesson,
        words: pack.words,
      });
      showToast(
        `Added "${lesson.name}" (${addedCount} new ${addedCount === 1 ? 'word' : 'words'}) to your library.`,
        'success'
      );
    } catch {
      showToast('Could not install curated starter pack.', 'error');
    } finally {
      setInstallingPackId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1
            className={`text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-slate-100 ${
              uiLanguage === 'km' ? 'font-khmer' : ''
            }`}
          >
            {t.lessonsTitle}
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Organize vocabulary into focused lessons, export shareable decks, or install curated packs.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setImportOpen(true)}
            className={`inline-flex items-center gap-2 px-3.5 py-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 text-sm font-medium whitespace-nowrap ${
              uiLanguage === 'km' ? 'font-khmer' : ''
            }`}
          >
            <Upload className="w-4 h-4" />
            {t.importLessonPack}
          </button>
          <button
            type="button"
            onClick={openCreateModal}
            className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-sm font-medium whitespace-nowrap shrink-0 ${
              uiLanguage === 'km' ? 'font-khmer' : ''
            }`}
          >
            <Plus className="w-4 h-4" />
            {t.newLesson}
          </button>
        </div>
      </div>

      <PublishedLibrary kind="lesson" />

      {lessons.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-300 dark:border-slate-700 p-12 text-center">
          <p className="text-base font-medium text-slate-800 dark:text-slate-200">
            No lessons created yet
          </p>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Create your first lesson to group related English vocabulary by topic or class unit.
          </p>
          <button
            type="button"
            onClick={openCreateModal}
            className="mt-4 inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-sm font-medium"
          >
            <Plus className="w-4 h-4" />
            Create First Lesson
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {lessons.map((lesson) => {
            const words = vocabulary.filter((v) => v.lessonIds.includes(lesson.id));
            const mastered = words.filter((w) => w.srs.status === 'mastered').length;
            const progressPct = words.length === 0 ? 0 : Math.round((mastered / words.length) * 100);
            const statusText =
              words.length === 0
                ? 'Empty'
                : mastered === words.length
                  ? 'Completed'
                  : mastered > 0
                    ? 'In Progress'
                    : 'Not Started';

            return (
              <article
                key={lesson.id}
                className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 flex flex-col justify-between gap-5"
              >
                <div>
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        {lesson.category} · CEFR {lesson.difficultyLevel} · {statusText}
                        {lesson.isStarter ? ' · Starter Lesson' : ''}
                      </p>
                      <h2 className="mt-1 text-lg font-semibold text-slate-900 dark:text-slate-100">
                        {lesson.name}
                      </h2>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleExportDeck(lesson)}
                        aria-label={`Export lesson ${lesson.name}`}
                        title="Export shareable lesson pack (JSON)"
                        className="p-2 rounded-lg text-slate-500 hover:text-sky-600 dark:hover:text-sky-400 hover:bg-slate-100 dark:hover:bg-slate-800"
                      >
                        <Download className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => openEditModal(lesson)}
                        aria-label={`Edit lesson ${lesson.name}`}
                        className="p-2 rounded-lg text-slate-500 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800"
                      >
                        <Edit3 className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDelete(lesson)}
                        aria-label={`Delete lesson ${lesson.name}`}
                        className="p-2 rounded-lg text-slate-500 hover:text-red-600 dark:hover:text-red-400 hover:bg-slate-100 dark:hover:bg-slate-800"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  <p className="mt-2 text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                    {lesson.description || 'No description provided.'}
                  </p>

                  {/* Progress */}
                  <div className="mt-4 space-y-1.5">
                    <div className="flex items-center justify-between text-xs text-slate-600 dark:text-slate-400">
                      <span className="font-mono-num">
                        {words.length} {words.length === 1 ? 'word' : 'words'} ({mastered} mastered)
                      </span>
                      <span className="font-mono-num">{progressPct}%</span>
                    </div>
                    <div className="h-1.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                      <div
                        className="h-full bg-sky-600 dark:bg-sky-500 transition-all"
                        style={{ width: `${progressPct}%` }}
                      />
                    </div>
                  </div>

                  {/* Preview of words */}
                  {words.length > 0 && (
                    <p className="mt-3 text-xs text-slate-500 dark:text-slate-400 line-clamp-1">
                      Words: {words.slice(0, 6).map((w) => w.word).join(', ')}
                      {words.length > 6 ? ` +${words.length - 6} more` : ''}
                    </p>
                  )}
                </div>

                {/* Actions */}
                <div className="pt-4 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setPracticeLessonId(lesson.id);
                      setPage('flashcards');
                    }}
                    disabled={words.length === 0}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-700 disabled:opacity-40 text-white text-xs font-medium whitespace-nowrap"
                  >
                    <Layers className="w-3.5 h-3.5" />
                    Flashcards
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setTypingPresetWordIds(words.map((w) => w.id));
                      setPage('typing');
                    }}
                    disabled={words.length === 0}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40 text-xs font-medium whitespace-nowrap"
                  >
                    <Keyboard className="w-3.5 h-3.5" />
                    Typing
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setPracticeLessonId(lesson.id);
                      setPage('quiz');
                    }}
                    disabled={words.length === 0}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40 text-xs font-medium whitespace-nowrap"
                  >
                    <ClipboardCheck className="w-3.5 h-3.5" />
                    Quiz
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setPracticeLessonId(lesson.id);
                      setPage('reading');
                    }}
                    disabled={words.length < 2}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40 text-xs font-medium whitespace-nowrap"
                  >
                    <BookText className="w-3.5 h-3.5" />
                    Read
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setPracticeLessonId(lesson.id);
                      setPage('vocabulary');
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 text-xs font-medium whitespace-nowrap ml-auto"
                  >
                    <BookOpen className="w-3.5 h-3.5" />
                    View Words
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Curated Starter Packs (Zero AI Quota Required) */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
        <div>
          <h2
            className={`text-base font-semibold text-slate-900 dark:text-slate-100 ${
              uiLanguage === 'km' ? 'font-khmer' : ''
            }`}
          >
            {t.curatedPacksTitle}
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Ready-made bilingual lessons with IPA, Khmer translations, collocations, and common
            grammar mistake notes — installable offline with zero AI quota.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {CURATED_LESSON_PACKS.map((pack) => {
            const installed = lessons.some(
              (l) => l.name.trim().toLowerCase() === pack.lesson.name.trim().toLowerCase()
            );
            return (
              <div
                key={pack.id}
                className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 flex flex-col justify-between gap-4"
              >
                <div>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {pack.lesson.category} · CEFR {pack.lesson.difficultyLevel} ·{' '}
                    <span className="font-mono-num">{pack.words.length}</span> words
                  </p>
                  <h3 className="mt-1 text-base font-semibold text-slate-900 dark:text-slate-100">
                    {pack.lesson.name}
                  </h3>
                  <p className="mt-1 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                    {pack.lesson.description}
                  </p>
                  <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
                    Includes: {pack.words.map((w) => w.word).join(', ')}
                  </p>
                </div>
                <div>
                  {installed ? (
                    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-400">
                      <Check className="w-4 h-4" />
                      Added to your lessons
                    </span>
                  ) : (
                    <button
                      type="button"
                      disabled={installingPackId === pack.id}
                      onClick={() => void handleInstallCuratedPack(pack)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-slate-900 dark:bg-sky-600 hover:bg-slate-800 dark:hover:bg-sky-700 disabled:opacity-50 text-white text-xs font-medium whitespace-nowrap"
                    >
                      <PackagePlus className="w-3.5 h-3.5" />
                      Add Pack ({pack.words.length} Words)
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Import Shareable Lesson Pack Modal */}
      {importOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="import-deck-title"
        >
          <div className="w-full max-w-lg rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-xl space-y-4">
            <div className="flex items-center justify-between">
              <h2 id="import-deck-title" className="text-lg font-semibold text-slate-900 dark:text-slate-100">
                Import Shareable Lesson Pack (JSON)
              </h2>
              <button
                type="button"
                onClick={() => setImportOpen(false)}
                aria-label="Close import lesson pack modal"
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleImportSubmit} className="space-y-4">
              <div>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="application/json,.json"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (!file) return;
                    const reader = new FileReader();
                    reader.onload = () => {
                      if (typeof reader.result === 'string') {
                        setImportJson(reader.result);
                      }
                    };
                    reader.readAsText(file);
                  }}
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  <Upload className="w-3.5 h-3.5" />
                  Choose Lesson Pack .json File
                </button>
              </div>

              <div>
                <label
                  htmlFor="import-deck-json"
                  className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1"
                >
                  Or paste Lesson Pack JSON directly
                </label>
                <textarea
                  id="import-deck-json"
                  rows={6}
                  value={importJson}
                  onChange={(e) => setImportJson(e.target.value)}
                  placeholder='{"kind": "vocabmaster-lesson-pack", "lesson": {...}, "words": [...]}'
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs font-mono text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500"
                />
              </div>

              <div className="flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setImportOpen(false)}
                  className="px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 text-sm font-medium"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-sm font-medium"
                >
                  Import Lesson
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Create / Edit Lesson Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="lesson-modal-title"
        >
          <div className="w-full max-w-lg rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-xl">
            <div className="flex items-center justify-between mb-4">
              <h2 id="lesson-modal-title" className="text-lg font-semibold text-slate-900 dark:text-slate-100">
                {editingLesson ? 'Edit Lesson' : 'Create New Lesson'}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                aria-label="Close lesson form"
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSave} className="space-y-4">
              <div>
                <label
                  htmlFor="lesson-name"
                  className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1"
                >
                  Lesson Name
                </label>
                <input
                  id="lesson-name"
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g., IELTS Academic Environment"
                  maxLength={140}
                  required
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3.5 py-2 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500"
                />
              </div>

              <div>
                <label
                  htmlFor="lesson-description"
                  className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1"
                >
                  Description
                </label>
                <textarea
                  id="lesson-description"
                  rows={3}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="What topics or goals does this lesson cover?"
                  maxLength={1000}
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3.5 py-2 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label
                    htmlFor="lesson-category"
                    className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1"
                  >
                    Category
                  </label>
                  <input
                    id="lesson-category"
                    type="text"
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    maxLength={80}
                    className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3.5 py-2 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500"
                  />
                </div>
                <div>
                  <label
                    htmlFor="lesson-level"
                    className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1"
                  >
                    CEFR Difficulty
                  </label>
                  <select
                    id="lesson-level"
                    value={difficultyLevel}
                    onChange={(e) => setDifficultyLevel(e.target.value as CEFRLevel)}
                    className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3.5 py-2 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500"
                  >
                    {CEFR_LEVELS.map((lvl) => (
                      <option key={lvl} value={lvl}>
                        {lvl}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="pt-2 flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 text-sm font-medium"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-sm font-medium"
                >
                  {editingLesson ? 'Save Changes' : 'Create Lesson'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
