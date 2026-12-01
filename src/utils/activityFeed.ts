import type {
  Lesson,
  NavPage,
  StudyActivityLog,
  TypingSession,
  VocabularyItem,
} from '../types/vocab';

export type FeedActionCategory =
  | 'typing'
  | 'vocabulary'
  | 'review'
  | 'listening'
  | 'quiz'
  | 'writing';

export interface ActivityFeedItem {
  id: string;
  category: FeedActionCategory;
  headline: string;
  subtext: string;
  timestamp: string;
  relativeTime: string;
  targetPage: NavPage;
}

export function formatRelativeTime(isoTimestamp: string, now: Date = new Date()): string {
  const ts = new Date(isoTimestamp).getTime();
  if (Number.isNaN(ts)) return isoTimestamp;
  const diffSec = Math.max(0, Math.floor((now.getTime() - ts) / 1000));
  if (diffSec < 60) return 'Just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHrs = Math.floor(diffMin / 60);
  if (diffHrs < 24) return `${diffHrs}h ago`;
  const diffDays = Math.floor(diffHrs / 24);
  if (diffDays === 1) return 'Yesterday';
  if (diffDays < 7) return `${diffDays}d ago`;
  return new Date(ts).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

function resolveSharedLessonName(
  lessonIdsList: string[][],
  lessonsById: Map<string, Lesson>
): string | null {
  if (lessonIdsList.length === 0) return null;
  const first = lessonIdsList[0];
  if (!first || first.length === 0) return null;
  const shared = first.find((lid) => lessonIdsList.every((arr) => arr.includes(lid)));
  if (!shared) return null;
  return lessonsById.get(shared)?.name ?? null;
}

function formatDurationLabel(seconds: number): string {
  if (seconds < 60) return `${Math.max(1, Math.round(seconds))}s`;
  const mins = Math.max(1, Math.round(seconds / 60));
  return `${mins} min`;
}

function groupByTimeWindow<T>(
  sortedDesc: T[],
  getTimeMs: (item: T) => number,
  canMerge: (a: T, b: T) => boolean,
  windowMs: number
): T[][] {
  const groups: T[][] = [];
  for (const item of sortedDesc) {
    const lastGroup = groups[groups.length - 1];
    if (lastGroup) {
      const anchor = lastGroup[lastGroup.length - 1];
      const delta = Math.abs(getTimeMs(anchor) - getTimeMs(item));
      if (delta <= windowMs && canMerge(anchor, item)) {
        lastGroup.push(item);
        continue;
      }
    }
    groups.push([item]);
  }
  return groups;
}

/**
 * Builds a concise, human-readable recent learning activity feed from real user data,
 * returning at most `limit` (default 5) actions sorted newest-first.
 */
export function buildRecentActivityFeed(params: {
  activities: StudyActivityLog[];
  lessons: Lesson[];
  vocabulary: VocabularyItem[];
  typingSessions?: TypingSession[];
  limit?: number;
  now?: Date;
}): ActivityFeedItem[] {
  const {
    activities,
    lessons,
    vocabulary,
    typingSessions = [],
    limit = 5,
    now = new Date(),
  } = params;

  const lessonsById = new Map(lessons.map((l) => [l.id, l]));
  const vocabById = new Map(vocabulary.map((v) => [v.id, v]));
  const items: ActivityFeedItem[] = [];

  // 1. Group newly added personal vocabulary bursts (within 10 minutes) into "Learned/Added N new words"
  const personalWords = vocabulary
    .filter((v) => !v.isStarter && Boolean(v.createdAt))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  const vocabBursts = groupByTimeWindow(
    personalWords,
    (v) => new Date(v.createdAt).getTime(),
    () => true,
    10 * 60 * 1000
  );

  for (const burst of vocabBursts) {
    const latest = burst[0];
    const sharedLesson = resolveSharedLessonName(
      burst.map((v) => v.lessonIds),
      lessonsById
    );
    const count = burst.length;
    const headline =
      count === 1
        ? sharedLesson
          ? `Added new word "${latest.word}" to ${sharedLesson}`
          : `Added new word "${latest.word}"`
        : sharedLesson
          ? `Added ${count} new words to ${sharedLesson}`
          : `Added ${count} new words to your library`;

    const sampleWords = burst
      .slice(0, 3)
      .map((v) => v.word)
      .join(', ');
    const subtext =
      count === 1
        ? `${latest.partOfSpeech} · CEFR ${latest.difficultyLevel}`
        : `${sampleWords}${count > 3 ? ` +${count - 3} more` : ''}`;

    items.push({
      id: `feed-vocab-${latest.id}`,
      category: 'vocabulary',
      headline,
      subtext,
      timestamp: latest.createdAt,
      relativeTime: formatRelativeTime(latest.createdAt, now),
      targetPage: 'vocabulary',
    });
  }

  // 2. Group consecutive study activities of the same type within a 15-minute window
  const sortedActivities = [...activities].sort((a, b) =>
    b.createdAt.localeCompare(a.createdAt)
  );

  const activityGroups = groupByTimeWindow(
    sortedActivities,
    (a) => new Date(a.createdAt).getTime(),
    (a, b) => a.type === b.type && a.type !== 'typing' && a.type !== 'writing',
    15 * 60 * 1000
  );

  for (const group of activityGroups) {
    const latest = group[0];
    const totalCorrect = group.reduce((s, a) => s + a.correctCount, 0);
    const totalIncorrect = group.reduce((s, a) => s + a.incorrectCount, 0);
    const totalItems = group.reduce((s, a) => s + a.itemsPracticed, 0);
    const totalDuration = group.reduce((s, a) => s + a.durationSeconds, 0);
    const totalAttempts = totalCorrect + totalIncorrect;
    const accuracy =
      totalAttempts > 0 ? Math.round((totalCorrect / totalAttempts) * 100) : null;

    if (latest.type === 'typing') {
      // Match completed typing session close to this timestamp to resolve lesson name if available
      const actMs = new Date(latest.createdAt).getTime();
      const matchedSession = typingSessions.find(
        (s) =>
          s.status === 'completed' &&
          s.completedAt &&
          Math.abs(new Date(s.completedAt).getTime() - actMs) <= 10_000
      );

      let headline = latest.details;
      if (matchedSession) {
        const lessonLists = matchedSession.wordProgress
          .map((wp) => vocabById.get(wp.vocabId)?.lessonIds ?? [])
          .filter((arr) => arr.length > 0);
        const sharedLesson = resolveSharedLessonName(lessonLists, lessonsById);
        if (sharedLesson) {
          headline = `Completed typing practice for ${sharedLesson}`;
        } else {
          const wordsList = matchedSession.wordProgress
            .map((w) => w.word)
            .slice(0, 2)
            .join(', ');
          headline = `Completed typing practice for ${wordsList}`;
        }
      } else if (latest.details.startsWith('Completed typing drill')) {
        headline = latest.details.replace('Completed typing drill', 'Completed typing practice');
      }

      items.push({
        id: `feed-act-${latest.id}`,
        category: 'typing',
        headline,
        subtext: `${totalCorrect} correct ${totalCorrect === 1 ? 'rep' : 'reps'}${
          accuracy !== null ? ` · ${accuracy}% accuracy` : ''
        } · ${formatDurationLabel(totalDuration)}`,
        timestamp: latest.createdAt,
        relativeTime: formatRelativeTime(latest.createdAt, now),
        targetPage: 'typing',
      });
      continue;
    }

    if (latest.type === 'review' || latest.type === 'flashcard') {
      const count = Math.max(group.length, totalItems);
      const singleWordMatch = latest.details.match(/"([^"]+)"/);
      const headline =
        count === 1
          ? singleWordMatch
            ? `Learned "${singleWordMatch[1]}" via flashcards`
            : latest.details.replace(/^Reviewed\s+/i, 'Learned ')
          : `Learned ${count} words via flashcards`;
      items.push({
        id: `feed-act-${latest.id}`,
        category: 'review',
        headline,
        subtext: `${totalCorrect} recalled${
          totalIncorrect > 0 ? ` · ${totalIncorrect} to repeat` : ''
        } · ${formatDurationLabel(totalDuration)}`,
        timestamp: latest.createdAt,
        relativeTime: formatRelativeTime(latest.createdAt, now),
        targetPage: 'flashcards',
      });
      continue;
    }

    if (latest.type === 'listening') {
      const count = Math.max(group.length, totalItems);
      const headline =
        count === 1
          ? latest.details
          : `Completed ${count} listening dictation exercises`;
      items.push({
        id: `feed-act-${latest.id}`,
        category: 'listening',
        headline,
        subtext: `${totalCorrect}/${totalAttempts || count} accurate · ${formatDurationLabel(
          totalDuration
        )}`,
        timestamp: latest.createdAt,
        relativeTime: formatRelativeTime(latest.createdAt, now),
        targetPage: 'listening',
      });
      continue;
    }

    if (latest.type === 'quiz') {
      if (latest.details.startsWith('Reading Story:')) {
        const storyTitle = latest.details.replace(/^Reading Story:\s*/i, '').trim();
        items.push({
          id: `feed-act-${latest.id}`,
          category: 'quiz',
          headline: `Completed reading story ${storyTitle}`,
          subtext: `${totalCorrect}/${totalAttempts || totalItems} comprehension correct${
            accuracy !== null ? ` (${accuracy}%)` : ''
          } · ${formatDurationLabel(totalDuration)}`,
          timestamp: latest.createdAt,
          relativeTime: formatRelativeTime(latest.createdAt, now),
          targetPage: 'reading',
        });
        continue;
      }
      const count = Math.max(group.length, totalItems);
      const cleanedQuiz = latest.details.replace(/:\s*"([^"]+)"/, ' for "$1"');
      const headline =
        count === 1
          ? /^multiple-choice|fill-in|listening|khmer|spelling/i.test(cleanedQuiz)
            ? `Completed ${cleanedQuiz}`
            : `Completed vocabulary quiz: ${cleanedQuiz}`
          : `Completed ${count} vocabulary quiz questions`;
      items.push({
        id: `feed-act-${latest.id}`,
        category: 'quiz',
        headline,
        subtext: `${totalCorrect}/${totalAttempts || count} correct${
          accuracy !== null ? ` (${accuracy}%)` : ''
        } · ${formatDurationLabel(totalDuration)}`,
        timestamp: latest.createdAt,
        relativeTime: formatRelativeTime(latest.createdAt, now),
        targetPage: 'quiz',
      });
      continue;
    }

    if (latest.type === 'writing') {
      items.push({
        id: `feed-act-${latest.id}`,
        category: 'writing',
        headline: latest.details.startsWith('Rewrote')
          ? latest.details
          : `Completed ${latest.details.charAt(0).toLowerCase()}${latest.details.slice(1)}`,
        subtext: `${totalCorrect > 0 ? 'Grammatically correct' : 'AI grammar feedback saved'} · ${formatDurationLabel(
          totalDuration
        )}`,
        timestamp: latest.createdAt,
        relativeTime: formatRelativeTime(latest.createdAt, now),
        targetPage: 'writing',
      });
    }
  }

  // Sort all unified learning actions newest-first and cap to `limit` (5)
  items.sort((a, b) => b.timestamp.localeCompare(a.timestamp));
  return items.slice(0, Math.max(0, limit));
}
