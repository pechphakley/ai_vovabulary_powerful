import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Bookmark,
  ChevronLeft,
  ChevronRight,
  Eye,
  EyeOff,
  Maximize2,
  Minimize2,
  RotateCw,
  Shuffle,
  Volume2,
} from 'lucide-react';
import { useAppData } from '../context/AppDataContext';
import type { SRSRating, VocabularyItem } from '../types/vocab';
import { VocabImage } from '../components/VocabImage';
import { PronunciationButton } from '../components/PronunciationButton';
import { speakText } from '../utils/speech';
import { isDueForReview, reviewCard } from '../utils/srs';

export function FlashcardsPage({ onlyDue = false }: { onlyDue?: boolean }) {
  const {
    vocabulary,
    lessons,
    practiceLessonId,
    setPracticeLessonId,
    rateVocabularySRS,
    updateVocabulary,
    settings,
    updateSettings,
    showToast,
  } = useAppData();

  const [deckFilter, setDeckFilter] = useState<string>(
    onlyDue ? 'due' : practiceLessonId || 'all'
  );
  const [orderIds, setOrderIds] = useState<string[]>([]);
  const [index, setIndex] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [hideMeaning, setHideMeaning] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const cardStartRef = useRef<number>(Date.now());

  const baseDeck = useMemo(() => {
    if (deckFilter === 'due') return vocabulary.filter((v) => isDueForReview(v));
    if (deckFilter === 'bookmarked') return vocabulary.filter((v) => v.bookmarked);
    if (deckFilter === 'difficult')
      return vocabulary.filter((v) => v.isDifficult || v.srs.lapses >= 2);
    if (deckFilter === 'all') return vocabulary;
    return vocabulary.filter((v) => v.lessonIds.includes(deckFilter));
  }, [vocabulary, deckFilter]);

  // Synchronize deck order when filter changes
  useEffect(() => {
    setOrderIds(baseDeck.map((v) => v.id));
    setIndex(0);
    setFlipped(false);
  }, [deckFilter, onlyDue]);

  const deck: VocabularyItem[] = useMemo(() => {
    const map = new Map(baseDeck.map((v) => [v.id, v]));
    const ordered = orderIds.map((id) => map.get(id)).filter(Boolean) as VocabularyItem[];
    // Append any newly added matching items
    const present = new Set(ordered.map((v) => v.id));
    for (const item of baseDeck) {
      if (!present.has(item.id)) ordered.push(item);
    }
    return ordered;
  }, [baseDeck, orderIds]);

  const currentCard = deck[index] || null;

  useEffect(() => {
    if (index >= deck.length && deck.length > 0) {
      setIndex(0);
    }
  }, [deck.length, index]);

  // Auto-play pronunciation on card change when enabled
  useEffect(() => {
    cardStartRef.current = Date.now();
    if (currentCard && settings.autoPlayFlashcardAudio) {
      speakText(currentCard.word, {
        accent: settings.defaultAccent,
        rate: settings.speechRate,
      });
    }
  }, [currentCard?.id, settings.autoPlayFlashcardAudio, settings.defaultAccent, settings.speechRate]);

  const goPrev = useCallback(() => {
    if (deck.length === 0) return;
    setFlipped(false);
    setIndex((i) => (i - 1 + deck.length) % deck.length);
  }, [deck.length]);

  const goNext = useCallback(() => {
    if (deck.length === 0) return;
    setFlipped(false);
    setIndex((i) => (i + 1) % deck.length);
  }, [deck.length]);

  const handleShuffle = () => {
    const ids = deck.map((v) => v.id);
    for (let i = ids.length - 1; i > 0; i -= 1) {
      const j = Math.floor(Math.random() * (i + 1));
      [ids[i], ids[j]] = [ids[j], ids[i]];
    }
    setOrderIds(ids);
    setIndex(0);
    setFlipped(false);
    showToast('Shuffled flashcards.', 'info');
  };

  const handleRate = useCallback(
    async (rating: SRSRating) => {
      if (!currentCard) return;
      const elapsedSec = Math.max(3, Math.round((Date.now() - cardStartRef.current) / 1000));
      await rateVocabularySRS(currentCard.id, rating, elapsedSec);
      const preview = reviewCard(currentCard.srs, rating);
      showToast(
        `Rated "${currentCard.word}" ${rating} — next review ${
          preview.intervalDays === 0 ? 'later today' : `in ${preview.intervalDays}d`
        }.`,
        'success'
      );
      setFlipped(false);
      if (deck.length > 1) {
        setIndex((i) => (i + 1) % deck.length);
      }
    },
    [currentCard, deck.length, rateVocabularySRS, showToast]
  );

  // Keyboard shortcuts: Space (flip), Left/Right (nav), 1/2/3/4 (SRS rating)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.code === 'Space') {
        e.preventDefault();
        setFlipped((f) => !f);
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        goNext();
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        goPrev();
      } else if (e.key === '1') {
        void handleRate('again');
      } else if (e.key === '2') {
        void handleRate('hard');
      } else if (e.key === '3') {
        void handleRate('good');
      } else if (e.key === '4') {
        void handleRate('easy');
      } else if (e.key === 'Escape' && fullscreen) {
        setFullscreen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [goNext, goPrev, handleRate, fullscreen]);

  const intervalPreviews = useMemo(() => {
    if (!currentCard) return { again: 'Today', hard: '1d', good: '1d', easy: '3d' };
    const fmt = (d: number) => (d === 0 ? 'Today' : `${d}d`);
    return {
      again: fmt(reviewCard(currentCard.srs, 'again').intervalDays),
      hard: fmt(reviewCard(currentCard.srs, 'hard').intervalDays),
      good: fmt(reviewCard(currentCard.srs, 'good').intervalDays),
      easy: fmt(reviewCard(currentCard.srs, 'easy').intervalDays),
    };
  }, [currentCard]);

  return (
    <div
      className={
        fullscreen
          ? 'fixed inset-0 z-50 bg-slate-50 dark:bg-slate-950 p-4 sm:p-8 overflow-y-auto flex flex-col justify-between'
          : 'space-y-6'
      }
    >
      {/* Header & Controls */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            {onlyDue ? 'Daily Spaced Review' : 'Visual Flashcards'}
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Space to flip · Arrows to navigate · Keys 1–4 to schedule spaced repetition.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Choose flashcard deck"
            value={deckFilter}
            onChange={(e) => {
              setPracticeLessonId(null);
              setDeckFilter(e.target.value);
            }}
            className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-medium text-slate-800 dark:text-slate-200"
          >
            <option value="all">All Vocabulary ({vocabulary.length})</option>
            <option value="due">Due for Review</option>
            <option value="bookmarked">Bookmarked</option>
            <option value="difficult">Difficult Words</option>
            {lessons.map((l) => (
              <option key={l.id} value={l.id}>
                Lesson: {l.name}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={handleShuffle}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
          >
            <Shuffle className="w-3.5 h-3.5" />
            Shuffle
          </button>

          <button
            type="button"
            onClick={() =>
              updateSettings({ autoPlayFlashcardAudio: !settings.autoPlayFlashcardAudio })
            }
            className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border text-xs font-medium whitespace-nowrap ${
              settings.autoPlayFlashcardAudio
                ? 'border-sky-500 bg-sky-50 dark:bg-sky-950/40 text-sky-700 dark:text-sky-300'
                : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300'
            }`}
          >
            <Volume2 className="w-3.5 h-3.5" />
            Auto-Audio
          </button>

          <button
            type="button"
            onClick={() => setHideMeaning((h) => !h)}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
          >
            {hideMeaning ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
            {hideMeaning ? 'Reveal Meaning' : 'Hide Meaning'}
          </button>

          <button
            type="button"
            onClick={() => setFullscreen((f) => !f)}
            aria-label={fullscreen ? 'Exit fullscreen study' : 'Enter fullscreen study'}
            className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            {fullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
          </button>
        </div>
      </div>

      {/* Empty deck state */}
      {!currentCard ? (
        <div className="rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 p-12 text-center max-w-2xl mx-auto">
          <p className="text-lg font-semibold text-slate-900 dark:text-slate-100">
            {deckFilter === 'due'
              ? 'All caught up for today!'
              : 'No flashcards in this selection'}
          </p>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            {deckFilter === 'due'
              ? 'You have reviewed every due vocabulary word. Switch to All Vocabulary to study ahead.'
              : 'Select another lesson or add vocabulary to start studying.'}
          </p>
          <button
            type="button"
            onClick={() => setDeckFilter('all')}
            className="mt-4 px-4 py-2 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-sm font-medium"
          >
            Study All Vocabulary
          </button>
        </div>
      ) : (
        <div className="max-w-3xl mx-auto w-full space-y-5">
          {/* Card progress indicator */}
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span className="font-mono-num">
              Card {index + 1} of {deck.length} · Status: {currentCard.srs.status}
            </span>
            <div className="flex items-center gap-3">
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={settings.showIpaOnFlashcardFront}
                  onChange={(e) =>
                    updateSettings({ showIpaOnFlashcardFront: e.target.checked })
                  }
                />
                <span>Show IPA</span>
              </label>
              <button
                type="button"
                onClick={() =>
                  updateVocabulary(currentCard.id, { bookmarked: !currentCard.bookmarked })
                }
                aria-label={currentCard.bookmarked ? 'Remove bookmark' : 'Bookmark word'}
                className={`inline-flex items-center gap-1 ${
                  currentCard.bookmarked ? 'text-amber-600 dark:text-amber-400' : ''
                }`}
              >
                <Bookmark
                  className="w-3.5 h-3.5"
                  fill={currentCard.bookmarked ? 'currentColor' : 'none'}
                />
                <span>{currentCard.bookmarked ? 'Bookmarked' : 'Bookmark'}</span>
              </button>
            </div>
          </div>

          {/* 3D Flip Card */}
          <div className="perspective-1200">
            <div
              className={`relative w-full min-h-[430px] transition-transform duration-500 transform-style-3d ${
                flipped ? 'rotate-y-180' : ''
              }`}
            >
              {/* FRONT FACE */}
              <div className="backface-hidden rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-sm overflow-hidden flex flex-col">
                <VocabImage
                  src={currentCard.imageUrl}
                  alt={currentCard.imageDescription || currentCard.word}
                  word={currentCard.word}
                  className="h-60 sm:h-64 w-full"
                />
                <div className="p-6 flex-1 flex flex-col items-center justify-center text-center space-y-3">
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {currentCard.partOfSpeech} · CEFR {currentCard.difficultyLevel} ·{' '}
                    {currentCard.category}
                  </p>
                  <h2 className="text-3xl sm:text-4xl font-bold text-slate-900 dark:text-slate-100">
                    {currentCard.word}
                  </h2>
                  {settings.showIpaOnFlashcardFront && (
                    <p className="text-sm font-mono-num text-slate-500 dark:text-slate-400">
                      US {currentCard.ipa.us} · UK {currentCard.ipa.uk}
                    </p>
                  )}
                  <div className="flex flex-wrap items-center justify-center gap-2 pt-2">
                    <PronunciationButton
                      text={currentCard.word}
                      accent="en-US"
                      label="US Audio"
                      size="md"
                    />
                    <PronunciationButton
                      text={currentCard.word}
                      accent="en-GB"
                      label="UK Audio"
                      size="md"
                    />
                    <button
                      type="button"
                      onClick={() => setFlipped(true)}
                      className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-sm font-medium"
                    >
                      <RotateCw className="w-4 h-4" />
                      Flip Card
                    </button>
                  </div>
                </div>
              </div>

              {/* BACK FACE */}
              <div className="backface-hidden rotate-y-180 absolute inset-0 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-sm p-6 sm:p-8 overflow-y-auto flex flex-col justify-between gap-4">
                <div className="space-y-4">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        {currentCard.partOfSpeech} · {currentCard.ipa.us}
                      </p>
                      <h2 className="text-2xl font-bold text-slate-900 dark:text-slate-100">
                        {currentCard.word}
                      </h2>
                    </div>
                    <button
                      type="button"
                      onClick={() => setFlipped(false)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium"
                    >
                      <RotateCw className="w-3.5 h-3.5" />
                      Show Front
                    </button>
                  </div>

                  {!hideMeaning ? (
                    <div className="space-y-2">
                      <p className="text-base text-slate-800 dark:text-slate-200 leading-relaxed">
                        {currentCard.simpleEnglishDefinition}
                      </p>
                      <p className="text-lg font-medium font-khmer text-sky-800 dark:text-sky-300">
                        {currentCard.khmerMeaning}
                      </p>
                    </div>
                  ) : (
                    <p className="text-sm italic text-slate-500 dark:text-slate-400">
                      Meaning hidden. Click &ldquo;Reveal Meaning&rdquo; above to check yourself.
                    </p>
                  )}

                  <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2">
                    <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                      Example Sentences
                    </p>
                    {currentCard.exampleSentences.map((ex, i) => (
                      <div key={i} className="flex items-start justify-between gap-2 text-sm">
                        <p className="text-slate-700 dark:text-slate-300">{ex}</p>
                        <PronunciationButton text={ex} accent={settings.defaultAccent} />
                      </div>
                    ))}
                  </div>

                  <div className="pt-3 border-t border-slate-100 dark:border-slate-800 grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                    <div>
                      <span className="font-medium text-slate-500">Synonyms: </span>
                      <span className="text-slate-800 dark:text-slate-200">
                        {currentCard.synonyms.join(', ') || '—'}
                      </span>
                    </div>
                    <div>
                      <span className="font-medium text-slate-500">Antonyms: </span>
                      <span className="text-slate-800 dark:text-slate-200">
                        {currentCard.antonyms.join(', ') || 'None'}
                      </span>
                    </div>
                    <div>
                      <span className="font-medium text-slate-500">Word Family: </span>
                      <span className="text-slate-800 dark:text-slate-200">
                        {currentCard.wordFamily.join(', ') || '—'}
                      </span>
                    </div>
                    <div>
                      <span className="font-medium text-slate-500">Collocations: </span>
                      <span className="text-slate-800 dark:text-slate-200">
                        {currentCard.commonCollocations.join(', ') || '—'}
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* SRS 4 Learning Rating Buttons */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <button
              type="button"
              onClick={() => handleRate('again')}
              className="rounded-xl border border-red-200 dark:border-red-900 bg-white dark:bg-slate-900 hover:bg-red-50 dark:hover:bg-red-950/40 px-4 py-3 text-center transition-colors"
            >
              <span className="block text-sm font-semibold text-red-700 dark:text-red-400">
                1 · Again
              </span>
              <span className="block text-xs font-mono-num text-slate-500 mt-0.5">
                {intervalPreviews.again}
              </span>
            </button>
            <button
              type="button"
              onClick={() => handleRate('hard')}
              className="rounded-xl border border-amber-200 dark:border-amber-900 bg-white dark:bg-slate-900 hover:bg-amber-50 dark:hover:bg-amber-950/40 px-4 py-3 text-center transition-colors"
            >
              <span className="block text-sm font-semibold text-amber-700 dark:text-amber-400">
                2 · Hard
              </span>
              <span className="block text-xs font-mono-num text-slate-500 mt-0.5">
                {intervalPreviews.hard}
              </span>
            </button>
            <button
              type="button"
              onClick={() => handleRate('good')}
              className="rounded-xl border border-sky-200 dark:border-sky-900 bg-white dark:bg-slate-900 hover:bg-sky-50 dark:hover:bg-sky-950/40 px-4 py-3 text-center transition-colors"
            >
              <span className="block text-sm font-semibold text-sky-700 dark:text-sky-400">
                3 · Good
              </span>
              <span className="block text-xs font-mono-num text-slate-500 mt-0.5">
                {intervalPreviews.good}
              </span>
            </button>
            <button
              type="button"
              onClick={() => handleRate('easy')}
              className="rounded-xl border border-emerald-200 dark:border-emerald-900 bg-white dark:bg-slate-900 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 px-4 py-3 text-center transition-colors"
            >
              <span className="block text-sm font-semibold text-emerald-700 dark:text-emerald-400">
                4 · Easy
              </span>
              <span className="block text-xs font-mono-num text-slate-500 mt-0.5">
                {intervalPreviews.easy}
              </span>
            </button>
          </div>

          {/* Prev / Next Navigation */}
          <div className="flex items-center justify-between pt-2">
            <button
              type="button"
              onClick={goPrev}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm font-medium hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              <ChevronLeft className="w-4 h-4" />
              Previous
            </button>
            <button
              type="button"
              onClick={() => setFlipped((f) => !f)}
              className="text-xs font-medium text-slate-500 hover:text-slate-900 dark:hover:text-slate-200"
            >
              Press Space to Flip
            </button>
            <button
              type="button"
              onClick={goNext}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm font-medium hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              Next
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
