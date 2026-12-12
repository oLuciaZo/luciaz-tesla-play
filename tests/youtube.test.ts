import { describe, expect, it } from 'vitest';
import {
  buildTeslaFullscreenRedirectUrl,
  buildYouTubeEmbedUrl,
  extractYouTubeVideoId,
  getYouTubeThumbnailUrl,
  isValidVideoId,
} from '@/lib/youtube';

describe('youtube utilities', () => {
  it('validates standard 11-char video IDs', () => {
    expect(isValidVideoId('dQw4w9WgXcQ')).toBe(true);
    expect(isValidVideoId('abc_123-XYZ')).toBe(true);
    expect(isValidVideoId('short')).toBe(false);
    expect(isValidVideoId('too_long_video_id')).toBe(false);
    expect(isValidVideoId('bad!char123')).toBe(false);
  });

  it('extracts video ID from standard watch URLs', () => {
    expect(extractYouTubeVideoId('https://www.youtube.com/watch?v=dQw4w9WgXcQ')).toBe('dQw4w9WgXcQ');
    expect(extractYouTubeVideoId('https://m.youtube.com/watch?v=dQw4w9WgXcQ&t=42s')).toBe('dQw4w9WgXcQ');
    expect(extractYouTubeVideoId('https://music.youtube.com/watch?v=dQw4w9WgXcQ&list=RD123')).toBe('dQw4w9WgXcQ');
    expect(extractYouTubeVideoId('youtube.com/watch?app=desktop&v=dQw4w9WgXcQ')).toBe('dQw4w9WgXcQ');
  });

  it('extracts video ID from youtu.be, shorts, live, and embed URLs', () => {
    expect(extractYouTubeVideoId('https://youtu.be/dQw4w9WgXcQ?si=abcdef')).toBe('dQw4w9WgXcQ');
    expect(extractYouTubeVideoId('https://www.youtube.com/shorts/dQw4w9WgXcQ')).toBe('dQw4w9WgXcQ');
    expect(extractYouTubeVideoId('https://www.youtube.com/live/dQw4w9WgXcQ?feature=share')).toBe('dQw4w9WgXcQ');
    expect(extractYouTubeVideoId('https://www.youtube.com/embed/dQw4w9WgXcQ')).toBe('dQw4w9WgXcQ');
    expect(extractYouTubeVideoId('https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ')).toBe('dQw4w9WgXcQ');
  });

  it('accepts raw 11-char video IDs with surrounding whitespace', () => {
    expect(extractYouTubeVideoId('  dQw4w9WgXcQ  ')).toBe('dQw4w9WgXcQ');
  });

  it('rejects non-YouTube URLs and malformed inputs', () => {
    expect(extractYouTubeVideoId('')).toBeNull();
    expect(extractYouTubeVideoId('   ')).toBeNull();
    expect(extractYouTubeVideoId('https://vimeo.com/123456789')).toBeNull();
    expect(extractYouTubeVideoId('https://evil-youtube.com/watch?v=dQw4w9WgXcQ')).toBeNull();
    expect(extractYouTubeVideoId('https://www.youtube.com/watch?v=invalid')).toBeNull();
    expect(extractYouTubeVideoId('javascript:alert(1)')).toBeNull();
  });

  it('builds thumbnail and embed URLs cleanly', () => {
    expect(getYouTubeThumbnailUrl('dQw4w9WgXcQ')).toBe('https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg');
    expect(buildYouTubeEmbedUrl('dQw4w9WgXcQ')).toBe(
      'https://www.youtube.com/embed/dQw4w9WgXcQ?autoplay=1&playsinline=1&rel=0&enablejsapi=1'
    );
  });

  it('builds the Tesla fullscreen YouTube redirect URL', () => {
    expect(buildTeslaFullscreenRedirectUrl('https://hub.example.com')).toBe(
      'https://www.youtube.com/redirect?q=https%3A%2F%2Fhub.example.com%2Fhub'
    );
    expect(buildTeslaFullscreenRedirectUrl('https://hub.example.com/')).toBe(
      'https://www.youtube.com/redirect?q=https%3A%2F%2Fhub.example.com%2Fhub'
    );
  });
});
