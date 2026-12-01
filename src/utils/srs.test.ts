import test from 'node:test';
import assert from 'node:assert/strict';
import { reviewCard, isDueForReview, getSRSCounts } from './srs';
import type { SRSData, VocabularyItem } from '../types/vocab';
import { STARTER_VOCABULARY } from '../data/starterData';

function baseSRS(): SRSData {
  return {
    status: 'new',
    intervalDays: 0,
    easeFactor: 2.5,
    repetitions: 0,
    lapses: 0,
    nextReviewAt: '2026-01-01T00:00:00.000Z',
    lastReviewedAt: null,
    history: [],
  };
}

test('SRS progresses along 1 -> 3 -> 7 -> 14 -> 30 days on Good ratings', () => {
  const t0 = new Date('2026-11-27T10:00:00.000Z');
  const r1 = reviewCard(baseSRS(), 'good', t0);
  assert.equal(r1.intervalDays, 1);
  assert.equal(r1.status, 'learning');

  const r2 = reviewCard(r1, 'good', t0);
  assert.equal(r2.intervalDays, 3);
  assert.equal(r2.status, 'reviewing');

  const r3 = reviewCard(r2, 'good', t0);
  assert.equal(r3.intervalDays, 7);
  assert.equal(r3.status, 'reviewing');

  const r4 = reviewCard(r3, 'good', t0);
  assert.equal(r4.intervalDays, 14);
  assert.equal(r4.status, 'mastered');

  const r5 = reviewCard(r4, 'good', t0);
  assert.equal(r5.intervalDays, 30);
  assert.equal(r5.status, 'mastered');
});

test('SRS Again resets interval to same day (0 days) and increments lapses', () => {
  const t0 = new Date('2026-11-27T10:00:00.000Z');
  const mastered: SRSData = {
    ...baseSRS(),
    status: 'mastered',
    intervalDays: 14,
    repetitions: 4,
    easeFactor: 2.5,
  };
  const afterAgain = reviewCard(mastered, 'again', t0);
  assert.equal(afterAgain.intervalDays, 0);
  assert.equal(afterAgain.repetitions, 0);
  assert.equal(afterAgain.lapses, 1);
  assert.equal(afterAgain.status, 'learning');
  assert.equal(afterAgain.easeFactor, 2.3);
  assert.equal(afterAgain.history.length, 1);
});

test('isDueForReview and getSRSCounts accurately track due and mastered words', () => {
  const now = new Date('2026-11-27T12:00:00.000Z');
  const futureItem: VocabularyItem = {
    ...STARTER_VOCABULARY[0],
    srs: reviewCard(baseSRS(), 'easy', now),
  };
  assert.equal(isDueForReview(futureItem, now), false);

  const dueItem: VocabularyItem = {
    ...STARTER_VOCABULARY[1],
    isDifficult: true,
  };
  assert.equal(isDueForReview(dueItem, now), true);

  const counts = getSRSCounts([futureItem, dueItem], now);
  assert.equal(counts.dueCount, 1);
  assert.equal(counts.newCount, 1);
  assert.equal(counts.reviewingCount, 1);
  assert.equal(counts.difficultCount, 1);
});
