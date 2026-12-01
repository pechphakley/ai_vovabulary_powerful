import {
  ArrowRight,
  BookOpen,
  BookText,
  CalendarClock,
  ClipboardCheck,
  Headphones,
  Keyboard,
  Layers,
  PenLine,
  Play,
  PlusCircle,
  Sparkles,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useAppData } from '../context/AppDataContext';
import { getSRSCounts } from '../utils/srs';
import { computeRealAnalytics } from '../utils/vocabUtils';
import {
  buildRecentActivityFeed,
  type FeedActionCategory,
} from '../utils/activityFeed';
import { getUIStrings } from '../utils/i18n';

const ACTIVITY_ICON: Record<
  FeedActionCategory,
  { icon: typeof Keyboard; label: string; tone: string }
> = {
  typing: {
    icon: Keyboard,
    label: 'Typing',
    tone: 'bg-sky-50 dark:bg-sky-950/50 text-sky-600 dark:text-sky-400',
  },
  vocabulary: {
    icon: PlusCircle,
    label: 'Vocabulary',
    tone: 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-600 dark:text-emerald-400',
  },
  review: {
    icon: Layers,
    label: 'Flashcards',
    tone: 'bg-indigo-50 dark:bg-indigo-950/50 text-indigo-600 dark:text-indigo-400',
  },
  listening: {
    icon: Headphones,
    label: 'Listening',
    tone: 'bg-amber-50 dark:bg-amber-950/50 text-amber-600 dark:text-amber-400',
  },
  quiz: {
    icon: ClipboardCheck,
    label: 'Quiz',
    tone: 'bg-violet-50 dark:bg-violet-950/50 text-violet-600 dark:text-violet-400',
  },
  writing: {
    icon: PenLine,
    label: 'Writing',
    tone: 'bg-teal-50 dark:bg-teal-950/50 text-teal-600 dark:text-teal-400',
  },
};

