import { describe, expect, it } from 'vitest';
import {
  clampMaxHeight,
  codecFromMimeType,
  selectStreamFormats,
  type StreamFormatLike,
} from '@/lib/youtube-stream/formats';
import { clampRangeToLength, MAX_RANGE_BYTES, parseRangeHeader } from '@/lib/youtube-stream/range';

const video = (itag: number, height: number, bitrate: number, codec = 'avc1.4d401f'): StreamFormatLike => ({
  itag,
  height,
  width: Math.round((height * 16) / 9),
  bitrate,
  mime_type: `video/mp4; codecs="${codec}"`,
  has_video: true,
  has_audio: false,
});

const audio = (itag: number, bitrate: number, extra: Partial<StreamFormatLike> = {}): StreamFormatLike => ({
  itag,
  bitrate,
  mime_type: 'audio/mp4; codecs="mp4a.40.2"',
  has_video: false,
  has_audio: true,
  ...extra,
});

describe('selectStreamFormats', () => {
  const formats = [
    video(160, 144, 100),
    video(136, 720, 1500),
    video(137, 1080, 3000),
    { ...video(247, 720, 1400), mime_type: 'video/webm; codecs="vp9"' },
    audio(139, 48),
    audio(140, 128),
    { ...audio(251, 160), mime_type: 'audio/webm; codecs="opus"' },
  ];

  it('picks the tallest H.264 video under the cap and the best AAC audio', () => {
    const selected = selectStreamFormats(formats, 720);
    expect(selected?.video.itag).toBe(136);
    expect(selected?.audio.itag).toBe(140);
  });

  it('falls back to the shortest video above the cap when none fit', () => {
    const selected = selectStreamFormats([video(137, 1080, 3000), video(136, 720, 1500), audio(140, 128)], 480);
    expect(selected?.video.itag).toBe(136);
  });

  it('prefers original-language, non-DRC audio over dubbed or DRC tracks', () => {
    const selected = selectStreamFormats(
      [
        video(136, 720, 1500),
        audio(1, 256, { audio_track: {}, is_original: false }),
        audio(2, 200, { is_drc: true }),
        audio(3, 128, { audio_track: {}, is_original: true }),
      ],
      720
    );
    expect(selected?.audio.itag).toBe(3);
  });

  it('returns null when no H.264 video or AAC audio exists', () => {
    expect(selectStreamFormats([video(136, 720, 1500)], 720)).toBeNull();
    expect(selectStreamFormats([audio(140, 128)], 720)).toBeNull();
  });
});

describe('clampMaxHeight and codecFromMimeType', () => {
  it('defaults invalid heights to 720 and caps at 1080', () => {
    expect(clampMaxHeight(null)).toBe(720);
    expect(clampMaxHeight(Number.NaN)).toBe(720);
    expect(clampMaxHeight(-1)).toBe(720);
    expect(clampMaxHeight(4320)).toBe(1080);
    expect(clampMaxHeight(480)).toBe(480);
  });

  it('extracts the codecs value', () => {
    expect(codecFromMimeType('video/mp4; codecs="avc1.640028"')).toBe('avc1.640028');
    expect(codecFromMimeType('video/mp4')).toBeNull();
  });
});

describe('parseRangeHeader', () => {
  it('treats a missing header as a capped range from zero', () => {
    expect(parseRangeHeader(null)).toEqual({ start: 0, end: MAX_RANGE_BYTES - 1 });
  });

  it('accepts closed and open ranges and caps their size', () => {
    expect(parseRangeHeader('bytes=100-199')).toEqual({ start: 100, end: 199 });
    expect(parseRangeHeader('bytes=100-', 1000)).toEqual({ start: 100, end: 1099 });
    expect(parseRangeHeader('bytes=0-999999', 1000)).toEqual({ start: 0, end: 999 });
  });

  it('rejects malformed, multi-part, suffix and reversed ranges', () => {
    expect(parseRangeHeader('bytes=-500')).toBeNull();
    expect(parseRangeHeader('bytes=0-1,5-9')).toBeNull();
    expect(parseRangeHeader('items=0-1')).toBeNull();
    expect(parseRangeHeader('bytes=10-5')).toBeNull();
  });

  it('clamps to a known length and rejects ranges past the end', () => {
    expect(clampRangeToLength({ start: 0, end: 999 }, 500)).toEqual({ start: 0, end: 499 });
    expect(clampRangeToLength({ start: 500, end: 999 }, 500)).toBeNull();
    expect(clampRangeToLength({ start: 5, end: 9 }, null)).toEqual({ start: 5, end: 9 });
  });
});
