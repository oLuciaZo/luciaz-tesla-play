import { describe, expect, it } from 'vitest';
import {
  AUDIO_LOOKAHEAD_SECONDS,
  contextTimeFor,
  decideFrame,
  hasEnded,
  hasSkippedTooLong,
  isAudioTooFarAhead,
  isStruggling,
  isVideoTooFarBehind,
  MAX_SKIP_STREAK_SECONDS,
  recordResync,
  STRUGGLE_RESYNC_COUNT,
  STRUGGLE_WINDOW_SECONDS,
  mediaTimeAt,
  RESYNC_LAG_SECONDS,
} from '@/lib/canvas-player/clock';

describe('canvas player clock', () => {
  const anchor = { contextTime: 10, mediaTime: 30 };

  it('maps AudioContext time to media time and back', () => {
    expect(mediaTimeAt(anchor, 12.5)).toBe(32.5);
    expect(mediaTimeAt(anchor, 9)).toBe(30); // never runs backwards before the anchor
    expect(contextTimeFor(anchor, 31)).toBe(11);
  });

  it('waits for future frames, draws due frames and skips frames already replaced', () => {
    expect(decideFrame(5.04, 5)).toBe('wait');
    expect(decideFrame(4.98, 5)).toBe('draw');
    expect(decideFrame(4, 5, 4.04)).toBe('skip');
    expect(decideFrame(4, 5, 5.2)).toBe('draw'); // late but still the newest frame
    expect(decideFrame(4, 5, null)).toBe('draw');
  });

  it('stops skipping once frames have been dropped for too long, so the picture never freezes', () => {
    expect(hasSkippedTooLong(10, 10 + MAX_SKIP_STREAK_SECONDS - 0.01)).toBe(false);
    expect(hasSkippedTooLong(10, 10 + MAX_SKIP_STREAK_SECONDS)).toBe(true);
  });

  it('asks for a resync when the drawn frame lags the playhead too far', () => {
    expect(isVideoTooFarBehind(10, 10 + RESYNC_LAG_SECONDS + 0.01)).toBe(true);
    expect(isVideoTooFarBehind(10, 10 + RESYNC_LAG_SECONDS - 0.01)).toBe(false);
  });

  it('reports a struggling decoder only after repeated resyncs inside the window', () => {
    let history: number[] = [];
    for (let i = 1; i < STRUGGLE_RESYNC_COUNT; i++) history = recordResync(history, i);
    expect(isStruggling(history)).toBe(false);
    history = recordResync(history, STRUGGLE_RESYNC_COUNT);
    expect(isStruggling(history)).toBe(true);
  });

  it('forgets resyncs older than the window, so a one-off stall does not lower quality', () => {
    const old = recordResync([], 0);
    const history = recordResync(old, STRUGGLE_WINDOW_SECONDS + 1);
    expect(history).toEqual([STRUGGLE_WINDOW_SECONDS + 1]);
    expect(isStruggling(history)).toBe(false);
    expect(old).toEqual([0]); // input left untouched
  });

  it('throttles audio decoding to the lookahead window', () => {
    expect(isAudioTooFarAhead(5 + AUDIO_LOOKAHEAD_SECONDS + 0.1, 5)).toBe(true);
    expect(isAudioTooFarAhead(5.5, 5)).toBe(false);
  });

  it('ends only when the duration is known and reached', () => {
    expect(hasEnded(60, 60)).toBe(true);
    expect(hasEnded(59.9, 60)).toBe(false);
    expect(hasEnded(1000, null)).toBe(false);
  });
});

describe('seek helpers', () => {
  it('clamps seek targets into the video, short of the very end', async () => {
    const { clampSeekTime } = await import('@/lib/canvas-player/clock');
    expect(clampSeekTime(-5, 100)).toBe(0);
    expect(clampSeekTime(Number.NaN, 100)).toBe(0);
    expect(clampSeekTime(42, 100)).toBe(42);
    expect(clampSeekTime(500, 100)).toBe(99.5);
    expect(clampSeekTime(500, null)).toBe(500);
  });

  it('formats playback time as m:ss or h:mm:ss', async () => {
    const { formatPlaybackTime } = await import('@/lib/canvas-player/clock');
    expect(formatPlaybackTime(0)).toBe('0:00');
    expect(formatPlaybackTime(65.9)).toBe('1:05');
    expect(formatPlaybackTime(2283)).toBe('38:03');
    expect(formatPlaybackTime(3725)).toBe('1:02:05');
    expect(formatPlaybackTime(-3)).toBe('0:00');
  });
});

describe('splitRange', () => {
  it('keeps small ranges whole and splits large ones at the cap', async () => {
    const { splitRange } = await import('@/lib/canvas-player/range-source');
    expect(splitRange(0, 100, 1000)).toEqual([[0, 100]]);
    expect(splitRange(0, 2500, 1000)).toEqual([[0, 1000], [1000, 2000], [2000, 2500]]);
    expect(splitRange(5, 5, 1000)).toEqual([]);
  });
});
