import test from 'node:test';
import assert from 'node:assert/strict';
import { buildRecentActivityFeed, formatRelativeTime } from './activityFeed.ts';
import { STARTER_LESSONS, STARTER_VOCABULARY } from '../data/starterData.ts';
import type { StudyActivityLog, TypingSession, VocabularyItem } from '../types/vocab.ts';

test('buildRecentActivityFeed returns at most 5 items sorted newest-first', () => {
  const now = new Date('2026-11-27T12:00:00.000Z');
  const activities: StudyActivityLog[] = Array.from({ length: 7 }, (_, i) => ({
    id: `act-${i}`,
    date: '2026-11-27',
    type: 'writing',
    durationSeconds: 45,
    itemsPracticed: 1,
    correctCount: 1,
    incorrectCount: 0,
    details: `Sentence writing with "Word${i}"`,
    // Spaced 30 minutes apart so each is a distinct action
    createdAt: new Date(now.getTime() - (i + 1) * 30 * 60 * 1000).toISOString(),
  }));

  const feed = buildRecentActivityFeed({
    activities,
    lessons: STARTER_LESSONS,
    vocabulary: STARTER_VOCABULARY,
    limit: 5,
    now,
  });

  assert.equal(feed.length, 5);
  assert.match(feed[0].headline, /Word0/);
  assert.match(feed[4].headline, /Word4/);
});

test('buildRecentActivityFeed formats typing practice with lesson name and groups flashcard reviews + new words', () => {
  const now = new Date('2026-11-27T12:00:00.000Z');
  const lessonId = STARTER_LESSONS[0].id;

  const addedWords: VocabularyItem[] = Array.from({ length: 3 }, (_, i) => ({
    ...STARTER_VOCABULARY[0],
    id: `custom-${i}`,
    word: `CustomWord${i}`,
    isStarter: false,
    lessonIds: [lessonId],
    createdAt: new Date(now.getTime() - (2 + i) * 60 * 1000).toISOString(),
  }));

  const typingCompletedAt = new Date(now.getTime() - 25 * 60 * 1000).toISOString();
  const typingSession: TypingSession = {
    id: 'typing-1',
    mode: 'copy',
    targetPerWord: 50,
    wordProgress: [
      {
        vocabId: STARTER_VOCABULARY[0].id,
        word: STARTER_VOCABULARY[0].word,
        target: 50,
        correctCount: 50,
        incorrectCount: 2,
        completed: true,
      },
    ],
    currentWordIndex: 0,
    totalCorrect: 50,
    totalIncorrect: 2,
    elapsedSeconds: 120,
    startedAt: new Date(now.getTime() - 27 * 60 * 1000).toISOString(),
    updatedAt: typingCompletedAt,
    completedAt: typingCompletedAt,
    status: 'completed',
    settings: {
      caseSensitive: false,
      showWord: true,
      autoPlayAudio: false,
      randomOrder: false,
      soundFeedback: true,
      disablePaste: true,
      accent: 'en-US',
    },
  };

  const activities: StudyActivityLog[] = [
    {
      id: 'act-typing',
      date: '2026-11-27',
      type: 'typing',
      durationSeconds: 120,
      itemsPracticed: 50,
      correctCount: 50,
      incorrectCount: 2,
      details: 'Completed typing drill (Renovate)',
      createdAt: typingCompletedAt,
    },
    {
      id: 'act-rev-1',
      date: '2026-11-27',
      type: 'review',
      durationSeconds: 15,
      itemsPracticed: 1,
      correctCount: 1,
      incorrectCount: 0,
      details: 'Reviewed "Renovate" (good)',
      createdAt: new Date(now.getTime() - 60 * 60 * 1000).toISOString(),
    },
    {
      id: 'act-rev-2',
      date: '2026-11-27',
      type: 'review',
      durationSeconds: 20,
      itemsPracticed: 1,
      correctCount: 1,
      incorrectCount: 0,
      details: 'Reviewed "Infrastructure" (easy)',
      createdAt: new Date(now.getTime() - 61 * 60 * 1000).toISOString(),
    },
  ];

  const feed = buildRecentActivityFeed({
    activities,
    lessons: STARTER_LESSONS,
    vocabulary: [...addedWords, ...STARTER_VOCABULARY],
    typingSessions: [typingSession],
    now,
  });

  assert.equal(feed.length, 3);
  assert.equal(feed[0].headline, 'Added 3 new words to Urban Tales and Planning');
  assert.equal(feed[1].headline, 'Completed typing practice for Urban Tales and Planning');
  assert.equal(feed[2].headline, 'Learned 2 words via flashcards');
  assert.equal(formatRelativeTime(new Date(now.getTime() - 25 * 60 * 1000).toISOString(), now), '25m ago');
});
