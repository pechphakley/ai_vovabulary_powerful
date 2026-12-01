export interface SpeakOptions {
  accent?: 'en-US' | 'en-GB';
  rate?: number; // 0.75 slow, 1.0 normal
  repeat?: number; // 1..3
  onEnd?: () => void;
  onError?: (message: string) => void;
}

export function isSpeechSynthesisSupported(): boolean {
  return typeof window !== 'undefined' && 'speechSynthesis' in window;
}

export function stopSpeaking(): void {
  if (isSpeechSynthesisSupported()) {
    window.speechSynthesis.cancel();
  }
}

export function speakText(text: string, options: SpeakOptions = {}): boolean {
  if (!isSpeechSynthesisSupported()) {
    options.onError?.('Text-to-speech is not supported in this browser.');
    return false;
  }

  const clean = text.trim();
  if (!clean) return false;

  const accent = options.accent ?? 'en-US';
  const rate = options.rate ?? 1.0;
  const repeat = Math.min(3, Math.max(1, options.repeat ?? 1));

  window.speechSynthesis.cancel();

  const voices = window.speechSynthesis.getVoices();
  const preferredVoice =
    voices.find((v) => v.lang.toLowerCase() === accent.toLowerCase()) ||
    voices.find((v) => v.lang.toLowerCase().startsWith(accent.slice(0, 2).toLowerCase()));

  let count = 0;

  const enqueueNext = () => {
    const utterance = new SpeechSynthesisUtterance(clean);
    utterance.lang = accent;
    utterance.rate = rate;
    if (preferredVoice) {
      utterance.voice = preferredVoice;
    }
    utterance.onend = () => {
      count += 1;
      if (count < repeat) {
        setTimeout(enqueueNext, 420);
      } else {
        options.onEnd?.();
      }
    };
    utterance.onerror = () => {
      options.onError?.('Could not play browser speech audio.');
    };
    window.speechSynthesis.speak(utterance);
  };

  enqueueNext();
  return true;
}

export function playFeedbackTone(kind: 'correct' | 'incorrect') {
  if (typeof window === 'undefined') return;
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.type = kind === 'correct' ? 'sine' : 'triangle';
    osc.frequency.value = kind === 'correct' ? 660 : 210;
    gain.gain.setValueAtTime(0.06, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.14);
    osc.start();
    osc.stop(ctx.currentTime + 0.14);
  } catch {
    // Audio feedback is optional; ignore autoplay restrictions silently
  }
}

interface BrowserSpeechRecognition {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  start: () => void;
  stop: () => void;
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
}

export function isSpeechRecognitionSupported(): boolean {
  if (typeof window === 'undefined') return false;
  const w = window as unknown as Record<string, unknown>;
  return Boolean(w.SpeechRecognition || w.webkitSpeechRecognition);
}

export function createSpeechRecognizer(
  accent: 'en-US' | 'en-GB',
  onTranscript: (text: string) => void,
  onError: (err: string) => void,
  onEnd: () => void
): BrowserSpeechRecognition | null {
  if (!isSpeechRecognitionSupported()) return null;
  const w = window as unknown as Record<string, new () => BrowserSpeechRecognition>;
  const Ctor = w.SpeechRecognition || w.webkitSpeechRecognition;
  const rec = new Ctor();
  rec.lang = accent;
  rec.interimResults = false;
  rec.maxAlternatives = 1;
  rec.onresult = (event) => {
    const transcript = event.results?.[0]?.[0]?.transcript ?? '';
    onTranscript(transcript);
  };
  rec.onerror = (event) => {
    onError(event.error || 'Speech recognition error');
  };
  rec.onend = onEnd;
  return rec;
}
