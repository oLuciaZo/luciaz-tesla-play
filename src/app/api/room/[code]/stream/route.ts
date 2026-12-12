import { NextRequest } from 'next/server';
import { handleApiError } from '@/lib/api-utils';
import { getRoomByCode } from '@/lib/room-service';
import { subscribeRoom } from '@/lib/sse';
import type { RoomState } from '@/lib/types';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const KEEPALIVE_INTERVAL_MS = 20_000;

function encodeSseEvent(event: string, data: RoomState): Uint8Array {
  const payload = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
  return new TextEncoder().encode(payload);
}

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ code: string }> }
): Promise<Response> {
  try {
    const { code } = await context.params;
    const initialRoom = await getRoomByCode(code);
    const encoder = new TextEncoder();

    let cleanup: (() => void) | null = null;

    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        let closed = false;

        const safeEnqueue = (chunk: Uint8Array) => {
          if (closed) return;
          try {
            controller.enqueue(chunk);
          } catch {
            closed = true;
            cleanup?.();
          }
        };

        // Push initial snapshot right away
        safeEnqueue(encodeSseEvent('room', initialRoom));

        const unsubscribe = subscribeRoom(initialRoom.roomCode, (room) => {
          safeEnqueue(encodeSseEvent('room', room));
        });

        const heartbeat = setInterval(() => {
          safeEnqueue(encoder.encode(': keepalive\n\n'));
        }, KEEPALIVE_INTERVAL_MS);

        cleanup = () => {
          if (closed) return;
          closed = true;
          clearInterval(heartbeat);
          unsubscribe();
          try {
            controller.close();
          } catch {
            // Stream already closed
          }
        };

        request.signal.addEventListener('abort', () => {
          cleanup?.();
        });
      },
      cancel() {
        cleanup?.();
      },
    });

    return new Response(stream, {
      status: 200,
      headers: {
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-cache, no-transform',
        Connection: 'keep-alive',
        'X-Accel-Buffering': 'no',
      },
    });
  } catch (error) {
    return handleApiError(error);
  }
}
