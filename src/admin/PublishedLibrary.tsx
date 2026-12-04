import { useEffect, useState } from 'react';
import { useAppData } from '../context/AppDataContext';
import { findDuplicateVocabulary } from '../utils/vocabUtils';
import { catalogPages } from './api';
import { toStudyWord, type PublishedEntry } from './catalog';

export function PublishedLibrary({ kind }: { kind: 'lesson' | 'word' }) {
  const { addVocabulary, importLessonPack, vocabulary, uiLanguage } = useAppData();
  const [open, setOpen] = useState(false);
  const [entries, setEntries] = useState<PublishedEntry[] | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [request, setRequest] = useState(0);
  const [busy, setBusy] = useState<string>();
  const [message, setMessage] = useState('');
  const km = uiLanguage === 'km';
  const t = (en: string, khmer: string) => km ? khmer : en;

  useEffect(() => {
    if (!open) return;
    let active = true;
    setLoadError(false);
    setEntries(null);
    void catalogPages<PublishedEntry>('published').then((result) => {
      if (active) setEntries(result);
    }).catch(() => {
      if (active) setLoadError(true);
    });
    return () => { active = false; };
  }, [open, request]);

  async function save(entry: PublishedEntry) {
    setBusy(entry.id);
    setMessage('');
    try {
      const { content } = entry;
      if (content.kind === 'word') {
        const word = toStudyWord(content);
        if (findDuplicateVocabulary(vocabulary, word.word, word.partOfSpeech, word.senseLabel)) {
          setMessage(t('This word is already in your vocabulary.', 'ពាក្យនេះមានក្នុងវាក្យសព្ទរបស់អ្នករួចហើយ។'));
          return;
        }
        await addVocabulary({ ...word, lessonIds: [] });
        setMessage(t('Saved to your vocabulary.', 'បានរក្សាទុកក្នុងវាក្យសព្ទរបស់អ្នក។'));
      } else {
        await importLessonPack({
          kind: 'vocabmaster-lesson-pack',
          schemaVersion: 1,
          exportedAt: entry.publishedAt,
          lesson: {
            name: content.title,
            description: content.description,
            category: content.category,
            difficultyLevel: content.level,
          },
          words: entry.words.map(toStudyWord),
        });
        setMessage(t('Lesson saved. Open it from your lessons to practice.', 'បានរក្សាទុកមេរៀន។ បើកមេរៀនក្នុងបញ្ជីរបស់អ្នកដើម្បីហាត់។'));
      }
    } catch {
      setMessage(t('Could not save this item. Please try again.', 'រក្សាទុកមិនបាន។ សូមព្យាយាមម្ដងទៀត។'));
    } finally {
      setBusy(undefined);
    }
  }

  const visible = entries?.filter((entry) => entry.content.kind === kind);
  return <section className="my-4 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-700 dark:bg-slate-900">
    <button type="button" aria-expanded={open} className="font-semibold text-indigo-700 hover:underline dark:text-indigo-300" onClick={() => setOpen(!open)}>
      {kind === 'lesson' ? t('Browse published lessons', 'មើលមេរៀនដែលបានចេញផ្សាយ') : t('Browse published vocabulary', 'មើលវាក្យសព្ទដែលបានចេញផ្សាយ')}
    </button>
    {open && <div className="mt-3">
      {loadError && <div role="status">
        <p>{t('The shared library is unavailable.', 'បណ្ណាល័យរួមមិនអាចបើកបាន។')}</p>
        <button className="underline" onClick={() => setRequest(request + 1)}>{t('Retry', 'ព្យាយាមម្ដងទៀត')}</button>
      </div>}
      {!loadError && entries === null && <p role="status">{t('Loading…', 'កំពុងផ្ទុក…')}</p>}
      {visible?.length === 0 && <p>{t('Nothing has been published here yet.', 'មិនទាន់មានមាតិកាចេញផ្សាយនៅឡើយ។')}</p>}
      {message && <p role="status" className="my-2 font-medium">{message}</p>}
      <ul className="grid gap-3 sm:grid-cols-2">
        {visible?.map((entry) => <li key={entry.id} className="rounded-lg border border-slate-200 p-3 dark:border-slate-700">
          <h3 className="break-words font-bold">{entry.content.title}</h3>
          <p className="text-sm text-slate-600 dark:text-slate-300">{entry.content.level} · {entry.content.category}</p>
          {entry.content.kind === 'lesson' ? <>
            <p className="break-words">{entry.content.description}</p>
            <p className="break-words text-sm">{entry.words.map((word) => word.title).join(', ')}</p>
          </> : <>
            <p className="font-khmer" lang="km">{entry.content.khmer}</p>
            <p>{entry.content.definition}</p>
            {entry.content.example && <p className="italic">{entry.content.example}</p>}
          </>}
          <button type="button" disabled={Boolean(busy)} className="mt-2 rounded-lg bg-indigo-700 px-3 py-2 text-sm font-medium text-white disabled:opacity-50" onClick={() => void save(entry)}>
            {busy === entry.id ? t('Saving…', 'កំពុងរក្សាទុក…') : t('Save to my study library', 'រក្សាទុកក្នុងបណ្ណាល័យសិក្សា')}
          </button>
        </li>)}
      </ul>
    </div>}
  </section>;
}
