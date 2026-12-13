/**
 * Passcode gate. One shared passcode (ACCESS_PASSCODE) unlocks the hub for a browser, which
 * then keeps a signed cookie. Phones that scan a hub's QR code get a per-room key instead,
 * good for that room's remote only. Changing the passcode invalidates every cookie and key.
 *
 * Uses Web Crypto only, so the same code runs in middleware and in route handlers.
 */

export const ACCESS_COOKIE = 'tesla_hub_access';
export const REMOTE_COOKIE = 'tesla_hub_remote';
export const ACCESS_COOKIE_MAX_AGE_SECONDS = 365 * 24 * 60 * 60;
export const DEFAULT_NEXT_PATH = '/hub';

const ACCESS_PAGE = '/access';
const REMOTE_KEY_HEX_LENGTH = 16;
const ROOM_CODE = /^\d{4}$/;
/** Paths anyone may open: the passcode page and its API, and the container health check. */
const PUBLIC_PATHS = new Set([ACCESS_PAGE, '/api/access', '/api/health']);
/** API prefixes a remote phone may use besides its own room. */
const REMOTE_API_PREFIXES = ['/api/youtube/', '/api/auth/'];

export interface AccessConfig {
  /** The shared passcode, or null when the gate is off. */
  passcode: string | null;
  /** Extra signing secret (AUTH_SESSION_SECRET), so the cookie is not derived from the passcode alone. */
  secret: string;
}

export type AccessDecision =
  | { kind: 'allow'; setRemoteCookie?: string }
  | { kind: 'redirect'; to: string }
  | { kind: 'unauthorized' };

export interface AccessRequest {
  config: AccessConfig;
  url: URL;
  accessCookie?: string;
  remoteCookie?: string;
}

export function accessConfigFromEnv(env: NodeJS.ProcessEnv = process.env): AccessConfig {
  const passcode = env.ACCESS_PASSCODE?.trim();
  return { passcode: passcode ? passcode : null, secret: env.AUTH_SESSION_SECRET?.trim() ?? '' };
}

async function hmacHex(config: AccessConfig, message: string): Promise<string> {
  const keyBytes = new TextEncoder().encode(`${config.secret}|${config.passcode ?? ''}`);
  const key = await crypto.subtle.importKey('raw', keyBytes, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const signature = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(message));
  return Array.from(new Uint8Array(signature), (b) => b.toString(16).padStart(2, '0')).join('');
}

/** Constant-time string comparison. */
export function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

/** The access cookie value for the current passcode. */
export function accessToken(config: AccessConfig): Promise<string> {
  return hmacHex(config, 'access-v1');
}

/** The key that lets a phone use one room's remote. */
export async function remoteKeyFor(config: AccessConfig, roomCode: string): Promise<string> {
  return (await hmacHex(config, `room-v1:${roomCode}`)).slice(0, REMOTE_KEY_HEX_LENGTH);
}

async function isValidRemoteKey(config: AccessConfig, roomCode: string, key: string): Promise<boolean> {
  return ROOM_CODE.test(roomCode) && safeEqual(key, await remoteKeyFor(config, roomCode));
}

/** The room a valid remote cookie ("<room>.<key>") grants, or null. */
async function remoteRoomFromCookie(config: AccessConfig, cookie: string | undefined): Promise<string | null> {
  if (!cookie) return null;
  const [room, key] = cookie.split('.');
  return room && key && (await isValidRemoteKey(config, room, key)) ? room : null;
}

function isRemotePath(pathname: string, room: string): boolean {
  if (pathname === '/remote') return true;
  if (pathname === `/api/room/${room}` || pathname.startsWith(`/api/room/${room}/`)) return true;
  return REMOTE_API_PREFIXES.some((prefix) => pathname.startsWith(prefix));
}

function deny(url: URL): AccessDecision {
  if (url.pathname.startsWith('/api/')) return { kind: 'unauthorized' };
  const next = encodeURIComponent(`${url.pathname}${url.search}`);
  return { kind: 'redirect', to: `${ACCESS_PAGE}?next=${next}` };
}

export async function decideAccess({ config, url, accessCookie, remoteCookie }: AccessRequest): Promise<AccessDecision> {
  if (!config.passcode || PUBLIC_PATHS.has(url.pathname)) return { kind: 'allow' };
  if (accessCookie && safeEqual(accessCookie, await accessToken(config))) return { kind: 'allow' };

  // A phone arriving from a hub's QR code: /remote?room=<code>&k=<key>.
  const linkRoom = url.searchParams.get('room') ?? '';
  const linkKey = url.searchParams.get('k') ?? '';
  if (url.pathname === '/remote' && linkKey && (await isValidRemoteKey(config, linkRoom, linkKey))) {
    return { kind: 'allow', setRemoteCookie: `${linkRoom}.${linkKey}` };
  }

  const remoteRoom = await remoteRoomFromCookie(config, remoteCookie);
  if (remoteRoom && isRemotePath(url.pathname, remoteRoom)) return { kind: 'allow' };
  return deny(url);
}

/** Where to go after entering the passcode: a path on this site, never another origin. */
export function safeNextPath(next: string | null | undefined): string {
  if (!next || !next.startsWith('/') || next.startsWith('//') || next.startsWith('/\\')) return DEFAULT_NEXT_PATH;
  return next;
}
