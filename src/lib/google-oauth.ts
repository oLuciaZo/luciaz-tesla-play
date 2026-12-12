import crypto from 'node:crypto';
import { getAuthStore, SESSION_TTL_DAYS, type AuthStore } from './auth-store';
import type { AuthSession, AuthUser, PendingDeviceFlow } from './auth-types';
import { RoomError } from './room-service';

const DEVICE_CODE_ENDPOINT = 'https://oauth2.googleapis.com/device/code';
const TOKEN_ENDPOINT = 'https://oauth2.googleapis.com/token';
const USERINFO_ENDPOINT = 'https://www.googleapis.com/oauth2/v2/userinfo';

const GOOGLE_SCOPES = [
  'https://www.googleapis.com/auth/youtube.readonly',
  'https://www.googleapis.com/auth/userinfo.email',
  'https://www.googleapis.com/auth/userinfo.profile',
].join(' ');

export function getGoogleOAuthCredentials(): {
  clientId: string;
  clientSecret: string;
} | null {
  const clientId = process.env.GOOGLE_CLIENT_ID?.trim();
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET?.trim();
  if (!clientId || !clientSecret) return null;
  return { clientId, clientSecret };
}

export function isGoogleAuthConfigured(): boolean {
  return getGoogleOAuthCredentials() !== null;
}

export interface StartDeviceAuthResult {
  flowId: string;
  userCode: string;
  verificationUrl: string;
  expiresIn: number;
  intervalSeconds: number;
}

export async function startDeviceAuthorization(
  store: AuthStore = getAuthStore(),
  fetchFn: typeof fetch = fetch
): Promise<StartDeviceAuthResult> {
  const creds = getGoogleOAuthCredentials();
  if (!creds) {
    throw new RoomError(
      503,
      'Google OAuth is not configured. Set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET.'
    );
  }

  const body = new URLSearchParams({
    client_id: creds.clientId,
    scope: GOOGLE_SCOPES,
  });

  const response = await fetchFn(DEVICE_CODE_ENDPOINT, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: body.toString(),
    signal: AbortSignal.timeout(8000),
  });

  const data = (await response.json()) as {
    device_code?: string;
    user_code?: string;
    verification_url?: string;
    expires_in?: number;
    interval?: number;
    error?: string;
    error_description?: string;
  };

  if (!response.ok || !data.device_code || !data.user_code) {
    throw new RoomError(
      502,
      data.error_description || data.error || 'Failed to start Google device login'
    );
  }

  const expiresIn = typeof data.expires_in === 'number' ? data.expires_in : 1800;
  const intervalSeconds = typeof data.interval === 'number' ? Math.max(5, data.interval) : 5;
  const verificationUrl = data.verification_url || 'https://www.google.com/device';
  const flowId = crypto.randomUUID();

  const pendingFlow: PendingDeviceFlow = {
    flowId,
    deviceCode: data.device_code,
    userCode: data.user_code,
    verificationUrl,
    intervalSeconds,
    expiresAt: new Date(Date.now() + expiresIn * 1000).toISOString(),
  };

  await store.savePendingFlow(pendingFlow);

  return {
    flowId,
    userCode: pendingFlow.userCode,
    verificationUrl: pendingFlow.verificationUrl,
    expiresIn,
    intervalSeconds,
  };
}

