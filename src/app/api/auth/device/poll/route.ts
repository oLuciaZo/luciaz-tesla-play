import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { handleApiError } from '@/lib/api-utils';
import { pollDeviceAuthorization } from '@/lib/google-oauth';
import { attachSessionCookie } from '@/lib/session-request';

export const dynamic = 'force-dynamic';

const pollSchema = z.object({
  flowId: z.string().min(1),
});

export async function POST(request: NextRequest): Promise<NextResponse> {
  try {
    const body = await request.json();
    const { flowId } = pollSchema.parse(body);

    const result = await pollDeviceAuthorization(flowId);
    if (result.status !== 'authenticated') {
      return NextResponse.json({ ok: true, ...result });
    }

    const response = NextResponse.json({
      ok: true,
      status: 'authenticated',
      user: result.session.user,
    });
    attachSessionCookie(response, result.session.sessionId, request);
    return response;
  } catch (error) {
    return handleApiError(error);
  }
}
