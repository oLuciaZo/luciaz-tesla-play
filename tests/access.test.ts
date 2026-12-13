import { describe, expect, it } from 'vitest';
import {
  accessToken,
  decideAccess,
  remoteKeyFor,
  safeNextPath,
  type AccessConfig,
} from '@/lib/access';
import { createAttemptLimiter } from '@/lib/access-rate-limit';

const config: AccessConfig = { passcode: '2468', secret: 'server-secret' };

async function decide(pathname: string, cookies: { access?: string; remote?: string } = {}, search = '') {
  return decideAccess({
    config,
    url: new URL(`https://hub.test${pathname}${search}`),
    accessCookie: cookies.access,
    remoteCookie: cookies.remote,
  });
}

describe('decideAccess', () => {
  it('lets everything through when no passcode is configured', async () => {
    const result = await decideAccess({ config: { passcode: null, secret: '' }, url: new URL('https://hub.test/hub') });
    expect(result).toEqual({ kind: 'allow' });
  });

  it('sends a browser without the cookie to the passcode page, keeping where it was going', async () => {
    expect(await decide('/hub', {}, '?room=3301')).toEqual({ kind: 'redirect', to: '/access?next=%2Fhub%3Froom%3D3301' });
  });

  it('answers 401 to API calls without the cookie', async () => {
    expect(await decide('/api/stream/abc/video')).toEqual({ kind: 'unauthorized' });
    expect(await decide('/api/room')).toEqual({ kind: 'unauthorized' });
  });

  it('keeps the passcode page, its API and the health check open', async () => {
    for (const path of ['/access', '/api/access', '/api/health']) {
      expect(await decide(path)).toEqual({ kind: 'allow' });
    }
  });

  it('allows everything with a valid access cookie and nothing with a forged one', async () => {
    const token = await accessToken(config);
    expect(await decide('/api/stream/abc/video', { access: token })).toEqual({ kind: 'allow' });
    expect(await decide('/api/stream/abc/video', { access: 'forged' })).toEqual({ kind: 'unauthorized' });
  });

  it('stops honouring old cookies once the passcode changes', async () => {
    const oldToken = await accessToken({ ...config, passcode: '1357' });
    expect(await decide('/hub', { access: oldToken })).toMatchObject({ kind: 'redirect' });
  });
});

describe('remote links', () => {
  it('lets a phone open the remote with the key from the QR code, and remembers it', async () => {
    const key = await remoteKeyFor(config, '3301');
    expect(await decide('/remote', {}, `?room=3301&k=${key}`)).toEqual({ kind: 'allow', setRemoteCookie: `3301.${key}` });
  });

  it('refuses a remote link with a guessed key', async () => {
    expect(await decide('/remote', {}, '?room=3301&k=0000000000000000')).toMatchObject({ kind: 'redirect' });
  });

  it('gives a remote phone its own room, search and sign-in, and nothing else', async () => {
    const remote = `3301.${await remoteKeyFor(config, '3301')}`;
    for (const path of ['/remote', '/api/room/3301', '/api/room/3301/send', '/api/room/3301/stream', '/api/youtube/search', '/api/auth/session']) {
      expect(await decide(path, { remote })).toEqual({ kind: 'allow' });
    }
    expect(await decide('/api/room/5827/send', { remote })).toEqual({ kind: 'unauthorized' });
    expect(await decide('/api/stream/abc/video', { remote })).toEqual({ kind: 'unauthorized' });
    expect(await decide('/api/room', { remote })).toEqual({ kind: 'unauthorized' });
    expect(await decide('/hub', { remote })).toMatchObject({ kind: 'redirect' });
  });

  it('gives each room a different key', async () => {
    expect(await remoteKeyFor(config, '3301')).not.toBe(await remoteKeyFor(config, '5827'));
  });
});

describe('safeNextPath', () => {
  it('only returns to paths on this site', () => {
    expect(safeNextPath('/hub?room=3301')).toBe('/hub?room=3301');
    expect(safeNextPath('//evil.example')).toBe('/hub');
    expect(safeNextPath('https://evil.example')).toBe('/hub');
    expect(safeNextPath('/\\evil.example')).toBe('/hub');
    expect(safeNextPath(null)).toBe('/hub');
  });
});

describe('createAttemptLimiter', () => {
  it('locks a client out after 5 wrong tries in 15 minutes, then lets it try again', () => {
    const limiter = createAttemptLimiter();
    const t0 = 1_000_000;
    for (let i = 0; i < 5; i++) {
      expect(limiter.isLocked('car', t0)).toBe(false);
      limiter.recordFailure('car', t0);
    }
    expect(limiter.isLocked('car', t0 + 60_000)).toBe(true);
    expect(limiter.isLocked('other', t0)).toBe(false);
    expect(limiter.isLocked('car', t0 + 15 * 60_000 + 1)).toBe(false);
  });

  it('clears a client after a right passcode', () => {
    const limiter = createAttemptLimiter();
    for (let i = 0; i < 4; i++) limiter.recordFailure('car', 0);
    limiter.clear('car');
    limiter.recordFailure('car', 0);
    expect(limiter.isLocked('car', 0)).toBe(false);
  });
});
