import type { ReadingQuestion, ReadingStory, VocabularyItem } from '../types/vocab';

export interface StoryToken {
  text: string;
  matchedVocabId: string | null;
  matchedWord: string | null;
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function buildStemPattern(word: string): string {
  const clean = word.trim().toLowerCase();
  if (!clean) return '';
  const escaped = escapeRegex(clean);
  if (clean.includes(' ')) {
    return escaped;
  }
  if (clean.length >= 4 && clean.endsWith('e')) {
    const stem = escapeRegex(clean.slice(0, -1));
    return `(?:${escaped}(?:s|d|r)?|${stem}(?:ing|ed|ion|ions|ive|al))`;
  }
  if (clean.length >= 4 && clean.endsWith('y')) {
    const stem = escapeRegex(clean.slice(0, -1));
    return `(?:${escaped}(?:s|ing)?|${stem}(?:ies|ied|ier|iest))`;
  }
  return `${escaped}(?:s|es|ed|ing|er|est|ly|al)?`;
}

/**
 * Splits a reading paragraph into plain text and clickable target-vocabulary tokens,
 * matching base words and common English inflections without overlapping matches.
 */
export function tokenizeParagraphWithTargets(
  paragraph: string,
  vocabItems: Pick<VocabularyItem, 'id' | 'word'>[]
): StoryToken[] {
  if (!paragraph) return [];
  const validItems = vocabItems
    .filter((v) => v.word.trim().length > 0)
    .sort((a, b) => b.word.length - a.word.length);

  if (validItems.length === 0) {
    return [{ text: paragraph, matchedVocabId: null, matchedWord: null }];
  }

  const patternParts = validItems.map((v) => buildStemPattern(v.word)).filter(Boolean);
  if (patternParts.length === 0) {
    return [{ text: paragraph, matchedVocabId: null, matchedWord: null }];
  }

  const combinedRegex = new RegExp(`\\b(${patternParts.join('|')})\\b`, 'gi');
  const tokens: StoryToken[] = [];
  let cursor = 0;

  let match: RegExpExecArray | null;
  while ((match = combinedRegex.exec(paragraph)) !== null) {
    const start = match.index;
    const matchedText = match[0];
    if (start > cursor) {
      tokens.push({
        text: paragraph.slice(cursor, start),
        matchedVocabId: null,
        matchedWord: null,
      });
    }

    const lowered = matchedText.toLowerCase();
    const matchedItem = validItems.find((item) => {
      const singleRegex = new RegExp(`^${buildStemPattern(item.word)}$`, 'i');
      return singleRegex.test(lowered);
    });

    tokens.push({
      text: matchedText,
      matchedVocabId: matchedItem ? matchedItem.id : null,
      matchedWord: matchedItem ? matchedItem.word : null,
    });
    cursor = start + matchedText.length;
  }

  if (cursor < paragraph.length) {
    tokens.push({
      text: paragraph.slice(cursor),
      matchedVocabId: null,
      matchedWord: null,
    });
  }

  return tokens;
}

export interface ReadingQuizScore {
  correct: number;
  total: number;
  answeredCount: number;
  answeredAll: boolean;
  percentage: number;
}

export function scoreReadingQuiz(
  questions: ReadingQuestion[],
  selectedAnswers: Record<number, number>
): ReadingQuizScore {
  const total = questions.length;
  let correct = 0;
  let answeredCount = 0;

  questions.forEach((q, idx) => {
    const picked = selectedAnswers[idx];
    if (typeof picked === 'number') {
      answeredCount += 1;
      if (picked === q.correctIndex) {
        correct += 1;
      }
    }
  });

  return {
    correct,
    total,
    answeredCount,
    answeredAll: total > 0 && answeredCount === total,
    percentage: total === 0 ? 0 : Math.round((correct / total) * 100),
  };
}

export const STARTER_READING_STORY: ReadingStory = {
  id: 'starter-story-urban-planning',
  title: 'A New Vision for Riverside District',
  level: 'B2',
  theme: 'Urban Life in Cambodia',
  targetWords: [
    'Renovate',
    'Infrastructure',
    'Thriving',
    'Consultation',
    'Congestion',
    'Development',
    'Environment',
    'Improve',
    'Transportation',
    'Community',
  ],
  paragraphs: [
    'Last spring, city planners announced an ambitious development project to renovate the historic Riverside District. For years, rapid growth had created heavy traffic congestion during rush hours, making daily transportation stressful for both students and local shopkeepers.',
    'Before starting construction, the municipal office held an open public consultation to listen to families and small business owners. Residents asked leaders to upgrade drainage infrastructure, plant shade trees to protect the local environment, and widen walkways so everyone could move safely.',
    'Twelve months later, the improvements are already transforming daily life. Clean electric buses now connect the neighborhood to major universities, and the once-crowded market street has become a thriving hub where the entire community gathers every evening.',
  ],
  khmerTranslation: [
    'កាលពីរដូវផ្ការីកឆ្នាំមុន អ្នករៀបចំផែនការទីក្រុងបានប្រកាសគម្រោងអភិវឌ្ឍន៍ដ៏ធំមួយ ដើម្បីជួសជុលកែលម្អតំបន់មាត់ទន្លេប្រវត្តិសាស្ត្រ។ អស់រយៈពេលជាច្រើនឆ្នាំមកហើយ កំណើនយ៉ាងឆាប់រហ័សបានបង្កឱ្យមានការកកស្ទះចរាចរណ៍យ៉ាងខ្លាំងនៅម៉ោងមមាញឹក ដែលធ្វើឱ្យការដឹកជញ្ជូនប្រចាំថ្ងៃមានភាពតានតឹងសម្រាប់ទាំងសិស្សានុសិស្ស និងអ្នកលក់ដូរក្នុងតំបន់។',
    'មុនពេលចាប់ផ្តើមការសាងសង់ ការិយាល័យក្រុងបានរៀបចំការពិគ្រោះយោបល់ជាសាធារណៈ ដើម្បីស្តាប់មតិរបស់គ្រួសារ និងម្ចាស់អាជីវកម្មខ្នាតតូច។ ប្រជាពលរដ្ឋបានស្នើសុំឱ្យថ្នាក់ដឹកនាំកែលម្អហេដ្ឋារចនាសម្ព័ន្ធប្រព័ន្ធលូ ដាំដើមឈើម្លប់ដើម្បីការពារបរិស្ថានក្នុងតំបន់ និងពង្រីកផ្លូវថ្មើរជើងដើម្បីឱ្យគ្រប់គ្នាអាចធ្វើដំណើរដោយសុវត្ថិភាព។',
    '១២ ខែក្រោយមក ការកែលម្អទាំងនេះកំពុងផ្លាស់ប្តូរជីវភាពប្រចាំថ្ងៃរួចទៅហើយ។ រថយន្តក្រុងអគ្គិសនីស្អាតៗឥឡូវនេះតភ្ជាប់សង្កាត់ទៅកាន់សាកលវិទ្យាល័យធំៗ ហើយវិថីផ្សារដែលធ្លាប់តែចង្អៀតបានក្លាយជាមជ្ឈមណ្ឌលដ៏រីកចម្រើន ដែលសហគមន៍ទាំងមូលជួបជុំគ្នារៀងរាល់ល្ងាច។',
  ],
  questions: [
    {
      question: 'Why did city planners hold a public consultation before starting construction?',
      options: [
        'To listen to residents and small business owners about what the district needed',
        'To close all local shops permanently',
        'To increase parking fees for students',
        'To cancel the electric bus project',
      ],
      correctIndex: 0,
      explanationKhmer:
        'កថាខណ្ឌទី ២ បញ្ជាក់ថា ការិយាល័យក្រុងបានរៀបចំការពិគ្រោះយោបល់ជាសាធារណៈ (public consultation) ដើម្បីស្តាប់មតិរបស់គ្រួសារ និងម្ចាស់អាជីវកម្មខ្នាតតូច។',
    },
    {
      question: 'Which improvement helped protect the local environment?',
      options: [
        'Removing all walkways',
        'Planting shade trees and adding clean electric buses',
        'Building louder highways through the market',
        'Stopping all public transportation',
      ],
      correctIndex: 1,
      explanationKhmer:
        'ប្រជាពលរដ្ឋបានស្នើឱ្យដាំដើមឈើម្លប់ដើម្បីការពារបរិស្ថាន (protect the local environment) ហើយក្រុងក៏បានដាក់ដំណើរការរថយន្តក្រុងអគ្គិសនីស្អាតៗផងដែរ។',
    },
    {
      question: 'What does "thriving" mean in the final paragraph?',
      options: [
        'Empty and forgotten',
        'Growing strongly and successful',
        'Too expensive to visit',
        'Under emergency repair',
      ],
      correctIndex: 1,
      explanationKhmer:
        'ពាក្យ "thriving" មានន័យថា រីកចម្រើន ជោគជ័យ និងមានជីវិតរស់រវើក ដែលបង្ហាញថាវិថីផ្សារបានក្លាយជាកន្លែងជួបជុំដ៏ល្អសម្រាប់សហគមន៍។',
    },
  ],
  source: 'starter',
  createdAt: '2026-01-01T00:00:00.000Z',
};
