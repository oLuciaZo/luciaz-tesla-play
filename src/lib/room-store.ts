import { Collection, MongoClient } from 'mongodb';
import { resolveMongoUri } from './db-env';
import type { QueueItem, RoomState, RoomStatus } from './types';

export interface RoomStore {
  readonly mode: 'mongo' | 'memory';
  findByCode(roomCode: string): Promise<RoomState | null>;
  create(room: RoomState): Promise<RoomState>;
  save(room: RoomState): Promise<RoomState>;
  ping(): Promise<boolean>;
}

interface MongoRoomDoc {
  roomCode: string;
  currentVideoId: string | null;
  currentVideoTitle?: string | null;
  currentVideoAuthor?: string | null;
  status: RoomStatus;
  queue: Array<{
    id: string;
    videoId: string;
    title?: string | null;
    authorName?: string | null;
    addedBy: string;
    addedAt: Date;
  }>;
  updatedAt: Date;
}

function toRoomState(doc: MongoRoomDoc): RoomState {
  return {
    roomCode: doc.roomCode,
    currentVideoId: doc.currentVideoId ?? null,
    currentVideoTitle: doc.currentVideoTitle ?? null,
    currentVideoAuthor: doc.currentVideoAuthor ?? null,
    status: doc.status ?? 'IDLE',
    queue: (doc.queue ?? []).map((item) => ({
      id: item.id,
      videoId: item.videoId,
      title: item.title ?? null,
      authorName: item.authorName ?? null,
      addedBy: item.addedBy,
      addedAt: item.addedAt instanceof Date ? item.addedAt.toISOString() : String(item.addedAt),
    })),
    updatedAt: doc.updatedAt instanceof Date ? doc.updatedAt.toISOString() : String(doc.updatedAt),
  };
}

function toMongoDoc(room: RoomState): MongoRoomDoc {
  return {
    roomCode: room.roomCode,
    currentVideoId: room.currentVideoId,
    currentVideoTitle: room.currentVideoTitle ?? null,
    currentVideoAuthor: room.currentVideoAuthor ?? null,
    status: room.status,
    queue: room.queue.map((item: QueueItem) => ({
      id: item.id,
      videoId: item.videoId,
      title: item.title ?? null,
      authorName: item.authorName ?? null,
      addedBy: item.addedBy,
      addedAt: new Date(item.addedAt),
    })),
    updatedAt: new Date(room.updatedAt),
  };
}

export class MemoryRoomStore implements RoomStore {
  readonly mode = 'memory' as const;
  private rooms = new Map<string, RoomState>();

  async findByCode(roomCode: string): Promise<RoomState | null> {
    const found = this.rooms.get(roomCode);
    return found ? structuredClone(found) : null;
  }

  async create(room: RoomState): Promise<RoomState> {
    if (this.rooms.has(room.roomCode)) {
      throw new Error(`Room ${room.roomCode} already exists`);
    }
    const copy = structuredClone(room);
    this.rooms.set(room.roomCode, copy);
    return structuredClone(copy);
  }

  async save(room: RoomState): Promise<RoomState> {
    const copy = structuredClone(room);
    this.rooms.set(room.roomCode, copy);
    return structuredClone(copy);
  }

  async ping(): Promise<boolean> {
    return true;
  }
}

const TTL_24_HOURS_SECONDS = 24 * 60 * 60;

export class MongoRoomStore implements RoomStore {
  readonly mode = 'mongo' as const;
  private clientPromise: Promise<MongoClient> | null = null;
  private indexesReady = false;

  constructor(private readonly uri: string) {}

  private async getCollection(): Promise<Collection<MongoRoomDoc>> {
    if (!this.clientPromise) {
      const client = new MongoClient(this.uri, {
        serverSelectionTimeoutMS: 5000,
      });
      this.clientPromise = client.connect().catch((err) => {
        this.clientPromise = null;
        throw err;
      });
    }

    const client = await this.clientPromise;
    const db = client.db();
    const collection = db.collection<MongoRoomDoc>('rooms');

    if (!this.indexesReady) {
      await Promise.all([
        collection.createIndex({ roomCode: 1 }, { unique: true }),
        collection.createIndex({ updatedAt: 1 }, { expireAfterSeconds: TTL_24_HOURS_SECONDS }),
      ]);
      this.indexesReady = true;
    }

    return collection;
  }

  async findByCode(roomCode: string): Promise<RoomState | null> {
    const col = await this.getCollection();
    const doc = await col.findOne({ roomCode });
    return doc ? toRoomState(doc) : null;
  }

  async create(room: RoomState): Promise<RoomState> {
    const col = await this.getCollection();
    const doc = toMongoDoc(room);
    await col.insertOne(doc);
    return toRoomState(doc);
  }

  async save(room: RoomState): Promise<RoomState> {
    const col = await this.getCollection();
    const doc = toMongoDoc(room);
    await col.updateOne(
      { roomCode: room.roomCode },
      { $set: doc },
      { upsert: true }
    );
    return toRoomState(doc);
  }

  async ping(): Promise<boolean> {
    try {
      const col = await this.getCollection();
      await col.dbName;
      const client = await this.clientPromise!;
      await client.db().admin().ping();
      return true;
    } catch {
      return false;
    }
  }
}

const globalForStore = globalThis as typeof globalThis & {
  __teslaHubStore?: RoomStore;
};

export function getRoomStore(): RoomStore {
  if (globalForStore.__teslaHubStore) {
    return globalForStore.__teslaHubStore;
  }

  const mongoUri = resolveMongoUri();
  globalForStore.__teslaHubStore = mongoUri
    ? new MongoRoomStore(mongoUri)
    : new MemoryRoomStore();

  return globalForStore.__teslaHubStore;
}

export function setRoomStoreForTest(store: RoomStore): void {
  globalForStore.__teslaHubStore = store;
}
