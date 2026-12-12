'use client';

import { useEffect, useRef, useState } from 'react';
import { Loader2, Play } from 'lucide-react';
import { CanvasPlaybackEngine, type EngineState } from '@/lib/canvas-player/engine';
import type { RoomStatus } from '@/lib/types';

const CANVAS_MAX_HEIGHT = 720;

interface CanvasYouTubePlayerProps {
  videoId: string;
  status: RoomStatus;
  labels: { tapToPlay: string; loading: string; engineBadge: string };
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

  const videoIdRef = useRef(videoId);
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

      <span className="pointer-events-none absolute left-3 top-3 rounded-md bg-black/50 px-2 py-1 text-[11px] font-medium text-white/70">
        {labels.engineBadge}
      </span>
    </div>
  );
}
