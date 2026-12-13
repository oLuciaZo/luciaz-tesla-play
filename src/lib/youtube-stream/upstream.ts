/**
 * Request headers and a reachability probe for googlevideo stream URLs.
 *
 * googlevideo checks that byte requests look like the client the URL was issued to, and it
 * lets some clients' URLs serve only the first few MB before answering 403 (a missing
 * proof-of-origin token). Probing the last byte catches that before playback starts.
 */

export type HeaderMap = Record<string, string>;

const BASE_STREAM_HEADERS: HeaderMap = {
  accept: '*/*',
  origin: 'https://www.youtube.com',
  referer: 'https://www.youtube.com/',
};

const PROBE_TIMEOUT_MS = 8_000;

export function streamHeadersFor(userAgent: string | null | undefined): HeaderMap {
  return userAgent ? { ...BASE_STREAM_HEADERS, 'user-agent': userAgent } : { ...BASE_STREAM_HEADERS };
}

/** Byte offset to probe: the last byte, which is past any free "first few MB" window. */
export function probeOffset(contentLength: number | null): number | null {
  if (contentLength === null || !Number.isFinite(contentLength) || contentLength <= 0) return null;
  return contentLength - 1;
}

/**
 * Returns true when googlevideo serves a byte at the far end of the stream.
 * Unknown lengths are treated as reachable, since there is nothing to probe.
 */
export async function isDeepRangeReachable(
  url: string,
  contentLength: number | null,
  headers: HeaderMap,
  fetchFn: typeof fetch = fetch
): Promise<boolean> {
  const offset = probeOffset(contentLength);
  if (offset === null) return true;

  const res = await fetchFn(url, {
    headers: { ...headers, range: `bytes=${offset}-${offset}` },
    signal: AbortSignal.timeout(PROBE_TIMEOUT_MS),
    cache: 'no-store',
  });
  await res.body?.cancel();
  return res.status === 206 || res.status === 200;
}

/**
 * Fetches with a deadline on the response headers only. Once headers arrive the body may
 * take as long as the client needs to read it: a slow client (the car on mobile data) must
 * not have its download cut off midway. The caller's `init.signal` still aborts it at any time.
 */
export async function fetchWithHeadersTimeout(
  url: string,
  init: RequestInit,
  timeoutMs: number,
  fetchFn: typeof fetch = fetch
): Promise<Response> {
  const headersDeadline = new AbortController();
  const timer = setTimeout(
    () => headersDeadline.abort(new DOMException('Upstream sent no headers in time', 'TimeoutError')),
    timeoutMs
  );
  const signal = init.signal ? AbortSignal.any([init.signal, headersDeadline.signal]) : headersDeadline.signal;
  try {
    return await fetchFn(url, { ...init, signal });
  } finally {
    clearTimeout(timer);
  }
}

export function isTimeoutError(error: unknown): boolean {
  return error instanceof Error && error.name === 'TimeoutError';
}

export interface TransferStats {
  bytes: number;
  ms: number;
}

/** Passes `body` through unchanged and reports the bytes sent and time taken once it ends. */
export function withTransferLog(
  body: ReadableStream<Uint8Array>,
  onDone: (stats: TransferStats) => void
): ReadableStream<Uint8Array> {
  const startedAt = performance.now();
  let bytes = 0;
  return body.pipeThrough(
    new TransformStream<Uint8Array, Uint8Array>({
      transform(chunk, controller) {
        bytes += chunk.byteLength;
        controller.enqueue(chunk);
      },
      flush() {
        onDone({ bytes, ms: Math.round(performance.now() - startedAt) });
      },
    })
  );
}
