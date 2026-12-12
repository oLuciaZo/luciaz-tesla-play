import { StreamSource } from 'mediabunny';

/**
 * A mediabunny source that fetches exactly the byte ranges the demuxer asks for.
 *
 * mediabunny's UrlSource reads at least 0.5 MB per request. To seek far into a fragmented
 * MP4 it walks every fragment header from the start, so with UrlSource a long jump
 * downloads most of the file. Exact (64 KB-aligned) reads keep each step small.
 */

/** Matches the stream proxy's per-request cap (MAX_RANGE_BYTES on the server). */
const MAX_REQUEST_BYTES = 8 * 1024 * 1024;
const MAX_ATTEMPTS = 3;
const RETRY_DELAY_MS = 400;

export function splitRange(start: number, end: number, maxBytes: number = MAX_REQUEST_BYTES): Array<[number, number]> {
  const parts: Array<[number, number]> = [];
  for (let from = start; from < end; from += maxBytes) {
    parts.push([from, Math.min(end, from + maxBytes)]);
  }
  return parts;
}

async function fetchRange(url: string, start: number, endExclusive: number): Promise<Uint8Array> {
  let lastError: unknown = null;
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    if (attempt > 0) await new Promise((r) => setTimeout(r, RETRY_DELAY_MS * attempt));
    try {
      const res = await fetch(url, { headers: { Range: `bytes=${start}-${endExclusive - 1}` } });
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

export function createRangeSource(url: string, sizeBytes: number) {
  return new StreamSource({
    getSize: () => sizeBytes,
    read: async (start, end) => {
      const parts = await Promise.all(splitRange(start, end).map(([a, b]) => fetchRange(url, a, b)));
      if (parts.length === 1) return parts[0];
      const joined = new Uint8Array(end - start);
      let offset = 0;
      for (const part of parts) {
        joined.set(part, offset);
        offset += part.length;
      }
      return joined;
    },
    prefetchProfile: 'fileSystem',
  });
}
