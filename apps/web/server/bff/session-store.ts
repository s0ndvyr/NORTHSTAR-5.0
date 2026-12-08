/**
 * BFF session storage (5.0.5, Addendum §4: "Design durable session and usage storage where justified").
 *
 * The handler never keeps session state of its own; it reads a record, changes it and writes it back through this
 * interface. Two implementations:
 * - createMemorySessionStore(): development and preview (vite-plugin.ts) and tests. Lost on restart.
 * - the 5.0.5 Worker's D1 store (apps/worker/src/d1-session-store.ts). Durable.
 *
 * A record holds only sealed provider tokens (AES-GCM, crypto.ts), never plaintext credentials.
 */
export interface BffSessionRecord {
  id: string;
  createdAt: number;
  /** The pending authorization: its `state`, and (5.0.5.3) the PKCE verifier sent only in the server's token request. */
  oauthState: { value: string; createdAt: number; verifier?: string } | null;
  sealedTokens: string | null;
  user: { externalId: string; name: string | null } | null;
  connectedAt: string | null;
  needsReauthorization: boolean;
}

export interface BffSessionStore {
  get(id: string): Promise<BffSessionRecord | null>;
  put(record: BffSessionRecord): Promise<void>;
  delete(id: string): Promise<void>;
  /** Number of stored sessions (tests and diagnostics). */
  count(): Promise<number>;
}

/** Stores copies, so a change the handler forgets to write back is lost here exactly as it would be in a durable store. */
export function createMemorySessionStore(): BffSessionStore {
  const records = new Map<string, BffSessionRecord>();
  return {
    async get(id) { const record = records.get(id); return record ? structuredClone(record) : null; },
    async put(record) { records.set(record.id, structuredClone(record)); },
    async delete(id) { records.delete(id); },
    async count() { return records.size; },
  };
}
