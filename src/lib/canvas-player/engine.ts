import {
  ALL_FORMATS,
  AudioBufferSink,
  CanvasSink,
  EncodedPacketSink,
  Input,
  UrlSource,
  type Source,
  type WrappedAudioBuffer,
  type WrappedCanvas,
} from 'mediabunny';
import {
  clampSeekTime,
  contextTimeFor,
  decideFrame,
  hasEnded,
  hasSkippedTooLong,
  isAudioTooFarAhead,
  isStruggling,
  isVideoTooFarBehind,
  mediaTimeAt,
  recordResync,
  type ClockAnchor,
} from './clock';
import { createRangeSource } from './range-source';

/**
 * Plays a YouTube video by decoding it with WebCodecs (through mediabunny) and drawing each
 * frame onto a <canvas>, with audio played through the Web Audio API.
 *
 * No <video> element is involved, so a browser that freezes <video> playback (as Tesla's
 * does outside Park) keeps drawing frames. Bytes come from the same-origin proxy at
 * /api/stream/[videoId]/[kind].
 */

export type EngineState = 'idle' | 'loading' | 'playing' | 'paused' | 'needs-gesture' | 'ended' | 'error';

export interface EngineCallbacks {
  onState: (state: EngineState, error?: Error) => void;
  /**
   * Called once per load when the decoder keeps falling behind the audio, so the caller can
   * reload a lighter stream.
   */
  onStruggling?: () => void;
}

const AUDIO_POLL_MS = 100;

interface LoadedMedia {
  videoInput: Input;
  audioInput: Input;
  /**
   * CanvasSink rather than VideoSampleSink: it copies each frame to a pooled canvas and
   * closes the decoder's VideoFrame itself, so frames abandoned by a seek cannot pile up
   * and stall the hardware decoder.
   */
  videoSink: CanvasSink;
  /** Finds keyframes, so a decoder that fell behind can jump ahead to one. */
  videoPackets: EncodedPacketSink;
  audioSink: AudioBufferSink;
  durationSeconds: number | null;
  /** Reads every fragment header so later seeks need no index walk. */
  indexTracks: () => Promise<void>;
}

/** Delay before indexing in the background, so it does not compete with startup. */
const BACKGROUND_INDEX_DELAY_MS = 3_000;

export function isCanvasPlaybackSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    window.isSecureContext &&
    typeof window.VideoDecoder === 'function' &&
    typeof window.AudioDecoder === 'function' &&
    typeof window.AudioContext === 'function'
  );
}

export class CanvasPlaybackEngine {
  private readonly ctx2d: CanvasRenderingContext2D;
  private audioContext: AudioContext | null = null;
  private gainNode: GainNode | null = null;
  private media: LoadedMedia | null = null;
  private state: EngineState = 'idle';

