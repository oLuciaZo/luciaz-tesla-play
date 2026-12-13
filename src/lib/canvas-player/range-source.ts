import { StreamSource, type Source } from 'mediabunny';

/**
 * A mediabunny source that fetches byte ranges from the stream proxy.
 *
 * Reads that jump around (seeks, the fragment index walk) fetch exactly the bytes asked for:
 * mediabunny's UrlSource reads at least 0.5 MB per request, so with it a long jump downloads
 * most of the file. Reads that follow on from the previous one are playback, and the demuxer
 * asks for them in small chunks just as it needs them; over the car's mobile data each chunk
 * costs a round trip, which stalls the picture. Those reads are served from blocks fetched
 * ahead of the playhead instead.
 */

/** Matches the stream proxy's per-request cap (MAX_RANGE_BYTES on the server). */
const MAX_REQUEST_BYTES = 8 * 1024 * 1024;
const MAX_ATTEMPTS = 3;
const RETRY_DELAY_MS = 400;

/** Size of each read-ahead request. */
export const READ_AHEAD_BLOCK_BYTES = 512 * 1024;
/** How many blocks to keep fetched ahead of a sequential read (3 MB). */
export const READ_AHEAD_BLOCKS = 6;
/** Blocks kept in memory per stream; the least recently used go first. */
const MAX_CACHED_BLOCKS = READ_AHEAD_BLOCKS * 3;
/** A read starting this close before the end of a recent read still counts as sequential. */
const SEQUENTIAL_SLACK_BYTES = 64 * 1024;
/** How many recent read ends are remembered, so interleaved readers each stay sequential. */
const RECENT_END_COUNT = 4;

export function splitRange(start: number, end: number, maxBytes: number = MAX_REQUEST_BYTES): Array<[number, number]> {
  const parts: Array<[number, number]> = [];
  for (let from = start; from < end; from += maxBytes) {
    parts.push([from, Math.min(end, from + maxBytes)]);
  }
  return parts;
}

async function fetchRange(url: string, start: number, endExclusive: number, fetchFn: typeof fetch): Promise<Uint8Array> {
  let lastError: unknown = null;
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    if (attempt > 0) await new Promise((r) => setTimeout(r, RETRY_DELAY_MS * attempt));
    try {
      const res = await fetchFn(url, { headers: { Range: `bytes=${start}-${endExclusive - 1}` } });
      if (res.status !== 206 && res.status !== 200) {
        throw new Error(`Stream request failed (${res.status})`);
      }
      return new Uint8Array(await res.arrayBuffer());
    } catch (error) {
      lastError = error;
    }
  }
  throw lastError instanceof Error ? lastError : new Error('Stream request failed');
}

function concat(parts: readonly Uint8Array[], totalBytes: number): Uint8Array {
  if (parts.length === 1) return parts[0];
  const joined = new Uint8Array(totalBytes);
  let offset = 0;
  for (const part of parts) {
    joined.set(part, offset);
    offset += part.length;
  }
  return joined;
}

export interface RangeReader {
  read: (start: number, end: number) => Promise<Uint8Array>;
  /** Stops reading ahead and fails later reads; call when the video is no longer played. */
  stop: () => void;
}

export function createRangeReader(url: string, sizeBytes: number, fetchFn: typeof fetch = fetch): RangeReader {
  const blockCount = Math.ceil(sizeBytes / READ_AHEAD_BLOCK_BYTES);
  /** Block index → its bytes; Map order is recency, oldest first. */
  const blocks = new Map<number, Promise<Uint8Array>>();
  let recentEnds: number[] = [];
  let readAheadUntil = -1;
  let isPumping = false;
  let isStopped = false;

  const blockStart = (index: number) => index * READ_AHEAD_BLOCK_BYTES;
  const blockEnd = (index: number) => Math.min(sizeBytes, blockStart(index + 1));

  const getBlock = (index: number): Promise<Uint8Array> => {
    const cached = blocks.get(index);
    if (cached) {
      blocks.delete(index);
      blocks.set(index, cached);
      return cached;
    }
    const pending = fetchRange(url, blockStart(index), blockEnd(index), fetchFn);
    blocks.set(index, pending);
    pending.catch(() => {
      if (blocks.get(index) === pending) blocks.delete(index);
    });
    while (blocks.size > MAX_CACHED_BLOCKS) {
      const oldest = blocks.keys().next().value;
      if (oldest === undefined) break;
      blocks.delete(oldest);
    }
    return pending;
  };

  /** Fetches missing blocks up to `readAheadUntil` one at a time, so they never crowd out a needed read. */
  const pump = async (): Promise<void> => {
    if (isPumping) return;
    isPumping = true;
    try {
      // readAheadUntil may grow while this runs; the loop follows it.
      for (let index = Math.max(0, readAheadUntil - READ_AHEAD_BLOCKS); index <= readAheadUntil; index++) {
        if (isStopped) return;
        if (!blocks.has(index)) await getBlock(index);
      }
    } catch {
      // The block was dropped from the cache; a later read fetches it again.
    } finally {
      isPumping = false;
    }
  };

  const readAheadFrom = (end: number) => {
    const lastIndex = Math.min(blockCount - 1, Math.floor(end / READ_AHEAD_BLOCK_BYTES) + READ_AHEAD_BLOCKS);
    if (lastIndex <= readAheadUntil) return;
    readAheadUntil = lastIndex;
    void pump();
  };

  const isSequential = (start: number) =>
    recentEnds.some((end) => start <= end && start >= end - SEQUENTIAL_SLACK_BYTES);

  const readFromBlocks = async (start: number, end: number): Promise<Uint8Array> => {
    const first = Math.floor(start / READ_AHEAD_BLOCK_BYTES);
    const last = Math.floor((end - 1) / READ_AHEAD_BLOCK_BYTES);
    const indexes = Array.from({ length: last - first + 1 }, (_, i) => first + i);
    const parts = await Promise.all(indexes.map(getBlock));
    const slices = parts.map((bytes, i) => {
      const offset = blockStart(indexes[i]);
      return bytes.subarray(Math.max(start, offset) - offset, Math.min(end, offset + bytes.length) - offset);
    });
    return concat(slices, end - start);
  };

  const isCached = (start: number, end: number) => {
    for (let index = Math.floor(start / READ_AHEAD_BLOCK_BYTES); index * READ_AHEAD_BLOCK_BYTES < end; index++) {
      if (!blocks.has(index)) return false;
    }
    return true;
  };

  const readExact = async (start: number, end: number): Promise<Uint8Array> => {
    const parts = await Promise.all(splitRange(start, end).map(([a, b]) => fetchRange(url, a, b, fetchFn)));
    return concat(parts, end - start);
  };

  return {
    stop: () => {
      isStopped = true;
      blocks.clear();
    },
    read: async (start, end) => {
      if (isStopped) throw new Error('Stream reader stopped');
      const isPlayback = isSequential(start);
      const bytes = isPlayback || isCached(start, end) ? await readFromBlocks(start, end) : await readExact(start, end);
      recentEnds = [...recentEnds.filter((e) => e !== end), end].slice(-RECENT_END_COUNT);
      if (isPlayback) readAheadFrom(end);
      return bytes;
    },
  };
}

export function createRangeSource(url: string, sizeBytes: number): { source: Source; stop: () => void } {
  const reader = createRangeReader(url, sizeBytes);
  const source = new StreamSource({
    getSize: () => sizeBytes,
    read: (start, end) => reader.read(start, end),
    prefetchProfile: 'fileSystem',
  });
  return { source, stop: reader.stop };
}
