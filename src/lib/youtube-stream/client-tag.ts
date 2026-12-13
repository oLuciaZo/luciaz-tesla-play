import { createHash } from 'node:crypto';

/**
 * Short tags for the stream log, so requests from different players and devices can be told
 * apart without logging anyone's IP address.
 */

const PLAYER_ID_PATTERN = /^[a-z0-9]{1,12}$/i;
const CLIENT_HASH_LENGTH = 6;

/** The player instance id from `?p=`, or "-" when missing or malformed. */
export function playerIdFromUrl(url: URL): string {
  const raw = url.searchParams.get('p');
  return raw && PLAYER_ID_PATTERN.test(raw) ? raw : '-';
}

/** "<hash> tesla|other": a short hash of the client address and browser, plus its kind. */
export function clientTag(headers: Headers): string {
  const address = headers.get('cf-connecting-ip') ?? headers.get('x-forwarded-for')?.split(',')[0]?.trim() ?? '';
  const userAgent = headers.get('user-agent') ?? '';
  const hash = createHash('sha256').update(`${address}|${userAgent}`).digest('hex').slice(0, CLIENT_HASH_LENGTH);
  return `${hash} ${/tesla/i.test(userAgent) ? 'tesla' : 'other'}`;
}
