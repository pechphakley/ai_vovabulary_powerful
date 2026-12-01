export type NavPage =
  | 'dashboard'
  | 'lessons'
  | 'vocabulary'
  | 'generator'
  | 'flashcards'
  | 'reading'
  | 'typing'
  | 'listening'
  | 'quiz'
  | 'writing'
  | 'tutor'
  | 'review'
  | 'mistakes'
  | 'analytics'
  | 'settings';

export type UILanguage = 'en' | 'km';

export interface ReadingQuestion {
  question: string;
  options: string[];
  correctIndex: number;
  explanationKhmer: string;
}

export interface ReadingStory {
  id: string;
  title: string;
  level: CEFRLevel;
  theme: string;
  targetWords: string[];
  paragraphs: string[];
  khmerTranslation: string[];
  questions: ReadingQuestion[];
  source: 'starter' | 'ai';
  createdAt: string;
}

export type CEFRLevel = 'A1' | 'A2' | 'B1' | 'B2' | 'C1' | 'C2';

export type MasteryStatus = 'new' | 'learning' | 'reviewing' | 'mastered';

export type SRSRating = 'again' | 'hard' | 'good' | 'easy';

export interface CommonMistake {
  incorrect: string;
  correct: string;
  explanationKhmer: string;
}

export interface SRSData {
  status: MasteryStatus;
  intervalDays: number;
  easeFactor: number;
  repetitions: number;
  lapses: number;
  nextReviewAt: string; // ISO date string
  lastReviewedAt: string | null;
  history: Array<{
    date: string;
    rating: SRSRating;
    intervalDays: number;
  }>;
}

export interface VocabularyItem {
  id: string;
  ownerId?: string;
  word: string;
  senseLabel?: string; // Optional disambiguation when saving multiple meanings of same word
  partOfSpeech: string;
  ipa: {
    us: string;
    uk: string;
  };
  syllables: string[];
  stress: number; // 1-based syllable index
  simpleEnglishDefinition: string;
  khmerMeaning: string;
  exampleSentences: string[];
  synonyms: string[];
  antonyms: string[];
  wordFamily: string[];
  commonCollocations: string[];
  imageUrl: string | null;
  imageDescription: string;
  difficultyLevel: CEFRLevel;
  category: string;
  commonMistakes: CommonMistake[];
  lessonIds: string[];
  bookmarked: boolean;
  isDifficult: boolean;
  isStarter?: boolean;
  srs: SRSData;
  createdAt: string;
  updatedAt: string;
}

export interface Lesson {
  id: string;
  ownerId?: string;
  name: string;
  description: string;
  category: string;
  difficultyLevel: CEFRLevel;
  isStarter?: boolean;
  createdAt: string;
  updatedAt: string;
}

export type TypingMode = 'copy' | 'memory' | 'listening' | 'image';

export interface TypingSettings {
  caseSensitive: boolean;
  showWord: boolean;
  autoPlayAudio: boolean;
  randomOrder: boolean;
  soundFeedback: boolean;
  disablePaste: boolean;
  accent: 'en-US' | 'en-GB';
}

export interface WordTypingProgress {
  vocabId: string;
  word: string;
  target: number;
  correctCount: number;
  incorrectCount: number;
  completed: boolean;
}

export interface TypingSession {
  id: string;
  ownerId?: string;
  mode: TypingMode;
  targetPerWord: number;
  wordProgress: WordTypingProgress[];
  currentWordIndex: number;
  totalCorrect: number;
  totalIncorrect: number;
  elapsedSeconds: number;
  startedAt: string;
  updatedAt: string;
  completedAt: string | null;
  status: 'active' | 'paused' | 'completed';
  settings: TypingSettings;
}

export interface SentenceErrorHighlight {
  wrong: string;
  fix: string;
  reason: string;
}

export interface SentenceFeedback {
  originalSentence: string;
  isCorrect: boolean;
  correctedSentence: string;
  highlightedErrors: SentenceErrorHighlight[];
  grammarExplanationKhmer: string;
  vocabularyUsageFeedback: string;
  naturalAlternative: string;
  grammarRule: string;
  additionalExample: string;
  suggestedDifficulty: CEFRLevel;
  followUpTask: string;
}

export interface WritingSubmission {
  id: string;
  ownerId?: string;
  vocabId: string;
  targetWord: string;
  originalSentence: string;
  feedback: SentenceFeedback;
  rewrites: Array<{
    sentence: string;
    feedback: SentenceFeedback;
    submittedAt: string;
  }>;
  createdAt: string;
  updatedAt: string;
}

export type MistakeSource =
  | 'typing'
  | 'listening'
  | 'quiz'
  | 'writing'
  | 'grammar';

export interface MistakeRecord {
  id: string;
  ownerId?: string;
  source: MistakeSource;
  vocabId: string | null;
  relatedWord: string;
  originalMistake: string;
  correctAnswer: string;
  explanation: string;
  repeatCount: number;
  lastMistakeAt: string;
  resolved: boolean;
}

export interface StudyActivityLog {
  id: string;
  ownerId?: string;
  date: string; // YYYY-MM-DD
  type: 'flashcard' | 'typing' | 'listening' | 'quiz' | 'writing' | 'review';
  durationSeconds: number;
  itemsPracticed: number;
  correctCount: number;
  incorrectCount: number;
  details: string;
  createdAt: string;
}

export interface TutorMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  createdAt: string;
}

export interface UserSettings {
  theme: 'light' | 'dark';
  dailyStudyGoalMinutes: number;
  dailyWordGoal: number;
  defaultAccent: 'en-US' | 'en-GB';
  speechRate: number; // 0.75 slow, 1.0 normal
  showIpaOnFlashcardFront: boolean;
  autoPlayFlashcardAudio: boolean;
  showKhmerHints: boolean;
}

export interface GeneratedVocabDraft {
  word: string;
  senseLabel?: string;
  partOfSpeech: string;
  ipa: {
    us: string;
    uk: string;
  };
  syllables: string[];
  stress: number;
  simpleEnglishDefinition: string;
  khmerMeaning: string;
  exampleSentences: string[];
  synonyms: string[];
  antonyms: string[];
  wordFamily: string[];
  commonCollocations: string[];
  imageUrl: string | null;
  imageDescription: string;
  imageAttribution?: string;
  difficultyLevel: CEFRLevel;
  category: string;
  commonMistakes: CommonMistake[];
}

export type QuizMode =
  | 'picture-to-word'
  | 'english-to-word'
  | 'khmer-to-word'
  | 'listening-dictation'
  | 'fill-blank'
  | 'multiple-choice'
  | 'match-meanings'
  | 'synonym-quiz'
  | 'antonym-quiz'
  | 'sentence-completion';
