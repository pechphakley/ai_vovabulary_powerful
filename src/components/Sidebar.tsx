import {
  BarChart3,
  BookMarked,
  BookOpen,
  BookText,
  CalendarClock,
  ClipboardCheck,
  Cloud,
  FileWarning,
  FolderKanban,
  Headphones,
  Keyboard,
  Languages,
  Layers,
  LayoutDashboard,
  LogIn,
  LogOut,
  MessageSquareText,
  Moon,
  PenLine,
  Settings,
  Sparkles,
  Sun,
  X,
} from 'lucide-react';
import { useAppData } from '../context/AppDataContext';
import type { NavPage } from '../types/vocab';
import { getSRSCounts } from '../utils/srs';
import { getNavLabel, getUIStrings } from '../utils/i18n';

interface NavGroup {
  label: string;
  items: Array<{
    id: NavPage;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }>;
}

export const NAV_GROUPS: NavGroup[] = [
  {
    label: 'Overview',
    items: [
      { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
      { id: 'lessons', label: 'My Lessons', icon: FolderKanban },
      { id: 'vocabulary', label: 'My Vocabulary', icon: BookOpen },
      { id: 'generator', label: 'AI Vocabulary Generator', icon: Sparkles },
    ],
  },
  {
    label: 'Practice Studio',
    items: [
      { id: 'flashcards', label: 'Visual Flashcards', icon: Layers },
      { id: 'reading', label: 'Reading Stories', icon: BookText },
      { id: 'typing', label: 'Typing Practice', icon: Keyboard },
      { id: 'listening', label: 'Listening Practice', icon: Headphones },
      { id: 'quiz', label: 'Vocabulary Quiz', icon: ClipboardCheck },
      { id: 'writing', label: 'Sentence Writing', icon: PenLine },
      { id: 'tutor', label: 'AI English Tutor', icon: MessageSquareText },
    ],
  },
  {
    label: 'Retention & Progress',
    items: [
      { id: 'review', label: 'Daily Review', icon: CalendarClock },
      { id: 'mistakes', label: 'Mistake Notebook', icon: FileWarning },
      { id: 'analytics', label: 'Learning Analytics', icon: BarChart3 },
      { id: 'settings', label: 'Settings', icon: Settings },
    ],
  },
];

interface SidebarProps {
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

export function Sidebar({ mobileOpen, onCloseMobile }: SidebarProps) {
  const {
    page,
    setPage,
    setSelectedVocabId,
    vocabulary,
    mistakes,
    user,
    cloudSyncActive,
    firebaseAvailable,
    signInGoogle,
    signOut,
    settings,
    updateSettings,
    uiLanguage,
    setUiLanguage,
  } = useAppData();

  const t = getUIStrings(uiLanguage);
  const { dueCount } = getSRSCounts(vocabulary);
  const unresolvedMistakes = mistakes.filter((m) => !m.resolved).length;

  const groupLabelMap: Record<string, string> = {
    Overview: t.groupOverview,
    'Practice Studio': t.groupPractice,
    'Retention & Progress': t.groupRetention,
  };

  const handleNavigate = (target: NavPage) => {
    setSelectedVocabId(null);
    setPage(target);
    onCloseMobile();
  };

  const navContent = (
    <div className="flex h-full flex-col bg-white dark:bg-slate-900 border-r border-slate-200 dark:border-slate-800">
      {/* Brand header */}
      <div className="flex items-center justify-between px-5 h-14 border-b border-slate-200 dark:border-slate-800 shrink-0">
        <button
          type="button"
          onClick={() => handleNavigate('dashboard')}
          className="flex items-center gap-2.5 text-left focus-visible:outline-2 focus-visible:outline-sky-600 rounded-lg"
        >
          <div className="w-8 h-8 rounded-lg bg-sky-600 text-white flex items-center justify-center shrink-0">
            <BookMarked className="w-4 h-4" aria-hidden="true" />
          </div>
          <span className="font-display font-bold text-base tracking-tight text-slate-900 dark:text-slate-100 whitespace-nowrap">
            VocabMaster AI
          </span>
        </button>
        <button
          type="button"
          onClick={onCloseMobile}
          aria-label="Close navigation menu"
          className="lg:hidden p-2 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {/* Scrollable 15-item navigation */}
      <nav aria-label="Main navigation" className="flex-1 overflow-y-auto px-3 py-3 space-y-3.5">
        {NAV_GROUPS.map((group) => (
          <div key={group.label}>
            <div
              className={`px-3 mb-1 text-xs font-medium text-slate-500 dark:text-slate-400 ${
                uiLanguage === 'km' ? 'font-khmer' : ''
              }`}
            >
              {groupLabelMap[group.label] || group.label}
            </div>
            <ul className="space-y-0.5">
              {group.items.map((item) => {
                const Icon = item.icon;
                const active = page === item.id;
                const countSuffix =
                  item.id === 'review' && dueCount > 0
                    ? dueCount
                    : item.id === 'mistakes' && unresolvedMistakes > 0
                      ? unresolvedMistakes
                      : null;

                return (
                  <li key={item.id}>
                    <button
                      type="button"
                      onClick={() => handleNavigate(item.id)}
                      aria-current={active ? 'page' : undefined}
                      className={`w-full flex items-center justify-between gap-2 px-3 py-1.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
                        active
                          ? 'bg-sky-50 dark:bg-sky-950/60 text-sky-700 dark:text-sky-300'
                          : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/70'
                      }`}
                    >
                      <span className="flex items-center gap-2.5 min-w-0">
                        <Icon
                          className={`w-4 h-4 shrink-0 ${
                            active
                              ? 'text-sky-600 dark:text-sky-400'
                              : 'text-slate-400 dark:text-slate-500'
                          }`}
                        />
                        <span className={`truncate leading-snug ${uiLanguage === 'km' ? 'font-khmer' : ''}`}>
                          {getNavLabel(uiLanguage, item.id)}
                        </span>
                      </span>
                      {countSuffix !== null && (
                        <span className="font-mono-num text-xs text-slate-500 dark:text-slate-400 shrink-0">
                          {countSuffix}
                        </span>
                      )}
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>

      {/* Account, Language & Theme Footer */}
      <div className="border-t border-slate-200 dark:border-slate-800 p-2.5 space-y-1.5 shrink-0">
        <div className="flex items-center justify-between gap-2 px-2 py-1 text-xs text-slate-600 dark:text-slate-400">
          <span className="flex items-center gap-1.5 min-w-0">
            <Cloud className="w-3.5 h-3.5 shrink-0 text-sky-600 dark:text-sky-400" aria-hidden="true" />
            <span className={`truncate ${uiLanguage === 'km' && !cloudSyncActive ? 'font-khmer' : ''}`}>
              {cloudSyncActive
                ? user?.displayName || user?.email || 'Cloud Synced'
                : t.localStudyMode}
            </span>
          </span>
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => setUiLanguage(uiLanguage === 'en' ? 'km' : 'en')}
              aria-label={`Switch interface language to ${uiLanguage === 'en' ? 'Khmer' : 'English'}`}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-xs font-medium hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300 whitespace-nowrap"
            >
              <Languages className="w-3.5 h-3.5" aria-hidden="true" />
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
              className="p-1.5 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 shrink-0"
            >
              {settings.theme === 'dark' ? (
                <Sun className="w-4 h-4" />
              ) : (
                <Moon className="w-4 h-4" />
              )}
            </button>
          </div>
        </div>

        {firebaseAvailable && (
          user ? (
            <button
              type="button"
              onClick={signOut}
              className={`w-full flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap ${
                uiLanguage === 'km' ? 'font-khmer' : ''
              }`}
            >
              <LogOut className="w-3.5 h-3.5" />
              {t.signOut}
            </button>
          ) : (
            <button
              type="button"
              onClick={signInGoogle}
              className={`w-full flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium rounded-lg bg-slate-900 dark:bg-sky-600 text-white hover:bg-slate-800 dark:hover:bg-sky-700 whitespace-nowrap ${
                uiLanguage === 'km' ? 'font-khmer' : ''
              }`}
            >
              <LogIn className="w-3.5 h-3.5" />
              {t.signInGoogle}
            </button>
          )
        )}
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop persistent sidebar */}
      <aside className="hidden lg:block w-64 shrink-0 h-screen sticky top-0">
        {navContent}
      </aside>

      {/* Mobile drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-40 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-950/50"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <aside className="relative w-72 max-w-[85vw] h-full z-10">{navContent}</aside>
        </div>
      )}
    </>
  );
}
