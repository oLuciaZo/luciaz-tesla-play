'use client';

import { useEffect, useRef } from 'react';
import type { RoomStatus } from '@/lib/types';

interface YTPlayerInstance {
  loadVideoById: (videoId: string) => void;
  playVideo: () => void;
  pauseVideo: () => void;
  destroy: () => void;
  getPlayerState: () => number;
}

interface YTNamespace {
  Player: new (
    element: HTMLElement | string,
    options: {
      videoId: string;
      width?: string | number;
      height?: string | number;
      playerVars?: Record<string, string | number>;
      events?: {
        onReady?: () => void;
        onStateChange?: (event: { data: number }) => void;
      };
    }
  ) => YTPlayerInstance;
  PlayerState: {
    ENDED: number;
    PLAYING: number;
    PAUSED: number;
  };
}

declare global {
  interface Window {
    YT?: YTNamespace;
    onYouTubeIframeAPIReady?: () => void;
    __ytApiCallbacks?: Array<() => void>;
  }
}

function loadYouTubeIframeApi(callback: () => void): void {
  if (typeof window === 'undefined') return;
  if (window.YT?.Player) {
    callback();
    return;
  }

  if (!window.__ytApiCallbacks) {
    window.__ytApiCallbacks = [];
    const previous = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      previous?.();
      const callbacks = window.__ytApiCallbacks ?? [];
      window.__ytApiCallbacks = [];
      callbacks.forEach((cb) => cb());
    };

    const script = document.createElement('script');
    script.src = 'https://www.youtube.com/iframe_api';
    script.async = true;
    document.head.appendChild(script);
  }

  window.__ytApiCallbacks.push(callback);
}

interface YouTubePlayerProps {
  videoId: string;
  status: RoomStatus;
  onEnded: (endedVideoId: string) => void;
  onPlayStateChange?: (status: 'PLAYING' | 'PAUSED') => void;
}

export function YouTubePlayer({
  videoId,
  status,
  onEnded,
  onPlayStateChange,
}: YouTubePlayerProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const playerRef = useRef<YTPlayerInstance | null>(null);
  const readyRef = useRef(false);
  const loadedVideoIdRef = useRef<string | null>(null);
  const suppressNextSyncRef = useRef(false);

  const videoIdRef = useRef(videoId);
  const statusRef = useRef(status);
  const onEndedRef = useRef(onEnded);
  const onPlayStateChangeRef = useRef(onPlayStateChange);

  useEffect(() => {
    videoIdRef.current = videoId;
    statusRef.current = status;
    onEndedRef.current = onEnded;
    onPlayStateChangeRef.current = onPlayStateChange;
  });

  useEffect(() => {
    let cancelled = false;
    const mountNode = containerRef.current;
    if (!mountNode) return;

    loadYouTubeIframeApi(() => {
      if (cancelled || !window.YT?.Player || !containerRef.current) return;

      // Create dedicated inner element so YT Player replacement never fights React DOM
      const playerHost = document.createElement('div');
      playerHost.className = 'h-full w-full';
      containerRef.current.innerHTML = '';
      containerRef.current.appendChild(playerHost);

      loadedVideoIdRef.current = videoIdRef.current;

      playerRef.current = new window.YT.Player(playerHost, {
        videoId: videoIdRef.current,
        width: '100%',
        height: '100%',
        playerVars: {
          autoplay: 1,
          playsinline: 1,
          rel: 0,
          modestbranding: 1,
          enablejsapi: 1,
          origin: window.location.origin,
        },
        events: {
          onReady: () => {
            readyRef.current = true;
            if (statusRef.current === 'PAUSED') {
              playerRef.current?.pauseVideo();
            } else {
              playerRef.current?.playVideo();
            }
          },
          onStateChange: (event) => {
            const stateCode = event.data;
            const YTState = window.YT?.PlayerState;
            if (!YTState) return;

            if (stateCode === YTState.ENDED) {
              onEndedRef.current(videoIdRef.current);
            } else if (stateCode === YTState.PLAYING) {
              if (!suppressNextSyncRef.current) {
                onPlayStateChangeRef.current?.('PLAYING');
              }
              suppressNextSyncRef.current = false;
            } else if (stateCode === YTState.PAUSED) {
              if (!suppressNextSyncRef.current) {
                onPlayStateChangeRef.current?.('PAUSED');
              }
              suppressNextSyncRef.current = false;
            }
          },
        },
      });
    });

    return () => {
      cancelled = true;
      readyRef.current = false;
      try {
        playerRef.current?.destroy();
      } catch {
        // Ignore cleanup errors
      }
      playerRef.current = null;
      if (mountNode) {
        mountNode.innerHTML = '';
      }
    };
    // Mount once; subsequent videoId & status updates flow through player methods below
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!readyRef.current || !playerRef.current) return;
    if (loadedVideoIdRef.current !== videoId) {
      loadedVideoIdRef.current = videoId;
      suppressNextSyncRef.current = true;
      playerRef.current.loadVideoById(videoId);
    }
  }, [videoId]);

  useEffect(() => {
    if (!readyRef.current || !playerRef.current || !window.YT?.PlayerState) return;
    const currentState = playerRef.current.getPlayerState?.();
    if (status === 'PAUSED' && currentState === window.YT.PlayerState.PLAYING) {
      suppressNextSyncRef.current = true;
      playerRef.current.pauseVideo();
    } else if (status === 'PLAYING' && currentState === window.YT.PlayerState.PAUSED) {
      suppressNextSyncRef.current = true;
      playerRef.current.playVideo();
    }
  }, [status]);

  return (
    <div
      ref={containerRef}
      className="h-full w-full bg-black"
      aria-label="YouTube Video Player"
    />
  );
}
