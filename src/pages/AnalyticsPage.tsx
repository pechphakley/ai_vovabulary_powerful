import { useEffect, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useAppData } from '../context/AppDataContext';
import { getSRSCounts } from '../utils/srs';
import { computeRealAnalytics } from '../utils/vocabUtils';

interface ServerHealth {
  ok: boolean;
  geminiConfigured: boolean;
  model: string;
  usage: {
    vocabRequests: number;
    vocabCacheHits: number;
    sentenceRequests: number;
    tutorRequests: number;
    imageSearchRequests: number;
    imageCacheHits: number;
  };
}

export function AnalyticsPage() {
  const {
    vocabulary,
    lessons,
    typingSessions,
    writingSubmissions,
    mistakes,
    activities,
  } = useAppData();

  const [serverHealth, setServerHealth] = useState<ServerHealth | null>(null);

  useEffect(() => {
    fetch('/api/health')
      .then((r) => r.json())
      .then((d) => setServerHealth(d as ServerHealth))
      .catch(() => setServerHealth(null));
  }, []);

  const srs = getSRSCounts(vocabulary);
  const stats = computeRealAnalytics({
    vocabulary,
    typingSessions,
    writingSubmissions,
    activities,
  });

  const masteryData = [
    { stage: 'New', count: srs.newCount, color: '#64748b' },
    { stage: 'Learning', count: srs.learningCount, color: '#d97706' },
    { stage: 'Reviewing', count: srs.reviewingCount, color: '#0284c7' },
    { stage: 'Mastered', count: srs.masteredCount, color: '#059669' },
  ];

  const totalMistakesBySource = [
    { source: 'Typing', count: mistakes.filter((m) => m.source === 'typing').length },
    { source: 'Listening', count: mistakes.filter((m) => m.source === 'listening').length },
    { source: 'Quiz', count: mistakes.filter((m) => m.source === 'quiz').length },
    { source: 'Writing', count: mistakes.filter((m) => m.source === 'writing').length },
  ];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
          Learning Analytics
        </h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
          Transparent metrics calculated solely from your actual vocabulary reviews, typing drills,
          and writing history.
        </p>
      </div>

      {/* Real KPI Summary */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
          <p className="text-xs text-slate-500">Vocabulary Mastery Rate</p>
          <p className="mt-2 text-2xl font-bold font-mono-num text-slate-900 dark:text-slate-100">
            {vocabulary.length === 0
              ? '0%'
              : `${Math.round((srs.masteredCount / vocabulary.length) * 100)}%`}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {srs.masteredCount} mastered of {vocabulary.length} ({lessons.length} lessons)
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
          <p className="text-xs text-slate-500">Typing Drill Accuracy</p>
          <p className="mt-2 text-2xl font-bold font-mono-num text-slate-900 dark:text-slate-100">
            {stats.typingAccuracy === null ? '—' : `${stats.typingAccuracy}%`}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {stats.totalTypingRepetitions} correct reps across {typingSessions.length} sessions
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
          <p className="text-xs text-slate-500">Sentence Writing Accuracy</p>
          <p className="mt-2 text-2xl font-bold font-mono-num text-slate-900 dark:text-slate-100">
            {stats.writingAccuracy === null ? '—' : `${stats.writingAccuracy}%`}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {writingSubmissions.length} sentences evaluated with Gemini AI
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
          <p className="text-xs text-slate-500">Active Study Streak</p>
          <p className="mt-2 text-2xl font-bold font-mono-num text-slate-900 dark:text-slate-100">
            {stats.streakDays} {stats.streakDays === 1 ? 'day' : 'days'}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {Math.round(stats.totalStudySeconds / 60)} total study minutes
          </p>
        </div>
      </div>

      {/* Charts Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Spaced Repetition Mastery Distribution
            </h2>
            <p className="text-xs text-slate-500">
              Words move from New → Learning → Reviewing → Mastered as you review them.
            </p>
          </div>
          <div className="h-60 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={masteryData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" opacity={0.4} />
                <XAxis dataKey="stage" tick={{ fontSize: 12 }} stroke="#64748b" />
                <YAxis allowDecimals={false} tick={{ fontSize: 12 }} stroke="#64748b" />
                <Tooltip />
                <Bar dataKey="count" name="Words" radius={[6, 6, 0, 0]}>
                  {masteryData.map((entry) => (
                    <Cell key={entry.stage} fill={entry.color} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>

        <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Weekly Practice Activity
            </h2>
            <p className="text-xs text-slate-500">
              Items practiced each day over the last 7 days.
            </p>
          </div>
          <div className="h-60 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={stats.last7Days}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" opacity={0.4} />
                <XAxis dataKey="label" tick={{ fontSize: 12 }} stroke="#64748b" />
                <YAxis allowDecimals={false} tick={{ fontSize: 12 }} stroke="#64748b" />
                <Tooltip />
                <Bar dataKey="items" name="Items Practiced" fill="#0284c7" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>
      </div>

      {/* Mistakes breakdown & Real API Usage */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            Mistakes by Practice Mode
          </h2>
          <div className="grid grid-cols-2 gap-3">
            {totalMistakesBySource.map((row) => (
              <div
                key={row.source}
                className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 flex items-center justify-between"
              >
                <span className="text-sm text-slate-700 dark:text-slate-300">{row.source}</span>
                <span className="font-mono-num text-base font-bold text-slate-900 dark:text-slate-100">
                  {row.count}
                </span>
              </div>
            ))}
          </div>
        </section>

        <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-3">
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            AI Service Usage (Current Server Uptime)
          </h2>
          <p className="text-xs text-slate-600 dark:text-slate-400">
            These are this server’s request counters, not your remaining Gemini quota or bill.
            They reset when the server restarts and exclude other apps using your project.
            Check the project associated with your Gemini API key in Google AI Studio for
            usage, model rate limits, and billing. Firebase sign-in settings are separate.
          </p>
          <a href="https://aistudio.google.com/usage" target="_blank" rel="noopener noreferrer"
            className="inline-block text-sm text-sky-600 dark:text-sky-400 underline">
            Check Gemini usage and rate limits ↗
          </a>
          {serverHealth ? (
            <dl className="grid grid-cols-2 gap-3 text-xs">
              <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/60">
                <dt className="text-slate-500">Active Gemini Model</dt>
                <dd className="mt-1 font-mono-num font-semibold text-slate-900 dark:text-slate-100">
                  {serverHealth.model}
                </dd>
              </div>
              <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/60">
                <dt className="text-slate-500">Vocab Gen / Cache Hits</dt>
                <dd className="mt-1 font-mono-num font-semibold text-slate-900 dark:text-slate-100">
                  {serverHealth.usage.vocabRequests} / {serverHealth.usage.vocabCacheHits}
                </dd>
              </div>
              <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/60">
                <dt className="text-slate-500">Sentence Evaluations</dt>
                <dd className="mt-1 font-mono-num font-semibold text-slate-900 dark:text-slate-100">
                  {serverHealth.usage.sentenceRequests}
                </dd>
              </div>
              <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/60">
                <dt className="text-slate-500">Tutor / Image Lookups</dt>
                <dd className="mt-1 font-mono-num font-semibold text-slate-900 dark:text-slate-100">
                  {serverHealth.usage.tutorRequests} / {serverHealth.usage.imageSearchRequests}
                </dd>
              </div>
            </dl>
          ) : (
            <p className="text-xs text-slate-500">Unable to load server metrics.</p>
          )}
        </section>
      </div>
    </div>
  );
}
