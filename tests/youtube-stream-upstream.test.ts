import { describe, expect, it, vi } from 'vitest';
import { isDeepRangeReachable, probeOffset, streamHeadersFor } from '@/lib/youtube-stream/upstream';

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
