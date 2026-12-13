'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import QRCode from 'qrcode';
import {
  Check,
  Copy,
  ExternalLink,
  Home,
  ListVideo,
  LogOut,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  QrCode,
  Radio,
  RefreshCw,
  SkipForward,
  Smartphone,
  Trash2,
  Youtube,
} from 'lucide-react';
import { DeviceLoginModal } from '@/components/DeviceLoginModal';
import { LanguageToggle } from '@/components/LanguageToggle';
import { YouTubeLibraryPanel } from '@/components/YouTubeLibraryPanel';
import { YouTubePlayer } from '@/components/YouTubePlayer';
import { CanvasYouTubePlayer } from '@/components/CanvasYouTubePlayer';
import { isCanvasPlaybackSupported } from '@/lib/canvas-player/engine';
import { useLocale } from '@/hooks/useLocale';
import type { AuthUser } from '@/lib/auth-types';
import type { ControlAction, RoomState, SendMode } from '@/lib/types';
import { getYouTubeThumbnailUrl } from '@/lib/youtube';

const ROOM_STORAGE_KEY = 'tesla_hub_room_code';

interface HubClientProps {
  initialRoomCode?: string;
}

export function HubClient({ initialRoomCode }: HubClientProps) {
  const { locale, t, setLocale } = useLocale();
  const [room, setRoom] = useState<RoomState | null>(null);
  /** Key for this room's remote link, when the server has a passcode set. */
  const [remoteKey, setRemoteKey] = useState<string | null>(null);
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [remoteUrl, setRemoteUrl] = useState<string>('');
  const [sseConnected, setSseConnected] = useState(false);
  const [isExpanded, setIsExpanded] = useState(false);

  const [urlInput, setUrlInput] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'error'; message: string } | null>(null);
  const [copied, setCopied] = useState(false);
  const [authConfigured, setAuthConfigured] = useState(false);
  const [authUser, setAuthUser] = useState<AuthUser | null>(null);
  const [loginModalOpen, setLoginModalOpen] = useState(false);

  const roomCodeRef = useRef<string | null>(null);
  useEffect(() => {
    roomCodeRef.current = room?.roomCode ?? null;
  }, [room?.roomCode]);

  const toggleTheaterFullscreen = useCallback(async (expand: boolean) => {
    setIsExpanded(expand);
    try {
      if (expand) {
        if (!document.fullscreenElement && document.documentElement.requestFullscreen) {
          await document.documentElement.requestFullscreen();
        }
      } else if (document.fullscreenElement && document.exitFullscreen) {
        await document.exitFullscreen();
      }
    } catch {
      // Fallback to CSS fixed Theater overlay if browser blocks Fullscreen API
    }
  }, []);

  useEffect(() => {
    const onFullscreenChange = () => {
      if (!document.fullscreenElement) {
        setIsExpanded(false);
      }
    };
    document.addEventListener('fullscreenchange', onFullscreenChange);
    return () => document.removeEventListener('fullscreenchange', onFullscreenChange);
  }, []);

  const initRoom = useCallback(async (preferredCode?: string) => {
    const body =
      preferredCode && /^\d{4}$/.test(preferredCode) ? { roomCode: preferredCode } : {};
    const res = await fetch('/api/room', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    if (!res.ok) {
      throw new Error('Failed to initialize room');
    }
    const data = (await res.json()) as { room: RoomState; remoteKey?: string };
    setRoom(data.room);
    setRemoteKey(data.remoteKey ?? null);
    try {
      window.localStorage.setItem(ROOM_STORAGE_KEY, data.room.roomCode);
    } catch {
      // Ignore storage failures
    }
  }, []);

  useEffect(() => {
    let preferred = initialRoomCode?.trim();
    if (!preferred) {
      try {
        preferred = window.localStorage.getItem(ROOM_STORAGE_KEY) ?? undefined;
      } catch {
        preferred = undefined;
      }
    }
    initRoom(preferred).catch(() => {
      setFeedback({ type: 'error', message: 'Could not connect to server.' });
    });

    fetch('/api/auth/session')
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { configured?: boolean; user?: AuthUser | null } | null) => {
        if (!data) return;
        setAuthConfigured(Boolean(data.configured));
        setAuthUser(data.user ?? null);
      })
      .catch(() => {
        // Ignore auth probe failures
      });
  }, [initialRoomCode, initRoom]);

  // Generate QR code whenever roomCode changes
  useEffect(() => {
    if (!room?.roomCode || typeof window === 'undefined') return;
    const keyParam = remoteKey ? `&k=${encodeURIComponent(remoteKey)}` : '';
    const nextRemoteUrl = `${window.location.origin}/remote?room=${room.roomCode}${keyParam}`;
    setRemoteUrl(nextRemoteUrl);

    QRCode.toDataURL(nextRemoteUrl, {
      width: 280,
      margin: 2,
      color: {
        dark: '#08090c',
        light: '#ffffff',
      },
    })
      .then((dataUrl) => setQrDataUrl(dataUrl))
      .catch(() => setQrDataUrl(''));
  }, [room?.roomCode, remoteKey]);

  // Subscribe to SSE room updates
  useEffect(() => {
    if (!room?.roomCode) return;

    const es = new EventSource(`/api/room/${room.roomCode}/stream`);
    es.addEventListener('open', () => {
      setSseConnected(true);
    });
    es.addEventListener('room', (event) => {
      try {
        const nextRoom = JSON.parse((event as MessageEvent).data) as RoomState;
        setRoom(nextRoom);
        setSseConnected(true);
      } catch {
        // Ignore malformed frame
      }
    });
    es.onerror = () => {
      setSseConnected(false);
    };

    return () => {
      es.close();
      setSseConnected(false);
    };
  }, [room?.roomCode]);

  const sendControl = useCallback(async (action: ControlAction) => {
    const code = roomCodeRef.current;
    if (!code) return;
    try {
      const res = await fetch(`/api/room/${code}/control`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(action),
      });
      if (res.ok) {
        const data = (await res.json()) as { room: RoomState };
        setRoom(data.room);
      }
    } catch {
      // SSE will reconcile state when back online
    }
  }, []);

  const handleSendVideo = useCallback(
    async (rawUrlOrId: string, mode: SendMode, clearInput = false) => {
      const code = roomCodeRef.current;
      if (!code || !rawUrlOrId.trim()) return;
      setSubmitting(true);
      setFeedback(null);

      try {
        const res = await fetch(`/api/room/${code}/send`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            url: rawUrlOrId.trim(),
            mode,
            addedBy: authUser?.name || 'Car Screen',
          }),
        });
        const data = (await res.json()) as {
          ok?: boolean;
          error?: string;
          room?: RoomState;
          queued?: boolean;
        };
        if (!res.ok || !data.ok || !data.room) {
          setFeedback({ type: 'error', message: data.error ?? t.invalidUrlError });
          return;
        }
        setRoom(data.room);
        if (clearInput) {
          setUrlInput('');
        }
        setFeedback({
          type: 'ok',
          message: data.queued ? t.sentQueuedToast : t.sentPlayingToast,
        });
      } catch {
        setFeedback({ type: 'error', message: t.invalidUrlError });
      } finally {
        setSubmitting(false);
      }
    },
    [authUser?.name, t.invalidUrlError, t.sentPlayingToast, t.sentQueuedToast]
  );

  const handleSendUrl = async (mode: SendMode) => {
    if (!room?.roomCode || !urlInput.trim() || submitting) return;
    await handleSendVideo(urlInput, mode, true);
  };

  const handleLogout = async () => {
    try {
      await fetch('/api/auth/logout', { method: 'POST' });
    } finally {
      setAuthUser(null);
    }
  };

  const handleCopyRemoteUrl = async () => {
    if (!remoteUrl) return;
    try {
      await navigator.clipboard.writeText(remoteUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Ignore clipboard failure on restricted browsers
    }
  };

  const handleVideoEnded = useCallback(
    (endedVideoId: string) => {
      sendControl({ action: 'next', expectedCurrentVideoId: endedVideoId });
    },
    [sendControl]
  );

  const [isCanvasSupported, setIsCanvasSupported] = useState(false);
  const [canvasFailedVideoId, setCanvasFailedVideoId] = useState<string | null>(null);

  useEffect(() => {
    setIsCanvasSupported(isCanvasPlaybackSupported());
  }, []);

  // The canvas player's seek bar runs along the bottom edge, so overlays move to the top.
  const isCanvasPlayerActive =
    isCanvasSupported && !!room?.currentVideoId && canvasFailedVideoId !== room.currentVideoId;

  const handleCanvasFallback = useCallback((failedVideoId: string, error: Error) => {
    console.warn(`Canvas player fell back to the YouTube player for ${failedVideoId}:`, error.message);
    setCanvasFailedVideoId(failedVideoId);
  }, []);

  const handlePlayerStateChange = useCallback(
    (nextStatus: 'PLAYING' | 'PAUSED') => {
      if (!room || room.status === nextStatus) return;
      sendControl({ action: nextStatus === 'PLAYING' ? 'play' : 'pause' });
    },
    [room, sendControl]
  );

  const statusLabel = useMemo(() => {
    if (!room) return t.statusIdle;
    if (room.status === 'PLAYING') return t.statusPlaying;
    if (room.status === 'PAUSED') return t.statusPaused;
    return t.statusIdle;
  }, [room, t]);

  const currentVideoId = room?.currentVideoId ?? null;

  return (
    <div className="min-h-dvh bg-[#08090c] text-[#f4f6fa]">
      {/* Top Navigation & Direct YouTube Bar — compact for Tesla ~773x601 CSS viewport */}
      <header className="border-b border-white/[0.08] bg-[#0d0f14] px-3 py-2 sm:px-5">
        <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Link
              href="/"
              className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-white/10 bg-[#12141a] px-3 py-1.5 text-xs font-medium text-[#f4f6fa] transition-colors hover:border-white/20 hover:bg-[#1a1d25]"
            >
              <Home className="h-3.5 w-3.5 text-[#3e6ae1]" aria-hidden="true" />
              <span>{t.gateExitBtn}</span>
            </Link>
            <h1 className="text-sm font-semibold tracking-tight text-[#f4f6fa] sm:text-base">
              {t.appName}
            </h1>
          </div>

          {/* Direct YouTube Mode Buttons (same Fullscreen window, no target=_blank) */}
          <div className="flex flex-wrap items-center gap-1.5">
            <a
              href="https://www.youtube.com"
              className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-red-500/25 bg-[#e82127]/12 px-3 py-1.5 text-xs font-semibold text-[#ffd9db] transition-colors hover:bg-[#e82127]/22"
            >
              <Youtube className="h-3.5 w-3.5 text-[#ff4b52]" aria-hidden="true" />
              <span>YouTube</span>
              <ExternalLink className="h-3 w-3 opacity-75" aria-hidden="true" />
            </a>
            <a
              href="https://m.youtube.com"
              className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-white/10 bg-[#12141a] px-3 py-1.5 text-xs font-medium text-[#f4f6fa] transition-colors hover:border-white/20 hover:bg-[#1a1d25]"
            >
              <Youtube className="h-3.5 w-3.5 text-[#ff4b52]" aria-hidden="true" />
              <span>m.youtube</span>
            </a>
            {authUser ? (
              <button
                type="button"
                onClick={handleLogout}
                className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-white/10 bg-[#12141a] px-3 py-1.5 text-xs font-semibold text-[#f4f6fa] transition-colors hover:border-white/20 hover:bg-[#1a1d25]"
              >
                <LogOut className="h-3.5 w-3.5 text-[#9aa3b5]" aria-hidden="true" />
                <span>{t.signOutBtn}</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setLoginModalOpen(true)}
                className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-[#3e6ae1]/40 bg-[#3e6ae1]/15 px-3 py-1.5 text-xs font-semibold text-[#b8ccff] transition-colors hover:bg-[#3e6ae1]/25"
              >
                <Smartphone className="h-3.5 w-3.5 text-[#527cf0]" aria-hidden="true" />
                <span>{t.signInPhoneBtn}</span>
              </button>
            )}
            <LanguageToggle locale={locale} onChange={setLocale} />
          </div>
        </div>
      </header>

      {/* Main Cockpit Grid: triggers 2-column split at 720px+ so Tesla ~773px viewport fits side-by-side */}
      <main className="mx-auto grid max-w-[1440px] gap-3 p-3 sm:gap-4 sm:p-4 min-[720px]:grid-cols-12">
        {/* Left Stage: Video Player + Direct Paste Bar */}
        <section className="flex flex-col gap-3 min-[720px]:col-span-7 lg:col-span-8">
          <div
            className={
              isExpanded
                ? 'fixed inset-0 z-40 flex flex-col bg-black p-2 sm:p-3'
                : 'relative aspect-video w-full overflow-hidden rounded-2xl border border-white/10 bg-black shadow-[0_16px_48px_rgba(0,0,0,0.45)]'
            }
          >
            {isExpanded && (
              <div className="mb-2 flex shrink-0 items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => toggleTheaterFullscreen(false)}
                  className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-white/15 bg-[#12141a] px-3.5 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-[#1a1d25]"
                >
                  <Home className="h-3.5 w-3.5 text-[#3e6ae1]" aria-hidden="true" />
                  <span>{t.hubHomeBtn}</span>
                </button>

                <p className="min-w-0 flex-1 truncate text-center text-xs font-medium text-[#9aa3b5]">
                  {room?.currentVideoTitle || (currentVideoId ? `YouTube · ${currentVideoId}` : '')}
                </p>

                <div className="flex shrink-0 items-center gap-1.5">
                  {room && room.queue.length > 0 && (
                    <button
                      type="button"
                      onClick={() =>
                        sendControl({
                          action: 'next',
                          expectedCurrentVideoId: room.currentVideoId,
                        })
                      }
                      className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-white/15 bg-[#12141a] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#1a1d25]"
                    >
                      <SkipForward className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{t.nextBtn}</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => toggleTheaterFullscreen(false)}
                    aria-label={t.hubHomeBtn}
                    className="inline-flex min-h-10 items-center justify-center rounded-xl border border-white/15 bg-[#12141a] px-2.5 text-white hover:bg-[#1a1d25]"
                  >
                    <Minimize2 className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>
              </div>
            )}

            <div
              className={
                isExpanded
                  ? 'flex min-h-0 flex-1 items-center justify-center [container-type:size]'
                  : 'h-full w-full'
              }
            >
              <div
                style={
                  isExpanded
                    ? {
                        width: 'min(100cqw, calc(100cqh * 16 / 9))',
                        height: 'min(100cqh, calc(100cqw * 9 / 16))',
                      }
                    : undefined
                }
                className={
                  isExpanded
                    ? 'overflow-hidden rounded-xl bg-black'
                    : 'h-full w-full'
                }
              >
                {currentVideoId && isCanvasSupported && canvasFailedVideoId !== currentVideoId ? (
                  <CanvasYouTubePlayer
                    videoId={currentVideoId}
                    status={room?.status ?? 'PLAYING'}
                    labels={{
                      tapToPlay: t.canvasTapToPlay,
                      loading: t.canvasLoading,
                      engineBadge: t.canvasEngineBadge,
                      play: t.canvasPlay,
                      pause: t.canvasPause,
                      back: t.canvasBack10,
                      forward: t.canvasForward10,
                      seek: t.canvasSeek,
                    }}
                    onEnded={handleVideoEnded}
                    onPlayStateChange={handlePlayerStateChange}
                    onFallback={handleCanvasFallback}
                  />
                ) : currentVideoId ? (
                  <div className="relative h-full w-full">
                    <YouTubePlayer
                      videoId={currentVideoId}
                      status={room?.status ?? 'PLAYING'}
                      onEnded={handleVideoEnded}
                      onPlayStateChange={handlePlayerStateChange}
                    />
                    {isCanvasSupported && canvasFailedVideoId === currentVideoId && (
                      <span className="pointer-events-none absolute left-3 top-3 rounded-md bg-black/60 px-2 py-1 text-[11px] text-white/70">
                        {t.canvasFallbackNotice}
                      </span>
                    )}
                  </div>
                ) : (
                  <div className="flex h-full w-full flex-col items-center justify-center bg-[radial-gradient(circle_at_center,rgba(62,106,225,0.14),#0a0b0f_70%)] p-6 text-center">
                    <div className="flex h-14 w-14 items-center justify-center rounded-2xl border border-white/10 bg-[#12141a] text-[#3e6ae1]">
                      <Play className="h-7 w-7" aria-hidden="true" />
                    </div>
                    <h2 className="mt-4 text-xl font-semibold text-[#f4f6fa] sm:text-2xl">
                      {t.standbyTitle}
                    </h2>
                    <p className="mt-2 max-w-md text-sm leading-relaxed text-[#9aa3b5]">
                      {t.standbySubtitle}
                    </p>
                  </div>
                )}
              </div>
            </div>

            {!isExpanded && currentVideoId && (
              <button
                type="button"
                onClick={() => toggleTheaterFullscreen(true)}
                aria-label={t.expandCinemaBtn}
                className={`absolute right-3 ${isCanvasPlayerActive ? 'top-3' : 'bottom-3'} inline-flex min-h-11 items-center gap-2 rounded-xl border border-white/20 bg-black/75 px-3.5 py-2 text-xs font-semibold text-white backdrop-blur-md transition-colors hover:bg-black/90`}
              >
                <Maximize2 className="h-4 w-4" aria-hidden="true" />
                <span>{t.expandCinemaBtn}</span>
              </button>
            )}
          </div>

          {/* Now Playing & Transport Controls */}
          <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-2xl border border-white/10 bg-[#12141a] p-3">
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2 text-xs font-medium text-[#9aa3b5]">
                <span
                  className={`inline-block h-2 w-2 rounded-full ${
                    room?.status === 'PLAYING'
                      ? 'bg-emerald-400'
                      : room?.status === 'PAUSED'
                        ? 'bg-amber-400'
                        : 'bg-slate-500'
                  }`}
                />
                <span>{t.nowPlayingLabel}</span>
                <span>•</span>
                <span>{statusLabel}</span>
              </div>
              <p className="mt-1 truncate text-base font-semibold text-[#f4f6fa]">
                {currentVideoId
                  ? room?.currentVideoTitle || `YouTube · ${currentVideoId}`
                  : t.idleOnScreen}
              </p>
              {currentVideoId && room?.currentVideoAuthor && (
                <p className="truncate text-xs text-[#9aa3b5]">{room.currentVideoAuthor}</p>
              )}
              {currentVideoId && (
                <p className="mt-1 text-xs text-[#9aa3b5]/80">{t.tapToStartHint}</p>
              )}
            </div>

            <div className="flex items-center gap-2">
              {currentVideoId && (
                <button
                  type="button"
                  onClick={() =>
                    sendControl({
                      action: room?.status === 'PLAYING' ? 'pause' : 'play',
                    })
                  }
                  className="inline-flex min-h-12 items-center gap-2 rounded-xl border border-white/10 bg-[#1a1d25] px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:border-white/20 hover:bg-[#232733]"
                >
                  {room?.status === 'PLAYING' ? (
                    <>
                      <Pause className="h-4 w-4" aria-hidden="true" />
                      <span>{t.pauseBtn}</span>
                    </>
                  ) : (
                    <>
                      <Play className="h-4 w-4" aria-hidden="true" />
                      <span>{t.resumeBtn}</span>
                    </>
                  )}
                </button>
              )}

              <button
                type="button"
                disabled={!currentVideoId && (room?.queue.length ?? 0) === 0}
                onClick={() =>
                  sendControl({
                    action: 'next',
                    expectedCurrentVideoId: room?.currentVideoId ?? null,
                  })
                }
                className="inline-flex min-h-12 items-center gap-2 rounded-xl border border-white/10 bg-[#1a1d25] px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:border-white/20 hover:bg-[#232733] disabled:cursor-not-allowed disabled:opacity-40"
              >
                <SkipForward className="h-4 w-4" aria-hidden="true" />
                <span>{t.nextBtn}</span>
              </button>

              {currentVideoId && (
                <button
                  type="button"
                  onClick={() => toggleTheaterFullscreen(true)}
                  className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-[#3e6ae1] px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#527cf0]"
                >
                  <Maximize2 className="h-4 w-4" aria-hidden="true" />
                  <span>{t.expandCinemaBtn}</span>
                </button>
              )}
            </div>
          </div>

          {/* Direct Embed Link Input on Car Screen */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleSendUrl('play');
            }}
            className="rounded-2xl border border-white/10 bg-[#12141a] p-4"
          >
            <div className="flex flex-col gap-3 sm:flex-row">
              <input
                type="text"
                value={urlInput}
                onChange={(e) => setUrlInput(e.target.value)}
                placeholder={t.pasteUrlPlaceholder}
                aria-label={t.pasteUrlPlaceholder}
                className="min-h-12 flex-1 rounded-xl border border-white/10 bg-[#08090c] px-4 text-sm text-[#f4f6fa] placeholder-[#9aa3b5]/70 focus:border-[#3e6ae1]"
              />
              <div className="flex gap-2">
                <button
                  type="submit"
                  disabled={submitting || !urlInput.trim() || !room}
                  className="inline-flex min-h-12 flex-1 items-center justify-center gap-2 rounded-xl bg-[#3e6ae1] px-5 text-sm font-semibold text-white transition-colors hover:bg-[#527cf0] disabled:cursor-not-allowed disabled:opacity-45 sm:flex-none"
                >
                  <Play className="h-4 w-4" aria-hidden="true" />
                  <span>{t.playNowBtn}</span>
                </button>
                <button
                  type="button"
                  disabled={submitting || !urlInput.trim() || !room}
                  onClick={() => handleSendUrl('queue')}
                  className="inline-flex min-h-12 flex-1 items-center justify-center gap-2 rounded-xl border border-white/12 bg-[#1a1d25] px-4 text-sm font-semibold text-[#f4f6fa] transition-colors hover:border-white/25 hover:bg-[#232733] disabled:cursor-not-allowed disabled:opacity-45 sm:flex-none"
                >
                  <ListVideo className="h-4 w-4" aria-hidden="true" />
                  <span>{t.addToQueueBtn}</span>
                </button>
              </div>
            </div>
            {feedback && (
              <p
                role="status"
                className={`mt-2.5 text-xs font-medium ${
                  feedback.type === 'error' ? 'text-rose-400' : 'text-emerald-400'
                }`}
              >
                {feedback.message}
              </p>
            )}
          </form>
        </section>

        {/* Right Sidebar: QR Companion & Up Next Queue */}
        <aside className="flex flex-col gap-3 min-[720px]:col-span-5 lg:col-span-4">
          {/* Room & QR Code Card */}
          <div className="rounded-2xl border border-white/10 bg-[#12141a] p-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <QrCode className="h-4 w-4 text-[#3e6ae1]" aria-hidden="true" />
                <h2 className="text-sm font-semibold text-[#f4f6fa]">{t.companionTitle}</h2>
              </div>
              <span
                className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium ${
                  sseConnected
                    ? 'bg-emerald-500/15 text-emerald-300'
                    : 'bg-amber-500/15 text-amber-300'
                }`}
              >
                <Radio className="h-3 w-3" aria-hidden="true" />
                <span>{sseConnected ? t.liveConnected : t.reconnecting}</span>
              </span>
            </div>

            <div className="mt-3 flex flex-row items-center gap-3.5">
              <div className="flex h-28 w-28 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-white p-1.5 shadow-inner xl:h-32 xl:w-32">
                {qrDataUrl ? (
                  <img
                    src={qrDataUrl}
                    alt={`QR code for room ${room?.roomCode ?? ''}`}
                    className="h-full w-full object-contain"
                  />
                ) : (
                  <div className="h-full w-full animate-pulse rounded-xl bg-slate-200" />
                )}
              </div>

              <div className="flex min-w-0 flex-1 flex-col items-start text-left">
                <span className="text-xs font-medium text-[#9aa3b5]">{t.roomCodeLabel}</span>
                <span className="mt-0.5 font-mono text-3xl font-bold tracking-[0.14em] text-[#f4f6fa] tabular-nums xl:text-4xl">
                  {room?.roomCode ?? '----'}
                </span>
                <p className="mt-1 text-xs leading-snug text-[#9aa3b5]">{t.scanQrHint}</p>
              </div>
            </div>

            <div className="mt-4 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={handleCopyRemoteUrl}
                disabled={!remoteUrl}
                className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl border border-white/10 bg-[#1a1d25] px-3 py-2 text-xs font-semibold text-[#f4f6fa] transition-colors hover:border-white/20 hover:bg-[#232733]"
              >
                {copied ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
                    <span>{t.copiedLinkBtn}</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{t.copyLinkBtn}</span>
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={() => initRoom()}
                className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-white/10 bg-[#1a1d25] px-3.5 py-2 text-xs font-semibold text-[#f4f6fa] transition-colors hover:border-white/20 hover:bg-[#232733]"
              >
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{t.newRoomBtn}</span>
              </button>
            </div>
          </div>

          {/* Up Next Queue Card */}
          <div className="flex flex-1 flex-col rounded-2xl border border-white/10 bg-[#12141a] p-5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <ListVideo className="h-4 w-4 text-[#3e6ae1]" aria-hidden="true" />
                <h2 className="text-sm font-semibold text-[#f4f6fa]">
                  {t.upNextTitle}{' '}
                  <span className="ml-1 rounded-full bg-white/10 px-2 py-0.5 text-xs tabular-nums text-[#9aa3b5]">
                    {room?.queue.length ?? 0}
                  </span>
                </h2>
              </div>

              {(room?.queue.length ?? 0) > 0 && (
                <button
                  type="button"
                  onClick={() => sendControl({ action: 'clear_queue' })}
                  className="rounded-lg px-2.5 py-1.5 text-xs font-medium text-[#9aa3b5] transition-colors hover:bg-white/5 hover:text-rose-400"
                >
                  {t.clearQueueBtn}
                </button>
              )}
            </div>

            {!room || room.queue.length === 0 ? (
              <div className="my-auto flex flex-col items-center py-8 text-center">
                <ListVideo className="h-8 w-8 text-[#9aa3b5]/40" aria-hidden="true" />
                <p className="mt-3 text-sm font-medium text-[#f4f6fa]">{t.emptyQueueTitle}</p>
                <p className="mt-1 max-w-xs text-xs text-[#9aa3b5]">{t.emptyQueueSubtitle}</p>
              </div>
            ) : (
              <ul className="mt-4 flex max-h-[360px] flex-col gap-2.5 overflow-y-auto pr-1">
                {room.queue.map((item) => (
                  <li
                    key={item.id}
                    className="flex items-center gap-3 rounded-xl border border-white/[0.07] bg-[#1a1d25]/70 p-2.5"
                  >
                    <button
                      type="button"
                      onClick={() => sendControl({ action: 'play_queued', itemId: item.id })}
                      className="group relative h-14 w-24 shrink-0 overflow-hidden rounded-lg bg-black"
                      aria-label={`${t.playNowBtn}: ${item.title || item.videoId}`}
                    >
                      <img
                        src={getYouTubeThumbnailUrl(item.videoId)}
                        alt={item.title || item.videoId}
                        className="h-full w-full object-cover transition-transform group-hover:scale-105"
                      />
                      <span className="absolute inset-0 flex items-center justify-center bg-black/40 opacity-0 transition-opacity group-hover:opacity-100">
                        <Play className="h-5 w-5 text-white" aria-hidden="true" />
                      </span>
                    </button>

                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium text-[#f4f6fa]">
                        {item.title || `YouTube · ${item.videoId}`}
                      </p>
                      <p className="mt-0.5 truncate text-xs text-[#9aa3b5]">
                        {t.addedByPrefix} {item.addedBy}
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={() => sendControl({ action: 'remove_queued', itemId: item.id })}
                      aria-label={`Remove ${item.title || item.videoId}`}
                      className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-[#9aa3b5] transition-colors hover:bg-white/10 hover:text-rose-400"
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </aside>

        {/* Signed-in Personal YouTube Feed (Subscriptions / Liked / Playlists / Search) */}
        {authUser && (
          <div className="min-[720px]:col-span-12">
            <YouTubeLibraryPanel
              user={authUser}
              t={t}
              onSelectVideo={async (videoId, mode) => {
                await handleSendVideo(videoId, mode, false);
              }}
              onSessionExpired={() => setAuthUser(null)}
            />
          </div>
        )}
      </main>

      <DeviceLoginModal
        isOpen={loginModalOpen}
        configured={authConfigured}
        t={t}
        onClose={() => setLoginModalOpen(false)}
        onAuthenticated={(user) => setAuthUser(user)}
      />
    </div>
  );
}
