import crypto from 'node:crypto';
import { Collection, MongoClient } from 'mongodb';
import { resolveMongoUri } from './db-env';
import type { AuthSession, PendingDeviceFlow } from './auth-types';

export const SESSION_COOKIE_NAME = 'tesla_hub_session';
export const SESSION_TTL_DAYS = 30;

export interface AuthStore {
  savePendingFlow(flow: PendingDeviceFlow): Promise<void>;
  getPendingFlow(flowId: string): Promise<PendingDeviceFlow | null>;
  deletePendingFlow(flowId: string): Promise<void>;
  saveSession(session: AuthSession): Promise<void>;
  getSession(sessionId: string): Promise<AuthSession | null>;
  deleteSession(sessionId: string): Promise<void>;
}

interface MongoSessionDoc extends Omit<AuthSession, 'sessionExpiresAt' | 'tokenExpiresAt' | 'updatedAt'> {
  tokenExpiresAt: Date;
  sessionExpiresAt: Date;
  updatedAt: Date;
}

interface MongoFlowDoc extends Omit<PendingDeviceFlow, 'expiresAt'> {
  expiresAt: Date;
}

export class MemoryAuthStore implements AuthStore {
  private flows = new Map<string, PendingDeviceFlow>();
  private sessions = new Map<string, AuthSession>();

  async savePendingFlow(flow: PendingDeviceFlow): Promise<void> {
    this.flows.set(flow.flowId, structuredClone(flow));
  }

  async getPendingFlow(flowId: string): Promise<PendingDeviceFlow | null> {
    const found = this.flows.get(flowId);
    if (!found) return null;
    if (Date.now() > Date.parse(found.expiresAt)) {
      this.flows.delete(flowId);
      return null;
    }
    return structuredClone(found);
  }

  async deletePendingFlow(flowId: string): Promise<void> {
    this.flows.delete(flowId);
  }

  async saveSession(session: AuthSession): Promise<void> {
    this.sessions.set(session.sessionId, structuredClone(session));
  }

  async getSession(sessionId: string): Promise<AuthSession | null> {
    const found = this.sessions.get(sessionId);
    if (!found) return null;
    if (Date.now() > Date.parse(found.sessionExpiresAt)) {
      this.sessions.delete(sessionId);
      return null;
    }
    return structuredClone(found);
  }

  async deleteSession(sessionId: string): Promise<void> {
    this.sessions.delete(sessionId);
  }
}

export class MongoAuthStore implements AuthStore {
  private clientPromise: Promise<MongoClient> | null = null;
  private indexesReady = false;

  constructor(private readonly uri: string) {}

