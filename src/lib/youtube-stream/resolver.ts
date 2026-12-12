import vm from 'node:vm';
import { Constants, Innertube, Platform } from 'youtubei.js';
import type { Types } from 'youtubei.js';
import { isValidVideoId } from '@/lib/youtube';
import { codecFromMimeType, selectStreamFormats, type StreamFormatLike } from './formats';
import { isDeepRangeReachable, streamHeadersFor, type HeaderMap } from './upstream';
import { mintSessionPoToken } from './po-token';

/**
 * Resolves a YouTube video ID into direct googlevideo URLs for one H.264 video track and
 * one AAC audio track. The URLs stay on the server: they are bound to this server's IP,
 * so the browser only ever reaches them through /api/stream/[videoId]/[kind].
 */

export type StreamKind = 'video' | 'audio';

export interface ResolvedTrack {
  url: string;
  codec: string | null;
  mimeType: string;
  contentLength: number | null;
  width: number | null;
  height: number | null;
  /** Headers googlevideo expects on byte requests for this client's URLs. */
  requestHeaders: HeaderMap;
}

export interface ResolvedStream {
  videoId: string;
  durationSeconds: number | null;
  client: string;
  video: ResolvedTrack;
  audio: ResolvedTrack;
  expiresAt: number;
}

export class StreamResolveError extends Error {
  constructor(
    message: string,
    public readonly statusCode: number
  ) {
    super(message);
    this.name = 'StreamResolveError';
  }
}

const DEFAULT_CLIENTS = ['VISIONOS', 'ANDROID_VR', 'IOS', 'TV', 'WEB_EMBEDDED', 'MWEB'] as const;
const DECIPHER_TIMEOUT_MS = 2_000;
const CUT_OFF_MESSAGE = 'googlevideo refused bytes past the start of the stream';
const CACHE_MAX_ENTRIES = 50;
/** Refresh URLs well before googlevideo's own expiry (usually ~6 h). */
const URL_SAFETY_MARGIN_MS = 30 * 60 * 1000;
const FALLBACK_TTL_MS = 60 * 60 * 1000;

/**
 * youtubei.js needs a JavaScript evaluator to run the signature / n-parameter functions it
 * extracts from YouTube's player script. We run that code in a fresh V8 context with only
 * URL helpers and a hard timeout, so it cannot reach `process`, `require` or the network.
 */
Platform.shim.eval = (data: Types.BuildScriptResult, env: Record<string, Types.VMPrimative>) =>
  vm.runInNewContext(
    `${data.output}\nprocess(__n, __sp, __s)`,
    {
      __n: env.n ?? '',
      __sp: env.sp ?? '',
      __s: env.sig ?? '',
      URL,
      URLSearchParams,
    },
    { timeout: DECIPHER_TIMEOUT_MS }
  );

/** How long to keep an Innertube without a PO token before trying to mint one again. */
const NO_TOKEN_RETRY_MS = 10 * 60 * 1000;

interface InnertubeSession {
  yt: Innertube;
  hasPoToken: boolean;
  expiresAt: number;
}

let sessionPromise: Promise<InnertubeSession> | null = null;

function isPoTokenEnabled(): boolean {
  return process.env.YT_PO_TOKEN?.trim().toLowerCase() !== 'off';
}

/**
 * Creates an Innertube whose stream URLs carry a session-bound PO token (`pot=`), which
 * googlevideo needs to serve a whole file. Falls back to a token-less session when minting
 * fails, so short videos and the metadata endpoint keep working.
 */
async function createSession(): Promise<InnertubeSession> {
  if (isPoTokenEnabled()) {
    try {
      const bootstrap = await Innertube.create({ retrieve_player: false });
      const minted = await mintSessionPoToken(bootstrap);
      const yt = await Innertube.create({
        retrieve_player: true,
        po_token: minted.poToken,
        visitor_data: minted.visitorData,
      });
      return { yt, hasPoToken: true, expiresAt: minted.expiresAt };
    } catch (error) {
      console.error('PO token minting failed; continuing without one:', error);
    }
  }
  const yt = await Innertube.create({ retrieve_player: true });
  return { yt, hasPoToken: false, expiresAt: Date.now() + NO_TOKEN_RETRY_MS };
}

async function getInnertube(forceNew = false): Promise<Innertube> {
  const current = !forceNew && sessionPromise ? await sessionPromise.catch(() => null) : null;
  if (current && current.expiresAt > Date.now()) return current.yt;

  const next = createSession();
  sessionPromise = next;
  next.catch(() => {
    if (sessionPromise === next) sessionPromise = null;
  });
  return (await next).yt;
}

function configuredClients(): Types.InnerTubeClient[] {
  const raw = process.env.YT_STREAM_CLIENTS?.trim();
  if (!raw) return [...DEFAULT_CLIENTS];
  return raw
    .split(',')
    .map((c) => c.trim().toUpperCase())
    .filter(Boolean) as Types.InnerTubeClient[];
}

const cache = new Map<string, ResolvedStream>();

function cacheKey(videoId: string, maxHeight: number): string {
  return `${videoId}:${maxHeight}`;
}

