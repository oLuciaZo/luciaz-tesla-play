import { NextResponse } from 'next/server';
import { clampMaxHeight } from './formats';
import { StreamResolveError } from './resolver';

/** Reads the optional `?h=` max-height query parameter (defaults to 720p, capped at 1080p). */
export function maxHeightFromUrl(url: URL): number {
  const raw = url.searchParams.get('h');
  return clampMaxHeight(raw === null ? null : Number(raw));
}

export function streamErrorResponse(error: unknown): NextResponse {
  if (error instanceof StreamResolveError) {
    return NextResponse.json({ ok: false, error: error.message }, { status: error.statusCode });
  }
  console.error('Unhandled stream error:', error);
  return NextResponse.json({ ok: false, error: 'Internal server error' }, { status: 500 });
}
