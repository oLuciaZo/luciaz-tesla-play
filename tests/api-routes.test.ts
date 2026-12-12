import { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { GET as getHealth } from '@/app/api/health/route';
import { GET as getAuthSession } from '@/app/api/auth/session/route';
import { POST as postLogout } from '@/app/api/auth/logout/route';
import { POST as createRoomRoute } from '@/app/api/room/route';
import { GET as getRoomRoute } from '@/app/api/room/[code]/route';
import { POST as sendVideoRoute } from '@/app/api/room/[code]/send/route';
import { PATCH as controlRoomRoute } from '@/app/api/room/[code]/control/route';
import { GET as streamRoomRoute } from '@/app/api/room/[code]/stream/route';
import { MemoryAuthStore, setAuthStoreForTest } from '@/lib/auth-store';
import { MemoryRoomStore, setRoomStoreForTest } from '@/lib/room-store';

vi.mock('@/lib/youtube', async () => {
  const actual = await vi.importActual<typeof import('@/lib/youtube')>('@/lib/youtube');
  return {
    ...actual,
    fetchYouTubeMetadata: vi.fn(async (videoId: string) => ({
      title: `Mocked ${videoId}`,
      authorName: 'Mock Author',
    })),
  };
});

describe('API route handlers', () => {
  beforeEach(() => {
    setRoomStoreForTest(new MemoryRoomStore());
    setAuthStoreForTest(new MemoryAuthStore());
  });

  it('reports Google OAuth configuration status from GET /api/auth/session and clears cookie on logout', async () => {
    delete process.env.GOOGLE_CLIENT_ID;
    delete process.env.GOOGLE_CLIENT_SECRET;
    const unconfiguredRes = await getAuthSession(
      new NextRequest('http://localhost:3000/api/auth/session')
    );
    expect(unconfiguredRes.status).toBe(200);
    expect(await unconfiguredRes.json()).toEqual({
      ok: true,
      configured: false,
      user: null,
    });

    const logoutRes = await postLogout(
      new NextRequest('http://localhost:3000/api/auth/logout', { method: 'POST' })
    );
    expect(logoutRes.status).toBe(200);
    expect(await logoutRes.json()).toEqual({ ok: true });
  });

  it('returns healthy status from GET /api/health', async () => {
    const res = await getHealth();
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data).toEqual({ status: 'ok', db: 'memory', connected: true });
  });

  it('creates, fetches, sends video to, controls, and streams a room', async () => {
    const createReq = new NextRequest('http://localhost:3000/api/room', {
      method: 'POST',
      body: JSON.stringify({ roomCode: '4829' }),
    });
    const createRes = await createRoomRoute(createReq);
    expect(createRes.status).toBe(201);
    const createdJson = await createRes.json();
    expect(createdJson.room.roomCode).toBe('4829');

    const getRes = await getRoomRoute(
      new NextRequest('http://localhost:3000/api/room/4829'),
      { params: Promise.resolve({ code: '4829' }) }
    );
    expect(getRes.status).toBe(200);

    const sendReq = new NextRequest('http://localhost:3000/api/room/4829/send', {
      method: 'POST',
      body: JSON.stringify({
        url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
        mode: 'play',
        addedBy: 'Front Passenger',
      }),
    });
    const sendRes = await sendVideoRoute(sendReq, {
      params: Promise.resolve({ code: '4829' }),
    });
    expect(sendRes.status).toBe(200);
    const sendJson = await sendRes.json();
    expect(sendJson.videoId).toBe('dQw4w9WgXcQ');
    expect(sendJson.room.currentVideoTitle).toBe('Mocked dQw4w9WgXcQ');

    const controlReq = new NextRequest('http://localhost:3000/api/room/4829/control', {
      method: 'PATCH',
      body: JSON.stringify({ action: 'pause' }),
    });
    const controlRes = await controlRoomRoute(controlReq, {
      params: Promise.resolve({ code: '4829' }),
    });
    expect(controlRes.status).toBe(200);
    const controlJson = await controlRes.json();
    expect(controlJson.room.status).toBe('PAUSED');

    const abortController = new AbortController();
    const streamReq = new NextRequest('http://localhost:3000/api/room/4829/stream', {
      signal: abortController.signal,
    });
    const streamRes = await streamRoomRoute(streamReq, {
      params: Promise.resolve({ code: '4829' }),
    });
    expect(streamRes.status).toBe(200);
    expect(streamRes.headers.get('Content-Type')).toContain('text/event-stream');

    const reader = streamRes.body!.getReader();
    const firstChunk = await reader.read();
    const text = new TextDecoder().decode(firstChunk.value);
    expect(text).toContain('event: room');
    expect(text).toContain('"roomCode":"4829"');
    expect(text).toContain('"status":"PAUSED"');
    abortController.abort();
    await reader.cancel();
  });

  it('validates bad inputs with 400 status', async () => {
    await createRoomRoute(
      new NextRequest('http://localhost:3000/api/room', {
        method: 'POST',
        body: JSON.stringify({ roomCode: '9001' }),
      })
    );

    const badSendReq = new NextRequest('http://localhost:3000/api/room/9001/send', {
      method: 'POST',
      body: JSON.stringify({ url: 'https://vimeo.com/12345' }),
    });
    const badSendRes = await sendVideoRoute(badSendReq, {
      params: Promise.resolve({ code: '9001' }),
    });
    expect(badSendRes.status).toBe(400);
  });
});
