import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Button } from '@/src/components/ui/button';

interface AudioWaveformPlayerProps {
  src: string;
  isDarkBubble?: boolean;
  seedKey?: string;
}

const WAVE_HEIGHTS = [
  6, 10, 15, 9, 18, 22, 13, 24, 17, 11, 21, 26, 16, 12, 23, 25, 14, 19, 10, 22, 16, 12, 20, 14, 9, 17, 11, 7,
];

function hashSeed(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i += 1) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

function formatAudioSeconds(secs: number): string {
  if (!Number.isFinite(secs) || secs <= 0) return '0:00';
  const rounded = Math.floor(secs);
  const mins = Math.floor(rounded / 60);
  const rem = rounded % 60;
  return `${mins}:${String(rem).padStart(2, '0')}`;
}

export const AudioWaveformPlayer: React.FC<AudioWaveformPlayerProps> = ({
  src,
  isDarkBubble = false,
  seedKey = '',
}) => {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [duration, setDuration] = useState(0);
  const [currentTime, setCurrentTime] = useState(0);

  const bars = useMemo(() => {
    const seed = hashSeed(seedKey || src || 'audio');
    return WAVE_HEIGHTS.map((base, idx) => {
      const offset = ((seed >> (idx % 16)) & 7) - 3;
      return Math.max(5, Math.min(26, base + offset));
    });
  }, [seedKey, src]);

  useEffect(() => {
    const el = audioRef.current;
    if (!el) return;

    const onLoaded = () => {
      if (Number.isFinite(el.duration) && el.duration > 0) {
        setDuration(el.duration);
      }
    };
    const onTime = () => setCurrentTime(el.currentTime || 0);
    const onEnded = () => {
      setIsPlaying(false);
      setCurrentTime(0);
    };
    const onPause = () => setIsPlaying(false);
    const onPlay = () => setIsPlaying(true);

    el.addEventListener('loadedmetadata', onLoaded);
    el.addEventListener('durationchange', onLoaded);
    el.addEventListener('timeupdate', onTime);
    el.addEventListener('ended', onEnded);
    el.addEventListener('pause', onPause);
    el.addEventListener('play', onPlay);

    return () => {
      el.removeEventListener('loadedmetadata', onLoaded);
      el.removeEventListener('durationchange', onLoaded);
      el.removeEventListener('timeupdate', onTime);
      el.removeEventListener('ended', onEnded);
      el.removeEventListener('pause', onPause);
      el.removeEventListener('play', onPlay);
    };
  }, [src]);

  const togglePlay = () => {
    const el = audioRef.current;
    if (!el) return;
    if (el.paused) {
      void el.play().catch(() => setIsPlaying(false));
    } else {
      el.pause();
    }
  };

  const progress = duration > 0 ? Math.min(1, Math.max(0, currentTime / duration)) : 0;
  const activeCount = Math.round(progress * bars.length);

  const handleSeekBar = (idx: number) => {
    const el = audioRef.current;
    if (!el || !duration) return;
    const ratio = (idx + 0.5) / bars.length;
    el.currentTime = ratio * duration;
    setCurrentTime(el.currentTime);
  };

  return (
    <div className="flex items-center gap-2.5 py-0.5 min-w-[12.5rem] sm:min-w-[14.6875rem]">
      <audio ref={audioRef} src={src} preload="metadata" className="hidden" />
      <Button
        type="button"
        variant="ghost"
        size="icon"
        onClick={togglePlay}
        aria-label={isPlaying ? 'Pausar nota de voz' : 'Reproducir nota de voz'}
        className={`rounded-full shrink-0 md:size-8 ${
          isDarkBubble
            ? 'bg-white/15 hover:bg-white/25 text-white hover:text-white'
            : 'bg-[#f0fdf4] hover:bg-[#d1fae5] text-[#164e43] hover:text-[#164e43]'
        }`}
      >
        {isPlaying ? (
          <svg viewBox="0 0 24 24" className="w-4 h-4 fill-current" aria-hidden="true">
            <rect x="6" y="5" width="4" height="14" rx="1" />
            <rect x="14" y="5" width="4" height="14" rx="1" />
          </svg>
        ) : (
          <svg viewBox="0 0 24 24" className="w-4 h-4 fill-current ml-0.5" aria-hidden="true">
            <path d="M8 5.14v14l11-7-11-7Z" />
          </svg>
        )}
      </Button>

      <div className="flex-1 min-w-0 flex items-center gap-[0.1875rem] h-7" aria-label="Onda de audio">
        {bars.map((heightPx, idx) => {
          const isPlayed = idx < activeCount;
          return (
            <button
              key={idx}
              type="button"
              onClick={() => handleSeekBar(idx)}
              style={{ height: `${heightPx / 16}rem` }}
              aria-label={`Ir al segundo ${idx + 1}`}
              className={`w-[0.1875rem] rounded-full transition-colors cursor-pointer shrink-0 ${
                isDarkBubble
                  ? isPlayed
                    ? 'bg-white'
                    : 'bg-white/40 hover:bg-white/65'
                  : isPlayed
                    ? 'bg-[#164e43]'
                    : 'bg-[#a7f3d0] hover:bg-[#6ee7b7]'
              }`}
            />
          );
        })}
      </div>

      {duration > 0 && (
        <span
          className={`text-xs md:text-[0.6875rem] tabular-nums shrink-0 ${
            isDarkBubble ? 'text-emerald-100/85' : 'text-slate-500'
          }`}
        >
          {isPlaying ? formatAudioSeconds(currentTime) : formatAudioSeconds(duration)}
        </span>
      )}
    </div>
  );
};
