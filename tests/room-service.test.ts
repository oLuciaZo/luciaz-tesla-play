import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MemoryRoomStore } from '@/lib/room-store';
import {
  controlRoom,
  createOrEnsureRoom,
  getRoomByCode,
  RoomError,
  sendVideoToRoom,
} from '@/lib/room-service';
import { subscribeRoom } from '@/lib/sse';
import type { RoomState } from '@/lib/types';

const stubMetadata = vi.fn(async (videoId: string) => ({
  title: `Title for ${videoId}`,
  authorName: 'Tesla Channel',
}));

describe('room-service', () => {
  let store: MemoryRoomStore;

  beforeEach(() => {
    store = new MemoryRoomStore();
    stubMetadata.mockClear();
  });

  it('creates a 4-digit room code in IDLE state', async () => {
    const room = await createOrEnsureRoom(undefined, store);
    expect(room.roomCode).toMatch(/^\d{4}$/);
    expect(room.status).toBe('IDLE');
    expect(room.currentVideoId).toBeNull();
    expect(room.queue).toEqual([]);
  });

  it('returns existing room when requested code already exists', async () => {
    const first = await createOrEnsureRoom('4829', store);
    await sendVideoToRoom('4829', { url: 'https://youtu.be/dQw4w9WgXcQ' }, store, stubMetadata);
    const second = await createOrEnsureRoom('4829', store);

    expect(second.roomCode).toBe(first.roomCode);
    expect(second.currentVideoId).toBe('dQw4w9WgXcQ');
  });

  it('rejects invalid room codes', async () => {
    await expect(createOrEnsureRoom('abc', store)).rejects.toThrow(RoomError);
    await expect(getRoomByCode('12345', store)).rejects.toThrow(RoomError);
  });

  it('plays video immediately when idle even if mode is queue', async () => {
    await createOrEnsureRoom('1111', store);
    const result = await sendVideoToRoom(
      '1111',
      { url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ', mode: 'queue', addedBy: 'Alice' },
      store,
      stubMetadata
    );

    expect(result.queued).toBe(false);
    expect(result.room.currentVideoId).toBe('dQw4w9WgXcQ');
    expect(result.room.currentVideoTitle).toBe('Title for dQw4w9WgXcQ');
    expect(result.room.status).toBe('PLAYING');
    expect(result.room.queue).toHaveLength(0);
  });

  it('queues subsequent videos when a video is already active', async () => {
    await createOrEnsureRoom('2222', store);
    await sendVideoToRoom('2222', { url: 'dQw4w9WgXcQ', mode: 'play' }, store, stubMetadata);
    const queuedRes = await sendVideoToRoom(
      '2222',
      { url: 'https://youtube.com/shorts/abc_123-XYZ', mode: 'queue', addedBy: 'Bob' },
      store,
      stubMetadata
    );

    expect(queuedRes.queued).toBe(true);
    expect(queuedRes.room.currentVideoId).toBe('dQw4w9WgXcQ');
    expect(queuedRes.room.queue).toHaveLength(1);
    expect(queuedRes.room.queue[0]).toMatchObject({
      videoId: 'abc_123-XYZ',
      title: 'Title for abc_123-XYZ',
      addedBy: 'Bob',
    });
  });

  it('handles play, pause, next, play_queued, remove_queued, and clear_queue controls', async () => {
    await createOrEnsureRoom('3333', store);
    await sendVideoToRoom('3333', { url: 'videoOne123', mode: 'play' }, store, stubMetadata);
    await sendVideoToRoom('3333', { url: 'videoTwo123', mode: 'queue' }, store, stubMetadata);
    const third = await sendVideoToRoom('3333', { url: 'videoTre123', mode: 'queue' }, store, stubMetadata);

    const paused = await controlRoom('3333', { action: 'pause' }, store);
    expect(paused.status).toBe('PAUSED');

    const resumed = await controlRoom('3333', { action: 'play' }, store);
    expect(resumed.status).toBe('PLAYING');

    // Stale expectedCurrentVideoId should be ignored without advancing
    const staleNext = await controlRoom(
      '3333',
      { action: 'next', expectedCurrentVideoId: 'wrongId1234' },
      store
    );
    expect(staleNext.currentVideoId).toBe('videoOne123');

    // Valid next advances queue
    const advanced = await controlRoom(
      '3333',
      { action: 'next', expectedCurrentVideoId: 'videoOne123' },
      store
    );
    expect(advanced.currentVideoId).toBe('videoTwo123');
    expect(advanced.queue).toHaveLength(1);

    // Play queued item directly
    const itemId = third.room.queue[1].id;
    const jumped = await controlRoom('3333', { action: 'play_queued', itemId }, store);
    expect(jumped.currentVideoId).toBe('videoTre123');
    expect(jumped.queue).toHaveLength(0);

    // Queue two more items, remove one, then clear remaining
    const q1 = await sendVideoToRoom('3333', { url: 'videoFor123', mode: 'queue' }, store, stubMetadata);
    await sendVideoToRoom('3333', { url: 'videoFiv123', mode: 'queue' }, store, stubMetadata);
    const afterRemove = await controlRoom(
      '3333',
      { action: 'remove_queued', itemId: q1.room.queue[0].id },
      store
    );
    expect(afterRemove.queue).toHaveLength(1);
    expect(afterRemove.queue[0].videoId).toBe('videoFiv123');

    const afterClear = await controlRoom('3333', { action: 'clear_queue' }, store);
    expect(afterClear.queue).toEqual([]);

    // Next when queue empty goes IDLE
    const idle = await controlRoom('3333', { action: 'next' }, store);
    expect(idle.currentVideoId).toBeNull();
    expect(idle.status).toBe('IDLE');
  });

  it('broadcasts room updates to SSE subscribers', async () => {
    await createOrEnsureRoom('4444', store);
    const events: RoomState[] = [];
    const unsubscribe = subscribeRoom('4444', (room) => events.push(room));

    await sendVideoToRoom('4444', { url: 'dQw4w9WgXcQ' }, store, stubMetadata);
    await controlRoom('4444', { action: 'pause' }, store);
    unsubscribe();

    expect(events).toHaveLength(2);
    expect(events[0].currentVideoId).toBe('dQw4w9WgXcQ');
    expect(events[1].status).toBe('PAUSED');
  });
});
