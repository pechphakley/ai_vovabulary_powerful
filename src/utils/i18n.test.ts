import test from 'node:test';
import assert from 'node:assert/strict';
import { getNavLabel, getUIStrings, UI_STRINGS } from './i18n';
import type { NavPage } from '../types/vocab';

test('i18n provides complete nav labels in both English and Khmer', () => {
  const pages: NavPage[] = [
    'dashboard',
    'lessons',
    'vocabulary',
    'generator',
    'flashcards',
    'reading',
    'typing',
    'listening',
    'quiz',
    'writing',
    'tutor',
    'review',
    'mistakes',
    'analytics',
    'settings',
  ];

  for (const p of pages) {
    assert.ok(getNavLabel('en', p).length > 0, `missing en label for ${p}`);
    assert.ok(getNavLabel('km', p).length > 0, `missing km label for ${p}`);
  }
});

test('getUIStrings switches cleanly between English and Khmer dictionaries', () => {
  assert.equal(getUIStrings('en').dashboardTitle, UI_STRINGS.en.dashboardTitle);
  assert.equal(getUIStrings('km').dashboardTitle, UI_STRINGS.km.dashboardTitle);
  assert.notEqual(getUIStrings('en').readingStudioTitle, getUIStrings('km').readingStudioTitle);
});
