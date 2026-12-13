import { NextRequest, NextResponse } from 'next/server';
import {
  ACCESS_COOKIE,
  ACCESS_COOKIE_MAX_AGE_SECONDS,
  accessConfigFromEnv,
  decideAccess,
  REMOTE_COOKIE,
} from '@/lib/access';

/**
 * The origin the browser used. request.url names the server's own address in a standalone
 * build (localhost:3000), so redirects are built from the Host and forwarded-proto headers.
 */
function publicOrigin(request: NextRequest): string {
  const host = request.headers.get('x-forwarded-host') ?? request.headers.get('host') ?? request.nextUrl.host;
  const forwardedProto = request.headers.get('x-forwarded-proto')?.split(',')[0]?.trim();
  const proto = forwardedProto ?? request.nextUrl.protocol.replace(':', '');
  return `${proto}://${host}`;
}

/** Passcode gate in front of every page and API; see src/lib/access.ts. */
export async function middleware(request: NextRequest): Promise<NextResponse> {
  const decision = await decideAccess({
    config: accessConfigFromEnv(),
    url: request.nextUrl,
    accessCookie: request.cookies.get(ACCESS_COOKIE)?.value,
    remoteCookie: request.cookies.get(REMOTE_COOKIE)?.value,
  });

  if (decision.kind === 'redirect') return NextResponse.redirect(new URL(decision.to, publicOrigin(request)));
  if (decision.kind === 'unauthorized') {
    return NextResponse.json({ ok: false, error: 'Passcode required' }, { status: 401 });
  }

  const response = NextResponse.next();
  if (decision.setRemoteCookie) {
    response.cookies.set(REMOTE_COOKIE, decision.setRemoteCookie, {
      httpOnly: true,
      sameSite: 'lax',
      secure: request.nextUrl.protocol === 'https:' || request.headers.get('x-forwarded-proto') === 'https',
      path: '/',
      maxAge: ACCESS_COOKIE_MAX_AGE_SECONDS,
    });
  }
  return response;
}

export const config = {
  // Node runtime, so ACCESS_PASSCODE is read when the server runs rather than at build time.
  runtime: 'nodejs',
  // Everything except Next's static files and files with an extension (icons, images).
  matcher: ['/((?!_next/static|_next/image|.*\\.[a-zA-Z0-9]+$).*)'],
};
