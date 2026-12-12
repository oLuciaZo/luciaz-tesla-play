import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  MemoryAuthStore,
  signSessionCookie,
  verifySessionCookie,
} from '@/lib/auth-store';
import {
  getValidAccessToken,
  pollDeviceAuthorization,
  startDeviceAuthorization,
} from '@/lib/google-oauth';

describe('google-oauth device flow & session cookies', () => {
  const originalEnv = { ...process.env };
  let store: MemoryAuthStore;

  beforeEach(() => {
    store = new MemoryAuthStore();
    process.env.GOOGLE_CLIENT_ID = 'test-client-id.apps.googleusercontent.com';
    process.env.GOOGLE_CLIENT_SECRET = 'test-client-secret';
    process.env.AUTH_SESSION_SECRET = 'test-hmac-secret-0123456789abcdef';
  });

  afterEach(() => {
    process.env = { ...originalEnv };
  });

  it('signs and verifies session cookies safely', () => {
    const cookie = signSessionCookie('session-123');
    expect(verifySessionCookie(cookie)).toBe('session-123');
    expect(verifySessionCookie(`${cookie}tamper`)).toBeNull();
    expect(verifySessionCookie('no-dot')).toBeNull();
    expect(verifySessionCookie(undefined)).toBeNull();
  });

  it('starts device authorization and handles pending -> slow_down -> authenticated', async () => {
    const mockFetch = vi
      .fn<typeof fetch>()
      // 1. startDeviceAuthorization
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            device_code: 'dev-code-xyz',
            user_code: 'YZR-PZV-CHM',
            verification_url: 'https://www.google.com/device',
            expires_in: 1800,
            interval: 5,
          }),
          { status: 200 }
        )
      )
      // 2. poll -> authorization_pending
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ error: 'authorization_pending' }), { status: 428 })
      )
      // 3. poll -> slow_down
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ error: 'slow_down' }), { status: 400 })
      )
      // 4. poll -> token success
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            access_token: 'ya29.mock-access-token',
            refresh_token: '1//mock-refresh-token',
            expires_in: 3599,
          }),
          { status: 200 }
        )
      )
      // 5. userinfo fetch
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            id: 'u-1',
            name: 'Tesla Driver',
            email: 'driver@example.com',
            picture: 'https://example.com/avatar.jpg',
          }),
          { status: 200 }
        )
      );

    const started = await startDeviceAuthorization(store, mockFetch);
    expect(started.userCode).toBe('YZR-PZV-CHM');
    expect(started.verificationUrl).toBe('https://www.google.com/device');

    const pending = await pollDeviceAuthorization(started.flowId, store, mockFetch);
    expect(pending).toEqual({ status: 'pending', intervalSeconds: 5 });

    const slowed = await pollDeviceAuthorization(started.flowId, store, mockFetch);
    expect(slowed).toEqual({ status: 'slow_down', intervalSeconds: 10 });

    const authed = await pollDeviceAuthorization(started.flowId, store, mockFetch);
    expect(authed.status).toBe('authenticated');
    if (authed.status === 'authenticated') {
      expect(authed.session.user.name).toBe('Tesla Driver');
      expect(authed.session.refreshToken).toBe('1//mock-refresh-token');
    }

    // Flow should be cleaned up once authenticated
    const afterDone = await pollDeviceAuthorization(started.flowId, store, mockFetch);
    expect(afterDone).toEqual({ status: 'expired' });
  });

  it('refreshes expired access tokens automatically', async () => {
    const expiredSession = {
      sessionId: 'sess-refresh-1',
      user: { id: 'u-1', name: 'Driver', email: null, picture: null },
      accessToken: 'old-token',
      refreshToken: '1//valid-refresh',
      tokenExpiresAt: new Date(Date.now() - 5000).toISOString(),
      sessionExpiresAt: new Date(Date.now() + 86400_000).toISOString(),
      updatedAt: new Date().toISOString(),
    };
    await store.saveSession(expiredSession);

    const mockFetch = vi.fn<typeof fetch>().mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          access_token: 'ya29.fresh-token',
          expires_in: 3600,
        }),
        { status: 200 }
      )
    );

    const freshToken = await getValidAccessToken(expiredSession, store, mockFetch);
    expect(freshToken).toBe('ya29.fresh-token');

    const updatedInStore = await store.getSession('sess-refresh-1');
    expect(updatedInStore?.accessToken).toBe('ya29.fresh-token');
  });
});
