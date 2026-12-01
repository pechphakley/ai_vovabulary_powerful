import { useMemo, useRef, useState } from 'react';
import { AlertCircle, Loader2, Send, Trash2 } from 'lucide-react';
import { useAppData } from '../context/AppDataContext';
import { PronunciationButton } from '../components/PronunciationButton';

const QUICK_PROMPTS = [
  'Explain the difference between "renovate" and "improve" with Khmer examples.',
  'Give me a 3-question mini quiz using my current lesson vocabulary.',
  'How do I pronounce "infrastructure" and "congestion" clearly?',
  'Teach me when to use "should", "must", and "have to" in Khmer and English.',
];

export function TutorPage() {
  const {
    lessons,
    vocabulary,
    tutorMessages,
    setTutorMessages,
    settings,
  } = useAppData();

  const [shareContext, setShareContext] = useState(true);
  const [contextLessonId, setContextLessonId] = useState<string>(lessons[0]?.id || 'all');
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const endRef = useRef<HTMLDivElement>(null);

  const selectedContext = useMemo(() => {
    if (!shareContext) return undefined;
    if (contextLessonId === 'all') {
      return {
        lessonName: 'All Saved Vocabulary',
        words: vocabulary.slice(0, 20).map((v) => v.word),
      };
    }
    const lesson = lessons.find((l) => l.id === contextLessonId);
    const words = vocabulary
      .filter((v) => v.lessonIds.includes(contextLessonId))
      .slice(0, 25)
      .map((v) => v.word);
    return {
      lessonName: lesson?.name || 'Selected Lesson',
      words,
    };
  }, [shareContext, contextLessonId, lessons, vocabulary]);

  const sendMessage = async (text: string) => {
    const clean = text.trim();
    if (!clean || loading) return;

    const userMsg = {
      id: `msg-${Date.now()}-u`,
      role: 'user' as const,
      content: clean,
      createdAt: new Date().toISOString(),
    };

    const nextHistory = [...tutorMessages, userMsg];
    setTutorMessages(nextHistory);
    setInput('');
    setLoading(true);
    setError(null);

    try {
      const resp = await fetch('/api/ai/tutor', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          messages: nextHistory.slice(-16).map((m) => ({
            role: m.role,
            content: m.content,
          })),
          context: selectedContext,
        }),
      });
      const data = await resp.json();
      if (!resp.ok || !data.reply) {
        throw new Error(data.error || 'AI Tutor could not respond right now.');
      }
      setTutorMessages((prev) => [
        ...prev,
        {
          id: `msg-${Date.now()}-a`,
          role: 'assistant',
          content: data.reply,
          createdAt: new Date().toISOString(),
        },
      ]);
      setTimeout(() => endRef.current?.scrollIntoView({ behavior: 'smooth' }), 60);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to contact AI Tutor.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="max-w-4xl mx-auto flex flex-col h-[calc(100vh-7.5rem)] min-h-[540px] space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 shrink-0">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            AI English Tutor
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Ask grammar questions, compare vocabulary, practice pronunciation, and get step-by-step
            explanations in English and Khmer.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <label className="inline-flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-400 cursor-pointer">
            <input
              type="checkbox"
              checked={shareContext}
              onChange={(e) => setShareContext(e.target.checked)}
            />
            <span>Use Lesson Context</span>
          </label>
          {shareContext && (
            <select
              aria-label="Choose lesson context for AI Tutor"
              value={contextLessonId}
              onChange={(e) => setContextLessonId(e.target.value)}
              className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs"
            >
              <option value="all">All Vocabulary</option>
              {lessons.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.name}
                </option>
              ))}
            </select>
          )}
          {tutorMessages.length > 0 && (
            <button
              type="button"
              onClick={() => setTutorMessages([])}
              aria-label="Clear chat conversation"
              className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-red-600"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* Chat Stream */}
      <div className="flex-1 overflow-y-auto rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
        {tutorMessages.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center text-center max-w-xl mx-auto space-y-5 py-6">
            <div>
              <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
                Hello! Ready to practice English together?
              </h2>
              <p className="mt-1 text-sm text-slate-600 dark:text-slate-400 font-khmer">
                សួស្តី! អ្នកអាចសួរខ្ញុំអំពីពាក្យ វេយ្យាករណ៍ ការបញ្ចេញសំឡេង ឬសុំលំហាត់អនុវត្តបានគ្រប់ពេល។
              </p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 w-full text-left">
              {QUICK_PROMPTS.map((q) => (
                <button
                  key={q}
                  type="button"
                  onClick={() => sendMessage(q)}
                  className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 hover:border-sky-400 dark:hover:border-sky-600 text-xs text-slate-700 dark:text-slate-300 transition-colors"
                >
                  {q}
                </button>
              ))}
            </div>
          </div>
        ) : (
          <>
            {tutorMessages.map((msg) => (
              <div
                key={msg.id}
                className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
              >
                <div
                  className={`max-w-[85%] rounded-2xl px-4 py-3 text-sm leading-relaxed space-y-2 ${
                    msg.role === 'user'
                      ? 'bg-sky-600 text-white'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-slate-100'
                  }`}
                >
                  <div className="whitespace-pre-wrap font-khmer">{msg.content}</div>
                  {msg.role === 'assistant' && (
                    <div className="pt-1">
                      <PronunciationButton
                        text={msg.content.slice(0, 400)}
                        accent={settings.defaultAccent}
                        label="Listen"
                      />
                    </div>
                  )}
                </div>
              </div>
            ))}
            {loading && (
              <div className="flex items-center gap-2 text-xs text-slate-500">
                <Loader2 className="w-4 h-4 animate-spin" />
                AI English Tutor is thinking...
              </div>
            )}
            <div ref={endRef} />
          </>
        )}
      </div>

      {error && (
        <div
          role="alert"
          className="flex items-center gap-2 rounded-xl border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/40 px-4 py-2.5 text-xs text-red-700 dark:text-red-300 shrink-0"
        >
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Composer */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void sendMessage(input);
        }}
        className="flex gap-2 shrink-0"
      >
        <label htmlFor="tutor-chat-input" className="sr-only">
          Ask your AI English Tutor
        </label>
        <input
          id="tutor-chat-input"
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          disabled={loading}
          placeholder="Ask about a word, grammar rule, or request an exercise..."
          className="flex-1 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-4 py-3 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500"
        />
        <button
          type="submit"
          disabled={loading || !input.trim()}
          className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-sky-600 hover:bg-sky-700 disabled:opacity-50 text-white text-sm font-medium whitespace-nowrap"
        >
          <Send className="w-4 h-4" />
          Send
        </button>
      </form>
    </div>
  );
}
