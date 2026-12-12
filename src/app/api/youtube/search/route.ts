import { NextRequest, NextResponse } from 'next/server';
import { handleApiError } from '@/lib/api-utils';
import { requireValidAccessToken } from '@/lib/session-request';
import { searchYouTubeVideos } from '@/lib/youtube-data';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest): Promise<NextResponse> {
  try {
    const { accessToken } = await requireValidAccessToken(request);
    const query = request.nextUrl.searchParams.get('q')?.trim() ?? '';
    if (!query) {
      return NextResponse.json({ ok: true, videos: [] });
    }
    const videos = await searchYouTubeVideos(accessToken, query);
    return NextResponse.json({ ok: true, videos });
  } catch (error) {
    return handleApiError(error);
  }
}
