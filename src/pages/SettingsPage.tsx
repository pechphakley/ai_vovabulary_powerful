import { useRef } from 'react';
import {
  Cloud,
  Download,
  HardDriveDownload,
  LogIn,
  LogOut,
  RotateCcw,
  ShieldCheck,
  Upload,
} from 'lucide-react';
import { useAppData } from '../context/AppDataContext';
import type { UILanguage } from '../types/vocab';
import { getUIStrings } from '../utils/i18n';
import { parseWorkspaceBackup, serializeWorkspaceBackup } from '../utils/lessonPack';

export function SettingsPage() {
  const {
    settings,
    updateSettings,
    uiLanguage,
    setUiLanguage,
    lessons,
    vocabulary,
    mistakes,
    writingSubmissions,
    typingSessions,
    activities,
    restoreWorkspaceBackup,
    user,
    cloudSyncActive,
    firebaseAvailable,
    signInGoogle,
    signOut,
    resetLocalStarterData,
    openConfirm,
    showToast,
  } = useAppData();

  const t = getUIStrings(uiLanguage);
  const backupInputRef = useRef<HTMLInputElement | null>(null);

  const handleExportBackup = () => {
    const json = serializeWorkspaceBackup({
      lessons,
      vocabulary,
      mistakes,
      writingSubmissions,
      typingSessions,
      activities,
      settings,
    });
    const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `vocabmaster-backup-${new Date().toISOString().slice(0, 10)}.json`;
    link.click();
    URL.revokeObjectURL(url);
    showToast(
      `Downloaded full backup (${lessons.length} lessons, ${vocabulary.length} words).`,
      'success'
    );
  };

  const handleRestoreFile = (file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      try {
        if (typeof reader.result !== 'string') throw new Error('Could not read backup file.');
        const payload = parseWorkspaceBackup(reader.result);
        openConfirm({
          title: 'Restore full workspace backup?',
          message: `This will replace your local workspace with ${payload.lessons.length} lessons and ${payload.vocabulary.length} vocabulary words from ${payload.exportedAt.slice(0, 10)}.`,
          confirmLabel: 'Restore Backup',
          destructive: true,
          onConfirm: () => restoreWorkspaceBackup(payload),
        });
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Invalid backup file.', 'error');
      }
    };
    reader.readAsText(file);
  };

  return (
    <div className="max-w-3xl mx-auto space-y-6">
      <div>
        <h1
          className={`text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-slate-100 ${
            uiLanguage === 'km' ? 'font-khmer' : ''
          }`}
        >
          {t.settingsTitle}
        </h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
          Customize your daily study goals, audio preferences, language, theme, backups, and Cloud
          Firestore sync.
        </p>
      </div>

      {/* Authentication & Data Persistence */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
        <div className="flex items-start justify-between gap-4">
          <div className="space-y-1">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <Cloud className="w-4 h-4 text-sky-600 dark:text-sky-400" />
              Account & Cloud Firestore Sync
            </h2>
            <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
              {cloudSyncActive
                ? `Signed in as ${user?.displayName || 'Learner'} (${user?.email}). All lessons, vocabulary, typing sessions, writing history, and mistakes are isolated under your private Firestore user space.`
                : 'Currently running in Local Study Mode (browser localStorage). Data persists across page reloads on this device only. Sign in with Google to sync privately across devices in Cloud Firestore.'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {firebaseAvailable &&
            (user ? (
              <button
                type="button"
                onClick={signOut}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-sm font-medium hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                <LogOut className="w-4 h-4" />
                Sign Out
              </button>
            ) : (
              <button
                type="button"
                onClick={signInGoogle}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-sm font-medium"
              >
                <LogIn className="w-4 h-4" />
                Sign in with Google
              </button>
            ))}
        </div>

        <div className="rounded-lg bg-slate-50 dark:bg-slate-800/60 p-3.5 text-xs text-slate-600 dark:text-slate-400 flex items-start gap-2.5">
          <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
          <p>
            Google Sign-In is pre-configured with private user-scoped Cloud Firestore security
            rules. If you also want email/password login or password reset, enable the Email/Password
            provider in your Firebase Console under Authentication → Sign-in method.
          </p>
        </div>
      </section>

      {/* Study Preferences */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-5">
        <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
          Appearance & Study Preferences
        </h2>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label
              htmlFor="settings-language"
              className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1"
            >
              {t.interfaceLanguage}
            </label>
            <select
              id="settings-language"
              value={uiLanguage}
              onChange={(e) => {
                const next = e.target.value as UILanguage;
                setUiLanguage(next);
                showToast(
                  next === 'km'
                    ? 'បានប្តូរភាសាកម្មវិធីទៅជាភាសាខ្មែរ។'
                    : 'Switched interface language to English.',
                  'info'
                );
              }}
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm"
            >
              <option value="en">English (Default)</option>
              <option value="km">ភាសាខ្មែរ (Khmer UI)</option>
            </select>
          </div>

          <div>
            <label
              htmlFor="settings-theme"
              className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1"
            >
              Color Theme
            </label>
            <select
              id="settings-theme"
              value={settings.theme}
              onChange={(e) => {
                void updateSettings({ theme: e.target.value as 'light' | 'dark' });
                showToast(`Switched to ${e.target.value} theme.`, 'info');
              }}
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm"
            >
              <option value="light">Light Theme</option>
              <option value="dark">Dark Theme</option>
            </select>
          </div>

          <div>
            <label
              htmlFor="settings-accent"
              className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1"
            >
              Default Pronunciation Accent
            </label>
            <select
              id="settings-accent"
              value={settings.defaultAccent}
              onChange={(e) =>
                void updateSettings({ defaultAccent: e.target.value as 'en-US' | 'en-GB' })
              }
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm"
            >
              <option value="en-US">American English (en-US)</option>
              <option value="en-GB">British English (en-GB)</option>
            </select>
          </div>

          <div>
            <label
              htmlFor="settings-goal-minutes"
              className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1"
            >
              Daily Study Goal (minutes)
            </label>
            <input
              id="settings-goal-minutes"
              type="number"
              min={5}
              max={240}
              value={settings.dailyStudyGoalMinutes}
              onChange={(e) =>
                void updateSettings({
                  dailyStudyGoalMinutes: Math.max(5, Math.min(240, Number(e.target.value) || 20)),
                })
              }
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm font-mono-num"
            />
          </div>

          <div className="sm:col-span-2">
            <label
              htmlFor="settings-speech-rate"
              className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1"
            >
              Default Speech Speed
            </label>
            <select
              id="settings-speech-rate"
              value={String(settings.speechRate)}
              onChange={(e) => void updateSettings({ speechRate: Number(e.target.value) })}
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm"
            >
              <option value="0.72">Slow (0.72x)</option>
              <option value="1">Normal (1.0x)</option>
              <option value="1.15">Fast (1.15x)</option>
            </select>
          </div>
        </div>

        <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2.5 text-sm">
          <label className="flex items-center justify-between cursor-pointer">
            <span>Show IPA pronunciation on flashcard front</span>
            <input
              type="checkbox"
              checked={settings.showIpaOnFlashcardFront}
              onChange={(e) =>
                void updateSettings({ showIpaOnFlashcardFront: e.target.checked })
              }
            />
          </label>
          <label className="flex items-center justify-between cursor-pointer">
            <span>Auto-play pronunciation on flashcards</span>
            <input
              type="checkbox"
              checked={settings.autoPlayFlashcardAudio}
              onChange={(e) =>
                void updateSettings({ autoPlayFlashcardAudio: e.target.checked })
              }
            />
          </label>
          <label className="flex items-center justify-between cursor-pointer">
            <span>Show Khmer learning hints</span>
            <input
              type="checkbox"
              checked={settings.showKhmerHints}
              onChange={(e) => void updateSettings({ showKhmerHints: e.target.checked })}
            />
          </label>
        </div>
      </section>

      {/* Full Workspace Portable Backup & Restore */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
        <div className="space-y-1">
          <h2
            className={`text-base font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2 ${
              uiLanguage === 'km' ? 'font-khmer' : ''
            }`}
          >
            <HardDriveDownload className="w-4 h-4 text-sky-600 dark:text-sky-400" />
            {t.backupTitle}
          </h2>
          <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
            Export your entire learning workspace (lessons, vocabulary, SRS review intervals,
            typing drills, writing history, and mistakes) as a single portable JSON file — ideal
            when moving to your own deployment or another device.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={handleExportBackup}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-slate-900 dark:bg-sky-600 hover:bg-slate-800 dark:hover:bg-sky-700 text-white text-xs font-medium whitespace-nowrap ${
              uiLanguage === 'km' ? 'font-khmer' : ''
            }`}
          >
            <Download className="w-3.5 h-3.5" />
            {t.exportBackup}
          </button>

          <input
            ref={backupInputRef}
            type="file"
            accept="application/json,.json"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) handleRestoreFile(file);
              e.target.value = '';
            }}
          />
          <button
            type="button"
            onClick={() => backupInputRef.current?.click()}
            disabled={cloudSyncActive}
            title={
              cloudSyncActive
                ? 'Sign out to Local Study Mode to restore a local JSON backup'
                : 'Restore workspace from JSON backup'
            }
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 text-xs font-medium whitespace-nowrap ${
              uiLanguage === 'km' ? 'font-khmer' : ''
            }`}
          >
            <Upload className="w-3.5 h-3.5" />
            {t.importBackup}
          </button>
        </div>
      </section>

      {/* Reset Local Data */}
      {!cloudSyncActive && (
        <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Reset Local Study Data
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Restores the initial &ldquo;Urban Tales and Planning&rdquo; lesson and clears local
              practice history.
            </p>
          </div>
          <button
            type="button"
            onClick={() =>
              openConfirm({
                title: 'Reset local study workspace?',
                message:
                  'This will clear locally saved words, typing sessions, mistakes, and writing history, restoring the starter lesson.',
                confirmLabel: 'Reset Data',
                destructive: true,
                onConfirm: resetLocalStarterData,
              })
            }
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-red-200 dark:border-red-900 text-red-600 dark:text-red-400 text-xs font-medium hover:bg-red-50 dark:hover:bg-red-950/30 whitespace-nowrap shrink-0"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Reset Local Data
          </button>
        </section>
      )}
    </div>
  );
}
