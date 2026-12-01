import type {
  CEFRLevel,
  Lesson,
  MistakeRecord,
  StudyActivityLog,
  TypingSession,
  UserSettings,
  VocabularyItem,
  WritingSubmission,
} from '../types/vocab';

export interface ShareableLessonPack {
  schemaVersion: 1;
  kind: 'vocabmaster-lesson-pack';
  exportedAt: string;
  lesson: {
    name: string;
    description: string;
    category: string;
    difficultyLevel: CEFRLevel;
  };
  words: Array<
    Omit<VocabularyItem, 'id' | 'ownerId' | 'lessonIds' | 'srs' | 'createdAt' | 'updatedAt' | 'isStarter'>
  >;
}

export interface CuratedLessonPack {
  id: string;
  lesson: {
    name: string;
    description: string;
    category: string;
    difficultyLevel: CEFRLevel;
  };
  words: ShareableLessonPack['words'];
}

export interface WorkspaceBackupPayload {
  schemaVersion: 1;
  kind: 'vocabmaster-workspace-backup';
  exportedAt: string;
  lessons: Lesson[];
  vocabulary: VocabularyItem[];
  mistakes: MistakeRecord[];
  writingSubmissions: WritingSubmission[];
  typingSessions: TypingSession[];
  activities: StudyActivityLog[];
  settings: UserSettings;
}

const VALID_CEFR = new Set<CEFRLevel>(['A1', 'A2', 'B1', 'B2', 'C1', 'C2']);

function normalizeCEFR(val: unknown): CEFRLevel {
  const s = String(val || '').toUpperCase() as CEFRLevel;
  return VALID_CEFR.has(s) ? s : 'B1';
}

export function serializeLessonPack(lesson: Lesson, words: VocabularyItem[]): string {
  const pack: ShareableLessonPack = {
    schemaVersion: 1,
    kind: 'vocabmaster-lesson-pack',
    exportedAt: new Date().toISOString(),
    lesson: {
      name: lesson.name,
      description: lesson.description,
      category: lesson.category,
      difficultyLevel: lesson.difficultyLevel,
    },
    words: words.map((w) => ({
      word: w.word,
      senseLabel: w.senseLabel || '',
      partOfSpeech: w.partOfSpeech,
      ipa: w.ipa,
      syllables: w.syllables,
      stress: w.stress,
      simpleEnglishDefinition: w.simpleEnglishDefinition,
      khmerMeaning: w.khmerMeaning,
      exampleSentences: w.exampleSentences,
      synonyms: w.synonyms,
      antonyms: w.antonyms,
      wordFamily: w.wordFamily,
      commonCollocations: w.commonCollocations,
      imageUrl: w.imageUrl,
      imageDescription: w.imageDescription,
      difficultyLevel: w.difficultyLevel,
      category: w.category,
      commonMistakes: w.commonMistakes,
      bookmarked: false,
      isDifficult: false,
    })),
  };
  return JSON.stringify(pack, null, 2);
}

