import { NextResponse } from 'next/server';
import { ZodError } from 'zod';
import { RoomError } from './room-service';

export function handleApiError(error: unknown): NextResponse {
  if (error instanceof RoomError) {
    return NextResponse.json(
      { ok: false, error: error.message },
      { status: error.statusCode }
    );
  }

  if (error instanceof ZodError) {
    return NextResponse.json(
      { ok: false, error: error.issues[0]?.message ?? 'Invalid request payload' },
      { status: 400 }
    );
  }

  console.error('Unhandled API error:', error);
  return NextResponse.json(
    { ok: false, error: 'Internal server error' },
    { status: 500 }
  );
}
