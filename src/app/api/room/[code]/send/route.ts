import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { handleApiError } from '@/lib/api-utils';
import { sendVideoToRoom } from '@/lib/room-service';

export const dynamic = 'force-dynamic';

const sendVideoSchema = z.object({
  url: z.string().trim().min(1, 'YouTube link or video ID is required').max(500),
  mode: z.enum(['play', 'queue']).optional(),
  addedBy: z.string().trim().max(32).optional(),
});

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ code: string }> }
): Promise<NextResponse> {
  try {
    const { code } = await context.params;
    const body = await request.json();
    const parsed = sendVideoSchema.parse(body);

    const result = await sendVideoToRoom(code, parsed);
    return NextResponse.json({
      ok: true,
      room: result.room,
      videoId: result.videoId,
      queued: result.queued,
    });
  } catch (error) {
    return handleApiError(error);
  }
}
