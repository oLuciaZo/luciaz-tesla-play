export interface AuthUser {
  id: string;
  name: string;
  email: string | null;
  picture: string | null;
}

export interface AuthSession {
  sessionId: string;
  user: AuthUser;
  accessToken: string;
  refreshToken: string | null;
  tokenExpiresAt: string; // ISO 8601
  sessionExpiresAt: string; // ISO 8601 (TTL index target)
  updatedAt: string;
}

export interface PendingDeviceFlow {
  flowId: string;
  deviceCode: string;
  userCode: string;
  verificationUrl: string;
  intervalSeconds: number;
  expiresAt: string; // ISO 8601 (TTL index target)
}

export interface YouTubeVideoItem {
  videoId: string;
  title: string;
  channelTitle: string;
  thumbnailUrl: string;
  publishedAt?: string | null;
}

export interface YouTubeChannelSummary {
  channelId: string;
  title: string;
  thumbnailUrl: string;
  uploadsPlaylistId?: string | null;
}

export interface YouTubePlaylistSummary {
  playlistId: string;
  title: string;
  itemCount: number;
  thumbnailUrl: string;
}
