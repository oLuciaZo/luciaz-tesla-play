import { describe, expect, it } from 'vitest';
import { clientTag, playerIdFromUrl } from '@/lib/youtube-stream/client-tag';

describe('stream log tags', () => {
  it('keeps a short alphanumeric player id from ?p= and drops anything else', () => {
    expect(playerIdFromUrl(new URL('http://x/a?p=ab12cd'))).toBe('ab12cd');
    expect(playerIdFromUrl(new URL('http://x/a?p=%3Cscript%3E'))).toBe('-');
    expect(playerIdFromUrl(new URL('http://x/a?p=abcdefghijklmnopqrstuvwxyz'))).toBe('-');
    expect(playerIdFromUrl(new URL('http://x/a'))).toBe('-');
  });

  it('tags a client by a short hash of its address and browser, never the address itself', () => {
    const car = new Headers({ 'cf-connecting-ip': '203.0.113.7', 'user-agent': 'Mozilla/5.0 (X11; Linux) Tesla/2026.44' });
    const tag = clientTag(car);
    expect(tag).toMatch(/^[0-9a-f]{6} tesla$/);
    expect(tag).not.toContain('203.0.113.7');
    expect(clientTag(car)).toBe(tag); // stable for the same client
  });

  it('tells different clients apart and marks non-Tesla browsers', () => {
    const car = new Headers({ 'cf-connecting-ip': '203.0.113.7', 'user-agent': 'Tesla/2026.44' });
    const laptop = new Headers({ 'cf-connecting-ip': '198.51.100.2', 'user-agent': 'Mozilla/5.0 Chrome/140' });
    expect(clientTag(laptop)).toMatch(/ other$/);
    expect(clientTag(laptop).slice(0, 6)).not.toBe(clientTag(car).slice(0, 6));
  });
});