export function parseLessonPack(rawJson: string): ShareableLessonPack {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    throw new Error('Invalid JSON file. Please select a valid VocabMaster Lesson Pack JSON.');
  }

  if (!parsed || typeof parsed !== 'object') {
    throw new Error('Lesson pack JSON must be an object.');
  }

  const obj = parsed as Record<string, unknown>;
  const lessonObj = obj.lesson as Record<string, unknown> | undefined;
  const rawWords = Array.isArray(obj.words) ? obj.words : null;

  if (!lessonObj || typeof lessonObj.name !== 'string' || !lessonObj.name.trim()) {
    throw new Error('Lesson pack is missing a valid lesson name.');
  }
  if (!rawWords || rawWords.length === 0) {
    throw new Error('Lesson pack must contain at least one vocabulary word.');
  }

  const sanitizedWords: ShareableLessonPack['words'] = [];
  for (const item of rawWords.slice(0, 150)) {
    if (!item || typeof item !== 'object') continue;
    const w = item as Record<string, unknown>;
    const word = String(w.word || '').trim();
    if (!word) continue;
    const ipaRaw = (w.ipa as { us?: string; uk?: string } | undefined) || {};
    const syllables =
      Array.isArray(w.syllables) && w.syllables.length > 0
        ? w.syllables.map((s) => String(s || '').trim()).filter(Boolean)
        : [word.toLowerCase()];

    sanitizedWords.push({
      word: word.slice(0, 120),
      senseLabel: String(w.senseLabel || '').slice(0, 120),
      partOfSpeech: String(w.partOfSpeech || 'noun').trim().slice(0, 60),
      ipa: {
        us: String(ipaRaw.us || ''),
        uk: String(ipaRaw.uk || ipaRaw.us || ''),
      },
      syllables,
      stress: Math.max(1, Math.min(syllables.length, Number(w.stress) || 1)),
      simpleEnglishDefinition: String(w.simpleEnglishDefinition || '').slice(0, 1000),
      khmerMeaning: String(w.khmerMeaning || '').slice(0, 1000),
      exampleSentences: Array.isArray(w.exampleSentences)
        ? w.exampleSentences.map((s) => String(s)).filter(Boolean).slice(0, 20)
        : [],
      synonyms: Array.isArray(w.synonyms)
        ? w.synonyms.map((s) => String(s)).filter(Boolean).slice(0, 25)
        : [],
      antonyms: Array.isArray(w.antonyms)
        ? w.antonyms.map((s) => String(s)).filter(Boolean).slice(0, 25)
        : [],
      wordFamily: Array.isArray(w.wordFamily)
        ? w.wordFamily.map((s) => String(s)).filter(Boolean).slice(0, 25)
        : [],
      commonCollocations: Array.isArray(w.commonCollocations)
        ? w.commonCollocations.map((s) => String(s)).filter(Boolean).slice(0, 25)
        : [],
      imageUrl: typeof w.imageUrl === 'string' && w.imageUrl.trim() ? w.imageUrl.trim() : null,
      imageDescription: String(w.imageDescription || word).slice(0, 500),
      difficultyLevel: normalizeCEFR(w.difficultyLevel),
      category: String(w.category || lessonObj.category || 'General').slice(0, 80),
      commonMistakes: Array.isArray(w.commonMistakes)
        ? w.commonMistakes
            .filter((m): m is { incorrect: string; correct: string; explanationKhmer: string } =>
              Boolean(m && typeof m === 'object' && 'incorrect' in m && 'correct' in m)
            )
            .slice(0, 15)
        : [],
      bookmarked: false,
      isDifficult: false,
    });
  }

  if (sanitizedWords.length === 0) {
    throw new Error('No valid vocabulary entries were found inside this lesson pack.');
  }

  return {
    schemaVersion: 1,
    kind: 'vocabmaster-lesson-pack',
    exportedAt: typeof obj.exportedAt === 'string' ? obj.exportedAt : new Date().toISOString(),
    lesson: {
      name: lessonObj.name.trim().slice(0, 140),
      description: String(lessonObj.description || '').trim().slice(0, 1000),
      category: String(lessonObj.category || 'General').trim().slice(0, 80),
      difficultyLevel: normalizeCEFR(lessonObj.difficultyLevel),
    },
    words: sanitizedWords,
  };
}

export function serializeWorkspaceBackup(
  data: Omit<WorkspaceBackupPayload, 'schemaVersion' | 'kind' | 'exportedAt'>
): string {
  const payload: WorkspaceBackupPayload = {
    schemaVersion: 1,
    kind: 'vocabmaster-workspace-backup',
    exportedAt: new Date().toISOString(),
    ...data,
  };
  return JSON.stringify(payload, null, 2);
}

