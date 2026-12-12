import { describe, expect, it } from 'vitest';
import { expiryFromUrl, resolveStream } from '@/lib/youtube-stream/resolver';

describe('stream resolver helpers', () => {
  it('reads googlevideo expiry minus a safety margin', () => {
    const expireSeconds = 2_000_000_000;
    const at = expiryFromUrl(`https://rr1.googlevideo.com/videoplayback?expire=${expireSeconds}&itag=136`);
    expect(at).toBe(expireSeconds * 1000 - 30 * 60 * 1000);
  });

  it('falls back to a one-hour TTL when the URL has no expiry', () => {
    expect(expiryFromUrl('not a url', 1_000)).toBe(1_000 + 60 * 60 * 1000);
  });

  it('rejects invalid video IDs before touching the network', async () => {
    await expect(resolveStream('../../etc', 720)).rejects.toMatchObject({ statusCode: 400 });
  });
});
