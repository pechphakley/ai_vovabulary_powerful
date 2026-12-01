import test from 'node:test';
import assert from 'node:assert/strict';
import {
  scoreReadingQuiz,
  STARTER_READING_STORY,
  tokenizeParagraphWithTargets,
} from './readingUtils';

test('tokenizeParagraphWithTargets highlights base and inflected target words without altering text', () => {
  const paragraph =
    'Planners renovated the district and improved local infrastructure for thriving communities.';
  const vocab = [
    { id: 'v1', word: 'Renovate' },
    { id: 'v2', word: 'Improve' },
    { id: 'v3', word: 'Infrastructure' },
    { id: 'v4', word: 'Community' },
  ];

  const tokens = tokenizeParagraphWithTargets(paragraph, vocab);
  const reconstructed = tokens.map((t) => t.text).join('');
  assert.equal(reconstructed, paragraph);

  const matchedIds = tokens.filter((t) => t.matchedVocabId).map((t) => t.matchedVocabId);
  assert.deepEqual(matchedIds, ['v1', 'v2', 'v3', 'v4']);
});

test('scoreReadingQuiz calculates exact score and answeredAll status', () => {
  const questions = STARTER_READING_STORY.questions;

  const partial = scoreReadingQuiz(questions, { 0: questions[0].correctIndex });
  assert.equal(partial.answeredAll, false);
  assert.equal(partial.correct, 1);
  assert.equal(partial.total, 3);

  const perfect = scoreReadingQuiz(questions, {
    0: questions[0].correctIndex,
    1: questions[1].correctIndex,
    2: questions[2].correctIndex,
  });
  assert.equal(perfect.answeredAll, true);
  assert.equal(perfect.correct, 3);
  assert.equal(perfect.percentage, 100);
});
