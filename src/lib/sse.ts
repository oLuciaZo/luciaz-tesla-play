import type { RoomState } from './types';

export type RoomListener = (room: RoomState) => void;

type ListenerMap = Map<string, Set<RoomListener>>;

const globalForSse = globalThis as typeof globalThis & {
  __teslaHubSseListeners?: ListenerMap;
};

function getListenerMap(): ListenerMap {
  if (!globalForSse.__teslaHubSseListeners) {
    globalForSse.__teslaHubSseListeners = new Map();
  }
  return globalForSse.__teslaHubSseListeners;
}

export function subscribeRoom(roomCode: string, listener: RoomListener): () => void {
  const map = getListenerMap();
  let set = map.get(roomCode);
  if (!set) {
    set = new Set();
    map.set(roomCode, set);
  }
  set.add(listener);

  return () => {
    const current = map.get(roomCode);
    if (!current) return;
    current.delete(listener);
    if (current.size === 0) {
      map.delete(roomCode);
    }
  };
}

export function broadcastRoom(room: RoomState): void {
  const map = getListenerMap();
  const listeners = map.get(room.roomCode);
  if (!listeners) return;

  for (const listener of listeners) {
    try {
      listener(room);
    } catch {
      // Ignore individual broken stream callbacks; cleanup runs on abort
    }
  }
}

export function getSubscriberCount(roomCode: string): number {
  return getListenerMap().get(roomCode)?.size ?? 0;
}