function remember(key: string, stream: ResolvedStream): void {
  if (cache.size >= CACHE_MAX_ENTRIES) {
    const oldestKey = cache.keys().next().value;
    if (oldestKey !== undefined) cache.delete(oldestKey);
  }
  cache.set(key, stream);
}

/** googlevideo URLs carry their own `expire` (unix seconds) query parameter. */
export function expiryFromUrl(url: string, now: number = Date.now()): number {
  try {
    const expire = Number(new URL(url).searchParams.get('expire'));
    if (Number.isFinite(expire) && expire > 0) return expire * 1000 - URL_SAFETY_MARGIN_MS;
  } catch {
    // Fall through to the default TTL
  }
  return now + FALLBACK_TTL_MS;
}

interface DecipherableFormat extends StreamFormatLike {
  content_length?: number;
  decipher: (player?: Innertube['session']['player']) => Promise<string>;
}

function userAgentFor(client: Types.InnerTubeClient): string | null {
  const clients = Constants.CLIENTS as Record<string, { USER_AGENT?: string } | undefined>;
  return clients[client]?.USER_AGENT ?? null;
}

async function toTrack(
  format: DecipherableFormat,
  player: Innertube['session']['player'],
  requestHeaders: HeaderMap
): Promise<ResolvedTrack> {
  const url = await format.decipher(player);
  return {
    requestHeaders,
    url,
    codec: codecFromMimeType(format.mime_type),
    mimeType: format.mime_type,
    contentLength: format.content_length ?? null,
    width: format.width ?? null,
    height: format.height ?? null,
  };
}

async function resolveWithClient(
  yt: Innertube,
  videoId: string,
  client: Types.InnerTubeClient,
  maxHeight: number
): Promise<ResolvedStream> {
  const info = await yt.getBasicInfo(videoId, { client });
  const status = info.playability_status?.status;
  if (status && status !== 'OK') {
    throw new StreamResolveError(
      info.playability_status?.reason || `Video is not playable (${status})`,
      403
    );
  }
  if (info.basic_info.is_live) {
    throw new StreamResolveError('Live streams are not supported by the canvas player', 422);
  }

  const formats = (info.streaming_data?.adaptive_formats ?? []) as unknown as DecipherableFormat[];
  const selected = selectStreamFormats(formats, maxHeight);
  if (!selected) {
    throw new StreamResolveError('No H.264/AAC formats available for this video', 422);
  }

  const player = yt.session.player;
  const requestHeaders = streamHeadersFor(userAgentFor(client));
  const [video, audio] = await Promise.all([
    toTrack(selected.video, player, requestHeaders),
    toTrack(selected.audio, player, requestHeaders),
  ]);

  const reachable = await Promise.all([
    isDeepRangeReachable(video.url, video.contentLength, requestHeaders),
    isDeepRangeReachable(audio.url, audio.contentLength, requestHeaders),
  ]);
  if (!reachable.every(Boolean)) {
    throw new StreamResolveError(CUT_OFF_MESSAGE, 502);
  }

  return {
    videoId,
    durationSeconds: info.basic_info.duration ?? null,
    client,
    video,
    audio,
    expiresAt: Math.min(expiryFromUrl(video.url), expiryFromUrl(audio.url)),
  };
}

/**
 * Resolves (or returns a cached) stream. Tries each configured InnerTube client in turn,
 * because YouTube regularly changes which clients still hand out plain URLs.
 */
export async function resolveStream(videoId: string, maxHeight: number): Promise<ResolvedStream> {
  if (!isValidVideoId(videoId)) {
    throw new StreamResolveError('Invalid YouTube video ID', 400);
  }

  const key = cacheKey(videoId, maxHeight);
  const cached = cache.get(key);
  if (cached && cached.expiresAt > Date.now()) return cached;
  cache.delete(key);

  const failures: string[] = [];
  // googlevideo starts cutting off a session's streams after a while; a fresh session
  // (new visitor data and, when available, a new PO token) usually gets whole files again.
  for (const forceNewSession of [false, true]) {
    const yt = await getInnertube(forceNewSession);
    const stream = await tryClients(yt, videoId, maxHeight, failures);
    if (stream) {
      if (failures.length > 0) {
        console.warn(`Stream for ${videoId} resolved with ${stream.client} after:`, failures.join(' | '));
      }
      remember(key, stream);
      return stream;
    }
    if (!failures.some((f) => f.endsWith(CUT_OFF_MESSAGE))) break;
  }

  console.error(`Stream resolve failed for ${videoId}:`, failures.join(' | '));
  throw new StreamResolveError('Could not get a playable stream for this video', 502);
}

async function tryClients(
  yt: Innertube,
  videoId: string,
  maxHeight: number,
  failures: string[]
): Promise<ResolvedStream | null> {
  for (const client of configuredClients()) {
    try {
      return await resolveWithClient(yt, videoId, client, maxHeight);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      failures.push(`${client}: ${message}`);
    }
  }
  return null;
}

/** Drops a cached entry, e.g. after googlevideo answers 403 for an expired URL. */
export function forgetStream(videoId: string, maxHeight: number): void {
  cache.delete(cacheKey(videoId, maxHeight));
}
