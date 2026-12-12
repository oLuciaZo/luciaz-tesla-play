import { describe, expect, it } from 'vitest';
import { parseIntegrityTokenResponse, poTokenExpiry, PoTokenError } from '@/lib/youtube-stream/po-token';

describe('PO token helpers', () => {
  it('parses the integrity token and its TTL', () => {
    expect(parseIntegrityTokenResponse(['tok', 43200, 3600, 'fallback'])).toEqual({
      integrityToken: 'tok',
      ttlSeconds: 43200,
    });
  });

  it('defaults the TTL to six hours when missing', () => {
    expect(parseIntegrityTokenResponse(['tok']).ttlSeconds).toBe(6 * 60 * 60);
  });

  it('rejects malformed responses', () => {
    expect(() => parseIntegrityTokenResponse({})).toThrow(PoTokenError);
    expect(() => parseIntegrityTokenResponse([null])).toThrow(PoTokenError);
    expect(() => parseIntegrityTokenResponse([''])).toThrow(PoTokenError);
  });

  it('expires at 80% of the TTL', () => {
    expect(poTokenExpiry(1000, 0)).toBe(800_000);
  });
});
