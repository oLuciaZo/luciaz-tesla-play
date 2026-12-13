import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import {
  ACCESS_COOKIE,
  ACCESS_COOKIE_MAX_AGE_SECONDS,
  accessConfigFromEnv,
  accessToken,
  safeEqual,
  safeNextPath,
} from '@/lib/access';
import { getAccessLimiter } from '@/lib/access-rate-limit';
import { handleApiError } from '@/lib/api-utils';
import { isHttpsRequest } from '@/lib/session-request';

export const dynamic = 'force-dynamic';

const MAX_PASSCODE_LENGTH = 128;
const accessSchema = z.object({
  passcode: z.string().max(MAX_PASSCODE_LENGTH),
  next: z.string().max(2048).optional(),
});

function clientAddress(request: NextRequest): string {
  return (
    request.headers.get('cf-connecting-ip') ??
    request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ??
    'unknown'
  );
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  try {
    const config = accessConfigFromEnv();
    const { passcode, next } = accessSchema.parse(await request.json());
    if (!config.passcode) return NextResponse.json({ ok: true, next: safeNextPath(next) });

    const limiter = getAccessLimiter();
    const client = clientAddress(request);
    if (limiter.isLocked(client)) {
      return NextResponse.json({ ok: false, error: 'Too many wrong tries. Wait 15 minutes.' }, { status: 429 });
    }
    if (!safeEqual(passcode.trim(), config.passcode)) {
      limiter.recordFailure(client);
      return NextResponse.json({ ok: false, error: 'Wrong passcode.' }, { status: 401 });
    }

    limiter.clear(client);
    const response = NextResponse.json({ ok: true, next: safeNextPath(next) });
    response.cookies.set(ACCESS_COOKIE, await accessToken(config), {
      httpOnly: true,
      sameSite: 'lax',
      secure: isHttpsRequest(request),
      path: '/',
      maxAge: ACCESS_COOKIE_MAX_AGE_SECONDS,
    });
    return response;
  } catch (error) {
    return handleApiError(error);
  }
}
