/** Limits wrong passcode attempts per client, so the passcode cannot be guessed by trying them all. */

export const MAX_FAILED_ATTEMPTS = 5;
export const FAILED_ATTEMPT_WINDOW_MS = 15 * 60 * 1000;

export interface AttemptLimiter {
  isLocked: (client: string, now?: number) => boolean;
  recordFailure: (client: string, now?: number) => void;
  clear: (client: string) => void;
}

export function createAttemptLimiter(): AttemptLimiter {
  let failures = new Map<string, readonly number[]>();
  const recent = (client: string, now: number) =>
    (failures.get(client) ?? []).filter((at) => now - at < FAILED_ATTEMPT_WINDOW_MS);

  return {
    isLocked: (client, now = Date.now()) => recent(client, now).length >= MAX_FAILED_ATTEMPTS,
    recordFailure: (client, now = Date.now()) => {
      failures = new Map(failures).set(client, [...recent(client, now), now]);
    },
    clear: (client) => {
      const next = new Map(failures);
      next.delete(client);
      failures = next;
    },
  };
}

let sharedLimiter = createAttemptLimiter();

/** The limiter the passcode API uses (one per server process). */
export function getAccessLimiter(): AttemptLimiter {
  return sharedLimiter;
}

export function resetAccessLimiterForTest(): void {
  sharedLimiter = createAttemptLimiter();
}