export function parseWorkspaceBackup(rawJson: string): WorkspaceBackupPayload {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    throw new Error('Invalid JSON file. Please choose a valid VocabMaster backup file.');
  }
  if (!parsed || typeof parsed !== 'object') {
    throw new Error('Backup JSON must be an object.');
  }
  const obj = parsed as Record<string, unknown>;
  if (obj.kind !== 'vocabmaster-workspace-backup') {
    throw new Error('This file is not a VocabMaster full workspace backup.');
  }
  if (!Array.isArray(obj.lessons) || !Array.isArray(obj.vocabulary)) {
    throw new Error('Backup file is missing lessons or vocabulary lists.');
  }

  return {
    schemaVersion: 1,
    kind: 'vocabmaster-workspace-backup',
    exportedAt: typeof obj.exportedAt === 'string' ? obj.exportedAt : new Date().toISOString(),
    lessons: obj.lessons as Lesson[],
    vocabulary: obj.vocabulary as VocabularyItem[],
    mistakes: Array.isArray(obj.mistakes) ? (obj.mistakes as MistakeRecord[]) : [],
    writingSubmissions: Array.isArray(obj.writingSubmissions)
      ? (obj.writingSubmissions as WritingSubmission[])
      : [],
    typingSessions: Array.isArray(obj.typingSessions) ? (obj.typingSessions as TypingSession[]) : [],
    activities: Array.isArray(obj.activities) ? (obj.activities as StudyActivityLog[]) : [],
    settings: (obj.settings as UserSettings) || {
      theme: 'light',
      dailyStudyGoalMinutes: 20,
      dailyWordGoal: 10,
      defaultAccent: 'en-US',
      speechRate: 1.0,
      showIpaOnFlashcardFront: true,
      autoPlayFlashcardAudio: false,
      showKhmerHints: true,
    },
  };
}

