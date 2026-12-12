import { NextRequest, NextResponse } from 'next/server';
import { handleApiError } from '@/lib/api-utils';
import { getRoomByCode } from '@/lib/room-service';

export const dynamic = 'force-dynamic';

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ code: string }> }
): Promise<NextResponse> {
  try {
    const { code } = await context.params;
    const room = await getRoomByCode(code);
    return NextResponse.json({ ok: true, room });
  } catch (error) {
    return handleApiError(error);
  }
}
