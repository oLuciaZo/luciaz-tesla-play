import { describe, expect, it, vi } from 'vitest';
import {
  createRangeReader,
  READ_AHEAD_BLOCK_BYTES,
  READ_AHEAD_BLOCKS,
} from '@/lib/canvas-player/range-source';

const FILE_SIZE = READ_AHEAD_BLOCK_BYTES * (READ_AHEAD_BLOCKS + 6);
const byteAt = (i: number) => i % 251;

/** A fake googlevideo proxy that serves byte i as i % 251 and records every Range asked for. */
function fakeServer() {
  const ranges: Array<[number, number]> = [];
  let failuresLeft = 0;
  const fetchFn = vi.fn(async (_url: string | URL | Request, init?: RequestInit) => {
    const header = new Headers(init?.headers).get('range') ?? '';
    const [, from, to] = /bytes=(\d+)-(\d+)/.exec(header) ?? [];
    const start = Number(from);
    const endInclusive = Number(to);
    ranges.push([start, endInclusive + 1]);
    if (failuresLeft > 0) {
      failuresLeft -= 1;
      return new Response('boom', { status: 502 });
    }
    const body = new Uint8Array(endInclusive + 1 - start).map((_, i) => byteAt(start + i));
    return new Response(body, { status: 206 });
  });
  return { fetchFn: fetchFn as unknown as typeof fetch, ranges, failTimes: (n: number) => (failuresLeft = n) };
}

const expectBytes = (bytes: Uint8Array, start: number) => {
  for (let i = 0; i < bytes.length; i += 997) expect(bytes[i]).toBe(byteAt(start + i));
  expect(bytes[bytes.length - 1]).toBe(byteAt(start + bytes.length - 1));
};

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

describe('createRangeReader', () => {
  it('fetches exactly the bytes asked for when reads jump around, as seeks and indexing do', async () => {
    const server = fakeServer();
    const reader = createRangeReader('u', FILE_SIZE, server.fetchFn);

    expectBytes(await reader.read(0, 65_536), 0);
    expectBytes(await reader.read(3_000_000, 3_065_536), 3_000_000);
    await settle();

    expect(server.ranges).toEqual([
      [0, 65_536],
      [3_000_000, 3_065_536],
    ]);
  });

  it('reads ahead once reads become sequential, so playback does not wait on each chunk', async () => {
    const server = fakeServer();
    const reader = createRangeReader('u', FILE_SIZE, server.fetchFn);

    await reader.read(0, 65_536);
    await reader.read(65_536, 131_072); // sequential: starts read-ahead
    await settle();
    const requestsAfterReadAhead = server.ranges.length;
    const aheadEnd = Math.max(...server.ranges.map(([, end]) => end));
    expect(aheadEnd).toBeGreaterThanOrEqual(READ_AHEAD_BLOCK_BYTES * READ_AHEAD_BLOCKS);

    // Playback keeps reading 64 KB chunks: all of them come from the read-ahead.
    for (let pos = 131_072; pos + 65_536 <= READ_AHEAD_BLOCK_BYTES * 2; pos += 65_536) {
      expectBytes(await reader.read(pos, pos + 65_536), pos);
    }
    expect(server.ranges.slice(requestsAfterReadAhead).every(([start]) => start >= aheadEnd - READ_AHEAD_BLOCK_BYTES)).toBe(
      true
    );
  });

  it('serves a read that spans two cached blocks', async () => {
    const server = fakeServer();
    const reader = createRangeReader('u', FILE_SIZE, server.fetchFn);
    await reader.read(0, 10);
    await reader.read(10, 20);
    await settle();

    const across = READ_AHEAD_BLOCK_BYTES - 100;
    expectBytes(await reader.read(across, across + 200), across);
  });

  it('never asks past the end of the file', async () => {
    const server = fakeServer();
    const reader = createRangeReader('u', FILE_SIZE, server.fetchFn);
    const nearEnd = FILE_SIZE - 1000;
    await reader.read(nearEnd - 1000, nearEnd);
    expectBytes(await reader.read(nearEnd, FILE_SIZE), nearEnd);
    await settle();

    expect(Math.max(...server.ranges.map(([, end]) => end))).toBe(FILE_SIZE);
  });

  it('does not keep a failed block, so the next read tries again', async () => {
    const server = fakeServer();
    const reader = createRangeReader('u', FILE_SIZE, server.fetchFn);
    await reader.read(0, 10);
    server.failTimes(3); // every retry of the block fails
    await expect(reader.read(10, 20)).rejects.toThrow();
    expectBytes(await reader.read(10, 20), 10);
  });
});

describe('createRangeReader stop', () => {
  it('stops reading ahead and refuses new reads once stopped, so an old video stops downloading', async () => {
    const server = fakeServer();
    const reader = createRangeReader('u', FILE_SIZE, server.fetchFn);
    await reader.read(0, 10);
    await reader.read(10, 20); // starts read-ahead
    reader.stop();
    await settle();
    const requestsAtStop = server.ranges.length;

    await expect(reader.read(20, 30)).rejects.toThrow(/stopped/);
    await settle();

    expect(requestsAtStop).toBeLessThanOrEqual(3); // block 0 plus at most the block in flight
    expect(server.ranges.length).toBe(requestsAtStop);
  });
});
