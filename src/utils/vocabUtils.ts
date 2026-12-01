import type {
  CEFRLevel,
  GeneratedVocabDraft,
  StudyActivityLog,
  TypingSession,
  VocabularyItem,
  WritingSubmission,
} from '../types/vocab';

export function isValidImageUrl(url: string | null | undefined): boolean {
  if (!url) return false;
  const trimmed = url.trim();
  // Allow bundled local static assets generated at build time or uploaded local routes
  if (trimmed.startsWith('/src/assets/images/') || trimmed.startsWith('/api/uploads/')) {
    return !trimmed.includes('..');
  }
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export function findDuplicateVocabulary(
  existing: VocabularyItem[],
  word: string,
  partOfSpeech?: string,
  senseLabel?: string
): VocabularyItem | undefined {
  const normWord = word.trim().toLowerCase();
  const normPos = (partOfSpeech || '').trim().toLowerCase();
  const normSense = (senseLabel || '').trim().toLowerCase();

  return existing.find((item) => {
    if (item.word.trim().toLowerCase() !== normWord) return false;
    // If senseLabel is specified and differs, allow distinct meaning
    if (normSense && (item.senseLabel || '').trim().toLowerCase() !== normSense) {
      return false;
    }
    if (normPos && item.partOfSpeech.trim().toLowerCase() !== normPos) {
      return false;
    }
    return true;
  });
}

export function mergeVocabularyEntry(
  existing: VocabularyItem,
  incoming: GeneratedVocabDraft,
  lessonIdsToAdd: string[] = []
): VocabularyItem {
  const dedupe = (arr: string[]) =>
    Array.from(new Set(arr.map((s) => s.trim()).filter(Boolean)));

  return {
    ...existing,
    ipa: {
      us: incoming.ipa.us || existing.ipa.us,
      uk: incoming.ipa.uk || existing.ipa.uk,
    },
    syllables: incoming.syllables.length ? incoming.syllables : existing.syllables,
    stress: incoming.stress || existing.stress,
    simpleEnglishDefinition:
      incoming.simpleEnglishDefinition || existing.simpleEnglishDefinition,
    khmerMeaning: incoming.khmerMeaning || existing.khmerMeaning,
    exampleSentences: dedupe([...existing.exampleSentences, ...incoming.exampleSentences]),
    synonyms: dedupe([...existing.synonyms, ...incoming.synonyms]),
    antonyms: dedupe([...existing.antonyms, ...incoming.antonyms]),
    wordFamily: dedupe([...existing.wordFamily, ...incoming.wordFamily]),
    commonCollocations: dedupe([
      ...existing.commonCollocations,
      ...incoming.commonCollocations,
    ]),
    imageUrl: incoming.imageUrl || existing.imageUrl,
    imageDescription: incoming.imageDescription || existing.imageDescription,
    difficultyLevel: incoming.difficultyLevel || existing.difficultyLevel,
    category: incoming.category || existing.category,
    commonMistakes:
      incoming.commonMistakes.length > 0
        ? incoming.commonMistakes
        : existing.commonMistakes,
    lessonIds: dedupe([...existing.lessonIds, ...lessonIdsToAdd]),
    updatedAt: new Date().toISOString(),
  };
}

function escapeCsvCell(value: string): string {
  const str = String(value ?? '');
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function exportVocabularyToCSV(items: VocabularyItem[]): string {
  const headers = [
    'word',
    'partOfSpeech',
    'ipaUS',
    'ipaUK',
    'difficultyLevel',
    'category',
    'simpleEnglishDefinition',
    'khmerMeaning',
    'exampleSentences',
    'synonyms',
    'antonyms',
    'wordFamily',
    'commonCollocations',
    'imageUrl',
  ];

  const rows = items.map((item) =>
    [
      item.word,
      item.partOfSpeech,
      item.ipa.us,
      item.ipa.uk,
      item.difficultyLevel,
      item.category,
      item.simpleEnglishDefinition,
      item.khmerMeaning,
      item.exampleSentences.join(' | '),
      item.synonyms.join('; '),
      item.antonyms.join('; '),
      item.wordFamily.join('; '),
      item.commonCollocations.join('; '),
      item.imageUrl ?? '',
    ]
      .map(escapeCsvCell)
      .join(',')
  );

  return [headers.join(','), ...rows].join('\n');
}

function parseCsvLine(line: string): string[] {
  const cells: string[] = [];
  let current = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (inQuotes) {
      if (ch === '"' && line[i + 1] === '"') {
        current += '"';
        i += 1;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        current += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      cells.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  cells.push(current.trim());
  return cells;
}

const VALID_CEFR: CEFRLevel[] = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'];

export function parseVocabularyImport(
  rawText: string,
  format: 'json' | 'csv',
  defaultLessonId?: string
): { items: VocabularyItem[]; errors: string[] } {
  const errors: string[] = [];
  const items: VocabularyItem[] = [];
  const nowIso = new Date().toISOString();

  if (format === 'json') {
    try {
      const parsed = JSON.parse(rawText);
      const list = Array.isArray(parsed) ? parsed : [parsed];
      list.forEach((raw, idx) => {
        if (!raw || typeof raw.word !== 'string' || !raw.word.trim()) {
          errors.push(`Row ${idx + 1}: Missing valid "word" field.`);
          return;
        }
        const level = VALID_CEFR.includes(raw.difficultyLevel) ? raw.difficultyLevel : 'B1';
        items.push({
          id: `imp-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 7)}`,
          word: raw.word.trim(),
          partOfSpeech: typeof raw.partOfSpeech === 'string' && raw.partOfSpeech.trim() ? raw.partOfSpeech.trim() : 'noun',
          ipa: {
            us: raw.ipa?.us || '',
            uk: raw.ipa?.uk || '',
          },
          syllables: Array.isArray(raw.syllables) ? raw.syllables.map(String) : [raw.word.trim()],
          stress: typeof raw.stress === 'number' ? raw.stress : 1,
          simpleEnglishDefinition: String(raw.simpleEnglishDefinition || 'No English definition provided.'),
          khmerMeaning: String(raw.khmerMeaning || ''),
          exampleSentences: Array.isArray(raw.exampleSentences) ? raw.exampleSentences.map(String) : [],
          synonyms: Array.isArray(raw.synonyms) ? raw.synonyms.map(String) : [],
          antonyms: Array.isArray(raw.antonyms) ? raw.antonyms.map(String) : [],
          wordFamily: Array.isArray(raw.wordFamily) ? raw.wordFamily.map(String) : [raw.word.trim()],
          commonCollocations: Array.isArray(raw.commonCollocations) ? raw.commonCollocations.map(String) : [],
          imageUrl: isValidImageUrl(raw.imageUrl) ? raw.imageUrl : null,
          imageDescription: String(raw.imageDescription || raw.word.trim()),
          difficultyLevel: level,
          category: String(raw.category || 'General'),
          commonMistakes: Array.isArray(raw.commonMistakes) ? raw.commonMistakes : [],
          lessonIds: Array.isArray(raw.lessonIds)
            ? raw.lessonIds.map(String)
            : defaultLessonId
              ? [defaultLessonId]
              : [],
          bookmarked: Boolean(raw.bookmarked),
          isDifficult: Boolean(raw.isDifficult),
          isStarter: false,
          srs: {
            status: 'new',
            intervalDays: 0,
            easeFactor: 2.5,
            repetitions: 0,
            lapses: 0,
            nextReviewAt: nowIso,
            lastReviewedAt: null,
            history: [],
          },
          createdAt: nowIso,
          updatedAt: nowIso,
        });
      });
    } catch {
      errors.push('Invalid JSON syntax. Please check your file.');
    }
    return { items, errors };
  }

  // CSV parsing
  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length < 2) {
    return { items: [], errors: ['CSV must include a header row and at least one vocabulary row.'] };
  }
  const headers = parseCsvLine(lines[0]).map((h) => h.toLowerCase());
  const wordIdx = headers.indexOf('word');
  if (wordIdx === -1) {
    return { items: [], errors: ['CSV header must contain a "word" column.'] };
  }

  const getCol = (cells: string[], name: string) => {
    const idx = headers.indexOf(name.toLowerCase());
    return idx >= 0 ? (cells[idx] ?? '') : '';
  };

  for (let i = 1; i < lines.length; i += 1) {
    const cells = parseCsvLine(lines[i]);
    const word = cells[wordIdx]?.trim();
    if (!word) {
      errors.push(`Line ${i + 1}: Empty word skipped.`);
      continue;
    }
    const rawLevel = getCol(cells, 'difficultyLevel').toUpperCase() as CEFRLevel;
    const level = VALID_CEFR.includes(rawLevel) ? rawLevel : 'B1';
    const rawImage = getCol(cells, 'imageUrl');

    items.push({
      id: `csv-${Date.now()}-${i}-${Math.random().toString(36).slice(2, 6)}`,
      word,
      partOfSpeech: getCol(cells, 'partOfSpeech') || 'noun',
      ipa: {
        us: getCol(cells, 'ipaUS'),
        uk: getCol(cells, 'ipaUK'),
      },
      syllables: [word],
      stress: 1,
      simpleEnglishDefinition: getCol(cells, 'simpleEnglishDefinition') || 'Imported vocabulary item.',
      khmerMeaning: getCol(cells, 'khmerMeaning'),
      exampleSentences: getCol(cells, 'exampleSentences')
        .split('|')
        .map((s) => s.trim())
        .filter(Boolean),
      synonyms: getCol(cells, 'synonyms')
        .split(';')
        .map((s) => s.trim())
        .filter(Boolean),
      antonyms: getCol(cells, 'antonyms')
        .split(';')
        .map((s) => s.trim())
        .filter(Boolean),
      wordFamily: getCol(cells, 'wordFamily')
        .split(';')
        .map((s) => s.trim())
        .filter(Boolean),
      commonCollocations: getCol(cells, 'commonCollocations')
        .split(';')
        .map((s) => s.trim())
        .filter(Boolean),
      imageUrl: isValidImageUrl(rawImage) ? rawImage : null,
      imageDescription: word,
      difficultyLevel: level,
      category: getCol(cells, 'category') || 'General',
      commonMistakes: [],
      lessonIds: defaultLessonId ? [defaultLessonId] : [],
      bookmarked: false,
      isDifficult: false,
      isStarter: false,
      srs: {
        status: 'new',
        intervalDays: 0,
        easeFactor: 2.5,
        repetitions: 0,
        lapses: 0,
        nextReviewAt: nowIso,
        lastReviewedAt: null,
        history: [],
      },
      createdAt: nowIso,
      updatedAt: nowIso,
    });
  }

  return { items, errors };
}

export function calculateStudyStreak(activities: StudyActivityLog[], today: Date = new Date()): number {
  if (activities.length === 0) return 0;
  const uniqueDates = new Set(activities.map((a) => a.date));
  let streak = 0;
  const cursor = new Date(today.getFullYear(), today.getMonth(), today.getDate());

  const formatYMD = (d: Date) => {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  };

  // If user hasn't studied today yet, check if yesterday continues the streak
  if (!uniqueDates.has(formatYMD(cursor))) {
    cursor.setDate(cursor.getDate() - 1);
  }

  while (uniqueDates.has(formatYMD(cursor))) {
    streak += 1;
    cursor.setDate(cursor.getDate() - 1);
  }

  return streak;
}

export function computeRealAnalytics(params: {
  vocabulary: VocabularyItem[];
  typingSessions: TypingSession[];
  writingSubmissions: WritingSubmission[];
  activities: StudyActivityLog[];
  today?: Date;
}) {
  const { vocabulary, typingSessions, writingSubmissions, activities, today = new Date() } = params;

  const starterVocabCount = vocabulary.filter((v) => v.isStarter).length;
  const userAddedVocabCount = vocabulary.length - starterVocabCount;

  const totalTypingCorrect = typingSessions.reduce((s, t) => s + t.totalCorrect, 0);
  const totalTypingIncorrect = typingSessions.reduce((s, t) => s + t.totalIncorrect, 0);
  const totalTypingAttempts = totalTypingCorrect + totalTypingIncorrect;
  const typingAccuracy =
    totalTypingAttempts === 0
      ? null
      : Math.round((totalTypingCorrect / totalTypingAttempts) * 100);

  let writingTotal = 0;
  let writingCorrect = 0;
  for (const sub of writingSubmissions) {
    writingTotal += 1;
    if (sub.feedback.isCorrect) writingCorrect += 1;
    for (const rw of sub.rewrites) {
      writingTotal += 1;
      if (rw.feedback.isCorrect) writingCorrect += 1;
    }
  }
  const writingAccuracy =
    writingTotal === 0 ? null : Math.round((writingCorrect / writingTotal) * 100);

  const totalStudySeconds = activities.reduce((s, a) => s + a.durationSeconds, 0);
  const streakDays = calculateStudyStreak(activities, today);

  // Build last 7 days real activity series
  const last7Days: Array<{ date: string; label: string; minutes: number; items: number }> = [];
  for (let i = 6; i >= 0; i -= 1) {
    const d = new Date(today.getFullYear(), today.getMonth(), today.getDate() - i);
    const ymd = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
      d.getDate()
    ).padStart(2, '0')}`;
    const label = d.toLocaleDateString('en-US', { weekday: 'short' });
    const dayLogs = activities.filter((a) => a.date === ymd);
    const mins = Math.round(dayLogs.reduce((s, a) => s + a.durationSeconds, 0) / 60);
    const items = dayLogs.reduce((s, a) => s + a.itemsPracticed, 0);
    last7Days.push({ date: ymd, label, minutes: mins, items });
  }

  return {
    starterVocabCount,
    userAddedVocabCount,
    totalTypingRepetitions: totalTypingCorrect,
    typingAccuracy,
    writingAccuracy,
    writingSubmissionsCount: writingSubmissions.length,
    totalStudySeconds,
    streakDays,
    last7Days,
  };
}
