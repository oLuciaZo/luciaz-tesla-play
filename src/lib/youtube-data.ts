import type {
  YouTubeChannelSummary,
  YouTubePlaylistSummary,
  YouTubeVideoItem,
} from './auth-types';
import { RoomError } from './room-service';
import { getYouTubeThumbnailUrl } from './youtube';

const YT_API_BASE = 'https://www.googleapis.com/youtube/v3';
const FEED_CACHE_TTL_MS = 5 * 60 * 1000;

interface CacheEntry<T> {
  expiresAt: number;
  data: T;
}

const globalForYtCache = globalThis as typeof globalThis & {
  __teslaHubYtCache?: Map<string, CacheEntry<unknown>>;
};

function getCache(): Map<string, CacheEntry<unknown>> {
  if (!globalForYtCache.__teslaHubYtCache) {
    globalForYtCache.__teslaHubYtCache = new Map();
  }
  return globalForYtCache.__teslaHubYtCache;
}

function getCached<T>(key: string): T | null {
  const entry = getCache().get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    getCache().delete(key);
    return null;
  }
  return entry.data as T;
}

function setCached<T>(key: string, data: T): void {
  const cache = getCache();
  if (cache.size > 200) {
    cache.clear();
  }
  cache.set(key, { expiresAt: Date.now() + FEED_CACHE_TTL_MS, data });
}

interface RawThumbnailSet {
  medium?: { url?: string };
  high?: { url?: string };
  default?: { url?: string };
}

function pickThumb(thumbs: RawThumbnailSet | undefined, fallbackVideoId?: string): string {
  return (
    thumbs?.high?.url ||
    thumbs?.medium?.url ||
    thumbs?.default?.url ||
    (fallbackVideoId ? getYouTubeThumbnailUrl(fallbackVideoId) : '')
  );
}

async function fetchYouTubeJson<T>(
  path: string,
  accessToken: string,
  fetchFn: typeof fetch
): Promise<T> {
  const response = await fetchFn(`${YT_API_BASE}${path}`, {
    headers: {
      Authorization: `Bearer ${accessToken}`,
      Accept: 'application/json',
    },
    signal: AbortSignal.timeout(8000),
  });

  if (!response.ok) {
    let reason = '';
    try {
      const errJson = (await response.json()) as {
        error?: { message?: string; errors?: Array<{ reason?: string }> };
      };
      reason = errJson.error?.errors?.[0]?.reason || errJson.error?.message || '';
    } catch {
      // Ignore parse failure
    }

    if (response.status === 401) {
      throw new RoomError(401, 'Google session expired. Please sign in again.');
    }
    if (reason === 'accessNotConfigured') {
      throw new RoomError(
        403,
        'YouTube Data API v3 is not enabled on this Google Cloud project yet. Open Google Cloud Console → APIs & Services → Library → YouTube Data API v3 → Enable.'
      );
    }
    if (reason === 'insufficientPermissions') {
      throw new RoomError(
        403,
        'Missing YouTube permission scope. Please sign out and sign in again after granting youtube.readonly.'
      );
    }
    if (reason === 'quotaExceeded' || reason === 'dailyLimitExceeded') {
      throw new RoomError(
        429,
        'YouTube API daily free quota reached. Use direct link or QR remote until daily reset.'
      );
    }
    throw new RoomError(response.status >= 500 ? 502 : 400, reason || 'YouTube API request failed');
  }

  return (await response.json()) as T;
}

export async function fetchSubscribedChannels(
  sessionId: string,
  accessToken: string,
  fetchFn: typeof fetch = fetch
): Promise<YouTubeChannelSummary[]> {
  const cacheKey = `${sessionId}:channels`;
  const cached = getCached<YouTubeChannelSummary[]>(cacheKey);
  if (cached) return cached;

  const subs = await fetchYouTubeJson<{
    items?: Array<{
      snippet?: {
        title?: string;
        resourceId?: { channelId?: string };
        thumbnails?: RawThumbnailSet;
      };
    }>;
  }>('/subscriptions?part=snippet&mine=true&maxResults=15&order=relevance', accessToken, fetchFn);

  const channelIds = (subs.items ?? [])
    .map((item) => item.snippet?.resourceId?.channelId)
    .filter((id): id is string => Boolean(id));

  const uploadsMap = new Map<string, string>();
  if (channelIds.length > 0) {
    const channelsRes = await fetchYouTubeJson<{
      items?: Array<{
        id?: string;
        contentDetails?: { relatedPlaylists?: { uploads?: string } };
      }>;
    }>(
      `/channels?part=contentDetails&id=${encodeURIComponent(channelIds.join(','))}`,
      accessToken,
      fetchFn
    );
    for (const ch of channelsRes.items ?? []) {
      const uploads = ch.contentDetails?.relatedPlaylists?.uploads;
      if (ch.id && uploads) {
        uploadsMap.set(ch.id, uploads);
      }
    }
  }

  const result: YouTubeChannelSummary[] = (subs.items ?? [])
    .map((item) => {
      const channelId = item.snippet?.resourceId?.channelId ?? '';
      return {
        channelId,
        title: item.snippet?.title ?? 'Channel',
        thumbnailUrl: pickThumb(item.snippet?.thumbnails),
        uploadsPlaylistId: uploadsMap.get(channelId) ?? null,
      };
    })
    .filter((ch) => Boolean(ch.channelId));

  setCached(cacheKey, result);
  return result;
}

