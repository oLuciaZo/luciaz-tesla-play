import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { handleApiError } from '@/lib/api-utils';
import { controlRoom } from '@/lib/room-service';

export const dynamic = 'force-dynamic';

const controlSchema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('play') }),
  z.object({ action: z.literal('pause') }),
  z.object({
    action: z.literal('next'),
    expectedCurrentVideoId: z.string().nullable().optional(),
  }),
  z.object({
    action: z.literal('play_queued'),
    itemId: z.string().min(1),
  }),
  z.object({
    action: z.literal('remove_queued'),
    itemId: z.string().min(1),
  }),
  z.object({ action: z.literal('clear_queue') }),
]);

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ code: string }> }
): Promise<NextResponse> {
  try {
    const { code } = await context.params;
    const body = await request.json();
    const parsed = controlSchema.parse(body);

    const room = await controlRoom(code, parsed);
    return NextResponse.json({ ok: true, room });
  } catch (error) {
    return handleApiError(error);
  }
}
