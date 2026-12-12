/**
 * Pure helpers that pick which YouTube adaptive formats the canvas player streams.
 *
 * The canvas player decodes with WebCodecs, so we only pick codecs every
 * Chromium build decodes in hardware: H.264 (avc1) video in MP4 and AAC (mp4a) audio in MP4.
 */

export const DEFAULT_MAX_HEIGHT = 720;
export const MAX_ALLOWED_HEIGHT = 1080;

/** The subset of a youtubei.js `Format` this module reads. */
export interface StreamFormatLike {
  itag: number;
  mime_type: string;
  bitrate: number;
  width?: number;
  height?: number;
  has_video: boolean;
  has_audio: boolean;
  is_drc?: boolean;
  is_original?: boolean;
  audio_track?: unknown;
}

export interface SelectedFormats<F extends StreamFormatLike> {
  video: F;
  audio: F;
}

const isH264Mp4 = (format: StreamFormatLike): boolean =>
  format.has_video &&
  !format.has_audio &&
  format.mime_type.startsWith('video/mp4') &&
  format.mime_type.includes('avc1');

const isAacMp4 = (format: StreamFormatLike): boolean =>
  format.has_audio &&
  !format.has_video &&
  format.mime_type.startsWith('audio/mp4') &&
  format.mime_type.includes('mp4a');

/** A dubbed track is skipped unless it is the only one; DRC (loudness-compressed) audio is avoided. */
const isPreferredAudio = (format: StreamFormatLike): boolean =>
  !format.is_drc && (!format.audio_track || format.is_original === true);

export function clampMaxHeight(requested: number | null | undefined): number {
  if (!requested || !Number.isFinite(requested) || requested <= 0) return DEFAULT_MAX_HEIGHT;
  return Math.min(Math.floor(requested), MAX_ALLOWED_HEIGHT);
}

/**
 * Picks the tallest H.264 video at or under `maxHeight` (falling back to the shortest one
 * above it) and the highest-bitrate AAC audio. Returns null when either is missing.
 */
export function selectStreamFormats<F extends StreamFormatLike>(
  formats: readonly F[],
  maxHeight: number = DEFAULT_MAX_HEIGHT
): SelectedFormats<F> | null {
  const videos = formats.filter(isH264Mp4);
  const audios = formats.filter(isAacMp4);
  if (videos.length === 0 || audios.length === 0) return null;

  const byHeightThenBitrate = (a: F, b: F) =>
    (a.height ?? 0) - (b.height ?? 0) || a.bitrate - b.bitrate;

  const fitting = videos.filter((f) => (f.height ?? 0) <= maxHeight).sort(byHeightThenBitrate);
  const video = fitting.at(-1) ?? [...videos].sort(byHeightThenBitrate)[0];

  const preferredAudios = audios.filter(isPreferredAudio);
  const audioPool = preferredAudios.length > 0 ? preferredAudios : audios;
  const audio = [...audioPool].sort((a, b) => b.bitrate - a.bitrate)[0];

  if (!video || !audio) return null;
  return { video, audio };
}

/** Extracts the `codecs="..."` value from a MIME type, e.g. `avc1.4d401f`. */
export function codecFromMimeType(mimeType: string): string | null {
  const match = /codecs="([^"]+)"/.exec(mimeType);
  return match?.[1] ?? null;
}
