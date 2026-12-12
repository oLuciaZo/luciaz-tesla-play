import { NextRequest, NextResponse } from 'next/server';
import { handleApiError } from '@/lib/api-utils';
import { getAuthStore } from '@/lib/auth-store';
import { clearSessionCookie, getOptionalAuthSession } from '@/lib/session-request';

export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest): Promise<NextResponse> {
  try {
    const session = await getOptionalAuthSession(request);
    if (session) {
      await getAuthStore().deleteSession(session.sessionId);
    }

    const response = NextResponse.json({ ok: true });
    clearSessionCookie(response);
    return response;
  } catch (error) {
    return handleApiError(error);
  }
}
