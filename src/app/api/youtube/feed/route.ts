import { NextRequest, NextResponse } from 'next/server';
import { handleApiError } from '@/lib/api-utils';
import { requireValidAccessToken } from '@/lib/session-request';
import {
  fetchLikedVideos,
  fetchMyPlaylists,
  fetchPlaylistVideos,
  fetchSubscribedChannels,
} from '@/lib/youtube-data';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest): Promise<NextResponse> {
  try {
    const { session, accessToken } = await requireValidAccessToken(request);
    const { searchParams } = request.nextUrl;
    const tab = searchParams.get('tab') || 'subscriptions';
    const playlistId = searchParams.get('playlistId')?.trim();

    if (playlistId) {
      const videos = await fetchPlaylistVideos(session.sessionId, accessToken, playlistId);
      return NextResponse.json({ ok: true, videos });
    }

    if (tab === 'liked') {
      const videos = await fetchLikedVideos(session.sessionId, accessToken);
      return NextResponse.json({ ok: true, videos });
    }

    if (tab === 'playlists') {
      const playlists = await fetchMyPlaylists(session.sessionId, accessToken);
      return NextResponse.json({ ok: true, playlists });
    }

    // Default: subscriptions + videos from selected (or first) subscribed channel
    const channels = await fetchSubscribedChannels(session.sessionId, accessToken);
    const uploadsPlaylistId =
      searchParams.get('uploadsPlaylistId')?.trim() || channels[0]?.uploadsPlaylistId || null;

    const videos = uploadsPlaylistId
      ? await fetchPlaylistVideos(session.sessionId, accessToken, uploadsPlaylistId)
      : [];

    return NextResponse.json({
      ok: true,
      channels,
      activeUploadsPlaylistId: uploadsPlaylistId,
      videos,
    });
  } catch (error) {
    return handleApiError(error);
  }
}
