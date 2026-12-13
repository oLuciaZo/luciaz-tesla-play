'use client';

import { useEffect, useRef, useState } from 'react';
import { Loader2, Play } from 'lucide-react';
import { CanvasPlaybackEngine, type EngineState } from '@/lib/canvas-player/engine';
import { CanvasPlayerControls } from '@/components/CanvasPlayerControls';
import type { RoomStatus } from '@/lib/types';

const CANVAS_MAX_HEIGHT = 720;
/**
 * Used when the decoder cannot keep up. For 60 fps videos YouTube's H.264 jumps from 720p60
 * straight to 480p30, so this halves the frame rate as well as the size.
 */
const CANVAS_FALLBACK_MAX_HEIGHT = 480;
const POSITION_POLL_MS = 250;

interface CanvasYouTubePlayerProps {
  videoId: string;
  status: RoomStatus;
  labels: {
    tapToPlay: string;
    loading: string;
    engineBadge: string;
    play: string;
    pause: string;
    back: string;
    forward: string;
    seek: string;
  };
  onEnded: (endedVideoId: string) => void;
  onPlayStateChange?: (status: 'PLAYING' | 'PAUSED') => void;
  /** Called when this video cannot be played on the canvas, so the parent can fall back. */
  onFallback: (videoId: string, error: Error) => void;
}

/**
 * YouTube player that decodes with WebCodecs and draws onto a <canvas>.
 * Same contract as YouTubePlayer, plus `onFallback`.
 */
export function CanvasYouTubePlayer({
  videoId,
  status,
  labels,
  onEnded,
  onPlayStateChange,
  onFallback,
}: CanvasYouTubePlayerProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<CanvasPlaybackEngine | null>(null);
  const [engineState, setEngineState] = useState<EngineState>('idle');
  const [position, setPosition] = useState({ current: 0, duration: null as number | null });

  const videoIdRef = useRef(videoId);
  /** Height the current video is loaded at; drops to the fallback once per video. */
  const maxHeightRef = useRef(CANVAS_MAX_HEIGHT);
  const statusRef = useRef(status);
  const callbacksRef = useRef({ onEnded, onPlayStateChange, onFallback });
  useEffect(() => {
    videoIdRef.current = videoId;
    statusRef.current = status;
    callbacksRef.current = { onEnded, onPlayStateChange, onFallback };
  });

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    let engine: CanvasPlaybackEngine;
    try {
      engine = new CanvasPlaybackEngine(canvas, {
        onState: (state, error) => {
          setEngineState(state);
          if (state === 'ended') callbacksRef.current.onEnded(videoIdRef.current);
          if (state === 'error') {
            callbacksRef.current.onFallback(videoIdRef.current, error ?? new Error('Playback failed'));
          }
        },
        onStruggling: () => {
          if (maxHeightRef.current <= CANVAS_FALLBACK_MAX_HEIGHT) return;
          maxHeightRef.current = CANVAS_FALLBACK_MAX_HEIGHT;
          // Defer so the engine finishes its current frame before it is reloaded.
          queueMicrotask(() => {
            void engine.load(videoIdRef.current, CANVAS_FALLBACK_MAX_HEIGHT, true, engine.currentTime);
          });
        },
      });
    } catch (error) {
      callbacksRef.current.onFallback(
        videoIdRef.current,
        error instanceof Error ? error : new Error(String(error))
      );
      return;
    }

    engineRef.current = engine;
    return () => {
      engine.destroy();
      engineRef.current = null;
    };
  }, []);

  useEffect(() => {
    maxHeightRef.current = CANVAS_MAX_HEIGHT;
    void engineRef.current?.load(videoId, CANVAS_MAX_HEIGHT, statusRef.current !== 'PAUSED');
  }, [videoId]);

  useEffect(() => {
    const engine = engineRef.current;
    if (!engine) return;
    if (status === 'PAUSED') engine.pause();
    else if (status === 'PLAYING' && (engineState === 'paused' || engineState === 'needs-gesture')) {
      void engine.play();
    }
    // Only react to remote status changes; engineState transitions must not re-trigger play.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status]);

  useEffect(() => {
    const timer = setInterval(() => {
      const engine = engineRef.current;
      if (!engine) return;
      const next = { current: engine.currentTime, duration: engine.durationSeconds };
      setPosition((prev) =>
        Math.abs(prev.current - next.current) < 0.2 && prev.duration === next.duration ? prev : next
      );
    }, POSITION_POLL_MS);
    return () => clearInterval(timer);
  }, []);

  const handleSeek = (seconds: number) => {
    const engine = engineRef.current;
    if (!engine) return;
    setPosition((prev) => ({ ...prev, current: Math.max(0, seconds) }));
    void engine.seek(seconds);
  };

  const handleCanvasTap = () => {
    const engine = engineRef.current;
    if (!engine) return;
    if (engineState === 'playing') {
      engine.pause();
      callbacksRef.current.onPlayStateChange?.('PAUSED');
    } else if (engineState === 'paused' || engineState === 'needs-gesture' || engineState === 'ended') {
      void engine.play();
      callbacksRef.current.onPlayStateChange?.('PLAYING');
    }
  };

  const showTapOverlay = engineState === 'needs-gesture';
  const showLoading = engineState === 'loading' || engineState === 'idle';

  return (
    <div className="relative h-full w-full bg-black" aria-label="YouTube Video Player">
      <canvas
        ref={canvasRef}
        onClick={handleCanvasTap}
        className="h-full w-full cursor-pointer object-contain"
      />

      {showLoading && (
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-3 text-sm text-[#9aa3b5]">
          <Loader2 className="h-8 w-8 animate-spin text-[#3e6ae1]" aria-hidden="true" />
          {labels.loading}
        </div>
      )}

      {showTapOverlay && (
        <button
          type="button"
          onClick={handleCanvasTap}
          className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-black/60 text-base font-semibold text-white"
        >
          <span className="flex h-16 w-16 items-center justify-center rounded-full bg-[#3e6ae1]">
            <Play className="h-8 w-8" aria-hidden="true" />
          </span>
          {labels.tapToPlay}
        </button>
      )}

      {!showTapOverlay && engineState !== 'error' && engineState !== 'idle' && position.duration !== null && (
        <CanvasPlayerControls
          positionSeconds={position.current}
          durationSeconds={position.duration}
          isPlaying={engineState === 'playing'}
          labels={labels}
          onTogglePlay={handleCanvasTap}
          onSeek={handleSeek}
        />
      )}

      <span className="pointer-events-none absolute left-3 top-3 rounded-md bg-black/50 px-2 py-1 text-[11px] font-medium text-white/70">
        {labels.engineBadge}
      </span>
    </div>
  );
}