  private async getCollections(): Promise<{
    sessions: Collection<MongoSessionDoc>;
    flows: Collection<MongoFlowDoc>;
  }> {
    if (!this.clientPromise) {
      const client = new MongoClient(this.uri, { serverSelectionTimeoutMS: 5000 });
      this.clientPromise = client.connect().catch((err) => {
        this.clientPromise = null;
        throw err;
      });
    }
    const client = await this.clientPromise;
    const db = client.db();
    const sessions = db.collection<MongoSessionDoc>('auth_sessions');
    const flows = db.collection<MongoFlowDoc>('auth_device_flows');

    if (!this.indexesReady) {
      await Promise.all([
        sessions.createIndex({ sessionId: 1 }, { unique: true }),
        sessions.createIndex({ sessionExpiresAt: 1 }, { expireAfterSeconds: 0 }),
        flows.createIndex({ flowId: 1 }, { unique: true }),
        flows.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 }),
      ]);
      this.indexesReady = true;
    }

    return { sessions, flows };
  }

  async savePendingFlow(flow: PendingDeviceFlow): Promise<void> {
    const { flows } = await this.getCollections();
    await flows.updateOne(
      { flowId: flow.flowId },
      { $set: { ...flow, expiresAt: new Date(flow.expiresAt) } },
      { upsert: true }
    );
  }

  async getPendingFlow(flowId: string): Promise<PendingDeviceFlow | null> {
    const { flows } = await this.getCollections();
    const doc = await flows.findOne({ flowId });
    if (!doc) return null;
    const expiresAt = doc.expiresAt instanceof Date ? doc.expiresAt.toISOString() : String(doc.expiresAt);
    if (Date.now() > Date.parse(expiresAt)) {
      await flows.deleteOne({ flowId });
      return null;
    }
    return {
      flowId: doc.flowId,
      deviceCode: doc.deviceCode,
      userCode: doc.userCode,
      verificationUrl: doc.verificationUrl,
      intervalSeconds: doc.intervalSeconds,
      expiresAt,
    };
  }

  async deletePendingFlow(flowId: string): Promise<void> {
    const { flows } = await this.getCollections();
    await flows.deleteOne({ flowId });
  }

  async saveSession(session: AuthSession): Promise<void> {
    const { sessions } = await this.getCollections();
    await sessions.updateOne(
      { sessionId: session.sessionId },
      {
        $set: {
          ...session,
          tokenExpiresAt: new Date(session.tokenExpiresAt),
          sessionExpiresAt: new Date(session.sessionExpiresAt),
          updatedAt: new Date(session.updatedAt),
        },
      },
      { upsert: true }
    );
  }

  async getSession(sessionId: string): Promise<AuthSession | null> {
    const { sessions } = await this.getCollections();
    const doc = await sessions.findOne({ sessionId });
    if (!doc) return null;

    const sessionExpiresAt =
      doc.sessionExpiresAt instanceof Date
        ? doc.sessionExpiresAt.toISOString()
        : String(doc.sessionExpiresAt);
    if (Date.now() > Date.parse(sessionExpiresAt)) {
      await sessions.deleteOne({ sessionId });
      return null;
    }

    return {
      sessionId: doc.sessionId,
      user: doc.user,
      accessToken: doc.accessToken,
      refreshToken: doc.refreshToken ?? null,
      tokenExpiresAt:
        doc.tokenExpiresAt instanceof Date
          ? doc.tokenExpiresAt.toISOString()
          : String(doc.tokenExpiresAt),
      sessionExpiresAt,
      updatedAt:
        doc.updatedAt instanceof Date ? doc.updatedAt.toISOString() : String(doc.updatedAt),
    };
  }

  async deleteSession(sessionId: string): Promise<void> {
    const { sessions } = await this.getCollections();
    await sessions.deleteOne({ sessionId });
  }
}

const globalForAuth = globalThis as typeof globalThis & {
  __teslaHubAuthStore?: AuthStore;
  __teslaHubEphemeralSecret?: string;
};

export function getAuthStore(): AuthStore {
  if (globalForAuth.__teslaHubAuthStore) {
    return globalForAuth.__teslaHubAuthStore;
  }
  const mongoUri = resolveMongoUri();
  globalForAuth.__teslaHubAuthStore = mongoUri
    ? new MongoAuthStore(mongoUri)
    : new MemoryAuthStore();
  return globalForAuth.__teslaHubAuthStore;
}

export function setAuthStoreForTest(store: AuthStore): void {
  globalForAuth.__teslaHubAuthStore = store;
}

function getSigningSecret(): string {
  const configured = process.env.AUTH_SESSION_SECRET?.trim();
  if (configured) return configured;
  if (!globalForAuth.__teslaHubEphemeralSecret) {
    globalForAuth.__teslaHubEphemeralSecret = crypto.randomBytes(32).toString('hex');
  }
  return globalForAuth.__teslaHubEphemeralSecret;
}

export function signSessionCookie(sessionId: string): string {
  const hmac = crypto
    .createHmac('sha256', getSigningSecret())
    .update(sessionId)
    .digest('base64url');
  return `${sessionId}.${hmac}`;
}

export function verifySessionCookie(cookieValue: string | undefined | null): string | null {
  if (!cookieValue) return null;
  const dotIndex = cookieValue.lastIndexOf('.');
  if (dotIndex <= 0) return null;

  const sessionId = cookieValue.slice(0, dotIndex);
  const signature = cookieValue.slice(dotIndex + 1);
  if (!sessionId || !signature) return null;

  const expected = crypto
    .createHmac('sha256', getSigningSecret())
    .update(sessionId)
    .digest('base64url');

  const sigBuf = Buffer.from(signature);
  const expBuf = Buffer.from(expected);
  if (sigBuf.length !== expBuf.length) return null;
  return crypto.timingSafeEqual(sigBuf, expBuf) ? sessionId : null;
}
