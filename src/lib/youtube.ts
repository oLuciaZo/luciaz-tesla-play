const VIDEO_ID_REGEX = /^[a-zA-Z0-9_-]{11}$/;

const ALLOWED_YOUTUBE_HOSTS = new Set([
  'youtube.com',
  'www.youtube.com',
  'm.youtube.com',
  'music.youtube.com',
  'youtu.be',
  'www.youtu.be',
  'youtube-nocookie.com',
  'www.youtube-nocookie.com',
]);

export function isValidVideoId(id: string): boolean {
  return VIDEO_ID_REGEX.test(id);
}

/**
 * Extracts a validated 11-character YouTube video ID from a URL or raw ID.
 * Rejects non-YouTube hosts and malformed IDs to prevent open/arbitrary embed injection.
 */
export function extractYouTubeVideoId(rawInput: string): string | null {
  const trimmed = rawInput.trim();
  if (!trimmed) return null;

  if (isValidVideoId(trimmed)) {
    return trimmed;
  }

  // Reject dangerous schemes immediately
  if (/^(javascript|data|vbscript|file):/i.test(trimmed)) {
    return null;
  }

  const normalized = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;

  let parsed: URL;
  try {
    parsed = new URL(normalized);
  } catch {
    return null;
  }

  const hostname = parsed.hostname.toLowerCase();
  if (!ALLOWED_YOUTUBE_HOSTS.has(hostname)) {
    return null;
  }

  // Handle youtu.be/<id>
  if (hostname === 'youtu.be' || hostname === 'www.youtu.be') {
    const candidate = parsed.pathname.split('/').filter(Boolean)[0] ?? '';
    return isValidVideoId(candidate) ? candidate : null;
  }

  // Handle ?v=<id>
  const queryId = parsed.searchParams.get('v');
  if (queryId && isValidVideoId(queryId)) {
    return queryId;
  }

  // Handle /shorts/<id>, /live/<id>, /embed/<id>, /v/<id>
  const segments = parsed.pathname.split('/').filter(Boolean);
  if (segments.length >= 2) {
    const prefix = segments[0]?.toLowerCase();
    if (prefix === 'shorts' || prefix === 'live' || prefix === 'embed' || prefix === 'v') {
      const candidate = segments[1] ?? '';
      return isValidVideoId(candidate) ? candidate : null;
    }
  }

  return null;
}

export function getYouTubeThumbnailUrl(videoId: string): string {
  return `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;
}

export function buildYouTubeEmbedUrl(videoId: string): string {
  const params = new URLSearchParams({
    autoplay: '1',
    playsinline: '1',
    rel: '0',
    enablejsapi: '1',
  });
  return `https://www.youtube.com/embed/${videoId}?${params.toString()}`;
}

export function buildTeslaFullscreenRedirectUrl(baseOrigin: string): string {
  const cleanOrigin = baseOrigin.replace(/\/+$/, '');
  const hubUrl = `${cleanOrigin}/hub`;
  return `https://www.youtube.com/redirect?q=${encodeURIComponent(hubUrl)}`;
}

export interface VideoMetadata {
  title: string | null;
  authorName: string | null;
}

/**
 * Fetches title & channel via YouTube's public oEmbed endpoint (no API key required).
 * Fails silently with null fields so playback never blocks if offline or rate-limited.
 */
export async function fetchYouTubeMetadata(videoId: string): Promise<VideoMetadata> {
  if (!isValidVideoId(videoId)) {
    return { title: null, authorName: null };
  }

  try {
    const oembedUrl = `https://www.youtube.com/oembed?url=${encodeURIComponent(
      `https://www.youtube.com/watch?v=${videoId}`
    )}&format=json`;
    const response = await fetch(oembedUrl, {
      signal: AbortSignal.timeout(2500),
      headers: { Accept: 'application/json' },
    });
    if (!response.ok) {
      return { title: null, authorName: null };
    }
    const data = (await response.json()) as { title?: unknown; author_name?: unknown };
    return {
      title: typeof data.title === 'string' && data.title.trim() ? data.title.trim() : null,
      authorName:
        typeof data.author_name === 'string' && data.author_name.trim()
          ? data.author_name.trim()
          : null,
    };
  } catch {
    return { title: null, authorName: null };
  }
}