export const CURATED_LESSON_PACKS: CuratedLessonPack[] = [
  {
    id: 'pack-daily-conversation',
    lesson: {
      name: 'Daily Conversation Essentials',
      description:
        'High-frequency A2–B1 words for polite everyday communication, making plans, and expressing opinions naturally.',
      category: 'Everyday English',
      difficultyLevel: 'B1',
    },
    words: [
      {
        word: 'Appreciate',
        senseLabel: 'verb — feel grateful for',
        partOfSpeech: 'verb',
        ipa: { us: '/əˈpriː.ʃi.eɪt/', uk: '/əˈpriː.ʃi.eɪt/' },
        syllables: ['ap', 'pre', 'ci', 'ate'],
        stress: 2,
        simpleEnglishDefinition:
          'To recognize the value of something or feel thankful for someone’s help.',
        khmerMeaning: 'ដឹងគុណ ឬឱ្យតម្លៃ',
        exampleSentences: [
          'I really appreciate your help with my English presentation.',
          'Teachers appreciate students who arrive on time and ask questions.',
          'We appreciate your patience while we finish preparing your order.',
        ],
        synonyms: ['value', 'be grateful for', 'respect'],
        antonyms: ['ignore', 'undervalue'],
        wordFamily: ['appreciate', 'appreciation', 'appreciative'],
        commonCollocations: ['really appreciate', 'deeply appreciate', 'appreciate your time'],
        imageUrl: null,
        imageDescription: 'Two smiling friends thanking each other warmly in a bright cafe',
        difficultyLevel: 'B1',
        category: 'Everyday English',
        commonMistakes: [
          {
            incorrect: 'I appreciate you for helping me.',
            correct: 'I appreciate your help. / I appreciate you helping me.',
            explanationKhmer:
              'ពាក្យ appreciate ប្រើជាមួយ noun ឬ V-ing ផ្ទាល់ (appreciate your help / appreciate you helping) មិនប្រើ "appreciate someone for..." ទេ។',
          },
        ],
        bookmarked: false,
        isDifficult: false,
      },
      {
        word: 'Recommend',
        senseLabel: 'verb — suggest as good',
        partOfSpeech: 'verb',
        ipa: { us: '/ˌrek.əˈmend/', uk: '/ˌrek.əˈmend/' },
        syllables: ['rec', 'om', 'mend'],
        stress: 3,
        simpleEnglishDefinition:
          'To tell someone that a place, book, or action is good and worth trying.',
        khmerMeaning: 'ណែនាំ ឬផ្ដល់យោបល់ល្អ',
        exampleSentences: [
          'Can you recommend a quiet cafe for studying in Phnom Penh?',
          'My teacher recommended reading ten minutes of English every night.',
          'I strongly recommend visiting Angkor Wat at sunrise.',
        ],
        synonyms: ['suggest', 'advise', 'endorse'],
        antonyms: ['discourage', 'warn against'],
        wordFamily: ['recommend', 'recommendation', 'recommended'],
        commonCollocations: ['strongly recommend', 'recommend a restaurant', 'highly recommend'],
        imageUrl: null,
        imageDescription: 'Friend pointing to a recommended dish on a restaurant menu',
        difficultyLevel: 'A2',
        category: 'Everyday English',
        commonMistakes: [
          {
            incorrect: 'I recommend you to read this book.',
            correct: 'I recommend reading this book. / I recommend that you read this book.',
            explanationKhmer:
              'បន្ទាប់ពី recommend មិនត្រូវប្រើ "someone to do" ទេ ត្រូវប្រើ recommend + V-ing ឬ recommend that + S + V។',
          },
        ],
        bookmarked: false,
        isDifficult: false,
      },
      {
        word: 'Convenient',
        senseLabel: 'adjective — easy and practical',
        partOfSpeech: 'adjective',
        ipa: { us: '/kənˈviːn.jənt/', uk: '/kənˈviː.ni.ənt/' },
        syllables: ['con', 've', 'nient'],
        stress: 2,
        simpleEnglishDefinition:
          'Easy to use, close by, or fitting well with your time and plans.',
        khmerMeaning: 'ងាយស្រួល ឬសមស្របតាមពេលវេលា',
        exampleSentences: [
          'Paying by QR code is very convenient at local markets.',
          'What time is most convenient for our group meeting tomorrow?',
          'Living near a bus stop is convenient for university students.',
        ],
        synonyms: ['handy', 'practical', 'accessible'],
        antonyms: ['inconvenient', 'awkward'],
        wordFamily: ['convenient', 'convenience', 'conveniently', 'inconvenient'],
        commonCollocations: ['convenient location', 'convenient time', 'very convenient'],
        imageUrl: null,
        imageDescription: 'Customer paying quickly with a smartphone QR scan at a modern coffee shop',
        difficultyLevel: 'B1',
        category: 'Everyday English',
        commonMistakes: [
          {
            incorrect: 'Are you convenient tomorrow morning?',
            correct: 'Is tomorrow morning convenient for you?',
            explanationKhmer:
              'មិនប្រើ "Are you convenient?" ទេ ត្រូវប្រើជាមួយពេលវេលា ឬរបស់ (Is [time] convenient for you?)។',
          },
        ],
        bookmarked: false,
        isDifficult: false,
      },
      {
        word: 'Schedule',
        senseLabel: 'noun — timetable of activities',
        partOfSpeech: 'noun',
        ipa: { us: '/ˈskedʒ.uːl/', uk: '/ˈʃedʒ.uːl/' },
        syllables: ['sched', 'ule'],
        stress: 1,
        simpleEnglishDefinition:
          'A written plan listing times when classes, meetings, or tasks will happen.',
        khmerMeaning: 'កាលវិភាគ ឬតារាងពេលវេលា',
        exampleSentences: [
          'She checked her study schedule before accepting a part-time job.',
          'Our class finished right on schedule at five o’clock.',
          'He has a busy schedule this week because of final exams.',
        ],
        synonyms: ['timetable', 'plan', 'agenda'],
        antonyms: [],
        wordFamily: ['schedule', 'scheduled', 'reschedule'],
        commonCollocations: ['busy schedule', 'on schedule', 'behind schedule', 'daily schedule'],
        imageUrl: null,
        imageDescription: 'Open weekly planner notebook with study times neatly written',
        difficultyLevel: 'A2',
        category: 'Everyday English',
        commonMistakes: [
          {
            incorrect: 'The train arrived in schedule.',
            correct: 'The train arrived on schedule.',
            explanationKhmer:
              'ដើម្បីនិយាយថា "ទាន់តាមកាលវិភាគ" ត្រូវប្រើ preposition "on" (on schedule) មិនមែន "in schedule" ទេ។',
          },
        ],
        bookmarked: false,
        isDifficult: false,
      },
      {
        word: 'Hesitate',
        senseLabel: 'verb — pause due to uncertainty',
        partOfSpeech: 'verb',
        ipa: { us: '/ˈhez.ə.teɪt/', uk: '/ˈhez.ɪ.teɪt/' },
        syllables: ['hes', 'i', 'tate'],
        stress: 1,
        simpleEnglishDefinition:
          'To pause briefly before speaking or doing something because you feel unsure or nervous.',
        khmerMeaning: 'ស្ទាក់ស្ទើរ ឬរារែក',
        exampleSentences: [
          'Please do not hesitate to ask if you need help with grammar.',
          'Many learners hesitate when speaking English in front of strangers.',
          'He hesitated for a second before answering the interview question.',
        ],
        synonyms: ['pause', 'waver', 'hold back'],
        antonyms: ['act immediately', 'proceed'],
        wordFamily: ['hesitate', 'hesitation', 'hesitant'],
        commonCollocations: ['do not hesitate to', 'hesitate for a moment', 'without hesitation'],
        imageUrl: null,
        imageDescription: 'Student pausing thoughtfully before raising a hand in class',
        difficultyLevel: 'B1',
        category: 'Everyday English',
        commonMistakes: [
          {
            incorrect: 'Don’t hesitate asking me.',
            correct: 'Don’t hesitate to ask me.',
            explanationKhmer:
              'ពាក្យ hesitate ប្រើជាមួយ to-infinitive (hesitate to + V1) មិនប្រើ V-ing ទេ។',
          },
        ],
        bookmarked: false,
        isDifficult: false,
      },
      {
        word: 'Flexible',
        senseLabel: 'adjective — able to adjust easily',
        partOfSpeech: 'adjective',
        ipa: { us: '/ˈflek.sə.bəl/', uk: '/ˈflek.sə.bəl/' },
        syllables: ['flex', 'i', 'ble'],
        stress: 1,
        simpleEnglishDefinition:
          'Able to change plans or adapt easily to new situations.',
        khmerMeaning: 'បត់បែនបាន ឬមិនរឹងត្អឹង',
        exampleSentences: [
          'Online courses offer flexible study hours for working students.',
          'My weekend plans are flexible, so we can meet Saturday or Sunday.',
          'Good team leaders stay flexible when unexpected problems appear.',
        ],
        synonyms: ['adaptable', 'adjustable', 'versatile'],
        antonyms: ['rigid', 'strict', 'inflexible'],
        wordFamily: ['flexible', 'flexibility', 'inflexible'],
        commonCollocations: ['flexible hours', 'flexible schedule', 'remain flexible'],
        imageUrl: null,
        imageDescription: 'Student studying on a laptop with a flexible evening schedule',
        difficultyLevel: 'B1',
        category: 'Everyday English',
        commonMistakes: [
          {
            incorrect: 'This job has a very flexibility time.',
            correct: 'This job has very flexible hours.',
            explanationKhmer:
              'មុន noun (hours/schedule) ត្រូវប្រើ adjective "flexible" មិនមែន noun "flexibility" ទេ។',
          },
        ],
        bookmarked: false,
        isDifficult: false,
      },
    ],
  },
  {
    id: 'pack-ielts-academic',
    lesson: {
      name: 'IELTS & Academic Essentials',
      description:
        'High-impact B2–C1 academic vocabulary for IELTS Writing Task 2, university essays, and formal presentations.',
      category: 'Academic & IELTS',
      difficultyLevel: 'C1',
    },
    words: [
      {
        word: 'Sustainable',
        senseLabel: 'adjective — able to continue without harming nature',
        partOfSpeech: 'adjective',
        ipa: { us: '/səˈsteɪ.nə.bəl/', uk: '/səˈsteɪ.nə.bəl/' },
        syllables: ['sus', 'tain', 'a', 'ble'],
        stress: 2,
        simpleEnglishDefinition:
          'Using resources in a smart way so they last into the future without damaging the environment.',
        khmerMeaning: 'ប្រកបដោយចីរភាព ឬយូរអង្វែង',
        exampleSentences: [
          'Solar power is a sustainable energy source for rural villages.',
          'Governments are promoting sustainable tourism around Siem Reap.',
          'Long-term economic growth must be environmentally sustainable.',
        ],
        synonyms: ['eco-friendly', 'viable', 'long-lasting'],
        antonyms: ['unsustainable', 'wasteful'],
        wordFamily: ['sustain', 'sustainable', 'sustainability', 'unsustainable'],
        commonCollocations: [
          'sustainable development',
          'sustainable energy',
          'sustainable agriculture',
        ],
        imageUrl: null,
        imageDescription: 'Clean solar panels alongside lush green farmland under a bright sky',
        difficultyLevel: 'B2',
        category: 'Academic & IELTS',
        commonMistakes: [
          {
            incorrect: 'We need sustain development for our country.',
            correct: 'We need sustainable development for our country.',
            explanationKhmer:
              'នៅមុខនាម "development" ត្រូវប្រើគុណនាម "sustainable" មិនមែនកិរិយាសព្ទ "sustain" ទេ។',
          },
        ],
        bookmarked: false,
        isDifficult: false,
      },
      {
        word: 'Mitigate',
        senseLabel: 'verb — make less severe or harmful',
        partOfSpeech: 'verb',
        ipa: { us: '/ˈmɪt.ə.ɡeɪt/', uk: '/ˈmɪt.ɪ.ɡeɪt/' },
        syllables: ['mit', 'i', 'gate'],
        stress: 1,
        simpleEnglishDefinition:
          'To reduce how harmful, unpleasant, or serious a problem is.',
        khmerMeaning: 'កាត់បន្ថយផលប៉ះពាល់ ឬបន្ធូរបន្ថយ',
        exampleSentences: [
          'Planting coastal mangroves helps mitigate the impact of tropical storms.',
          'Better drainage systems can mitigate seasonal flooding in the city.',
          'Early education programs mitigate long-term unemployment risks.',
        ],
        synonyms: ['alleviate', 'reduce', 'lessen'],
        antonyms: ['worsen', 'aggravate', 'intensify'],
        wordFamily: ['mitigate', 'mitigation', 'mitigating'],
        commonCollocations: ['mitigate risks', 'mitigate the impact', 'mitigate climate change'],
        imageUrl: null,
        imageDescription: 'Protective green flood barrier park along a calm urban river',
        difficultyLevel: 'C1',
        category: 'Academic & IELTS',
        commonMistakes: [
          {
            incorrect: 'Trees help mitigate about air pollution.',
            correct: 'Trees help mitigate air pollution.',
            explanationKhmer:
              'ពាក្យ mitigate ជា transitive verb ត្រូវភ្ជាប់ជាមួយ object ផ្ទាល់ មិនប្រើ "about" ទេ។',
          },
        ],
        bookmarked: false,
        isDifficult: false,
      },
      {
        word: 'Implement',
        senseLabel: 'verb — put a plan into action',
        partOfSpeech: 'verb',
        ipa: { us: '/ˈɪm.plə.ment/', uk: '/ˈɪm.plɪ.ment/' },
        syllables: ['im', 'ple', 'ment'],
        stress: 1,
        simpleEnglishDefinition:
          'To start using an official plan, law, or system in real practice.',
        khmerMeaning: 'អនុវត្ត ឬដាក់ឱ្យដំណើរការ',
        exampleSentences: [
          'The school decided to implement a digital attendance system.',
          'Strict traffic laws are effective only when officials implement them fairly.',
          'Companies need clear budgets to implement green workplace policies.',
        ],
        synonyms: ['execute', 'carry out', 'apply'],
        antonyms: ['abandon', 'cancel', 'neglect'],
        wordFamily: ['implement', 'implementation', 'implemented'],
        commonCollocations: ['implement a policy', 'implement changes', 'implement a strategy'],
        imageUrl: null,
        imageDescription: 'Project team putting an action roadmap into practice at a whiteboard',
        difficultyLevel: 'B2',
        category: 'Academic & IELTS',
        commonMistakes: [
          {
            incorrect: 'The ministry will implement to the new curriculum.',
            correct: 'The ministry will implement the new curriculum.',
            explanationKhmer:
              'មិនត្រូវដាក់ "to" នៅក្រោយ implement ទេ ព្រោះវាជា transitive verb (implement + something)។',
          },
        ],
        bookmarked: false,
        isDifficult: false,
      },
      {
        word: 'Significant',
        senseLabel: 'adjective — large or important enough to notice',
        partOfSpeech: 'adjective',
        ipa: { us: '/sɪɡˈnɪf.ə.kənt/', uk: '/sɪɡˈnɪf.ɪ.kənt/' },
        syllables: ['sig', 'nif', 'i', 'cant'],
        stress: 2,
        simpleEnglishDefinition:
          'Important, noticeable, or large enough to make a real difference.',
        khmerMeaning: 'សំខាន់ ឬគួរឱ្យកត់សម្គាល់',
        exampleSentences: [
          'Daily reading led to a significant improvement in her vocabulary.',
          'Tourism plays a significant role in Cambodia’s national economy.',
          'There was a significant increase in university graduates last year.',
        ],
        synonyms: ['considerable', 'notable', 'substantial'],
        antonyms: ['insignificant', 'minor', 'trivial'],
        wordFamily: ['significant', 'significantly', 'significance', 'insignificant'],
        commonCollocations: [
          'significant impact',
          'significant increase',
          'play a significant role',
        ],
        imageUrl: null,
        imageDescription: 'Rising upward bar chart representing measurable academic growth',
        difficultyLevel: 'B2',
        category: 'Academic & IELTS',
        commonMistakes: [
          {
            incorrect: 'Her writing score improved significant.',
            correct: 'Her writing score improved significantly.',
            explanationKhmer:
              'ដើម្បីបញ្ជាក់កិរិយាសព្ទ "improved" ត្រូវប្រើ adverb "significantly" មិនមែន adjective "significant" ទេ។',
          },
        ],
        bookmarked: false,
        isDifficult: false,
      },
      {
        word: 'Inevitably',
        senseLabel: 'adverb — certain to happen',
        partOfSpeech: 'adverb',
        ipa: { us: '/ɪnˈev.ə.tə.bli/', uk: '/ɪˈnev.ɪ.tə.bli/' },
        syllables: ['in', 'ev', 'i', 'ta', 'bly'],
        stress: 2,
        simpleEnglishDefinition:
          'In a way that cannot be avoided or prevented from happening.',
        khmerMeaning: 'ដោយជៀសមិនរួច ឬប្រាកដជានឹងកើតឡើង',
        exampleSentences: [
          'Rapid urbanization inevitably increases demand for clean water.',
          'Ignoring small spelling mistakes inevitably lowers writing exam scores.',
          'Technology changes will inevitably reshape how students learn.',
        ],
        synonyms: ['unavoidably', 'certainly', 'naturally'],
        antonyms: ['avoidably', 'improbably'],
        wordFamily: ['inevitable', 'inevitably', 'inevitability'],
        commonCollocations: ['inevitably lead to', 'almost inevitably', 'inevitably result in'],
        imageUrl: null,
        imageDescription: 'Busy city skyline growing rapidly beside a river at golden hour',
        difficultyLevel: 'C1',
        category: 'Academic & IELTS',
        commonMistakes: [
          {
            incorrect: 'Inevitably, it will happens.',
            correct: 'Inevitably, it will happen.',
            explanationKhmer:
              'ក្រោយ "will" ត្រូវប្រើ verb ទម្រង់ដើម (happen) ដោយមិនបន្ថែម "s" ទេ។',
          },
        ],
        bookmarked: false,
        isDifficult: false,
      },
      {
        word: 'Collaborate',
        senseLabel: 'verb — work together toward a shared goal',
        partOfSpeech: 'verb',
        ipa: { us: '/kəˈlæb.ə.reɪt/', uk: '/kəˈlæb.ə.reɪt/' },
        syllables: ['col', 'lab', 'o', 'rate'],
        stress: 2,
        simpleEnglishDefinition:
          'To work jointly with another person, team, or organization to achieve a common goal.',
        khmerMeaning: 'សហការគ្នា ឬធ្វើការរួមគ្នា',
        exampleSentences: [
          'Students from different provinces collaborate online on science projects.',
          'Universities often collaborate with local companies to train interns.',
          'Teachers collaborated to write clearer Khmer grammar notes.',
        ],
        synonyms: ['cooperate', 'partner', 'team up'],
        antonyms: ['compete', 'oppose'],
        wordFamily: ['collaborate', 'collaboration', 'collaborative'],
        commonCollocations: ['collaborate with', 'collaborate on a project', 'close collaboration'],
        imageUrl: null,
        imageDescription: 'Diverse university students collaborating around laptops and notebooks',
        difficultyLevel: 'B2',
        category: 'Academic & IELTS',
        commonMistakes: [
          {
            incorrect: 'We collaborated together with another school.',
            correct: 'We collaborated with another school.',
            explanationKhmer:
              'ពាក្យ collaborate មានន័យថា "ធ្វើការរួមគ្នា" រួចហើយ ដូច្នេះមិនចាំបាច់ថែមពាក្យ "together" ទៀតទេ។',
          },
        ],
        bookmarked: false,
        isDifficult: false,
      },
    ],
  },
];
