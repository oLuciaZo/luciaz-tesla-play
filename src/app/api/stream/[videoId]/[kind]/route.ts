import { NextRequest, NextResponse } from 'next/server';
import { clampRangeToLength, parseRangeHeader, type ByteRange } from '@/lib/youtube-stream/range';
import {
  forgetStream,
  resolveStream,
  type ResolvedTrack,
  type StreamKind,
} from '@/lib/youtube-stream/resolver';
import { clientTag, playerIdFromUrl } from '@/lib/youtube-stream/client-tag';
import { maxHeightFromUrl, streamErrorResponse } from '@/lib/youtube-stream/request';
import { fetchWithHeadersTimeout, isTimeoutError, withTransferLog } from '@/lib/youtube-stream/upstream';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const STREAM_KINDS: ReadonlySet<string> = new Set<StreamKind>(['video', 'audio']);
/** googlevideo normally answers in well under a second; a silent request is retried. */
const UPSTREAM_HEADERS_TIMEOUT_MS = 8_000;
const PASSTHROUGH_HEADERS = ['content-type', 'content-length', 'content-range'] as const;

function fetchUpstreamOnce(track: ResolvedTrack, range: ByteRange, signal: AbortSignal): Promise<Response> {
  return fetchWithHeadersTimeout(
    track.url,
    {
      headers: { ...track.requestHeaders, range: `bytes=${range.start}-${range.end}` },
      signal,
      redirect: 'follow',
      cache: 'no-store',
    },
    UPSTREAM_HEADERS_TIMEOUT_MS
  );
}

/** Retries once when googlevideo sends no headers in time; a second try usually answers at once. */
async function fetchUpstream(track: ResolvedTrack, range: ByteRange, signal: AbortSignal): Promise<Response> {
  try {
    return await fetchUpstreamOnce(track, range, signal);
  } catch (error) {
    if (!isTimeoutError(error) || signal.aborted) throw error;
    return fetchUpstreamOnce(track, range, signal);
  }
}

/**
 * GET /api/stream/:videoId/:kind?h=720   (kind = video | audio)
 * Same-origin byte-range proxy to googlevideo. Only URLs this server resolved itself are
 * fetched, so it cannot be used as an open proxy.
 */
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ videoId: string; kind: string }> }
): Promise<Response> {
  try {
    const { videoId, kind } = await params;
    if (!STREAM_KINDS.has(kind)) {
      return NextResponse.json({ ok: false, error: 'Unknown stream kind' }, { status: 404 });
    }

    const requested = parseRangeHeader(request.headers.get('range'));
    if (!requested) {
      return NextResponse.json({ ok: false, error: 'Invalid Range header' }, { status: 416 });
    }

    const maxHeight = maxHeightFromUrl(request.nextUrl);
    let stream = await resolveStream(videoId, maxHeight);
    let track = stream[kind as StreamKind];

    const range = clampRangeToLength(requested, track.contentLength);
    if (!range) {
      return new Response(null, {
        status: 416,
        headers: { 'Content-Range': `bytes */${track.contentLength}` },
      });
    }

    const requestedAt = performance.now();
    let upstream = await fetchUpstream(track, range, request.signal);
    if (upstream.status === 403 || upstream.status === 410) {
      // The signed URL expired or was revoked: resolve again once and retry.
      await upstream.body?.cancel();
      forgetStream(videoId, maxHeight);
      stream = await resolveStream(videoId, maxHeight);
      track = stream[kind as StreamKind];
      upstream = await fetchUpstream(track, range, request.signal);
    }

    if (!upstream.ok || !upstream.body) {
      await upstream.body?.cancel();
      console.error(`googlevideo answered ${upstream.status} for ${videoId}/${kind}`);
      return NextResponse.json({ ok: false, error: 'Upstream stream unavailable' }, { status: 502 });
    }

    const headers = new Headers({
      'Accept-Ranges': 'bytes',
      'Cache-Control': 'private, max-age=300',
    });
    for (const name of PASSTHROUGH_HEADERS) {
      const value = upstream.headers.get(name);
      if (value) headers.set(name, value);
    }
    if (!headers.has('content-range') && track.contentLength !== null) {
      headers.set('Content-Range', `bytes ${range.start}-${range.end}/${track.contentLength}`);
    }

    // One line per range: how long googlevideo took to answer and how fast the client read it.
    const label = `${videoId}/${kind} h=${maxHeight} bytes=${range.start}-${range.end} p=${playerIdFromUrl(request.nextUrl)} c=${clientTag(request.headers)}`;
    const upstreamMs = Math.round(performance.now() - requestedAt);
    let isSent = false;
    request.signal.addEventListener(
      'abort',
      () => {
        if (!isSent) console.info(`stream ${label} upstream=${upstreamMs}ms ABORTED by client`);
      },
      { once: true }
    );
    const body = withTransferLog(upstream.body, ({ bytes, ms }) => {
      isSent = true;
      console.info(`stream ${label} upstream=${upstreamMs}ms sent=${bytes}B in ${ms}ms`);
    });
    return new Response(body, { status: 206, headers });
  } catch (error) {
    if (isTimeoutError(error)) {
      console.error('Upstream timed out:', error);
      return NextResponse.json({ ok: false, error: 'Upstream stream timed out' }, { status: 504 });
    }
    return streamErrorResponse(error);
  }
}