async function fetchGoogleUserInfo(
  accessToken: string,
  fetchFn: typeof fetch
): Promise<AuthUser> {
  try {
    const res = await fetchFn(USERINFO_ENDPOINT, {
      headers: { Authorization: `Bearer ${accessToken}` },
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) {
      return { id: 'google-user', name: 'Google Account', email: null, picture: null };
    }
    const profile = (await res.json()) as {
      id?: string;
      name?: string;
      email?: string;
      picture?: string;
    };
    return {
      id: profile.id || 'google-user',
      name: profile.name || profile.email || 'Google Account',
      email: profile.email ?? null,
      picture: profile.picture ?? null,
    };
  } catch {
    return { id: 'google-user', name: 'Google Account', email: null, picture: null };
  }
}

export type PollDeviceResult =
  | { status: 'pending'; intervalSeconds: number }
  | { status: 'slow_down'; intervalSeconds: number }
  | { status: 'expired' }
  | { status: 'denied' }
  | { status: 'authenticated'; session: AuthSession };

export async function pollDeviceAuthorization(
  flowId: string,
  store: AuthStore = getAuthStore(),
  fetchFn: typeof fetch = fetch
): Promise<PollDeviceResult> {
  const creds = getGoogleOAuthCredentials();
  if (!creds) {
    throw new RoomError(503, 'Google OAuth is not configured.');
  }

  const flow = await store.getPendingFlow(flowId);
  if (!flow) {
    return { status: 'expired' };
  }

  const body = new URLSearchParams({
    client_id: creds.clientId,
    client_secret: creds.clientSecret,
    device_code: flow.deviceCode,
    grant_type: 'urn:ietf:params:oauth:grant-type:device_code',
  });

  const response = await fetchFn(TOKEN_ENDPOINT, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: body.toString(),
    signal: AbortSignal.timeout(8000),
  });

  const data = (await response.json()) as {
    access_token?: string;
    refresh_token?: string;
    expires_in?: number;
    error?: string;
    error_description?: string;
  };

  if (!response.ok || !data.access_token) {
    switch (data.error) {
      case 'authorization_pending':
        return { status: 'pending', intervalSeconds: flow.intervalSeconds };
      case 'slow_down': {
        const nextInterval = flow.intervalSeconds + 5;
        await store.savePendingFlow({ ...flow, intervalSeconds: nextInterval });
        return { status: 'slow_down', intervalSeconds: nextInterval };
      }
      case 'access_denied':
        await store.deletePendingFlow(flowId);
        return { status: 'denied' };
      case 'expired_token':
        await store.deletePendingFlow(flowId);
        return { status: 'expired' };
      default:
        await store.deletePendingFlow(flowId);
        throw new RoomError(
          400,
          data.error_description || data.error || 'Google device authorization failed'
        );
    }
  }

  const user = await fetchGoogleUserInfo(data.access_token, fetchFn);
  const now = Date.now();
  const tokenExpiresIn = typeof data.expires_in === 'number' ? data.expires_in : 3599;

  const session: AuthSession = {
    sessionId: crypto.randomUUID(),
    user,
    accessToken: data.access_token,
    refreshToken: data.refresh_token ?? null,
    tokenExpiresAt: new Date(now + tokenExpiresIn * 1000).toISOString(),
    sessionExpiresAt: new Date(now + SESSION_TTL_DAYS * 24 * 60 * 60 * 1000).toISOString(),
    updatedAt: new Date(now).toISOString(),
  };

  await store.saveSession(session);
  await store.deletePendingFlow(flowId);

  return { status: 'authenticated', session };
}

export async function getValidAccessToken(
  session: AuthSession,
  store: AuthStore = getAuthStore(),
  fetchFn: typeof fetch = fetch
): Promise<string> {
  const expiresMs = Date.parse(session.tokenExpiresAt);
  if (Number.isFinite(expiresMs) && expiresMs > Date.now() + 60_000) {
    return session.accessToken;
  }

  if (!session.refreshToken) {
    await store.deleteSession(session.sessionId);
    throw new RoomError(401, 'Google session expired. Please sign in again.');
  }

  const creds = getGoogleOAuthCredentials();
  if (!creds) {
    throw new RoomError(503, 'Google OAuth is not configured.');
  }

  const body = new URLSearchParams({
    client_id: creds.clientId,
    client_secret: creds.clientSecret,
    refresh_token: session.refreshToken,
    grant_type: 'refresh_token',
  });

  const response = await fetchFn(TOKEN_ENDPOINT, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: body.toString(),
    signal: AbortSignal.timeout(8000),
  });

  const data = (await response.json()) as {
    access_token?: string;
    expires_in?: number;
  };

  if (!response.ok || !data.access_token) {
    await store.deleteSession(session.sessionId);
    throw new RoomError(401, 'Google session expired or revoked. Please sign in again.');
  }

  const now = Date.now();
  const expiresIn = typeof data.expires_in === 'number' ? data.expires_in : 3599;
  const refreshed: AuthSession = {
    ...session,
    accessToken: data.access_token,
    tokenExpiresAt: new Date(now + expiresIn * 1000).toISOString(),
    updatedAt: new Date(now).toISOString(),
  };
  await store.saveSession(refreshed);
  return refreshed.accessToken;
}
