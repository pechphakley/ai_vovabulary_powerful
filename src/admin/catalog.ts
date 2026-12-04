import { z } from 'zod';
import type { ShareableLessonPack } from '../utils/lessonPack';

export const levels = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'] as const;
const details = {
  title: z.string().trim().min(1).max(120),
  category: z.string().trim().min(1).max(80),
  level: z.enum(levels),
};
export const catalogSchema = z.discriminatedUnion('kind', [
  z.object({
    ...details,
    kind: z.literal('word'),
    khmer: z.string().trim().min(1).max(1000),
    definition: z.string().trim().min(1).max(1000),
    partOfSpeech: z.string().trim().min(1).max(60),
    example: z.string().trim().max(1000),
    image: z.union([z.literal(''), z.url({ protocol: /^https$/ })]).refine((url) => url.length <= 1000),
  }),
  z.object({
    ...details,
    kind: z.literal('lesson'),
    description: z.string().trim().max(1000),
    wordIds: z.array(z.uuid()).max(40).refine((ids) => new Set(ids).size === ids.length),
  }),
]);
export type CatalogContent = z.infer<typeof catalogSchema>;
export type CatalogWord = Extract<CatalogContent, { kind: 'word' }>;
export type CatalogStatus = 'draft' | 'review' | 'published' | 'archived';
export type StaffRole = 'admin' | 'editor';
export interface CatalogEntry {
  id: string;
  revision: number;
  status: CatalogStatus;
  content: CatalogContent;
  live: boolean;
}
export interface PublishedEntry {
  id: string;
  content: CatalogContent;
  words: CatalogWord[];
  publishedAt: string;
}
export interface AuditEntry {
  id: string;
  actor: string;
  action: string;
  target: string;
  date: string;
}
export interface ManagedUser {
  uid: string;
  email?: string;
  verified: boolean;
  disabled: boolean;
  role: StaffRole | 'learner';
  bootstrap: boolean;
}

export function toStudyWord(word: CatalogWord): ShareableLessonPack['words'][number] {
  return {
    word: word.title,
    partOfSpeech: word.partOfSpeech,
    ipa: { us: '', uk: '' },
    syllables: [word.title.toLowerCase()],
    stress: 1,
    simpleEnglishDefinition: word.definition,
    khmerMeaning: word.khmer,
    exampleSentences: word.example ? [word.example] : [],
    synonyms: [],
    antonyms: [],
    wordFamily: [],
    commonCollocations: [],
    imageUrl: word.image || null,
    imageDescription: '',
    difficultyLevel: word.level,
    category: word.category,
    commonMistakes: [],
    bookmarked: false,
    isDifficult: false,
  };
}
