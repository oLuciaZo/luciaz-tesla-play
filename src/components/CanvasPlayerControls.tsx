'use client';

import { useState } from 'react';
import { Pause, Play, RotateCcw, RotateCw } from 'lucide-react';
import { formatPlaybackTime } from '@/lib/canvas-player/clock';

export const SKIP_SECONDS = 10;

interface CanvasPlayerControlsProps {
  positionSeconds: number;
  durationSeconds: number | null;
  isPlaying: boolean;
  labels: { play: string; pause: string; back: string; forward: string; seek: string };
  onTogglePlay: () => void;
  onSeek: (seconds: number) => void;
}

/**
 * Seek bar with play/pause and ±10 s buttons, sized for a car touchscreen.
 * While the thumb is dragged only the label follows it; the seek happens on release, so a
 * drag does not restart decoding on every pixel.
 */
export function CanvasPlayerControls({
  positionSeconds,
  durationSeconds,
  isPlaying,
  labels,
  onTogglePlay,
  onSeek,
}: CanvasPlayerControlsProps) {
  const [scrubSeconds, setScrubSeconds] = useState<number | null>(null);
  const duration = durationSeconds ?? 0;
  const shown = scrubSeconds ?? positionSeconds;

  const commitScrub = () => {
    if (scrubSeconds === null) return;
    onSeek(scrubSeconds);
    setScrubSeconds(null);
  };

  const buttonClass =
    'flex h-12 w-12 shrink-0 items-center justify-center rounded-full text-white transition hover:bg-white/10 active:bg-white/20';

  return (
    <div className="absolute inset-x-0 bottom-0 flex items-center gap-2 bg-gradient-to-t from-black/85 to-transparent px-3 pb-2 pt-8">
      <button type="button" onClick={() => onSeek(positionSeconds - SKIP_SECONDS)} className={buttonClass} aria-label={labels.back}>
        <RotateCcw className="h-6 w-6" aria-hidden="true" />
      </button>
      <button type="button" onClick={onTogglePlay} className={buttonClass} aria-label={isPlaying ? labels.pause : labels.play}>
        {isPlaying ? <Pause className="h-7 w-7" aria-hidden="true" /> : <Play className="h-7 w-7" aria-hidden="true" />}
      </button>
      <button type="button" onClick={() => onSeek(positionSeconds + SKIP_SECONDS)} className={buttonClass} aria-label={labels.forward}>
        <RotateCw className="h-6 w-6" aria-hidden="true" />
      </button>

      <span className="w-16 shrink-0 text-right text-xs tabular-nums text-white/80">{formatPlaybackTime(shown)}</span>
      <input
        type="range"
        min={0}
        max={duration || 1}
        step={0.5}
        value={Math.min(shown, duration || 1)}
        disabled={duration <= 0}
        aria-label={labels.seek}
        onChange={(e) => setScrubSeconds(Number(e.target.value))}
        onPointerUp={commitScrub}
        onKeyUp={commitScrub}
        onBlur={commitScrub}
        className="h-12 min-w-0 flex-1 cursor-pointer accent-[#3e6ae1]"
      />
      <span className="w-16 shrink-0 text-xs tabular-nums text-white/60">{formatPlaybackTime(duration)}</span>
    </div>
  );
}
