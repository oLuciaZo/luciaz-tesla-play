export type RoomStatus = 'PLAYING' | 'PAUSED' | 'IDLE';

export interface QueueItem {
  id: string;
  videoId: string;
  title?: string | null;
  authorName?: string | null;
  addedBy: string;
  addedAt: string; // ISO 8601 string
}

export interface RoomState {
  roomCode: string;
  currentVideoId: string | null;
  currentVideoTitle?: string | null;
  currentVideoAuthor?: string | null;
  status: RoomStatus;
  queue: QueueItem[];
  updatedAt: string; // ISO 8601 string
}

export type SendMode = 'play' | 'queue';

export type ControlAction =
  | { action: 'play' }
  | { action: 'pause' }
  | { action: 'next'; expectedCurrentVideoId?: string | null }
  | { action: 'play_queued'; itemId: string }
  | { action: 'remove_queued'; itemId: string }
  | { action: 'clear_queue' };
