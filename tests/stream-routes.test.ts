import { NextRequest } from 'next/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const resolveStream = vi.fn();
const forgetStream = vi.fn();

vi.mock('@/lib/youtube-stream/resolver', async () => {
  class StreamResolveError extends Error {
    constructor(message: string, public readonly statusCode: number) {
      super(message);
    }
  }
  return { resolveStream, forgetStream, StreamResolveError };
});

const { GET: getProxy } = await import('@/app/api/stream/[videoId]/[kind]/route');
const { GET: getMeta } = await import('@/app/api/stream/[videoId]/route');
const { StreamResolveError } = await import('@/lib/youtube-stream/resolver');

const stream = (suffix = '') => ({
  videoId: 'dQw4w9WgXcQ',
  durationSeconds: 212,
  client: 'ANDROID_VR',
  video: { url: `https://rr1.googlevideo.com/video${suffix}`, codec: 'avc1.4d401f', mimeType: 'video/mp4', contentLength: 1000, width: 1280, height: 720, requestHeaders: { 'user-agent': 'test-ua' } },
  audio: { url: `https://rr1.googlevideo.com/audio${suffix}`, codec: 'mp4a.40.2', mimeType: 'audio/mp4', contentLength: 500, width: null, height: null, requestHeaders: { 'user-agent': 'test-ua' } },
  expiresAt: Date.now() + 60_000,
});

const ctx = (kind: string) => ({ params: Promise.resolve({ videoId: 'dQw4w9WgXcQ', kind }) });
const req = (kind: string, range?: string) =>
  new NextRequest(`http://localhost:3000/api/stream/dQw4w9WgXcQ/${kind}`, {
    headers: range ? { range } : {},
  });

describe('stream routes', () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    resolveStream.mockReset();
    forgetStream.mockReset();
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
  });
  afterEach(() => vi.unstubAllGlobals());

  it('meta route returns codecs and duration but never the googlevideo URL', async () => {
    resolveStream.mockResolvedValue(stream());
    const res = await getMeta(new NextRequest('http://localhost:3000/api/stream/dQw4w9WgXcQ?h=480'), {
      params: Promise.resolve({ videoId: 'dQw4w9WgXcQ' }),
    });
    const body = await res.json();
    expect(res.status).toBe(200);
    expect(resolveStream).toHaveBeenCalledWith('dQw4w9WgXcQ', 480);
    expect(body).toMatchObject({ ok: true, durationSeconds: 212, video: { codec: 'avc1.4d401f', height: 720 } });
    expect(JSON.stringify(body)).not.toContain('googlevideo');
  });

  it('meta route maps resolve errors to their status code', async () => {
    resolveStream.mockRejectedValue(new StreamResolveError('Invalid YouTube video ID', 400));
    const res = await getMeta(new NextRequest('http://localhost:3000/api/stream/bad'), {
      params: Promise.resolve({ videoId: 'bad' }),
    });
    expect(res.status).toBe(400);
  });

  it('proxies a clamped byte range and passes through upstream headers', async () => {
    resolveStream.mockResolvedValue(stream());
    fetchMock.mockResolvedValue(
      new Response('abc', { status: 206, headers: { 'content-type': 'video/mp4', 'content-range': 'bytes 990-999/1000' } })
    );

    const res = await getProxy(req('video', 'bytes=990-5000'), ctx('video'));

    expect(res.status).toBe(206);
    expect(res.headers.get('content-range')).toBe('bytes 990-999/1000');
    expect(fetchMock.mock.calls[0]?.[0]).toBe('https://rr1.googlevideo.com/video');
    expect(fetchMock.mock.calls[0]?.[1].headers).toEqual({ 'user-agent': 'test-ua', range: 'bytes=990-999' });
    expect(await res.text()).toBe('abc');
  });

  it('rejects unknown kinds, malformed ranges and ranges past the end', async () => {
    expect((await getProxy(req('subtitles'), ctx('subtitles'))).status).toBe(404);
    expect((await getProxy(req('video', 'bytes=-5'), ctx('video'))).status).toBe(416);

    resolveStream.mockResolvedValue(stream());
    const past = await getProxy(req('audio', 'bytes=500-'), ctx('audio'));
    expect(past.status).toBe(416);
    expect(past.headers.get('content-range')).toBe('bytes */500');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('re-resolves once when googlevideo answers 403 for an expired URL', async () => {
    resolveStream.mockResolvedValueOnce(stream()).mockResolvedValueOnce(stream('?fresh'));
    fetchMock
      .mockResolvedValueOnce(new Response('expired', { status: 403 }))
      .mockResolvedValueOnce(new Response('ok', { status: 206 }));

    const res = await getProxy(req('video', 'bytes=0-9'), ctx('video'));

    expect(res.status).toBe(206);
    expect(forgetStream).toHaveBeenCalledWith('dQw4w9WgXcQ', 720);
    expect(fetchMock.mock.calls[1]?.[0]).toBe('https://rr1.googlevideo.com/video?fresh');
    expect(res.headers.get('content-range')).toBe('bytes 0-9/1000');
  });

  it('retries once when googlevideo does not send headers in time', async () => {
    resolveStream.mockResolvedValue(stream());
    fetchMock
      .mockRejectedValueOnce(new DOMException('The operation was aborted due to timeout', 'TimeoutError'))
      .mockResolvedValueOnce(new Response('ok', { status: 206 }));

    const res = await getProxy(req('video', 'bytes=0-9'), ctx('video'));

    expect(res.status).toBe(206);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(await res.text()).toBe('ok');
  });

  it('answers 504 when googlevideo stays silent after the retry', async () => {
    resolveStream.mockResolvedValue(stream());
    fetchMock.mockRejectedValue(new DOMException('The operation was aborted due to timeout', 'TimeoutError'));
    vi.spyOn(console, 'error').mockImplementation(() => undefined);

    const res = await getProxy(req('video', 'bytes=0-9'), ctx('video'));

    expect(res.status).toBe(504);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('answers 502 when upstream keeps failing', async () => {
    resolveStream.mockResolvedValue(stream());
    fetchMock.mockResolvedValue(new Response('nope', { status: 500 }));
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    expect((await getProxy(req('video', 'bytes=0-9'), ctx('video'))).status).toBe(502);
  });
});
