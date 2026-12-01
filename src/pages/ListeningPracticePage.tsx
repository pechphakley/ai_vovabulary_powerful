import { useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  Headphones,
  Mic,
  MicOff,
  RotateCw,
  Volume2,
  XCircle,
} from 'lucide-react';
import { useAppData } from '../context/AppDataContext';
import {
  createSpeechRecognizer,
  isSpeechRecognitionSupported,
  speakText,
} from '../utils/speech';

export function ListeningPracticePage() {
  const {
    vocabulary,
    lessons,
    recordMistake,
    logStudyActivity,
    settings,
  } = useAppData();

  const [lessonFilter, setLessonFilter] = useState<string>('all');
  const [exerciseType, setExerciseType] = useState<'word' | 'sentence'>('word');
  const [accent, setAccent] = useState<'en-US' | 'en-GB'>(settings.defaultAccent);
  const [speed, setSpeed] = useState<'normal' | 'slow'>('normal');
  const [index, setIndex] = useState(0);
  const [answer, setAnswer] = useState('');
  const [result, setResult] = useState<{
    correct: boolean;
    expected: string;
    khmer: string;
  } | null>(null);

  // Speaking comparison state
  const [revealTarget, setRevealTarget] = useState(false);
  const [listeningMic, setListeningMic] = useState(false);
  const [transcript, setTranscript] = useState('');
  const [micError, setMicError] = useState<string | null>(null);
  const recognizerRef = useRef<ReturnType<typeof createSpeechRecognizer>>(null);
  const speechRecSupported = isSpeechRecognitionSupported();

  const pool = useMemo(() => {
    const base =
      lessonFilter === 'all'
        ? vocabulary
        : vocabulary.filter((v) => v.lessonIds.includes(lessonFilter));
    if (exerciseType === 'sentence') {
      return base.filter((v) => v.exampleSentences.length > 0);
    }
    return base;
  }, [vocabulary, lessonFilter, exerciseType]);

  const current = pool[index % Math.max(1, pool.length)] || null;
  const targetText = current
    ? exerciseType === 'word'
      ? current.word
      : current.exampleSentences[0]
    : '';

  const playTarget = (repeat = 1) => {
    if (!targetText) return;
    speakText(targetText, {
      accent,
      rate: speed === 'slow' ? 0.72 : 1.0,
      repeat,
    });
  };

  const normalize = (s: string) =>
    s
      .toLowerCase()
      .replace(/[.,!?;:'"()-]/g, '')
      .replace(/\s+/g, ' ')
      .trim();

  const handleCheck = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!current || !answer.trim()) return;
    const isCorrect = normalize(answer) === normalize(targetText);
    setResult({
      correct: isCorrect,
      expected: targetText,
      khmer: current.khmerMeaning,
    });

    await logStudyActivity({
      type: 'listening',
      durationSeconds: 20,
      itemsPracticed: 1,
      correctCount: isCorrect ? 1 : 0,
      incorrectCount: isCorrect ? 0 : 1,
      details: `Listening dictation (${exerciseType}): "${current.word}"`,
    });

    if (!isCorrect) {
      await recordMistake({
        source: 'listening',
        vocabId: current.id,
        relatedWord: current.word,
        originalMistake: answer.trim(),
        correctAnswer: targetText,
        explanation: `Listening dictation mismatch (${accent}, ${speed} speed).`,
      });
    }
  };

  const handleNext = () => {
    setIndex((i) => (i + 1) % Math.max(1, pool.length));
    setAnswer('');
    setResult(null);
    setRevealTarget(false);
    setTranscript('');
    setMicError(null);
  };

  const handleToggleMic = () => {
    if (listeningMic) {
      recognizerRef.current?.stop();
      setListeningMic(false);
      return;
    }
    setMicError(null);
    setTranscript('');
    const rec = createSpeechRecognizer(
      accent,
      (spoken) => setTranscript(spoken),
      (err) => setMicError(`Microphone recognition error: ${err}`),
      () => setListeningMic(false)
    );
    if (!rec) {
      setMicError('Speech recognition is not supported in this browser.');
      return;
    }
    recognizerRef.current = rec;
    setListeningMic(true);
    rec.start();
  };

  return (
    <div className="space-y-6 max-w-4xl mx-auto">
      <div>
        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
          Pronunciation & Listening Practice
        </h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
          Train your ear with American and British English at normal or slow speed, then practice
          dictation and read-aloud comparison.
        </p>
      </div>

      {/* Controls Bar */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 flex flex-wrap items-center gap-3">
        <div className="inline-flex p-1 rounded-lg bg-slate-100 dark:bg-slate-800">
          <button
            type="button"
            onClick={() => {
              setExerciseType('word');
              setResult(null);
              setAnswer('');
            }}
            className={`px-3 py-1.5 rounded-md text-xs font-medium ${
              exerciseType === 'word'
                ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-300'
            }`}
          >
            Word Dictation
          </button>
          <button
            type="button"
            onClick={() => {
              setExerciseType('sentence');
              setResult(null);
              setAnswer('');
            }}
            className={`px-3 py-1.5 rounded-md text-xs font-medium ${
              exerciseType === 'sentence'
                ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-300'
            }`}
          >
            Sentence Dictation
          </button>
        </div>

        <select
          aria-label="Filter listening lesson"
          value={lessonFilter}
          onChange={(e) => {
            setLessonFilter(e.target.value);
            setIndex(0);
            setResult(null);
            setAnswer('');
          }}
          className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs font-medium"
        >
          <option value="all">All Vocabulary</option>
          {lessons.map((l) => (
            <option key={l.id} value={l.id}>
              {l.name}
            </option>
          ))}
        </select>

        <div className="inline-flex p-1 rounded-lg bg-slate-100 dark:bg-slate-800">
          <button
            type="button"
            onClick={() => setAccent('en-US')}
            className={`px-2.5 py-1 rounded text-xs font-medium ${
              accent === 'en-US'
                ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-300'
            }`}
          >
            US
          </button>
          <button
            type="button"
            onClick={() => setAccent('en-GB')}
            className={`px-2.5 py-1 rounded text-xs font-medium ${
              accent === 'en-GB'
                ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-300'
            }`}
          >
            UK
          </button>
        </div>

        <div className="inline-flex p-1 rounded-lg bg-slate-100 dark:bg-slate-800">
          <button
            type="button"
            onClick={() => setSpeed('normal')}
            className={`px-2.5 py-1 rounded text-xs font-medium ${
              speed === 'normal'
                ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-300'
            }`}
          >
            1.0x Normal
          </button>
          <button
            type="button"
            onClick={() => setSpeed('slow')}
            className={`px-2.5 py-1 rounded text-xs font-medium ${
              speed === 'slow'
                ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-300'
            }`}
          >
            0.7x Slow
          </button>
        </div>
      </div>

      {current ? (
        <div className="grid grid-cols-1 lg:grid-cols-5 gap-6">
          {/* Listening Dictation Card */}
          <section className="lg:col-span-3 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-5">
            <div className="flex items-center justify-between text-xs text-slate-500 font-mono-num">
              <span>
                Item {(index % pool.length) + 1} of {pool.length}
              </span>
              <span>CEFR {current.difficultyLevel}</span>
            </div>

            <div className="py-4 text-center space-y-4">
              <div className="w-14 h-14 rounded-2xl bg-sky-50 dark:bg-sky-950/50 text-sky-600 dark:text-sky-400 flex items-center justify-center mx-auto">
                <Headphones className="w-7 h-7" />
              </div>
              <p className="text-sm text-slate-600 dark:text-slate-400">
                Click Play, listen carefully, and type the exact{' '}
                {exerciseType === 'word' ? 'English word' : 'sentence'}.
              </p>

              <div className="flex flex-wrap items-center justify-center gap-2">
                <button
                  type="button"
                  onClick={() => playTarget(1)}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-sm font-medium"
                >
                  <Volume2 className="w-4 h-4" />
                  Play Audio
                </button>
                <button
                  type="button"
                  onClick={() => playTarget(2)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  <RotateCw className="w-3.5 h-3.5" />
                  Repeat 2x
                </button>
              </div>
            </div>

            <form onSubmit={handleCheck} className="space-y-3">
              <label htmlFor="dictation-input" className="sr-only">
                Type what you hear
              </label>
              <input
                id="dictation-input"
                type="text"
                value={answer}
                onChange={(e) => setAnswer(e.target.value)}
                placeholder={
                  exerciseType === 'word'
                    ? 'Type the word you heard...'
                    : 'Type the full sentence you heard...'
                }
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-4 py-3 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500"
              />
              <div className="flex items-center justify-between gap-2">
                <button
                  type="submit"
                  className="px-4 py-2 rounded-lg bg-slate-900 dark:bg-sky-600 hover:bg-slate-800 dark:hover:bg-sky-700 text-white text-sm font-medium"
                >
                  Check Answer
                </button>
                <button
                  type="button"
                  onClick={handleNext}
                  className="px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-sm font-medium hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  Next Exercise
                </button>
              </div>
            </form>

            {result && (
              <div
                className={`rounded-xl p-4 text-sm space-y-1.5 border ${
                  result.correct
                    ? 'border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/30 text-emerald-800 dark:text-emerald-300'
                    : 'border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/30 text-red-800 dark:text-red-300'
                }`}
              >
                <div className="flex items-center gap-2 font-semibold">
                  {result.correct ? (
                    <CheckCircle2 className="w-4 h-4" />
                  ) : (
                    <XCircle className="w-4 h-4" />
                  )}
                  <span>{result.correct ? 'Exact match!' : 'Not quite right'}</span>
                </div>
                <p>
                  <span className="font-medium">Target:</span> {result.expected}
                </p>
                <p className="font-khmer text-xs opacity-90">Khmer: {result.khmer}</p>
              </div>
            )}
          </section>

          {/* Speaking Comparison Card */}
          <section className="lg:col-span-2 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Speak & Compare Transcript
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
              Practice saying the target aloud and compare what your browser&apos;s speech
              recognizer hears. Note: browser speech recognition is a transcript comparison tool,
              not a scientific pronunciation score.
            </p>

            <div className="rounded-xl bg-slate-50 dark:bg-slate-800/60 p-4 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs text-slate-500">Target to read aloud</p>
                {!result && (
                  <button
                    type="button"
                    onClick={() => setRevealTarget((r) => !r)}
                    className="text-xs font-medium text-sky-600 dark:text-sky-400 hover:underline"
                  >
                    {revealTarget ? 'Hide target' : 'Reveal target'}
                  </button>
                )}
              </div>
              {result || revealTarget ? (
                <>
                  <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {targetText}
                  </p>
                  {exerciseType === 'word' && (
                    <p className="text-xs font-mono-num text-slate-500">
                      {accent === 'en-US' ? current.ipa.us : current.ipa.uk}
                    </p>
                  )}
                </>
              ) : (
                <p className="text-xs italic text-slate-500 dark:text-slate-400">
                  Hidden during dictation so you can test your listening first. Click &ldquo;Reveal
                  target&rdquo; or check your dictation answer to read aloud.
                </p>
              )}
            </div>

            {speechRecSupported ? (
              <div className="space-y-3">
                <button
                  type="button"
                  onClick={handleToggleMic}
                  className={`w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-sm font-medium ${
                    listeningMic
                      ? 'bg-red-600 hover:bg-red-700 text-white'
                      : 'bg-sky-600 hover:bg-sky-700 text-white'
                  }`}
                >
                  {listeningMic ? (
                    <>
                      <MicOff className="w-4 h-4" /> Stop Recording
                    </>
                  ) : (
                    <>
                      <Mic className="w-4 h-4" /> Start Speaking
                    </>
                  )}
                </button>

                {micError && (
                  <p className="text-xs text-red-600 dark:text-red-400">{micError}</p>
                )}

                {transcript && (
                  <div className="rounded-xl border border-slate-200 dark:border-slate-700 p-3.5 text-sm space-y-1">
                    <p className="text-xs text-slate-500">Recognized transcript:</p>
                    <p className="font-medium text-slate-900 dark:text-slate-100">{transcript}</p>
                    <p
                      className={`text-xs font-medium ${
                        normalize(transcript) === normalize(targetText)
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : 'text-amber-700 dark:text-amber-400'
                      }`}
                    >
                      {normalize(transcript) === normalize(targetText)
                        ? 'Transcript matched the target text.'
                        : 'Transcript differed slightly — try listening slowly and repeating.'}
                    </p>
                  </div>
                )}
              </div>
            ) : (
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 text-xs text-slate-600 dark:text-slate-400">
                Web Speech Recognition is unavailable in this browser. Use the US/UK slow playback
                buttons above to shadow-read aloud.
              </div>
            )}
          </section>
        </div>
      ) : (
        <div className="rounded-xl border border-dashed border-slate-300 dark:border-slate-700 p-10 text-center text-sm text-slate-500">
          Add vocabulary words to practice listening and pronunciation.
        </div>
      )}
    </div>
  );
}
