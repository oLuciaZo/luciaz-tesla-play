'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  ArrowLeft,
  Heart,
  ListVideo,
  Play,
  Plus,
  Search,
  Tv,
  Users,
} from 'lucide-react';
import type {
  AuthUser,
  YouTubeChannelSummary,
  YouTubePlaylistSummary,
  YouTubeVideoItem,
} from '@/lib/auth-types';
import type { Dictionary } from '@/lib/i18n';
import type { SendMode } from '@/lib/types';

type FeedTab = 'subscriptions' | 'liked' | 'playlists' | 'search';

interface YouTubeLibraryPanelProps {
  user: AuthUser;
  t: Dictionary;
  onSelectVideo: (videoId: string, mode: SendMode) => Promise<void>;
  onSessionExpired: () => void;
}

export function YouTubeLibraryPanel({
  user,
  t,
  onSelectVideo,
  onSessionExpired,
}: YouTubeLibraryPanelProps) {
  const [activeTab, setActiveTab] = useState<FeedTab>('subscriptions');
  const [channels, setChannels] = useState<YouTubeChannelSummary[]>([]);
  const [selectedUploadsId, setSelectedUploadsId] = useState<string | null>(null);
  const [playlists, setPlaylists] = useState<YouTubePlaylistSummary[]>([]);
  const [selectedPlaylistTitle, setSelectedPlaylistTitle] = useState<string | null>(null);
  const [videos, setVideos] = useState<YouTubeVideoItem[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadFeed = useCallback(
    async (tab: 'subscriptions' | 'liked' | 'playlists', uploadsPlaylistId?: string) => {
      setLoading(true);
      setError(null);
      try {
        const params = new URLSearchParams({ tab });
        if (uploadsPlaylistId) {
          params.set('uploadsPlaylistId', uploadsPlaylistId);
        }
        const res = await fetch(`/api/youtube/feed?${params.toString()}`);
        if (res.status === 401) {
          onSessionExpired();
          return;
        }
        const data = (await res.json()) as {
          ok?: boolean;
          error?: string;
          channels?: YouTubeChannelSummary[];
          activeUploadsPlaylistId?: string | null;
          playlists?: YouTubePlaylistSummary[];
          videos?: YouTubeVideoItem[];
        };
        if (!res.ok || !data.ok) {
          setError(data.error ?? 'Failed to load YouTube feed.');
          return;
        }
        if (tab === 'subscriptions') {
          setChannels(data.channels ?? []);
          setSelectedUploadsId(data.activeUploadsPlaylistId ?? null);
          setVideos(data.videos ?? []);
        } else if (tab === 'playlists') {
          setSelectedPlaylistTitle(null);
          setPlaylists(data.playlists ?? []);
          setVideos([]);
        } else {
          setVideos(data.videos ?? []);
        }
      } catch {
        setError('Unable to reach server.');
      } finally {
        setLoading(false);
      }
    },
    [onSessionExpired]
  );

  useEffect(() => {
    if (activeTab !== 'search') {
      loadFeed(activeTab);
    }
  }, [activeTab, loadFeed]);

  const handleOpenPlaylist = async (playlist: YouTubePlaylistSummary) => {
    setLoading(true);
    setError(null);
    setSelectedPlaylistTitle(playlist.title);
    try {
      const res = await fetch(
        `/api/youtube/feed?playlistId=${encodeURIComponent(playlist.playlistId)}`
      );
      if (res.status === 401) {
        onSessionExpired();
        return;
      }
      const data = (await res.json()) as {
        ok?: boolean;
        error?: string;
        videos?: YouTubeVideoItem[];
      };
      if (!res.ok || !data.ok) {
        setError(data.error ?? 'Failed to load playlist.');
        return;
      }
      setVideos(data.videos ?? []);
    } catch {
      setError('Unable to reach server.');
    } finally {
      setLoading(false);
    }
  };

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = searchQuery.trim();
    if (!q) return;
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/youtube/search?q=${encodeURIComponent(q)}`);
      if (res.status === 401) {
        onSessionExpired();
        return;
      }
      const data = (await res.json()) as {
        ok?: boolean;
        error?: string;
        videos?: YouTubeVideoItem[];
      };
      if (!res.ok || !data.ok) {
        setError(data.error ?? 'Search failed.');
        return;
      }
      setVideos(data.videos ?? []);
    } catch {
      setError('Unable to reach server.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <section className="rounded-2xl border border-white/10 bg-[#12141a] p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          {user.picture ? (
            <img
              src={user.picture}
              alt={user.name}
              className="h-8 w-8 rounded-full border border-white/15 object-cover"
            />
          ) : (
            <div className="flex h-8 w-8 items-center justify-center rounded-full bg-[#3e6ae1]/20 text-[#7da2ff]">
              <Tv className="h-4 w-4" aria-hidden="true" />
            </div>
          )}
          <div>
            <h2 className="text-sm font-semibold text-[#f4f6fa]">{t.myYoutubeTitle}</h2>
            <p className="text-xs text-[#9aa3b5]">{user.email || user.name}</p>
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="flex flex-wrap gap-1.5">
          {(
            [
              { id: 'subscriptions', label: t.tabSubscriptions, Icon: Users },
              { id: 'liked', label: t.tabLiked, Icon: Heart },
              { id: 'playlists', label: t.tabPlaylists, Icon: ListVideo },
              { id: 'search', label: t.tabSearch, Icon: Search },
            ] as const
          ).map(({ id, label, Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => setActiveTab(id)}
              className={`inline-flex min-h-10 items-center gap-1.5 rounded-xl px-3.5 text-xs font-semibold transition-colors ${
                activeTab === id
                  ? 'bg-[#3e6ae1] text-white'
                  : 'border border-white/10 bg-[#1a1d25] text-[#9aa3b5] hover:text-white'
              }`}
            >
              <Icon className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{label}</span>
            </button>
          ))}
        </div>
      </div>

      {/* Subscribed Channels Strip */}
      {activeTab === 'subscriptions' && channels.length > 0 && (
        <div className="mt-4 flex gap-2 overflow-x-auto pb-2">
          {channels.map((ch) => {
            const active = ch.uploadsPlaylistId && ch.uploadsPlaylistId === selectedUploadsId;
            return (
              <button
                key={ch.channelId}
                type="button"
                disabled={!ch.uploadsPlaylistId}
                onClick={() => {
                  if (ch.uploadsPlaylistId) {
                    loadFeed('subscriptions', ch.uploadsPlaylistId);
                  }
                }}
                className={`inline-flex min-h-10 shrink-0 items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-medium transition-colors ${
                  active
                    ? 'border-[#3e6ae1] bg-[#3e6ae1]/20 text-white'
                    : 'border-white/10 bg-[#1a1d25] text-[#9aa3b5] hover:border-white/20 hover:text-white'
                }`}
              >
                {ch.thumbnailUrl && (
                  <img
                    src={ch.thumbnailUrl}
                    alt=""
                    className="h-5 w-5 rounded-full object-cover"
                  />
                )}
                <span className="max-w-[140px] truncate">{ch.title}</span>
              </button>
            );
          })}
        </div>
      )}

      {/* Search Bar */}
      {activeTab === 'search' && (
        <form onSubmit={handleSearch} className="mt-4 flex gap-2">
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={t.searchPlaceholder}
            aria-label={t.searchPlaceholder}
            className="min-h-11 flex-1 rounded-xl border border-white/10 bg-[#08090c] px-4 text-sm text-[#f4f6fa] placeholder-[#9aa3b5]/70 focus:border-[#3e6ae1]"
          />
          <button
            type="submit"
            disabled={loading || !searchQuery.trim()}
            className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-[#3e6ae1] px-5 text-sm font-semibold text-white hover:bg-[#527cf0] disabled:opacity-45"
          >
            <Search className="h-4 w-4" aria-hidden="true" />
            <span>{t.searchBtn}</span>
          </button>
        </form>
      )}

      {/* Playlist Drilldown Header */}
      {activeTab === 'playlists' && selectedPlaylistTitle && (
        <div className="mt-4 flex items-center gap-3">
          <button
            type="button"
            onClick={() => {
              setSelectedPlaylistTitle(null);
              setVideos([]);
            }}
            className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-white/10 bg-[#1a1d25] px-3 text-xs font-semibold text-[#f4f6fa] hover:bg-[#232733]"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{t.backToPlaylistsBtn}</span>
          </button>
          <span className="truncate text-sm font-semibold text-[#f4f6fa]">
            {selectedPlaylistTitle}
          </span>
        </div>
      )}

      {error && (
        <p role="alert" className="mt-4 text-xs font-medium text-rose-400">
          {error}
        </p>
      )}

      {loading ? (
        <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {[1, 2, 3].map((n) => (
            <div key={n} className="h-44 animate-pulse rounded-xl bg-[#1a1d25]" />
          ))}
        </div>
      ) : activeTab === 'playlists' && !selectedPlaylistTitle ? (
        <div className="mt-4 grid gap-3 min-[600px]:grid-cols-2 lg:grid-cols-3">
          {playlists.map((pl) => (
            <button
              key={pl.playlistId}
              type="button"
              onClick={() => handleOpenPlaylist(pl)}
              className="flex items-center gap-3 rounded-xl border border-white/[0.08] bg-[#1a1d25]/70 p-2.5 text-left transition-colors hover:border-white/20 hover:bg-[#1a1d25]"
            >
              <div className="h-16 w-24 shrink-0 overflow-hidden rounded-lg bg-black">
                {pl.thumbnailUrl && (
                  <img
                    src={pl.thumbnailUrl}
                    alt={pl.title}
                    className="h-full w-full object-cover"
                  />
                )}
              </div>
              <div className="min-w-0 flex-1">
                <p className="line-clamp-2 text-sm font-semibold text-[#f4f6fa]">{pl.title}</p>
                <p className="mt-1 text-xs text-[#9aa3b5] tabular-nums">
                  {pl.itemCount} {t.videosCountSuffix}
                </p>
              </div>
            </button>
          ))}
        </div>
      ) : videos.length === 0 ? (
        <p className="mt-6 text-center text-sm text-[#9aa3b5]">{t.noVideosFound}</p>
      ) : (
        <div className="mt-4 grid gap-3 min-[600px]:grid-cols-2 lg:grid-cols-3">
          {videos.map((video) => (
            <div
              key={video.videoId}
              className="flex flex-col overflow-hidden rounded-xl border border-white/[0.08] bg-[#1a1d25]/70"
            >
              <div className="aspect-video w-full overflow-hidden bg-black">
                <img
                  src={video.thumbnailUrl}
                  alt={video.title}
                  className="h-full w-full object-cover"
                />
              </div>
              <div className="flex flex-1 flex-col justify-between p-3">
                <div>
                  <p className="line-clamp-2 text-sm font-semibold leading-snug text-[#f4f6fa]">
                    {video.title}
                  </p>
                  <p className="mt-1 truncate text-xs text-[#9aa3b5]">{video.channelTitle}</p>
                </div>
                <div className="mt-3 grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => onSelectVideo(video.videoId, 'play')}
                    className="inline-flex min-h-10 items-center justify-center gap-1.5 rounded-lg bg-[#3e6ae1] px-2.5 text-xs font-semibold text-white hover:bg-[#527cf0]"
                  >
                    <Play className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{t.playNowBtn}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onSelectVideo(video.videoId, 'queue')}
                    className="inline-flex min-h-10 items-center justify-center gap-1.5 rounded-lg border border-white/12 bg-[#12141a] px-2.5 text-xs font-semibold text-[#f4f6fa] hover:bg-white/10"
                  >
                    <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{t.addToQueueBtn}</span>
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