export function DashboardPage() {
  const {
    vocabulary,
    lessons,
    typingSessions,
    writingSubmissions,
    activities,
    mistakes,
    settings,
    uiLanguage,
    setPage,
    setPracticeLessonId,
    user,
    cloudSyncActive,
  } = useAppData();

  const t = getUIStrings(uiLanguage);
  const srs = getSRSCounts(vocabulary);
  const stats = computeRealAnalytics({
    vocabulary,
    typingSessions,
    writingSubmissions,
    activities,
  });

  const unfinishedTyping = typingSessions.find(
    (s) => s.status === 'active' || s.status === 'paused'
  );
  const todayYMD = new Date().toISOString().slice(0, 10);
  const todayMinutes = Math.round(
    activities
      .filter((a) => a.date === todayYMD)
      .reduce((sum, a) => sum + a.durationSeconds, 0) / 60
  );
  const goalProgressPct = Math.min(
    100,
    Math.round((todayMinutes / Math.max(1, settings.dailyStudyGoalMinutes)) * 100)
  );
  const unresolvedMistakes = mistakes.filter((m) => !m.resolved).length;
  const totalStudyMinutes = Math.round(stats.totalStudySeconds / 60);
  const recentFeed = buildRecentActivityFeed({
    activities,
    lessons,
    vocabulary,
    typingSessions,
    limit: 5,
  });

  return (
    <div className="space-y-8">
      {/* Header & primary action */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            {cloudSyncActive
              ? `Synced as ${user?.displayName || user?.email}`
              : 'Local Study Mode · Sign in with Google in Sidebar to sync privately'}
          </p>
          <h1
            className={`mt-1 text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-slate-100 ${
              uiLanguage === 'km' ? 'font-khmer' : ''
            }`}
          >
            {t.dashboardTitle}
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Starter pack includes {stats.starterVocabCount} Urban Planning words · You have added{' '}
            <span className="font-mono-num font-medium text-slate-900 dark:text-slate-200">
              {stats.userAddedVocabCount}
            </span>{' '}
            personal words.
          </p>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => setPage('generator')}
            className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-sm font-medium transition-colors whitespace-nowrap ${
              uiLanguage === 'km' ? 'font-khmer' : ''
            }`}
          >
            <Sparkles className="w-4 h-4" />
            {t.generateAiVocab}
          </button>
          <button
            type="button"
            onClick={() => setPage('typing')}
            className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 text-sm font-medium transition-colors whitespace-nowrap ${
              uiLanguage === 'km' ? 'font-khmer' : ''
            }`}
          >
            <Keyboard className="w-4 h-4" />
            {t.typingDrill}
          </button>
        </div>
      </div>

      {/* Resume unfinished typing session banner if present */}
      {unfinishedTyping && (
        <div className="rounded-xl border border-sky-200 dark:border-sky-900 bg-sky-50/70 dark:bg-sky-950/30 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Unfinished Typing Session Saved
            </p>
            <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
              {unfinishedTyping.wordProgress.map((w) => w.word).slice(0, 3).join(', ')} ·{' '}
              <span className="font-mono-num">
                {unfinishedTyping.totalCorrect}/
                {unfinishedTyping.wordProgress.reduce((s, w) => s + w.target, 0)}
              </span>{' '}
              correct repetitions completed
            </p>
          </div>
          <button
            type="button"
            onClick={() => setPage('typing')}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-sm font-medium whitespace-nowrap self-start sm:self-auto"
          >
            <Play className="w-4 h-4" />
            Resume Session
          </button>
        </div>
      )}

      {/* KPI Metric Grid (Real user data only) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
          <p className={`text-xs font-medium text-slate-500 dark:text-slate-400 ${uiLanguage === 'km' ? 'font-khmer' : ''}`}>
            {t.kpiTotalVocab}
          </p>
          <p className="mt-2 text-2xl font-bold font-mono-num text-slate-900 dark:text-slate-100">
            {vocabulary.length}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {lessons.length} {lessons.length === 1 ? 'lesson' : 'lessons'} · {srs.newCount} new
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
          <p className={`text-xs font-medium text-slate-500 dark:text-slate-400 ${uiLanguage === 'km' ? 'font-khmer' : ''}`}>
            {t.kpiMasteredDue}
          </p>
          <p className="mt-2 text-2xl font-bold font-mono-num text-slate-900 dark:text-slate-100">
            {srs.masteredCount}{' '}
            <span className="text-base font-normal text-slate-400">/ {srs.dueCount} due</span>
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {srs.learningCount} learning · {srs.reviewingCount} reviewing
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
          <p className={`text-xs font-medium text-slate-500 dark:text-slate-400 ${uiLanguage === 'km' ? 'font-khmer' : ''}`}>
            {t.kpiTypingReps}
          </p>
          <p className="mt-2 text-2xl font-bold font-mono-num text-slate-900 dark:text-slate-100">
            {stats.totalTypingRepetitions}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Accuracy:{' '}
            {stats.typingAccuracy === null ? 'No drills yet' : `${stats.typingAccuracy}%`}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
          <p className={`text-xs font-medium text-slate-500 dark:text-slate-400 ${uiLanguage === 'km' ? 'font-khmer' : ''}`}>
            {t.kpiStreakTime}
          </p>
          <p className="mt-2 text-2xl font-bold font-mono-num text-slate-900 dark:text-slate-100">
            {stats.streakDays} {stats.streakDays === 1 ? 'day' : 'days'}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {totalStudyMinutes} min total · Writing:{' '}
            {stats.writingAccuracy === null ? 'No essays yet' : `${stats.writingAccuracy}%`}
          </p>
        </div>
      </div>

      {/* Main 2-column section: Daily Goal + 7-Day Real Activity Chart & Quick Study Actions */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 flex flex-col justify-between">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-5">
            <div>
              <h2 className={`text-base font-semibold text-slate-900 dark:text-slate-100 ${uiLanguage === 'km' ? 'font-khmer' : ''}`}>
                {t.studyActivity7Days}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Actual items practiced per day from your flashcards, typing, quizzes, and writing
              </p>
            </div>
            <div className="text-xs text-slate-600 dark:text-slate-400 font-mono-num">
              Today: {todayMinutes} / {settings.dailyStudyGoalMinutes} min ({goalProgressPct}%)
            </div>
          </div>

          {/* Daily goal progress bar */}
          <div className="w-full h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden mb-6">
            <div
              className="h-full bg-sky-600 dark:bg-sky-500 transition-all duration-300"
              style={{ width: `${goalProgressPct}%` }}
            />
          </div>

          {activities.length === 0 ? (
            <div className="py-10 text-center border border-dashed border-slate-200 dark:border-slate-800 rounded-xl">
              <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
                No study sessions recorded yet
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
                Your chart stays honest at zero until you practice. Review a flashcard, complete a
                typing repetition, or write a sentence to start tracking real progress.
              </p>
              <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
                <button
                  type="button"
                  onClick={() => setPage('flashcards')}
                  className="px-3.5 py-2 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-xs font-medium"
                >
                  Start Visual Flashcards
                </button>
                <button
                  type="button"
                  onClick={() => setPage('writing')}
                  className="px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-medium"
                >
                  Practice Sentence Writing
                </button>
              </div>
            </div>
          ) : (
            <div className="h-56 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={stats.last7Days}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" opacity={0.4} />
                  <XAxis dataKey="label" tick={{ fontSize: 12 }} stroke="#64748b" />
                  <YAxis allowDecimals={false} tick={{ fontSize: 12 }} stroke="#64748b" />
                  <Tooltip
                    contentStyle={{
                      borderRadius: '0.5rem',
                      border: '1px solid #cbd5e1',
                      fontSize: '12px',
                    }}
                  />
                  <Bar
                    dataKey="items"
                    name="Items Practiced"
                    fill="#0284c7"
                    radius={[4, 4, 0, 0]}
                    isAnimationActive={false}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        {/* Study Shortcuts */}
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
          <h2 className={`text-base font-semibold text-slate-900 dark:text-slate-100 ${uiLanguage === 'km' ? 'font-khmer' : ''}`}>
            {t.recommendedNextSteps}
          </h2>

          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            <button
              type="button"
              onClick={() => setPage('review')}
              className="w-full py-3.5 flex items-center justify-between gap-3 text-left hover:text-sky-600 dark:hover:text-sky-400 transition-colors"
            >
              <div className="flex items-start gap-3">
                <CalendarClock className="w-4 h-4 mt-0.5 text-sky-600 dark:text-sky-400 shrink-0" />
                <div>
                  <p className={`text-sm font-medium text-slate-900 dark:text-slate-100 ${uiLanguage === 'km' ? 'font-khmer' : ''}`}>
                    {t.recDailyReview}
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {srs.dueCount} words ready for review
                  </p>
                </div>
              </div>
              <ArrowRight className="w-4 h-4 text-slate-400 shrink-0" />
            </button>

            <button
              type="button"
              onClick={() => {
                if (lessons[0]) setPracticeLessonId(lessons[0].id);
                setPage('flashcards');
              }}
              className="w-full py-3.5 flex items-center justify-between gap-3 text-left hover:text-sky-600 dark:hover:text-sky-400 transition-colors"
            >
              <div className="flex items-start gap-3">
                <Layers className="w-4 h-4 mt-0.5 text-sky-600 dark:text-sky-400 shrink-0" />
                <div>
                  <p className={`text-sm font-medium text-slate-900 dark:text-slate-100 ${uiLanguage === 'km' ? 'font-khmer' : ''}`}>
                    {t.recFlashcards}
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Study {lessons[0]?.name || 'your vocabulary'}
                  </p>
                </div>
              </div>
              <ArrowRight className="w-4 h-4 text-slate-400 shrink-0" />
            </button>

            <button
              type="button"
              onClick={() => setPage('reading')}
              className="w-full py-3.5 flex items-center justify-between gap-3 text-left hover:text-sky-600 dark:hover:text-sky-400 transition-colors"
            >
              <div className="flex items-start gap-3">
                <BookText className="w-4 h-4 mt-0.5 text-sky-600 dark:text-sky-400 shrink-0" />
                <div>
                  <p className={`text-sm font-medium text-slate-900 dark:text-slate-100 ${uiLanguage === 'km' ? 'font-khmer' : ''}`}>
                    {t.recReadingStories}
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Read passages with clickable Khmer word lookup
                  </p>
                </div>
              </div>
              <ArrowRight className="w-4 h-4 text-slate-400 shrink-0" />
            </button>

            <button
              type="button"
              onClick={() => setPage('writing')}
              className="w-full py-3.5 flex items-center justify-between gap-3 text-left hover:text-sky-600 dark:hover:text-sky-400 transition-colors"
            >
              <div className="flex items-start gap-3">
                <PenLine className="w-4 h-4 mt-0.5 text-sky-600 dark:text-sky-400 shrink-0" />
                <div>
                  <p className={`text-sm font-medium text-slate-900 dark:text-slate-100 ${uiLanguage === 'km' ? 'font-khmer' : ''}`}>
                    {t.recWritingTutor}
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Get Khmer grammar feedback on your sentences
                  </p>
                </div>
              </div>
              <ArrowRight className="w-4 h-4 text-slate-400 shrink-0" />
            </button>

            <button
              type="button"
              onClick={() => setPage('mistakes')}
              className="w-full py-3.5 flex items-center justify-between gap-3 text-left hover:text-sky-600 dark:hover:text-sky-400 transition-colors"
            >
              <div className="flex items-start gap-3">
                <BookOpen className="w-4 h-4 mt-0.5 text-sky-600 dark:text-sky-400 shrink-0" />
                <div>
                  <p className={`text-sm font-medium text-slate-900 dark:text-slate-100 ${uiLanguage === 'km' ? 'font-khmer' : ''}`}>
                    {t.recMistakes}
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {unresolvedMistakes === 0
                      ? 'No unresolved mistakes yet'
                      : `${unresolvedMistakes} mistakes to practice`}
                  </p>
                </div>
              </div>
              <ArrowRight className="w-4 h-4 text-slate-400 shrink-0" />
            </button>
          </div>
        </div>
      </div>

      {/* Recent Activity Feed (Last 5 Learning Actions) */}
      <section
        aria-labelledby="recent-activity-heading"
        className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6"
      >
        <div className="flex items-center justify-between gap-3 mb-4">
          <div>
            <h2
              id="recent-activity-heading"
              className={`text-base font-semibold text-slate-900 dark:text-slate-100 ${uiLanguage === 'km' ? 'font-khmer' : ''}`}
            >
              {t.recentActivityFeed}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Your last 5 learning actions across typing drills, flashcards, vocabulary, quizzes,
              and writing
            </p>
          </div>
          {recentFeed.length > 0 && (
            <button
              type="button"
              onClick={() => setPage('analytics')}
              className={`text-xs font-medium text-sky-600 dark:text-sky-400 hover:underline whitespace-nowrap shrink-0 ${uiLanguage === 'km' ? 'font-khmer' : ''}`}
            >
              {t.viewFullAnalytics}
            </button>
          )}
        </div>

        {recentFeed.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-200 dark:border-slate-800 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
                No learning actions logged yet
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Complete a typing drill, learn words with flashcards, add new vocabulary, or check a
                sentence with AI and your last 5 milestones will appear here automatically.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setPage('typing')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-xs font-medium whitespace-nowrap self-start sm:self-auto shrink-0"
            >
              Start a Practice Drill
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        ) : (
          <ul
            data-testid="recent-activity-feed"
            className="divide-y divide-slate-100 dark:divide-slate-800"
          >
            {recentFeed.map((item) => {
              const meta = ACTIVITY_ICON[item.category];
              const Icon = meta.icon;
              return (
                <li key={item.id}>
                  <button
                    type="button"
                    onClick={() => setPage(item.targetPage)}
                    className="w-full py-3.5 flex items-start sm:items-center justify-between gap-3 text-left group hover:bg-slate-50/70 dark:hover:bg-slate-800/40 -mx-2 px-2 rounded-lg transition-colors"
                  >
                    <div className="flex items-start sm:items-center gap-3 min-w-0 flex-1">
                      <span
                        className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 mt-0.5 sm:mt-0 ${meta.tone}`}
                        aria-hidden="true"
                      >
                        <Icon className="w-4 h-4" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-medium leading-snug text-slate-900 dark:text-slate-100 group-hover:text-sky-700 dark:group-hover:text-sky-400 transition-colors sm:truncate">
                          {item.headline}
                        </p>
                        <p className="text-xs text-slate-500 dark:text-slate-400 font-mono-num mt-0.5 leading-relaxed sm:truncate">
                          {meta.label} · {item.subtext}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0 text-xs text-slate-400 dark:text-slate-500 font-mono-num whitespace-nowrap pt-0.5 sm:pt-0">
                      <span>{item.relativeTime}</span>
                      <ArrowRight className="w-3.5 h-3.5 hidden sm:block opacity-0 group-hover:opacity-100 transition-opacity text-sky-600 dark:text-sky-400" />
                    </div>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
