import { NextRequest, NextResponse } from 'next/server';
import {
  getAuthStore,
  SESSION_COOKIE_NAME,
  SESSION_TTL_DAYS,
  signSessionCookie,
  verifySessionCookie,
} from './auth-store';
import type { AuthSession } from './auth-types';
import { getValidAccessToken } from './google-oauth';
import { RoomError } from './room-service';

export async function getOptionalAuthSession(request: NextRequest): Promise<AuthSession | null> {
  const rawCookie = request.cookies.get(SESSION_COOKIE_NAME)?.value;
  const sessionId = verifySessionCookie(rawCookie);
  if (!sessionId) return null;

  const store = getAuthStore();
  return store.getSession(sessionId);
}

export async function requireValidAccessToken(
  request: NextRequest
): Promise<{ session: AuthSession; accessToken: string }> {
  const session = await getOptionalAuthSession(request);
  if (!session) {
    throw new RoomError(401, 'Please sign in with your Google account first.');
  }

  const accessToken = await getValidAccessToken(session);
  return { session, accessToken };
}

export function isHttpsRequest(request: NextRequest): boolean {
  const forwarded = request.headers.get('x-forwarded-proto');
  if (forwarded) {
    return forwarded.split(',')[0]?.trim().toLowerCase() === 'https';
  }
  return request.nextUrl.protocol === 'https:';
}

export function attachSessionCookie(
  response: NextResponse,
  sessionId: string,
  request: NextRequest
): void {
  response.cookies.set(SESSION_COOKIE_NAME, signSessionCookie(sessionId), {
    httpOnly: true,
    sameSite: 'lax',
    secure: isHttpsRequest(request),
    path: '/',
    maxAge: SESSION_TTL_DAYS * 24 * 60 * 60,
  });
}

export function clearSessionCookie(response: NextResponse): void {
  response.cookies.set(SESSION_COOKIE_NAME, '', {
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
    maxAge: 0,
  });
}
