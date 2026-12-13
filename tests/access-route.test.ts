import { NextRequest } from 'next/server';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { POST as postAccess } from '@/app/api/access/route';
import { resetAccessLimiterForTest } from '@/lib/access-rate-limit';
import { POST as createRoomRoute } from '@/app/api/room/route';
import { ACCESS_COOKIE, accessConfigFromEnv, accessToken, remoteKeyFor } from '@/lib/access';
import { MemoryRoomStore, setRoomStoreForTest } from '@/lib/room-store';

function submit(passcode: string, ip = '203.0.113.7', next?: string) {
  return postAccess(
    new NextRequest('https://hub.test/api/access', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'cf-connecting-ip': ip, 'x-forwarded-proto': 'https' },
      body: JSON.stringify({ passcode, next }),
    })
  );
}

describe('POST /api/access', () => {
  beforeEach(() => {
    process.env.ACCESS_PASSCODE = '2468';
    process.env.AUTH_SESSION_SECRET = 'server-secret';
    resetAccessLimiterForTest();
    setRoomStoreForTest(new MemoryRoomStore());
  });
  afterEach(() => {
    delete process.env.ACCESS_PASSCODE;
  });

  it('sets a year-long HttpOnly cookie for the right passcode and says where to go', async () => {
    const res = await submit('2468', '203.0.113.7', '/hub?room=3301');
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, next: '/hub?room=3301' });
    const cookie = res.cookies.get(ACCESS_COOKIE);
    expect(cookie?.value).toBe(await accessToken(accessConfigFromEnv()));
    expect(cookie?.httpOnly).toBe(true);
    expect(cookie?.secure).toBe(true);
    expect(cookie?.maxAge).toBe(365 * 24 * 60 * 60);
  });

  it('refuses a wrong passcode without a cookie', async () => {
    const res = await submit('1111');
    expect(res.status).toBe(401);
    expect(res.cookies.get(ACCESS_COOKIE)).toBeUndefined();
  });

  it('locks a client out after 5 wrong tries, even for the right passcode', async () => {
    for (let i = 0; i < 5; i++) await submit('1111');
    expect((await submit('2468')).status).toBe(429);
    expect((await submit('2468', '198.51.100.2')).status).toBe(200);
  });

  it('never redirects to another site', async () => {
    expect(await (await submit('2468', '203.0.113.7', '//evil.example')).json()).toEqual({ ok: true, next: '/hub' });
  });

  it('hands the hub a remote key for its room', async () => {
    const res = await createRoomRoute(
      new NextRequest('https://hub.test/api/room', { method: 'POST', body: JSON.stringify({ roomCode: '3301' }) })
    );
    const data = (await res.json()) as { remoteKey?: string };
    expect(data.remoteKey).toBe(await remoteKeyFor(accessConfigFromEnv(), '3301'));
  });
});
