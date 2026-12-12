import { describe, expect, it } from 'vitest';
import {
  AUDIO_LOOKAHEAD_SECONDS,
  contextTimeFor,
  decideFrame,
  hasEnded,
  isAudioTooFarAhead,
  mediaTimeAt,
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
