import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createTypingSession,
  evaluateTypingAttempt,
  computeTypingMetrics,
  validateRepetitionTarget,
  DEFAULT_TYPING_SETTINGS,
} from './typingEngine';
import { STARTER_VOCABULARY } from '../data/starterData';

test('validateRepetitionTarget accepts 1..1000 including 50 and 70 and rejects invalid values', () => {
  assert.equal(validateRepetitionTarget(50).valid, true);
  assert.equal(validateRepetitionTarget(70).valid, true);
  assert.equal(validateRepetitionTarget(1).valid, true);
  assert.equal(validateRepetitionTarget(1000).valid, true);
  assert.equal(validateRepetitionTarget(0).valid, false);
  assert.equal(validateRepetitionTarget(1001).valid, false);
  assert.equal(validateRepetitionTarget(12.5).valid, false);
});

test('incorrect typing attempts never increase correct count toward 70-rep target', () => {
  const infra = STARTER_VOCABULARY.find((v) => v.word === 'Infrastructure')!;
  let session = createTypingSession({
    id: 'test-session-70',
    words: [infra],
    targetPerWord: 70,
    mode: 'copy',
    settings: DEFAULT_TYPING_SETTINGS,
  });

  const wrong1 = evaluateTypingAttempt(session, 'Infrastructur');
  assert.equal(wrong1.isCorrect, false);
  assert.equal(wrong1.nextSession.totalCorrect, 0);
  assert.equal(wrong1.nextSession.totalIncorrect, 1);
  assert.equal(wrong1.nextSession.wordProgress[0].correctCount, 0);
  assert.equal(wrong1.nextSession.wordProgress[0].incorrectCount, 1);

  const right1 = evaluateTypingAttempt(wrong1.nextSession, 'infrastructure');
  assert.equal(right1.isCorrect, true);
  assert.equal(right1.nextSession.totalCorrect, 1);
  assert.equal(right1.nextSession.totalIncorrect, 1);
  assert.equal(right1.nextSession.wordProgress[0].correctCount, 1);

  const metrics = computeTypingMetrics(right1.nextSession);
  assert.equal(metrics.currentRemaining, 69);
  assert.equal(metrics.accuracyPercent, 50);
});

test('case-sensitive setting strictly checks capitalization and multi-word sessions advance cleanly', () => {
  const words = STARTER_VOCABULARY.slice(0, 2); // Renovate, Infrastructure
  let session = createTypingSession({
    id: 'test-multi',
    words,
    targetPerWord: 2,
    mode: 'memory',
    settings: { ...DEFAULT_TYPING_SETTINGS, caseSensitive: true, randomOrder: false },
  });

  // Lowercase fails when caseSensitive is true
  const wrongCase = evaluateTypingAttempt(session, 'renovate');
  assert.equal(wrongCase.isCorrect, false);
  session = wrongCase.nextSession;

  // Two exact matches finish Renovate and advance to Infrastructure
  session = evaluateTypingAttempt(session, 'Renovate').nextSession;
  const r2 = evaluateTypingAttempt(session, 'Renovate');
  assert.equal(r2.wordJustCompleted, true);
  assert.equal(r2.sessionJustCompleted, false);
  assert.equal(r2.nextSession.currentWordIndex, 1);

  session = evaluateTypingAttempt(r2.nextSession, 'Infrastructure').nextSession;
  const finish = evaluateTypingAttempt(session, 'Infrastructure');
  assert.equal(finish.sessionJustCompleted, true);
  assert.equal(finish.nextSession.status, 'completed');
  assert.ok(finish.nextSession.completedAt !== null);
});
