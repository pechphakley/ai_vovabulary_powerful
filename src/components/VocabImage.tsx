import { useEffect, useRef, useState } from 'react';
import { ImageOff } from 'lucide-react';
import { isValidImageUrl } from '../utils/vocabUtils';

interface VocabImageProps {
  src: string | null | undefined;
  alt: string;
  word: string;
  className?: string;
}

export function VocabImage({ src, alt, word, className = 'h-48 w-full' }: VocabImageProps) {
  const validSrc = isValidImageUrl(src) ? src! : null;
  const [failed, setFailed] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const imgRef = useRef<HTMLImageElement>(null);

  useEffect(() => {
    setFailed(false);
    setLoaded(false);
    if (imgRef.current && imgRef.current.complete && imgRef.current.naturalWidth > 0) {
      setLoaded(true);
    }
  }, [validSrc]);

  if (!validSrc || failed) {
    return (
      <div
        className={`relative flex flex-col items-center justify-center overflow-hidden bg-slate-100 dark:bg-slate-800/80 text-slate-500 dark:text-slate-400 select-none ${className}`}
        role="img"
        aria-label={alt || `Visual placeholder for ${word}`}
      >
        <ImageOff className="w-7 h-7 mb-2 opacity-60" aria-hidden="true" />
        <span className="text-sm font-medium text-slate-700 dark:text-slate-200 px-3 text-center">
          {word}
        </span>
        <span className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
          No image available
        </span>
      </div>
    );
  }

  return (
    <div className={`relative overflow-hidden bg-slate-100 dark:bg-slate-800 ${className}`}>
      {!loaded && (
        <div
          className="absolute inset-0 animate-pulse bg-slate-200 dark:bg-slate-800"
          aria-hidden="true"
        />
      )}
      <img
        ref={imgRef}
        src={validSrc}
        alt={alt}
        referrerPolicy="no-referrer"
        onLoad={() => setLoaded(true)}
        onError={() => setFailed(true)}
        className={`h-full w-full object-cover transition-opacity duration-200 ${
          loaded ? 'opacity-100' : 'opacity-0'
        }`}
      />
    </div>
  );
}