  private anchor: ClockAnchor = { contextTime: 0, mediaTime: 0 };
  private pausedAt = 0;
  /** Bumped on every play/pause/load so stale async loops stop themselves. */
  private generation = 0;
  private rafId: number | null = null;
  private scheduledNodes = new Set<AudioBufferSourceNode>();
  private videoIterator: AsyncGenerator<WrappedCanvas, void, unknown> | null = null;
  private nextFrame: WrappedCanvas | null = null;
  /** Wall-clock times (seconds) of recent resyncs, for spotting a decoder that cannot keep up. */
  private resyncHistory: number[] = [];
  private hasReportedStruggle = false;
  /** Generation whose keyframe resync is in flight; no frames are fetched meanwhile. */
  private resyncingGeneration: number | null = null;
  /** Generation whose frame fetch is in flight; a stale fetch must not block a new loop. */
  private fetchingGeneration: number | null = null;

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly callbacks: EngineCallbacks
  ) {
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) throw new Error('Canvas 2D context is unavailable');
    this.ctx2d = ctx;
  }

  get currentTime(): number {
    if (this.state !== 'playing' || !this.audioContext) return this.pausedAt;
    return mediaTimeAt(this.anchor, this.audioContext.currentTime);
  }

  get durationSeconds(): number | null {
    return this.media?.durationSeconds ?? null;
  }

  /**
   * Jumps to `targetSeconds`. While playing, the audio and video loops restart from the new
   * position; while paused, the frame at that position is drawn so the picture updates.
   */
  async seek(targetSeconds: number): Promise<void> {
    const media = this.media;
    if (!media) return;
    const target = clampSeekTime(targetSeconds, media.durationSeconds);
    // A seek during the wait for a first frame keeps the intent to play.
    const wasPlaying = this.state === 'playing' || this.state === 'loading';

    this.stopLoops();
    this.pausedAt = target;

    if (wasPlaying) {
      this.state = 'paused';
      await this.play();
      return;
    }
    if (this.state === 'ended') this.setState('paused');

    const generation = this.generation;
    try {
      const frame = await media.videoSink.getCanvas(target);
      if (frame && generation === this.generation) this.draw(frame);
    } catch (error) {
      if (generation === this.generation) {
        this.setState('error', error instanceof Error ? error : new Error(String(error)));
      }
    }
  }

  /** Loads a video and shows the frame at `startAt` seconds, then plays it if `autoplay`. */
  async load(videoId: string, maxHeight: number, autoplay: boolean, startAt = 0): Promise<void> {
    this.stopLoops();
    this.disposeMedia();
    const generation = this.generation;
    this.pausedAt = startAt;
    this.resyncHistory = [];
    this.hasReportedStruggle = false;
    this.setState('loading');

    try {
      const media = await openMedia(videoId, maxHeight);
      if (generation !== this.generation) {
        media.videoInput.dispose();
        media.audioInput.dispose();
        return;
      }
      this.media = media;
      this.scheduleBackgroundIndex(media);
      await this.drawFirstFrame(generation, startAt);
      if (autoplay) await this.play();
      else this.setState('paused');
    } catch (error) {
      if (generation !== this.generation) return;
      this.setState('error', error instanceof Error ? error : new Error(String(error)));
    }
  }

  async play(): Promise<void> {
    if (!this.media || this.state === 'playing') return;
    if (this.state === 'ended') this.pausedAt = 0;

    const audioContext = this.ensureAudioContext();
    if (audioContext.state === 'suspended') {
      await audioContext.resume().catch(() => undefined);
    }
    if (audioContext.state !== 'running') {
      // Browsers only start audio after a user gesture; the UI shows a "tap to play" button.
      this.setState('needs-gesture');
      return;
    }

    this.stopLoops();
    const generation = this.generation;
    const startAt = this.pausedAt;
    this.setState('loading');

    // Start the clock only once the first frame at the new position is decoded; otherwise a
    // seek far into the file leaves the picture frozen while the clock runs ahead of it.
    const iterator = this.media.videoSink.canvases(startAt);
    this.videoIterator = iterator;
    try {
      const first = await iterator.next();
      if (generation !== this.generation) return;
      if (!first.done) this.draw(first.value);
    } catch (error) {
      if (generation === this.generation) {
        this.setState('error', error instanceof Error ? error : new Error(String(error)));
      }
      return;
    }

    this.anchor = { contextTime: audioContext.currentTime, mediaTime: startAt };
    this.setState('playing');
    void this.runAudioLoop(generation, startAt);
    this.startVideoLoop(generation);
  }

  pause(): void {
    if (this.state === 'loading' && this.media) {
      // A play/seek is waiting for its first frame: cancel it and stay at that position.
      this.stopLoops();
      this.setState('paused');
      return;
    }
    if (this.state !== 'playing') return;
    this.pausedAt = this.currentTime;
    this.stopLoops();
    this.setState('paused');
  }

  setMuted(muted: boolean): void {
    if (this.gainNode) this.gainNode.gain.value = muted ? 0 : 1;
  }

  destroy(): void {
    this.stopLoops();
    this.disposeMedia();
    void this.audioContext?.close().catch(() => undefined);
    this.audioContext = null;
    this.state = 'idle';
  }

  private scheduleBackgroundIndex(media: LoadedMedia): void {
    setTimeout(() => {
      if (this.media !== media) return;
      media.indexTracks().catch((error: unknown) => {
        // Seeking still works without the index; it is just slower the first time.
        if (this.media === media) console.warn('Background stream indexing failed:', error);
      });
    }, BACKGROUND_INDEX_DELAY_MS);
  }

  private ensureAudioContext(): AudioContext {
    if (!this.audioContext) {
      this.audioContext = new AudioContext({ latencyHint: 'playback' });
      this.gainNode = this.audioContext.createGain();
      this.gainNode.connect(this.audioContext.destination);
    }
    return this.audioContext;
  }

  private setState(state: EngineState, error?: Error): void {
    this.state = state;
    this.callbacks.onState(state, error);
  }

  private async drawFirstFrame(generation: number, startAt: number): Promise<void> {
    const first = await this.media?.videoSink.getCanvas(startAt);
    if (first && generation === this.generation) this.draw(first);
  }

  private draw(frame: WrappedCanvas): void {
    const source = frame.canvas;
    if (this.canvas.width !== source.width || this.canvas.height !== source.height) {
      this.canvas.width = source.width;
      this.canvas.height = source.height;
    }
    this.ctx2d.drawImage(source, 0, 0);
  }

  private async runAudioLoop(generation: number, startAt: number): Promise<void> {
    const media = this.media;
    const audioContext = this.audioContext;
    const gainNode = this.gainNode;
    if (!media || !audioContext || !gainNode) return;

    const iterator = media.audioSink.buffers(startAt);
    try {
      for await (const wrapped of iterator) {
        if (generation !== this.generation) break;
        this.scheduleAudio(wrapped, audioContext, gainNode);
        while (generation === this.generation && isAudioTooFarAhead(wrapped.timestamp, this.currentTime)) {
          await sleep(AUDIO_POLL_MS);
        }
      }
    } catch (error) {
      if (generation === this.generation) {
        this.setState('error', error instanceof Error ? error : new Error(String(error)));
      }
    } finally {
      await iterator.return();
    }
  }

  private scheduleAudio(wrapped: WrappedAudioBuffer, audioContext: AudioContext, gainNode: GainNode): void {
    const node = audioContext.createBufferSource();
    node.buffer = wrapped.buffer;
    node.connect(gainNode);

    const startAt = contextTimeFor(this.anchor, wrapped.timestamp);
    if (startAt >= audioContext.currentTime) {
      node.start(startAt);
    } else {
      // Part of this buffer is already in the past: start mid-buffer to stay in sync.
      node.start(audioContext.currentTime, audioContext.currentTime - startAt);
    }
    this.scheduledNodes.add(node);
    node.onended = () => this.scheduledNodes.delete(node);
  }

  private startVideoLoop(generation: number): void {
    const media = this.media;
    if (!media) return;
    this.nextFrame = null;
    void this.fetchNextFrame(generation);

    const tick = () => {
      if (generation !== this.generation) return;
      this.renderDueFrame(generation);
      if (hasEnded(this.currentTime, media.durationSeconds)) {
        this.pausedAt = media.durationSeconds ?? this.currentTime;
        this.stopLoops();
        this.setState('ended');
        return;
      }
      this.rafId = requestAnimationFrame(tick);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  private renderDueFrame(generation: number): void {
    const frame = this.nextFrame;
    if (!frame) return;
    const playhead = this.currentTime;
    if (decideFrame(frame.timestamp, playhead) === 'wait') return;
    this.draw(frame);
    this.nextFrame = null;
    if (isVideoTooFarBehind(frame.timestamp, playhead)) {
      this.noteResync();
      void this.resyncToNextKeyframe(generation, playhead);
      return;
    }
    void this.fetchNextFrame(generation);
  }

  private noteResync(): void {
    this.resyncHistory = recordResync(this.resyncHistory, performance.now() / 1000);
    if (this.hasReportedStruggle || !isStruggling(this.resyncHistory)) return;
    this.hasReportedStruggle = true;
    this.callbacks.onStruggling?.();
  }

  /**
   * The decoder has fallen behind the audio clock. Restarting at the playhead would decode
   * again from the keyframe before it and still be late, so decoding restarts at the first
   * keyframe after the playhead; its frames then wait for the clock to reach them. Runs only
   * between fetches, so no fetch holds the old iterator.
   */
  private async resyncToNextKeyframe(generation: number, playhead: number): Promise<void> {
    const media = this.media;
    if (!media || this.resyncingGeneration === generation) return;
    this.resyncingGeneration = generation;
    void this.videoIterator?.return();
    this.videoIterator = null;
    try {
      const current = await media.videoPackets.getPacket(playhead, { metadataOnly: true });
      const next = current ? await media.videoPackets.getNextKeyPacket(current, { metadataOnly: true }) : null;
      if (generation !== this.generation) return;
      // Past the last keyframe there is nothing to jump to: keep decoding from the playhead.
      this.videoIterator = media.videoSink.canvases(next?.timestamp ?? this.currentTime);
    } catch (error) {
      if (generation === this.generation) {
        this.setState('error', error instanceof Error ? error : new Error(String(error)));
      }
      return;
    } finally {
      if (this.resyncingGeneration === generation) this.resyncingGeneration = null;
    }
    void this.fetchNextFrame(generation);
  }

  /**
   * Pulls frames until one is not already overdue, so slow decoding drops frames, not sync.
   * Skipping stops after a short streak so a decoder slower than real time still shows a
   * moving picture instead of freezing.
   */
  private async fetchNextFrame(generation: number): Promise<void> {
    const iterator = this.videoIterator;
    if (!iterator || this.fetchingGeneration === generation) return;
    this.fetchingGeneration = generation;
    const streakStart = this.currentTime;
    try {
      while (generation === this.generation) {
        const result = await iterator.next();
        if (result.done || generation !== this.generation) return;
        const frame = result.value;
        const frameEnd = frame.timestamp + frame.duration;
        const playhead = this.currentTime;
        if (decideFrame(frame.timestamp, playhead, frameEnd) !== 'skip' || hasSkippedTooLong(streakStart, playhead)) {
          this.nextFrame = frame;
          return;
        }
      }
    } catch (error) {
      if (generation === this.generation) {
        this.setState('error', error instanceof Error ? error : new Error(String(error)));
      }
    } finally {
      if (this.fetchingGeneration === generation) this.fetchingGeneration = null;
    }
  }

  private stopLoops(): void {
    this.generation += 1;
    if (this.rafId !== null) cancelAnimationFrame(this.rafId);
    this.rafId = null;
    for (const node of this.scheduledNodes) {
      try {
        node.stop();
      } catch {
        // Node never started; nothing to stop.
      }
    }
    this.scheduledNodes.clear();
    void this.videoIterator?.return();
    this.videoIterator = null;
    this.nextFrame = null;
  }

  private disposeMedia(): void {
    this.media?.videoInput.dispose();
    this.media?.audioInput.dispose();
    this.media = null;
  }
}

interface StreamMetaResponse {
  ok: boolean;
  error?: string;
  durationSeconds?: number | null;
  video?: { contentLength?: number | null };
  audio?: { contentLength?: number | null };
}

/** Exact-range source when the size is known; mediabunny's UrlSource otherwise. */
function sourceFor(url: string, contentLength: number | null | undefined): Source {
  return contentLength && contentLength > 0 ? createRangeSource(url, contentLength) : new UrlSource(url);
}

async function openMedia(videoId: string, maxHeight: number): Promise<LoadedMedia> {
  const query = `?h=${maxHeight}`;
  const metaRes = await fetch(`/api/stream/${encodeURIComponent(videoId)}${query}`, { cache: 'no-store' });
  const meta = (await metaRes.json().catch(() => ({ ok: false }))) as StreamMetaResponse;
  if (!metaRes.ok || !meta.ok) {
    throw new Error(meta.error || `Stream lookup failed (${metaRes.status})`);
  }

  const base = `/api/stream/${encodeURIComponent(videoId)}`;
  const videoInput = new Input({
    formats: ALL_FORMATS,
    source: sourceFor(`${base}/video${query}`, meta.video?.contentLength),
  });
  const audioInput = new Input({
    formats: ALL_FORMATS,
    source: sourceFor(`${base}/audio${query}`, meta.audio?.contentLength),
  });

  try {
    const [videoTrack, audioTrack] = await Promise.all([
      videoInput.getPrimaryVideoTrack(),
      audioInput.getPrimaryAudioTrack(),
    ]);
    if (!videoTrack || !audioTrack) throw new Error('Stream is missing a video or audio track');

    const [canDecodeVideo, canDecodeAudio] = await Promise.all([
      videoTrack.canDecode(),
      audioTrack.canDecode(),
    ]);
    if (!canDecodeVideo || !canDecodeAudio) {
      throw new Error('This browser cannot decode the stream with WebCodecs');
    }

    return {
      videoInput,
      audioInput,
      videoSink: new CanvasSink(videoTrack, { poolSize: 3 }),
      videoPackets: new EncodedPacketSink(videoTrack),
      audioSink: new AudioBufferSink(audioTrack),
      durationSeconds: meta.durationSeconds ?? null,
      indexTracks: async () => {
        await Promise.all([videoTrack.computeDuration(), audioTrack.computeDuration()]);
      },
    };
  } catch (error) {
    videoInput.dispose();
    audioInput.dispose();
    throw error;
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
