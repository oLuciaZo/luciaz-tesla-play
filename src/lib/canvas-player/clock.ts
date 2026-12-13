/**
 * Pure timing helpers for the canvas player.
 *
 * The AudioContext is the master clock: audio is scheduled against it, and video frames
 * are drawn when the media time derived from it reaches each frame's timestamp.
 */

/** Ties a media position to the AudioContext time at which playback (re)started from it. */
export interface ClockAnchor {
  contextTime: number;
  mediaTime: number;
}

/** How far ahead of the playhead audio is decoded and scheduled, in seconds. */
export const AUDIO_LOOKAHEAD_SECONDS = 1;
/** A frame this far behind the playhead is skipped instead of drawn, in seconds. */
export const LATE_FRAME_THRESHOLD_SECONDS = 0.25;

export function mediaTimeAt(anchor: ClockAnchor, contextTime: number): number {
  return anchor.mediaTime + Math.max(0, contextTime - anchor.contextTime);
}

/** AudioContext time at which a sample with the given media timestamp should start. */
export function contextTimeFor(anchor: ClockAnchor, mediaTimestamp: number): number {
  return anchor.contextTime + (mediaTimestamp - anchor.mediaTime);
}

export type FrameDecision = 'wait' | 'draw' | 'skip';

/**
 * Decides what to do with the next decoded frame at the current playhead.
 * `nextTimestamp` is the frame after it (null at the end), used to skip only frames that
 * a newer frame has already replaced.
 */
export function decideFrame(
  frameTimestamp: number,
  playhead: number,
  nextTimestamp: number | null = null
): FrameDecision {
  if (frameTimestamp > playhead) return 'wait';
  const isLate = playhead - frameTimestamp > LATE_FRAME_THRESHOLD_SECONDS;
  if (isLate && nextTimestamp !== null && nextTimestamp <= playhead) return 'skip';
  return 'draw';
}

/**
 * How long, in media seconds, frames may be skipped in a row before one is drawn anyway.
 * A decoder slower than real time makes every frame late; without this cap the picture
 * would freeze while the audio plays on.
 */
export const MAX_SKIP_STREAK_SECONDS = 0.5;
/** A drawn frame this far behind the playhead restarts decoding at the playhead, in seconds. */
export const RESYNC_LAG_SECONDS = 2;

export function hasSkippedTooLong(streakStartPlayhead: number, playhead: number): boolean {
  return playhead - streakStartPlayhead >= MAX_SKIP_STREAK_SECONDS;
}

export function isVideoTooFarBehind(frameTimestamp: number, playhead: number): boolean {
  return playhead - frameTimestamp > RESYNC_LAG_SECONDS;
}

/** This many resyncs inside the window mean the decoder cannot keep up at this quality. */
export const STRUGGLE_RESYNC_COUNT = 2;
/** How far back resyncs count towards {@link STRUGGLE_RESYNC_COUNT}, in seconds. */
export const STRUGGLE_WINDOW_SECONDS = 30;

/** Returns a new history holding the resyncs still inside the window, plus one at `at` seconds. */
export function recordResync(history: readonly number[], at: number): number[] {
  return [...history.filter((time) => at - time <= STRUGGLE_WINDOW_SECONDS), at];
}

export function isStruggling(history: readonly number[]): boolean {
  return history.length >= STRUGGLE_RESYNC_COUNT;
}

export function isAudioTooFarAhead(bufferTimestamp: number, playhead: number): boolean {
  return bufferTimestamp - playhead > AUDIO_LOOKAHEAD_SECONDS;
}

export function hasEnded(playhead: number, durationSeconds: number | null): boolean {
  return durationSeconds !== null && durationSeconds > 0 && playhead >= durationSeconds;
}

/** Keeps a seek target inside the video, leaving a small gap before the end. */
export const SEEK_END_GAP_SECONDS = 0.5;

export function clampSeekTime(target: number, durationSeconds: number | null): number {
  if (!Number.isFinite(target) || target < 0) return 0;
  if (durationSeconds === null || durationSeconds <= 0) return target;
  return Math.min(target, Math.max(0, durationSeconds - SEEK_END_GAP_SECONDS));
}

/** Formats seconds as m:ss, or h:mm:ss for an hour or longer. */
export function formatPlaybackTime(seconds: number): string {
  const total = Number.isFinite(seconds) && seconds > 0 ? Math.floor(seconds) : 0;
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = String(total % 60).padStart(2, '0');
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`;
}
