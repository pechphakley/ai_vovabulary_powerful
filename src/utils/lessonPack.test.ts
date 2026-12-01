import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CURATED_LESSON_PACKS,
  parseLessonPack,
  parseWorkspaceBackup,
  serializeLessonPack,
  serializeWorkspaceBackup,
} from './lessonPack';
import { DEFAULT_USER_SETTINGS, STARTER_LESSONS, STARTER_VOCABULARY } from '../data/starterData';

test('serializeLessonPack and parseLessonPack round-trip lesson and vocabulary cleanly', () => {
  const lesson = STARTER_LESSONS[0];
  const words = STARTER_VOCABULARY.slice(0, 3);

  const json = serializeLessonPack(lesson, words);
  const parsed = parseLessonPack(json);

  assert.equal(parsed.kind, 'vocabmaster-lesson-pack');
  assert.equal(parsed.lesson.name, lesson.name);
  assert.equal(parsed.words.length, 3);
  assert.equal(parsed.words[0].word, words[0].word);
  assert.equal(parsed.words[0].khmerMeaning, words[0].khmerMeaning);
});

test('parseLessonPack rejects malformed JSON or empty word lists', () => {
  assert.throws(() => parseLessonPack('{not json}'), /Invalid JSON/);
  assert.throws(
    () => parseLessonPack(JSON.stringify({ lesson: { name: 'Empty' }, words: [] })),
    /at least one vocabulary word/
  );
});

test('serializeWorkspaceBackup and parseWorkspaceBackup round-trip full workspace state', () => {
  const json = serializeWorkspaceBackup({
    lessons: STARTER_LESSONS,
    vocabulary: STARTER_VOCABULARY,
    mistakes: [],
    writingSubmissions: [],
    typingSessions: [],
    activities: [],
    settings: DEFAULT_USER_SETTINGS,
  });

  const restored = parseWorkspaceBackup(json);
  assert.equal(restored.kind, 'vocabmaster-workspace-backup');
  assert.equal(restored.lessons.length, STARTER_LESSONS.length);
  assert.equal(restored.vocabulary.length, STARTER_VOCABULARY.length);
});

test('CURATED_LESSON_PACKS contain rich bilingual entries ready for 1-click install', () => {
  assert.ok(CURATED_LESSON_PACKS.length >= 2);
  for (const pack of CURATED_LESSON_PACKS) {
    assert.ok(pack.lesson.name.length > 0);
    assert.ok(pack.words.length >= 5);
    for (const w of pack.words) {
      assert.ok(w.word.length > 0);
      assert.ok(w.khmerMeaning.length > 0);
      assert.ok(w.exampleSentences.length >= 3);
    }
  }
});
