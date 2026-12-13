import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  fetchWithHeadersTimeout,
  isDeepRangeReachable,
  probeOffset,
  streamHeadersFor,
  withTransferLog,
} from '@/lib/youtube-stream/upstream';

describe('googlevideo upstream helpers', () => {
  it('adds the client user agent to the stream headers when known', () => {
    expect(streamHeadersFor('ua/1')).toMatchObject({ 'user-agent': 'ua/1', origin: 'https://www.youtube.com' });
    expect(streamHeadersFor(null)).not.toHaveProperty('user-agent');
  });

  it('probes the last byte, or nothing when the length is unknown', () => {
    expect(probeOffset(179_099_794)).toBe(179_099_793);
    expect(probeOffset(null)).toBeNull();
    expect(probeOffset(0)).toBeNull();
  });

  it('reports a URL as unreachable when googlevideo answers 403 past the start', async () => {
    const fetchFn = vi.fn(async () => new Response('denied', { status: 403 }));
    const ok = await isDeepRangeReachable('https://rr.googlevideo.com/v', 1000, { 'user-agent': 'ua' }, fetchFn);
    expect(ok).toBe(false);
    expect(fetchFn).toHaveBeenCalledWith(
      'https://rr.googlevideo.com/v',
      expect.objectContaining({ headers: { 'user-agent': 'ua', range: 'bytes=999-999' } })
    );
  });

  it('reports a URL as reachable on 206 and skips probing unknown lengths', async () => {
    const fetchFn = vi.fn(async () => new Response('x', { status: 206 }));
    expect(await isDeepRangeReachable('u', 1000, {}, fetchFn)).toBe(true);
    expect(await isDeepRangeReachable('u', null, {}, fetchFn)).toBe(true);
    expect(fetchFn).toHaveBeenCalledTimes(1);
  });
});

describe('fetchWithHeadersTimeout', () => {
  afterEach(() => vi.useRealTimers());

  /** A fetch that never answers until its signal aborts, like a hung googlevideo request. */
  const hangingFetch = vi.fn(
    (_url: string | URL | Request, init?: RequestInit) =>
      new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => reject(init.signal?.reason));
      })
  );

  it('aborts with a TimeoutError when the headers do not arrive in time', async () => {
    vi.useFakeTimers();
    const pending = fetchWithHeadersTimeout('u', {}, 1000, hangingFetch as unknown as typeof fetch);
    const assertion = expect(pending).rejects.toMatchObject({ name: 'TimeoutError' });
    await vi.advanceTimersByTimeAsync(1000);
    await assertion;
  });

  it('lets the body stream past the timeout once the headers have arrived', async () => {
    vi.useFakeTimers();
    let signal: AbortSignal | undefined;
    const fetchFn = vi.fn(async (_url: string | URL | Request, init?: RequestInit) => {
      signal = init?.signal ?? undefined;
      return new Response('body', { status: 206 });
    });
    const res = await fetchWithHeadersTimeout('u', {}, 1000, fetchFn as unknown as typeof fetch);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(signal?.aborted).toBe(false);
    expect(await res.text()).toBe('body');
  });

  it('still aborts when the caller signal aborts, e.g. the client went away', async () => {
    const caller = new AbortController();
    const pending = fetchWithHeadersTimeout(
      'u',
      { signal: caller.signal },
      60_000,
      hangingFetch as unknown as typeof fetch
    );
    caller.abort();
    await expect(pending).rejects.toBeDefined();
  });
});

describe('withTransferLog', () => {
  const streamOf = (...chunks: string[]) =>
    new ReadableStream<Uint8Array>({
      start(controller) {
        for (const chunk of chunks) controller.enqueue(new TextEncoder().encode(chunk));
        controller.close();
      },
    });

  it('passes the bytes through unchanged and reports how many were sent', async () => {
    const onDone = vi.fn();
    const body = withTransferLog(streamOf('abc', 'de'), onDone);

    expect(await new Response(body).text()).toBe('abcde');
    expect(onDone).toHaveBeenCalledWith(expect.objectContaining({ bytes: 5 }));
    expect(onDone.mock.calls[0]?.[0].ms).toBeGreaterThanOrEqual(0);
  });
});
