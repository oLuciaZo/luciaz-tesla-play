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

export function isAudioTooFarAhead(bufferTimestamp: number, playhead: number): boolean {
  return bufferTimestamp - playhead > AUDIO_LOOKAHEAD_SECONDS;
}

export function hasEnded(playhead: number, durationSeconds: number | null): boolean {
  return durationSeconds !== null && durationSeconds > 0 && playhead >= durationSeconds;
}
