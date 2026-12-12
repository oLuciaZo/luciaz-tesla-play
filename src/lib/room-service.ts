import crypto from 'node:crypto';
import { broadcastRoom } from './sse';
import { getRoomStore, type RoomStore } from './room-store';
import type { ControlAction, QueueItem, RoomState, SendMode } from './types';
import { extractYouTubeVideoId, fetchYouTubeMetadata } from './youtube';

const ROOM_CODE_REGEX = /^\d{4}$/;

export class RoomError extends Error {
  constructor(
    public readonly statusCode: number,
    message: string
  ) {
    super(message);
    this.name = 'RoomError';
  }
}

export function isValidRoomCode(code: string): boolean {
  return ROOM_CODE_REGEX.test(code.trim());
}

export function normalizeRoomCode(code: string): string {
  const trimmed = code.trim();
  if (!isValidRoomCode(trimmed)) {
    throw new RoomError(400, 'Room code must be a 4-digit number');
  }
  return trimmed;
}

function generateFourDigitCode(): string {
  const num = crypto.randomInt(1000, 10000);
  return String(num);
}

export async function createOrEnsureRoom(
  requestedCode?: string,
  store: RoomStore = getRoomStore()
): Promise<RoomState> {
  if (requestedCode !== undefined) {
    const code = normalizeRoomCode(requestedCode);
    const existing = await store.findByCode(code);
    if (existing) {
      return existing;
    }
    const created: RoomState = {
      roomCode: code,
      currentVideoId: null,
      currentVideoTitle: null,
      currentVideoAuthor: null,
      status: 'IDLE',
      queue: [],
      updatedAt: new Date().toISOString(),
    };
    const saved = await store.create(created);
    broadcastRoom(saved);
    return saved;
  }

  for (let attempt = 0; attempt < 25; attempt++) {
    const code = generateFourDigitCode();
    const existing = await store.findByCode(code);
    if (!existing) {
      const created: RoomState = {
        roomCode: code,
        currentVideoId: null,
        currentVideoTitle: null,
        currentVideoAuthor: null,
        status: 'IDLE',
        queue: [],
        updatedAt: new Date().toISOString(),
      };
      const saved = await store.create(created);
      broadcastRoom(saved);
      return saved;
    }
  }

  throw new RoomError(503, 'Unable to allocate an available room code');
}

export async function getRoomByCode(
  code: string,
  store: RoomStore = getRoomStore()
): Promise<RoomState> {
  const normalized = normalizeRoomCode(code);
  const room = await store.findByCode(normalized);
  if (!room) {
    throw new RoomError(404, 'Room not found');
  }
  return room;
}

export interface SendVideoInput {
  url: string;
  mode?: SendMode;
  addedBy?: string;
}

export async function sendVideoToRoom(
  code: string,
  input: SendVideoInput,
  store: RoomStore = getRoomStore(),
  metadataLookup: typeof fetchYouTubeMetadata = fetchYouTubeMetadata
): Promise<{ room: RoomState; videoId: string; queued: boolean }> {
  const room = await getRoomByCode(code, store);
  const videoId = extractYouTubeVideoId(input.url);
  if (!videoId) {
    throw new RoomError(400, 'Please enter a valid YouTube link or 11-character video ID');
  }

  const mode: SendMode = input.mode === 'queue' ? 'queue' : 'play';
  const addedBy = (input.addedBy ?? 'Passenger').trim().slice(0, 32) || 'Passenger';
  const meta = await metadataLookup(videoId);
  const now = new Date().toISOString();

  let updated: RoomState;
  let queued = false;

  if (mode === 'play' || !room.currentVideoId) {
    updated = {
      ...room,
      currentVideoId: videoId,
      currentVideoTitle: meta.title,
      currentVideoAuthor: meta.authorName,
      status: 'PLAYING',
      updatedAt: now,
    };
  } else {
    const newItem: QueueItem = {
      id: crypto.randomUUID(),
      videoId,
      title: meta.title,
      authorName: meta.authorName,
      addedBy,
      addedAt: now,
    };
    updated = {
      ...room,
      queue: [...room.queue, newItem],
      updatedAt: now,
    };
    queued = true;
  }

  const saved = await store.save(updated);
  broadcastRoom(saved);
  return { room: saved, videoId, queued };
}

export async function controlRoom(
  code: string,
  command: ControlAction,
  store: RoomStore = getRoomStore()
): Promise<RoomState> {
  const room = await getRoomByCode(code, store);
  const now = new Date().toISOString();
  let updated: RoomState;

  switch (command.action) {
    case 'play': {
      updated = {
        ...room,
        status: room.currentVideoId ? 'PLAYING' : 'IDLE',
        updatedAt: now,
      };
      break;
    }

    case 'pause': {
      updated = {
        ...room,
        status: room.currentVideoId ? 'PAUSED' : 'IDLE',
        updatedAt: now,
      };
      break;
    }

    case 'next': {
      if (
        command.expectedCurrentVideoId !== undefined &&
        command.expectedCurrentVideoId !== room.currentVideoId
      ) {
        return room;
      }

      const [nextItem, ...rest] = room.queue;
      if (nextItem) {
        updated = {
          ...room,
          currentVideoId: nextItem.videoId,
          currentVideoTitle: nextItem.title ?? null,
          currentVideoAuthor: nextItem.authorName ?? null,
          status: 'PLAYING',
          queue: rest,
          updatedAt: now,
        };
      } else {
        updated = {
          ...room,
          currentVideoId: null,
          currentVideoTitle: null,
          currentVideoAuthor: null,
          status: 'IDLE',
          queue: [],
          updatedAt: now,
        };
      }
      break;
    }

    case 'play_queued': {
      const targetIndex = room.queue.findIndex((item) => item.id === command.itemId);
      if (targetIndex === -1) {
        throw new RoomError(404, 'Queued video not found');
      }
      const target = room.queue[targetIndex];
      const remainingQueue = room.queue.filter((item) => item.id !== command.itemId);
      updated = {
        ...room,
        currentVideoId: target.videoId,
        currentVideoTitle: target.title ?? null,
        currentVideoAuthor: target.authorName ?? null,
        status: 'PLAYING',
        queue: remainingQueue,
        updatedAt: now,
      };
      break;
    }

    case 'remove_queued': {
      updated = {
        ...room,
        queue: room.queue.filter((item) => item.id !== command.itemId),
        updatedAt: now,
      };
      break;
    }

    case 'clear_queue': {
      updated = {
        ...room,
        queue: [],
        updatedAt: now,
      };
      break;
    }

    default: {
      throw new RoomError(400, 'Unsupported control action');
    }
  }

  const saved = await store.save(updated);
  broadcastRoom(saved);
  return saved;
}