export async function fetchPlaylistVideos(
  sessionId: string,
  accessToken: string,
  playlistId: string,
  fetchFn: typeof fetch = fetch
): Promise<YouTubeVideoItem[]> {
  const cacheKey = `${sessionId}:playlist:${playlistId}`;
  const cached = getCached<YouTubeVideoItem[]>(cacheKey);
  if (cached) return cached;

  const data = await fetchYouTubeJson<{
    items?: Array<{
      snippet?: {
        title?: string;
        videoOwnerChannelTitle?: string;
        channelTitle?: string;
        publishedAt?: string;
        thumbnails?: RawThumbnailSet;
        resourceId?: { videoId?: string };
      };
    }>;
  }>(
    `/playlistItems?part=snippet&playlistId=${encodeURIComponent(playlistId)}&maxResults=18`,
    accessToken,
    fetchFn
  );

  const videos: YouTubeVideoItem[] = (data.items ?? [])
    .map<YouTubeVideoItem | null>((item) => {
      const videoId = item.snippet?.resourceId?.videoId ?? '';
      const title = item.snippet?.title ?? '';
      if (!videoId || title === 'Deleted video' || title === 'Private video') {
        return null;
      }
      return {
        videoId,
        title,
        channelTitle:
          item.snippet?.videoOwnerChannelTitle || item.snippet?.channelTitle || 'YouTube',
        thumbnailUrl: pickThumb(item.snippet?.thumbnails, videoId),
        publishedAt: item.snippet?.publishedAt ?? null,
      };
    })
    .filter((v): v is YouTubeVideoItem => v !== null);

  setCached(cacheKey, videos);
  return videos;
}

export async function fetchLikedVideos(
  sessionId: string,
  accessToken: string,
  fetchFn: typeof fetch = fetch
): Promise<YouTubeVideoItem[]> {
  const cacheKey = `${sessionId}:liked`;
  const cached = getCached<YouTubeVideoItem[]>(cacheKey);
  if (cached) return cached;

  const data = await fetchYouTubeJson<{
    items?: Array<{
      id?: string;
      snippet?: {
        title?: string;
        channelTitle?: string;
        publishedAt?: string;
        thumbnails?: RawThumbnailSet;
      };
    }>;
  }>('/videos?part=snippet&myRating=like&maxResults=18', accessToken, fetchFn);

  const videos: YouTubeVideoItem[] = (data.items ?? [])
    .filter((item) => Boolean(item.id))
    .map((item) => {
      const videoId = item.id!;
      return {
        videoId,
        title: item.snippet?.title ?? `YouTube · ${videoId}`,
        channelTitle: item.snippet?.channelTitle ?? 'YouTube',
        thumbnailUrl: pickThumb(item.snippet?.thumbnails, videoId),
        publishedAt: item.snippet?.publishedAt ?? null,
      };
    });

  setCached(cacheKey, videos);
  return videos;
}

export async function fetchMyPlaylists(
  sessionId: string,
  accessToken: string,
  fetchFn: typeof fetch = fetch
): Promise<YouTubePlaylistSummary[]> {
  const cacheKey = `${sessionId}:playlists`;
  const cached = getCached<YouTubePlaylistSummary[]>(cacheKey);
  if (cached) return cached;

  const data = await fetchYouTubeJson<{
    items?: Array<{
      id?: string;
      snippet?: {
        title?: string;
        thumbnails?: RawThumbnailSet;
      };
      contentDetails?: { itemCount?: number };
    }>;
  }>('/playlists?part=snippet,contentDetails&mine=true&maxResults=18', accessToken, fetchFn);

  const playlists: YouTubePlaylistSummary[] = (data.items ?? [])
    .filter((item) => Boolean(item.id))
    .map((item) => ({
      playlistId: item.id!,
      title: item.snippet?.title ?? 'Playlist',
      itemCount: item.contentDetails?.itemCount ?? 0,
      thumbnailUrl: pickThumb(item.snippet?.thumbnails),
    }));

  setCached(cacheKey, playlists);
  return playlists;
}

export async function searchYouTubeVideos(
  accessToken: string,
  query: string,
  fetchFn: typeof fetch = fetch
): Promise<YouTubeVideoItem[]> {
  const trimmed = query.trim();
  if (!trimmed) return [];

  const data = await fetchYouTubeJson<{
    items?: Array<{
      id?: { videoId?: string };
      snippet?: {
        title?: string;
        channelTitle?: string;
        publishedAt?: string;
        thumbnails?: RawThumbnailSet;
      };
    }>;
  }>(
    `/search?part=snippet&type=video&maxResults=12&q=${encodeURIComponent(trimmed)}`,
    accessToken,
    fetchFn
  );

  return (data.items ?? [])
    .filter((item) => Boolean(item.id?.videoId))
    .map((item) => {
      const videoId = item.id!.videoId!;
      return {
        videoId,
        title: item.snippet?.title ?? `YouTube · ${videoId}`,
        channelTitle: item.snippet?.channelTitle ?? 'YouTube',
        thumbnailUrl: pickThumb(item.snippet?.thumbnails, videoId),
        publishedAt: item.snippet?.publishedAt ?? null,
      };
    });
}
