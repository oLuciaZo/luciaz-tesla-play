import { JSDOM } from 'jsdom';
import { BotGuardClient } from 'bgutils-js/botguard';
import { GOOG_API_KEY, USER_AGENT, buildURL } from 'bgutils-js/utils';
import { WebPoMinter } from 'bgutils-js/webpo';
import type { Innertube } from 'youtubei.js';

/**
 * Mints a session-bound proof-of-origin (PO) token with YouTube's BotGuard.
 *
 * Without one, googlevideo serves only the first few MB of a stream before answering 403.
 * The token is bound to the InnerTube session's visitor data, so the Innertube instance
 * that uses it must be created with that same `visitor_data`.
 *
 * BotGuard's interpreter runs inside a JSDOM window (passed as its global object) rather
 * than on Node's globalThis, so it cannot overwrite the server's own globals.
 */

/** Request key YouTube's web player uses for WAA integrity tokens. */
const WAA_REQUEST_KEY = 'O43z0dpjhgX20SCx4KAo';
const DEFAULT_TTL_SECONDS = 6 * 60 * 60;
/** Refresh well before the integrity token expires. */
const TTL_SAFETY_FACTOR = 0.8;
const FETCH_TIMEOUT_MS = 15_000;

export interface MintedPoToken {
  poToken: string;
  visitorData: string;
  expiresAt: number;
}

export class PoTokenError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'PoTokenError';
  }
}

/** Parses the GenerateIT response: `[integrityToken, ttlSeconds, refreshThreshold, fallback]`. */
export function parseIntegrityTokenResponse(raw: unknown): { integrityToken: string; ttlSeconds: number } {
  if (!Array.isArray(raw) || typeof raw[0] !== 'string' || raw[0] === '') {
    throw new PoTokenError('Integrity token response was not in the expected format');
  }
  const ttl = typeof raw[1] === 'number' && raw[1] > 0 ? raw[1] : DEFAULT_TTL_SECONDS;
  return { integrityToken: raw[0], ttlSeconds: ttl };
}

export function poTokenExpiry(ttlSeconds: number, now: number = Date.now()): number {
  return now + Math.floor(ttlSeconds * TTL_SAFETY_FACTOR) * 1000;
}

function createBotGuardWindow(): JSDOM {
  return new JSDOM('<!DOCTYPE html><html lang="en"><head><title></title></head><body></body></html>', {
    url: 'https://www.youtube.com/',
    referrer: 'https://www.youtube.com/',
    resources: { userAgent: USER_AGENT },
    runScripts: 'outside-only',
    pretendToBeVisual: true,
  });
}

async function fetchText(url: string): Promise<string> {
  const res = await fetch(url, { signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });
  if (!res.ok) throw new PoTokenError(`BotGuard interpreter download failed (${res.status})`);
  return res.text();
}

async function requestIntegrityToken(botguardResponse: string): Promise<unknown> {
  const res = await fetch(buildURL('GenerateIT', true), {
    method: 'POST',
    headers: {
      'content-type': 'application/json+protobuf',
      'x-goog-api-key': GOOG_API_KEY,
      'x-user-agent': 'grpc-web-javascript/0.1',
      'user-agent': USER_AGENT,
    },
    body: JSON.stringify([WAA_REQUEST_KEY, botguardResponse]),
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  });
  if (!res.ok) throw new PoTokenError(`Integrity token request failed (${res.status})`);
  return res.json();
}

/** Mints a PO token bound to `bootstrap`'s visitor data. */
export async function mintSessionPoToken(bootstrap: Innertube): Promise<MintedPoToken> {
  const visitorData = bootstrap.session.context.client.visitorData;
  if (!visitorData) throw new PoTokenError('InnerTube session has no visitor data');

  const challenge = await bootstrap.getAttestationChallenge('ENGAGEMENT_TYPE_UNBOUND');
  const bg = challenge.bg_challenge;
  const interpreterUrl = bg?.interpreter_url.private_do_not_access_or_else_trusted_resource_url_wrapped_value;
  if (!bg || !interpreterUrl) throw new PoTokenError('YouTube returned no BotGuard challenge');

  const dom = createBotGuardWindow();
  try {
    const interpreterJs = await fetchText(interpreterUrl.startsWith('//') ? `https:${interpreterUrl}` : interpreterUrl);
    dom.window.eval(interpreterJs);

    const botguard = await BotGuardClient.create({
      program: bg.program,
      globalName: bg.global_name,
      globalObject: dom.window,
    });
    const webPoSignalOutput: Parameters<typeof WebPoMinter.create>[1] = [];
    const botguardResponse = await botguard.snapshot({ webPoSignalOutput });

    const { integrityToken, ttlSeconds } = parseIntegrityTokenResponse(
      await requestIntegrityToken(botguardResponse)
    );
    const minter = await WebPoMinter.create({ integrityToken }, webPoSignalOutput);
    const poToken = await minter.mintAsWebsafeString(visitorData);

    return { poToken, visitorData, expiresAt: poTokenExpiry(ttlSeconds) };
  } finally {
    dom.window.close();
  }
}
