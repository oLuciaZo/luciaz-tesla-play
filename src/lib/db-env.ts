import fs from 'node:fs';

let warnedDockerHostOutsideContainer = false;

/**
 * Resolves the MongoDB connection URI for the current runtime.
 * Returns null when running in tests, when USE_MEMORY_DB=true, when MONGODB_URI is unset,
 * or when MONGODB_URI targets the Docker-internal "mongo" host while running outside a container.
 */
export function resolveMongoUri(): string | null {
  if (process.env.USE_MEMORY_DB === 'true' || process.env.NODE_ENV === 'test') {
    return null;
  }

  const raw = process.env.MONGODB_URI?.trim();
  if (!raw) {
    return null;
  }

  try {
    const parsed = new URL(raw);
    const isDockerServiceHost = parsed.hostname === 'mongo';
    const inContainer = fs.existsSync('/.dockerenv');

    if (isDockerServiceHost && !inContainer) {
      if (!warnedDockerHostOutsideContainer) {
        warnedDockerHostOutsideContainer = true;
        console.warn(
          '[Tesla Media Hub] MONGODB_URI uses Docker host "mongo" outside a container; falling back to in-memory store for local dev.'
        );
      }
      return null;
    }
  } catch {
    // Let MongoClient report malformed custom connection strings
  }

  return raw;
}
