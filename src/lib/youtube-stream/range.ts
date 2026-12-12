/**
 * Validates the HTTP Range header the canvas player sends to the stream proxy.
 *
 * Only a single `bytes=start-end` or `bytes=start-` range is accepted, and the span is
 * capped: googlevideo refuses or throttles very large single ranges, and an unbounded
 * open range would make the proxy hold a long-lived upstream body.
 */

export const MAX_RANGE_BYTES = 8 * 1024 * 1024;

export interface ByteRange {
  start: number;
  end: number; // inclusive
}

const RANGE_REGEX = /^bytes=(\d+)-(\d*)$/;

/**
 * Returns the clamped byte range for a request, or null when the header is malformed.
 * A missing header means "from the start", which is clamped like any open range.
 */
export function parseRangeHeader(
  header: string | null,
  maxBytes: number = MAX_RANGE_BYTES
): ByteRange | null {
  if (header === null || header.trim() === '') {
    return { start: 0, end: maxBytes - 1 };
  }

  const match = RANGE_REGEX.exec(header.trim());
  if (!match) return null;

  const start = Number(match[1]);
  const requestedEnd = match[2] === '' ? Number.POSITIVE_INFINITY : Number(match[2]);
  if (!Number.isSafeInteger(start) || requestedEnd < start) return null;

  const end = Math.min(requestedEnd, start + maxBytes - 1);
  return { start, end };
}

/** Clamps a range to a known resource length; null when it starts past the end. */
export function clampRangeToLength(range: ByteRange, length: number | null): ByteRange | null {
  if (length === null) return range;
  if (range.start >= length) return null;
  return { start: range.start, end: Math.min(range.end, length - 1) };
}
