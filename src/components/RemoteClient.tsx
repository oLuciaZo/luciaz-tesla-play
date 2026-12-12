'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  ClipboardPaste,
  ListVideo,
  LogOut,
  Pause,
  Play,
  Radio,
  Share2,
  SkipForward,
  Smartphone,
  Trash2,
  User,
  X,
} from 'lucide-react';
import { DeviceLoginModal } from '@/components/DeviceLoginModal';
import { LanguageToggle } from '@/components/LanguageToggle';
import { ShortcutGuideModal } from '@/components/ShortcutGuideModal';
import { YouTubeLibraryPanel } from '@/components/YouTubeLibraryPanel';
import { useLocale } from '@/hooks/useLocale';
import type { AuthUser } from '@/lib/auth-types';
import type { ControlAction, RoomState, SendMode } from '@/lib/types';
import { getYouTubeThumbnailUrl } from '@/lib/youtube';

const NAME_STORAGE_KEY = 'tesla_hub_passenger_name';
const REMOTE_ROOM_STORAGE_KEY = 'tesla_hub_remote_room';

interface RemoteClientProps {
  initialRoomCode?: string;
}

export function RemoteClient({ initialRoomCode }: RemoteClientProps) {
  const { locale, t, setLocale } = useLocale();
  const [activeCode, setActiveCode] = useState<string>(() => {
    const trimmed = initialRoomCode?.trim() ?? '';
    return /^\d{4}$/.test(trimmed) ? trimmed : '';
  });
  const [codeInput, setCodeInput] = useState<string>(activeCode);
  const [room, setRoom] = useState<RoomState | null>(null);
  const [roomError, setRoomError] = useState<string | null>(null);
  const [loadingRoom, setLoadingRoom] = useState<boolean>(Boolean(activeCode));
  const [sseConnected, setSseConnected] = useState(false);

  const [urlInput, setUrlInput] = useState('');
  const [addedBy, setAddedBy] = useState('Passenger');
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'error'; message: string } | null>(null);
  const [authConfigured, setAuthConfigured] = useState(false);
  const [authUser, setAuthUser] = useState<AuthUser | null>(null);
  const [loginModalOpen, setLoginModalOpen] = useState(false);
  const [shortcutModalOpen, setShortcutModalOpen] = useState(false);

  useEffect(() => {
    try {
      const savedName = window.localStorage.getItem(NAME_STORAGE_KEY);
      if (savedName && savedName.trim()) {
        setAddedBy(savedName.trim());
      }
      if (!activeCode) {
        const savedRoom = window.localStorage.getItem(REMOTE_ROOM_STORAGE_KEY);
        if (savedRoom && /^\d{4}$/.test(savedRoom)) {
          setCodeInput(savedRoom);
        }
      }
    } catch {
      // Ignore storage failures
    }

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
  }, [activeCode]);

  const handleNameChange = (value: string) => {
    setAddedBy(value);
    try {
      window.localStorage.setItem(NAME_STORAGE_KEY, value);
    } catch {
      // Ignore storage failures
    }
  };

  const connectToRoom = useCallback(
    async (code: string) => {
      const cleaned = code.trim();
      if (!/^\d{4}$/.test(cleaned)) {
        setRoomError(t.roomNotFoundError);
        return;
      }

      setLoadingRoom(true);
      setRoomError(null);
      try {
        const res = await fetch(`/api/room/${cleaned}`);
        if (!res.ok) {
          setRoom(null);
          setActiveCode('');
          setRoomError(t.roomNotFoundError);
          return;
        }
        const data = (await res.json()) as { room: RoomState };
        setRoom(data.room);
        setActiveCode(data.room.roomCode);
        setCodeInput(data.room.roomCode);

        try {
          window.localStorage.setItem(REMOTE_ROOM_STORAGE_KEY, data.room.roomCode);
        } catch {
          // Ignore storage failures
        }

        if (typeof window !== 'undefined') {
          const nextUrl = new URL(window.location.href);
          nextUrl.searchParams.set('room', data.room.roomCode);
          window.history.replaceState({}, '', nextUrl.toString());
        }
      } catch {
        setRoomError(t.roomNotFoundError);
      } finally {
        setLoadingRoom(false);
      }
    },
    [t.roomNotFoundError]
  );

  useEffect(() => {
    if (activeCode) {
      connectToRoom(activeCode);
    }
  }, [activeCode, connectToRoom]);

  // Live SSE sync for the active room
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

  const handlePasteClipboard = async () => {
    setFeedback(null);
    try {
      const text = await navigator.clipboard.readText();
      if (text.trim()) {
        setUrlInput(text.trim());
      }
    } catch {
      setFeedback({ type: 'error', message: t.clipboardDeniedError });
    }
  };

  const sendVideoUrl = useCallback(
    async (rawUrlOrId: string, mode: SendMode, clearInput = false) => {
      if (!room?.roomCode || !rawUrlOrId.trim() || submitting) return;
      setSubmitting(true);
      setFeedback(null);

      try {
        const res = await fetch(`/api/room/${room.roomCode}/send`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            url: rawUrlOrId.trim(),
            mode,
            addedBy: addedBy.trim() || authUser?.name || 'Passenger',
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
    [room?.roomCode, submitting, addedBy, authUser?.name, t.invalidUrlError, t.sentPlayingToast, t.sentQueuedToast]
  );

  const handleSend = async (mode: SendMode) => {
    await sendVideoUrl(urlInput, mode, true);
  };

  const handleLogout = async () => {
    try {
      await fetch('/api/auth/logout', { method: 'POST' });
    } finally {
      setAuthUser(null);
    }
  };

  const sendControl = async (action: ControlAction) => {
    if (!room?.roomCode) return;
    try {
      const res = await fetch(`/api/room/${room.roomCode}/control`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(action),
      });
      if (res.ok) {
        const data = (await res.json()) as { room: RoomState };
        setRoom(data.room);
      }
    } catch {
      // SSE will reconcile on reconnect
    }
  };

  const handleSwitchRoom = () => {
    setRoom(null);
    setActiveCode('');
    setFeedback(null);
    setRoomError(null);
    if (typeof window !== 'undefined') {
      const nextUrl = new URL(window.location.href);
      nextUrl.searchParams.delete('room');
      window.history.replaceState({}, '', nextUrl.toString());
    }
  };

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-lg flex-col bg-[#08090c] px-4 py-5 text-[#f4f6fa] pb-10">
      {/* Header */}
      <header className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-white/10 bg-[#12141a] text-[#3e6ae1]">
            <Smartphone className="h-5 w-5" aria-hidden="true" />
          </div>
          <div>
            <h1 className="text-base font-semibold tracking-tight text-[#f4f6fa]">
              {t.remoteTitle}
            </h1>
            <p className="text-xs text-[#9aa3b5]">{t.remoteSubtitle}</p>
          </div>
        </div>
        <LanguageToggle locale={locale} onChange={setLocale} />
      </header>

      {/* Room Join Screen (when not connected to a room) */}
      {!room && !loadingRoom && (
        <section className="my-auto rounded-2xl border border-white/10 bg-[#12141a] p-6">
          <h2 className="text-lg font-semibold text-[#f4f6fa]">{t.enterRoomTitle}</h2>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              connectToRoom(codeInput);
            }}
            className="mt-4 flex flex-col gap-3"
          >
            <input
              type="text"
              inputMode="numeric"
              pattern="\d{4}"
              maxLength={4}
              value={codeInput}
              onChange={(e) => setCodeInput(e.target.value.replace(/\D/g, '').slice(0, 4))}
              placeholder={t.enterRoomPlaceholder}
              aria-label={t.enterRoomTitle}
              className="min-h-14 rounded-xl border border-white/12 bg-[#08090c] px-4 text-center font-mono text-3xl font-bold tracking-[0.25em] text-[#f4f6fa] placeholder:text-base placeholder:font-normal placeholder:tracking-normal placeholder:text-[#9aa3b5]/60 tabular-nums"
            />
            {roomError && (
              <p role="alert" className="text-center text-xs font-medium text-rose-400">
                {roomError}
              </p>
            )}
            <button
              type="submit"
              disabled={codeInput.length !== 4}
              className="min-h-13 rounded-xl bg-[#3e6ae1] px-5 text-base font-semibold text-white transition-colors hover:bg-[#527cf0] disabled:cursor-not-allowed disabled:opacity-45"
            >
              {t.joinRoomBtn}
            </button>
          </form>
        </section>
      )}

      {loadingRoom && (
        <div className="my-auto flex flex-col items-center py-16 text-center">
          <div className="h-9 w-9 animate-spin rounded-full border-2 border-[#3e6ae1] border-t-transparent" />
        </div>
      )}

      {/* Connected Remote UI */}
      {room && (
        <div className="mt-5 flex flex-col gap-4">
          {/* Room Status Pill */}
          <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-2xl border border-white/10 bg-[#12141a] px-4 py-3">
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="text-xs font-medium text-[#9aa3b5]">{t.roomCodeLabel}</span>
              <span className="font-mono text-xl font-bold tracking-[0.12em] text-[#f4f6fa] tabular-nums">
                {room.roomCode}
              </span>
              <span
                className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium ${
                  sseConnected
                    ? 'bg-emerald-500/15 text-emerald-300'
                    : 'bg-amber-500/15 text-amber-300'
                }`}
              >
                <Radio className="h-3 w-3" aria-hidden="true" />
                <span>{sseConnected ? t.liveConnected : t.reconnecting}</span>
              </span>
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setShortcutModalOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-[#1a1d25] px-2.5 py-1.5 text-xs font-medium text-[#f4f6fa] transition-colors hover:bg-[#232733]"
              >
                <Share2 className="h-3.5 w-3.5 text-[#3e6ae1]" aria-hidden="true" />
                <span>{t.iphoneShortcutBtn}</span>
              </button>
              <button
                type="button"
                onClick={handleSwitchRoom}
                className="rounded-lg px-2.5 py-1.5 text-xs font-medium text-[#9aa3b5] transition-colors hover:bg-white/5 hover:text-white"
              >
                {t.switchRoomBtn}
              </button>
            </div>
          </div>

          {/* Send Video Form */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleSend('play');
            }}
            className="rounded-2xl border border-white/10 bg-[#12141a] p-4"
          >
            <div className="flex items-center gap-2">
              <div className="relative flex-1">
                <input
                  type="text"
                  value={urlInput}
                  onChange={(e) => setUrlInput(e.target.value)}
                  placeholder={t.pasteUrlPlaceholder}
                  aria-label={t.pasteUrlPlaceholder}
                  className="min-h-13 w-full rounded-xl border border-white/12 bg-[#08090c] pr-10 pl-3.5 text-sm text-[#f4f6fa] placeholder-[#9aa3b5]/70 focus:border-[#3e6ae1]"
                />
                {urlInput && (
                  <button
                    type="button"
                    onClick={() => setUrlInput('')}
                    aria-label="Clear link"
                    className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded-lg p-1 text-[#9aa3b5] hover:text-white"
                  >
                    <X className="h-4 w-4" aria-hidden="true" />
                  </button>
                )}
              </div>

              <button
                type="button"
                onClick={handlePasteClipboard}
                className="inline-flex min-h-13 shrink-0 items-center gap-1.5 rounded-xl border border-white/12 bg-[#1a1d25] px-3.5 text-xs font-semibold text-[#f4f6fa] transition-colors hover:bg-[#232733]"
              >
                <ClipboardPaste className="h-4 w-4 text-[#3e6ae1]" aria-hidden="true" />
                <span>{t.pasteClipboardBtn}</span>
              </button>
            </div>

            <div className="mt-3 flex items-center gap-2">
              <label
                htmlFor="passenger-name"
                className="inline-flex items-center gap-1.5 text-xs font-medium text-[#9aa3b5]"
              >
                <User className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{t.yourNameLabel}</span>
              </label>
              <input
                id="passenger-name"
                type="text"
                maxLength={32}
                value={addedBy}
                onChange={(e) => handleNameChange(e.target.value)}
                placeholder={t.yourNamePlaceholder}
                className="min-h-10 flex-1 rounded-xl border border-white/10 bg-[#08090c] px-3 text-xs text-[#f4f6fa] placeholder-[#9aa3b5]/60"
              />
            </div>

            <div className="mt-3.5 grid grid-cols-2 gap-2.5">
              <button
                type="submit"
                disabled={submitting || !urlInput.trim()}
                className="inline-flex min-h-13 items-center justify-center gap-2 rounded-xl bg-[#3e6ae1] px-4 text-sm font-semibold text-white transition-colors hover:bg-[#527cf0] disabled:cursor-not-allowed disabled:opacity-45"
              >
                <Play className="h-4 w-4" aria-hidden="true" />
                <span>{t.playNowBtn}</span>
              </button>
              <button
                type="button"
                disabled={submitting || !urlInput.trim()}
                onClick={() => handleSend('queue')}
                className="inline-flex min-h-13 items-center justify-center gap-2 rounded-xl border border-white/12 bg-[#1a1d25] px-4 text-sm font-semibold text-[#f4f6fa] transition-colors hover:bg-[#232733] disabled:cursor-not-allowed disabled:opacity-45"
              >
                <ListVideo className="h-4 w-4" aria-hidden="true" />
                <span>{t.addToQueueBtn}</span>
              </button>
            </div>

            {feedback && (
              <p
                role="status"
                className={`mt-3 text-xs font-medium ${
                  feedback.type === 'error' ? 'text-rose-400' : 'text-emerald-400'
                }`}
              >
                {feedback.message}
              </p>
            )}
          </form>

          {/* Now Playing + Remote Transport */}
          <section className="rounded-2xl border border-white/10 bg-[#12141a] p-4">
            <div className="flex items-center justify-between text-xs font-medium text-[#9aa3b5]">
              <span>{t.nowPlayingLabel}</span>
              <span>
                {room.status === 'PLAYING'
                  ? t.statusPlaying
                  : room.status === 'PAUSED'
                    ? t.statusPaused
                    : t.statusIdle}
              </span>
            </div>

            {room.currentVideoId ? (
              <div className="mt-3 flex items-center gap-3">
                <img
                  src={getYouTubeThumbnailUrl(room.currentVideoId)}
                  alt={room.currentVideoTitle || room.currentVideoId}
                  className="h-16 w-28 shrink-0 rounded-xl bg-black object-cover"
                />
                <div className="min-w-0 flex-1">
                  <p className="line-clamp-2 text-sm font-semibold text-[#f4f6fa]">
                    {room.currentVideoTitle || `YouTube · ${room.currentVideoId}`}
                  </p>
                  {room.currentVideoAuthor && (
                    <p className="mt-0.5 truncate text-xs text-[#9aa3b5]">
                      {room.currentVideoAuthor}
                    </p>
                  )}
                </div>
              </div>
            ) : (
              <p className="mt-3 text-sm text-[#9aa3b5]">{t.idleOnScreen}</p>
            )}

            <div className="mt-4 grid grid-cols-2 gap-2.5">
              <button
                type="button"
                disabled={!room.currentVideoId}
                onClick={() =>
                  sendControl({
                    action: room.status === 'PLAYING' ? 'pause' : 'play',
                  })
                }
                className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl border border-white/12 bg-[#1a1d25] px-4 text-sm font-semibold text-[#f4f6fa] transition-colors hover:bg-[#232733] disabled:cursor-not-allowed disabled:opacity-40"
              >
                {room.status === 'PLAYING' ? (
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

              <button
                type="button"
                disabled={!room.currentVideoId && room.queue.length === 0}
                onClick={() =>
                  sendControl({
                    action: 'next',
                    expectedCurrentVideoId: room.currentVideoId,
                  })
                }
                className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl border border-white/12 bg-[#1a1d25] px-4 text-sm font-semibold text-[#f4f6fa] transition-colors hover:bg-[#232733] disabled:cursor-not-allowed disabled:opacity-40"
              >
                <SkipForward className="h-4 w-4" aria-hidden="true" />
                <span>{t.nextBtn}</span>
              </button>
            </div>
          </section>

          {/* Queue List */}
          <section className="rounded-2xl border border-white/10 bg-[#12141a] p-4">
            <div className="flex items-center justify-between">
              <h2 className="flex items-center gap-2 text-sm font-semibold text-[#f4f6fa]">
                <ListVideo className="h-4 w-4 text-[#3e6ae1]" aria-hidden="true" />
                <span>{t.upNextTitle}</span>
                <span className="rounded-full bg-white/10 px-2 py-0.5 text-xs tabular-nums text-[#9aa3b5]">
                  {room.queue.length}
                </span>
              </h2>
              {room.queue.length > 0 && (
                <button
                  type="button"
                  onClick={() => sendControl({ action: 'clear_queue' })}
                  className="rounded-lg px-2 py-1 text-xs font-medium text-[#9aa3b5] hover:bg-white/5 hover:text-rose-400"
                >
                  {t.clearQueueBtn}
                </button>
              )}
            </div>

            {room.queue.length === 0 ? (
              <div className="py-6 text-center">
                <p className="text-sm font-medium text-[#f4f6fa]">{t.emptyQueueTitle}</p>
                <p className="mt-1 text-xs text-[#9aa3b5]">{t.emptyQueueSubtitle}</p>
              </div>
            ) : (
              <ul className="mt-3 flex flex-col gap-2.5">
                {room.queue.map((item) => (
                  <li
                    key={item.id}
                    className="flex items-center gap-3 rounded-xl border border-white/[0.07] bg-[#1a1d25]/70 p-2.5"
                  >
                    <button
                      type="button"
                      onClick={() => sendControl({ action: 'play_queued', itemId: item.id })}
                      aria-label={`${t.playNowBtn}: ${item.title || item.videoId}`}
                      className="relative h-14 w-24 shrink-0 overflow-hidden rounded-lg bg-black"
                    >
                      <img
                        src={getYouTubeThumbnailUrl(item.videoId)}
                        alt={item.title || item.videoId}
                        className="h-full w-full object-cover"
                      />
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
                      className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-[#9aa3b5] hover:bg-white/10 hover:text-rose-400"
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {/* Search & My YouTube (Subscriptions / Liked / Playlists) */}
          {authUser ? (
            <div className="flex flex-col gap-2">
              <YouTubeLibraryPanel
                user={authUser}
                t={t}
                onSelectVideo={async (videoId, mode) => {
                  await sendVideoUrl(videoId, mode, false);
                }}
                onSessionExpired={() => setAuthUser(null)}
              />
              <button
                type="button"
                onClick={handleLogout}
                className="inline-flex min-h-10 items-center justify-center gap-1.5 self-end rounded-xl border border-white/10 bg-[#12141a] px-3.5 text-xs font-medium text-[#9aa3b5] hover:text-white"
              >
                <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{t.signOutBtn}</span>
              </button>
            </div>
          ) : (
            <section className="rounded-2xl border border-white/10 bg-[#12141a] p-4">
              <h2 className="text-sm font-semibold text-[#f4f6fa]">
                {t.remoteYoutubeConnectTitle}
              </h2>
              <p className="mt-1 text-xs leading-relaxed text-[#9aa3b5]">
                {t.remoteYoutubeConnectSubtitle}
              </p>
              <button
                type="button"
                onClick={() => setLoginModalOpen(true)}
                className="mt-3 inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl border border-[#3e6ae1]/40 bg-[#3e6ae1]/15 px-4 text-sm font-semibold text-[#b8ccff] transition-colors hover:bg-[#3e6ae1]/25"
              >
                <Smartphone className="h-4 w-4 text-[#527cf0]" aria-hidden="true" />
                <span>{t.signInPhoneBtn}</span>
              </button>
            </section>
          )}
        </div>
      )}

      <DeviceLoginModal
        isOpen={loginModalOpen}
        configured={authConfigured}
        t={t}
        onClose={() => setLoginModalOpen(false)}
        onAuthenticated={(user) => setAuthUser(user)}
      />

      {room && (
        <ShortcutGuideModal
          isOpen={shortcutModalOpen}
          roomCode={room.roomCode}
          t={t}
          onClose={() => setShortcutModalOpen(false)}
        />
      )}
    </main>
  );
}
