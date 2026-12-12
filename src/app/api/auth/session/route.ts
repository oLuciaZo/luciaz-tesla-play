import { NextRequest, NextResponse } from 'next/server';
import { handleApiError } from '@/lib/api-utils';
import { isGoogleAuthConfigured } from '@/lib/google-oauth';
import { getOptionalAuthSession } from '@/lib/session-request';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest): Promise<NextResponse> {
  try {
    const configured = isGoogleAuthConfigured();
    if (!configured) {
      return NextResponse.json({ ok: true, configured: false, user: null });
    }

    const session = await getOptionalAuthSession(request);
    return NextResponse.json({
      ok: true,
      configured: true,
      user: session?.user ?? null,
    });
  } catch (error) {
    return handleApiError(error);
  }
}
