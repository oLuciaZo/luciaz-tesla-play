import { NextResponse } from 'next/server';
import { getRoomStore } from '@/lib/room-store';

export const dynamic = 'force-dynamic';

export async function GET(): Promise<NextResponse> {
  const store = getRoomStore();
  const dbOk = await store.ping();

  if (!dbOk) {
    return NextResponse.json(
      { status: 'degraded', db: store.mode, connected: false },
      { status: 503 }
    );
  }

  return NextResponse.json({
    status: 'ok',
    db: store.mode,
    connected: true,
  });
}
