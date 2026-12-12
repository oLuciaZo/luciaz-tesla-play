import { afterEach, describe, expect, it } from 'vitest';
import { resolveMongoUri } from '@/lib/db-env';

describe('resolveMongoUri', () => {
  const originalEnv = { ...process.env };

  afterEach(() => {
    process.env = { ...originalEnv };
  });

  it('returns null when NODE_ENV is test or USE_MEMORY_DB is true', () => {
    process.env.MONGODB_URI = 'mongodb://127.0.0.1:27017/tesla_hub';
    expect(resolveMongoUri()).toBeNull();

    (process.env as Record<string, string | undefined>).NODE_ENV = 'development';
    process.env.USE_MEMORY_DB = 'true';
    expect(resolveMongoUri()).toBeNull();
  });

  it('returns null on host machine when MONGODB_URI targets Docker hostname "mongo"', () => {
    (process.env as Record<string, string | undefined>).NODE_ENV = 'development';
    delete process.env.USE_MEMORY_DB;
    process.env.MONGODB_URI = 'mongodb://mongo:27017/tesla_hub';

    expect(resolveMongoUri()).toBeNull();
  });

  it('returns custom localhost/remote MONGODB_URI in development', () => {
    (process.env as Record<string, string | undefined>).NODE_ENV = 'development';
    delete process.env.USE_MEMORY_DB;
    process.env.MONGODB_URI = 'mongodb://127.0.0.1:27017/tesla_hub';

    expect(resolveMongoUri()).toBe('mongodb://127.0.0.1:27017/tesla_hub');
  });
});
