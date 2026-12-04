import { lazy, Suspense } from 'react';
import { useState } from 'react';
import { Languages, Menu, Moon, Sun } from 'lucide-react';
import { AppDataProvider, useAppData } from './context/AppDataContext';
import { ErrorBoundary } from './components/ErrorBoundary';
import { Sidebar } from './components/Sidebar';
import { ToastAndConfirm } from './components/ToastAndConfirm';
import { DashboardPage } from './pages/DashboardPage';
import { LessonsPage } from './pages/LessonsPage';
import { VocabularyPage } from './pages/VocabularyPage';
import { GeneratorPage } from './pages/GeneratorPage';
import { FlashcardsPage } from './pages/FlashcardsPage';
import { ReadingPage } from './pages/ReadingPage';
import { TypingPracticePage } from './pages/TypingPracticePage';
import { ListeningPracticePage } from './pages/ListeningPracticePage';
import { QuizPage } from './pages/QuizPage';
import { WritingPage } from './pages/WritingPage';
import { TutorPage } from './pages/TutorPage';
import { MistakesPage } from './pages/MistakesPage';
import { AnalyticsPage } from './pages/AnalyticsPage';
import { SettingsPage } from './pages/SettingsPage';
import { getNavLabel } from './utils/i18n';

const AdminPage = lazy(() => import('./admin/AdminPage').then(({ AdminPage }) => ({ default: AdminPage })));

function AppShell() {
  const { page, settings, updateSettings, uiLanguage, setUiLanguage } = useAppData();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const currentNavLabel = getNavLabel(uiLanguage, page);

  const renderPage = () => {
    switch (page) {
      case 'dashboard':
        return <DashboardPage />;
      case 'lessons':
        return <LessonsPage />;
      case 'vocabulary':
        return <VocabularyPage />;
      case 'generator':
        return <GeneratorPage />;
      case 'flashcards':
        return <FlashcardsPage key="flashcards" onlyDue={false} />;
      case 'reading':
        return <ReadingPage />;
      case 'typing':
        return <TypingPracticePage />;
      case 'listening':
        return <ListeningPracticePage />;
      case 'quiz':
        return <QuizPage />;
      case 'writing':
        return <WritingPage />;
      case 'tutor':
        return <TutorPage />;
      case 'review':
        return <FlashcardsPage key="review" onlyDue={true} />;
      case 'mistakes':
        return <MistakesPage />;
      case 'analytics':
        return <AnalyticsPage />;
      case 'settings':
        return <SettingsPage />;
      default:
        return <DashboardPage />;
    }
  };

  return (
    <div className="min-h-screen flex bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      <Sidebar mobileOpen={mobileMenuOpen} onCloseMobile={() => setMobileMenuOpen(false)} />

      <div className="flex-1 min-w-0 flex flex-col">
        {/* Compact mobile header (strictly <= 56px, well under 15% mobile sticky cap) */}
        <header className="lg:hidden sticky top-0 z-30 h-14 px-4 flex items-center justify-between gap-3 bg-white/95 dark:bg-slate-900/95 backdrop-blur border-b border-slate-200 dark:border-slate-800">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation menu"
              className="p-2 -ml-2 rounded-lg text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <Menu className="w-5 h-5" />
            </button>
            <span
              className={`font-display font-semibold text-sm truncate ${
                uiLanguage === 'km' ? 'font-khmer' : ''
              }`}
            >
              {currentNavLabel}
            </span>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => setUiLanguage(uiLanguage === 'en' ? 'km' : 'en')}
              aria-label={`Switch interface language to ${uiLanguage === 'en' ? 'Khmer' : 'English'}`}
              className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
            >
              <Languages className="w-4 h-4" />
              <span className={uiLanguage === 'en' ? 'font-khmer' : ''}>
                {uiLanguage === 'en' ? 'ខ្មែរ' : 'EN'}
              </span>
            </button>
            <button
              type="button"
              onClick={() =>
                updateSettings({ theme: settings.theme === 'dark' ? 'light' : 'dark' })
              }
              aria-label={`Switch to ${settings.theme === 'dark' ? 'light' : 'dark'} theme`}
              className="p-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0"
            >
              {settings.theme === 'dark' ? (
                <Sun className="w-4 h-4" />
              ) : (
                <Moon className="w-4 h-4" />
              )}
            </button>
          </div>
        </header>

        <main className="flex-1 w-full max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8">
          {renderPage()}
        </main>
      </div>

      <ToastAndConfirm />
    </div>
  );
}

export default function App() {
  if (/^\/admin\/?$/.test(window.location.pathname)) {
    return <ErrorBoundary><Suspense fallback={<p>Loading admin workspace…</p>}><AdminPage /></Suspense></ErrorBoundary>;
  }
  return (
    <ErrorBoundary>
      <AppDataProvider>
        <AppShell />
      </AppDataProvider>
    </ErrorBoundary>
  );
}
