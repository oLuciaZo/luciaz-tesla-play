import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { handleApiError } from '@/lib/api-utils';
import { createOrEnsureRoom } from '@/lib/room-service';

export const dynamic = 'force-dynamic';

const createRoomSchema = z
  .object({
    roomCode: z.string().trim().regex(/^\d{4}$/, 'Room code must be 4 digits').optional(),
  })
  .optional();

export async function POST(request: NextRequest): Promise<NextResponse> {
  try {
    let body: unknown;
    const text = await request.text();
    if (text.trim()) {
      body = JSON.parse(text);
    }

    const parsed = createRoomSchema.parse(body);
    const room = await createOrEnsureRoom(parsed?.roomCode);
    return NextResponse.json({ ok: true, room }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}
