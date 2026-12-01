import { useState } from 'react';
import { Volume2 } from 'lucide-react';
import { speakText } from '../utils/speech';

interface PronunciationButtonProps {
  text: string;
  accent?: 'en-US' | 'en-GB';
  rate?: number;
  repeat?: number;
  label?: string;
  size?: 'sm' | 'md';
  className?: string;
}

export function PronunciationButton({
  text,
  accent = 'en-US',
  rate = 1.0,
  repeat = 1,
  label,
  size = 'sm',
  className = '',
}: PronunciationButtonProps) {
  const [speaking, setSpeaking] = useState(false);

  const handlePlay = (e: React.MouseEvent) => {
    e.stopPropagation();
    setSpeaking(true);
    const ok = speakText(text, {
      accent,
      rate,
      repeat,
      onEnd: () => setSpeaking(false),
      onError: () => setSpeaking(false),
    });
    if (!ok) setSpeaking(false);
  };

  return (
    <button
      type="button"
      onClick={handlePlay}
      aria-label={label || `Play pronunciation for ${text}`}
      className={`inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-sky-600 ${
        size === 'sm' ? 'px-2.5 py-1.5 text-xs font-medium' : 'px-3.5 py-2 text-sm font-medium'
      } ${speaking ? 'border-sky-500 text-sky-700 dark:text-sky-300' : ''} ${className}`}
    >
      <Volume2 className={size === 'sm' ? 'w-3.5 h-3.5' : 'w-4 h-4'} aria-hidden="true" />
      {label && <span>{label}</span>}
    </button>
  );
}
