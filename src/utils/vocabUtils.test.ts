import test from 'node:test';
import assert from 'node:assert/strict';
import {
  isValidImageUrl,
  findDuplicateVocabulary,
  exportVocabularyToCSV,
  parseVocabularyImport,
  calculateStudyStreak,
  computeRealAnalytics,
} from './vocabUtils';
import { STARTER_VOCABULARY } from '../data/starterData';
import type { StudyActivityLog } from '../types/vocab';

test('isValidImageUrl permits HTTPS and local assets while blocking javascript: and http:', () => {
  assert.equal(isValidImageUrl('https://upload.wikimedia.org/example.jpg'), true);
  assert.equal(isValidImageUrl('/src/assets/images/vocab_renovate_123.jpg'), true);
  assert.equal(isValidImageUrl('/api/uploads/abc.png'), true);
  assert.equal(isValidImageUrl('http://example.com/pic.jpg'), false);
  assert.equal(isValidImageUrl('javascript:alert(1)'), false);
  assert.equal(isValidImageUrl('/api/uploads/../../etc/passwd'), false);
  assert.equal(isValidImageUrl(null), false);
});

test('findDuplicateVocabulary catches duplicates and allows separate meanings when senseLabel differs', () => {
  const dup = findDuplicateVocabulary(STARTER_VOCABULARY, 'renovate', 'verb');
  assert.ok(dup);
  assert.equal(dup?.word, 'Renovate');

  const distinctPos = findDuplicateVocabulary(STARTER_VOCABULARY, 'renovate', 'noun');
  assert.equal(distinctPos, undefined);

  const distinctSense = findDuplicateVocabulary(STARTER_VOCABULARY, 'renovate', 'verb', 'metaphorical');
  assert.equal(distinctSense, undefined);
});

test('CSV export and import round-trip preserves vocabulary entries', () => {
  const subset = STARTER_VOCABULARY.slice(0, 2);
  const csv = exportVocabularyToCSV(subset);
  const parsed = parseVocabularyImport(csv, 'csv', 'lesson-1');
  assert.equal(parsed.errors.length, 0);
  assert.equal(parsed.items.length, 2);
  assert.equal(parsed.items[0].word, 'Renovate');
  assert.equal(parsed.items[1].word, 'Infrastructure');
  assert.equal(parsed.items[0].khmerMeaning, subset[0].khmerMeaning);
});

test('calculateStudyStreak and computeRealAnalytics return zeros with no fake user stats', () => {
  const today = new Date('2026-11-27T12:00:00.000Z');
  const emptyStats = computeRealAnalytics({
    vocabulary: STARTER_VOCABULARY,
    typingSessions: [],
    writingSubmissions: [],
    activities: [],
    today,
  });

  assert.equal(emptyStats.starterVocabCount, 10);
  assert.equal(emptyStats.userAddedVocabCount, 0);
  assert.equal(emptyStats.totalTypingRepetitions, 0);
  assert.equal(emptyStats.typingAccuracy, null);
  assert.equal(emptyStats.writingAccuracy, null);
  assert.equal(emptyStats.streakDays, 0);

  const logs: StudyActivityLog[] = [
    {
      id: 'a1',
      date: '2026-11-27',
      type: 'typing',
      durationSeconds: 180,
      itemsPracticed: 10,
      correctCount: 10,
      incorrectCount: 0,
      details: 'Typing session',
      createdAt: '2026-11-27T10:00:00.000Z',
    },
    {
      id: 'a2',
      date: '2026-11-26',
      type: 'flashcard',
      durationSeconds: 120,
      itemsPracticed: 5,
      correctCount: 5,
      incorrectCount: 0,
      details: 'Flashcards',
      createdAt: '2026-11-26T10:00:00.000Z',
    },
  ];
  assert.equal(calculateStudyStreak(logs, today), 2);
});
