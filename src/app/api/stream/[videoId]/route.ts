import { NextRequest, NextResponse } from 'next/server';
import { resolveStream } from '@/lib/youtube-stream/resolver';
import { maxHeightFromUrl, streamErrorResponse } from '@/lib/youtube-stream/request';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/**
 * GET /api/stream/:videoId?h=720
 * Resolves the stream (warming the cache for the byte proxy) and returns what the canvas
 * player needs to decide whether it can play it. Never returns the googlevideo URLs.
 */
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ videoId: string }> }
): Promise<NextResponse> {
  try {
    const { videoId } = await params;
    const stream = await resolveStream(videoId, maxHeightFromUrl(request.nextUrl));
    return NextResponse.json(
      {
        ok: true,
        videoId: stream.videoId,
        durationSeconds: stream.durationSeconds,
        client: stream.client,
        video: {
          codec: stream.video.codec,
          width: stream.video.width,
          height: stream.video.height,
          contentLength: stream.video.contentLength,
        },
        audio: { codec: stream.audio.codec, contentLength: stream.audio.contentLength },
      },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (error) {
    return streamErrorResponse(error);
  }
}
