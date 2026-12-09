/**
 * Canvas personal-token credential storage (NORTHSTAR 5.0.5.4, owner decision D-5054-01).
 *
 * One credential per NORTHSTAR account (the Worker has one account, the owner). The record never holds the token in
 * plaintext: `envelope` is the AES-256-GCM envelope from crypto.ts sealCredential, bound to the account and the Canvas
 * host. The key that opens it is a Worker secret, never stored with the record.
 *
 * Implementations: createMemoryCredentialStore() (development, preview, tests; lost on restart) and the Worker's D1
 * store (apps/worker/src/d1-credential-store.ts, table canvas_credentials, migration 0003).
 */
export type CredentialState =
  /** Saved and accepted by Canvas at its last use. */
  | "active"
  /** Canvas refused the token (401): revoked, expired or deleted in Canvas. The envelope has been erased. */
  | "invalid"
  /** The envelope could not be decrypted (key missing, rotated away, or the record was altered). Kept for diagnosis. */
  | "unreadable";

export interface CanvasCredentialRecord {
  accountId: string;
  /** The Canvas origin the token was validated against; it is sent nowhere else. */
  tenantOrigin: string;
  /** nscred1 envelope, or null once the credential is invalid. */
  envelope: string | null;
  /**
   * Identity Canvas reported for the token (users/self/profile), or null when Canvas accepted the token but did not
   * share the profile with it (5.0.5.6). No identity is ever invented.
   */
  user: { externalId: string; name: string | null } | null;
  savedAt: string;
  validatedAt: string;
  state: CredentialState;
  stateChangedAt: string;
}

export interface CredentialStore {
  get(accountId: string): Promise<CanvasCredentialRecord | null>;
  put(record: CanvasCredentialRecord): Promise<void>;
  delete(accountId: string): Promise<void>;
}

/** Stores copies, so a change the handler forgets to write back is lost here exactly as in a durable store. */
export function createMemoryCredentialStore(): CredentialStore & { size(): number } {
  const records = new Map<string, CanvasCredentialRecord>();
  return {
    async get(accountId) { const record = records.get(accountId); return record ? structuredClone(record) : null; },
    async put(record) { records.set(record.accountId, structuredClone(record)); },
    async delete(accountId) { records.delete(accountId); },
    size: () => records.size,
  };
}

/**
 * The shape of a Canvas personal access token as NORTHSTAR accepts it: printable token characters only, no whitespace,
 * a sane length. This is input hygiene, not validation; Canvas itself decides whether the token is valid.
 */
export function plausibleToken(value: unknown): value is string {
  return typeof value === "string" && /^[A-Za-z0-9~._-]{20,256}$/.test(value);
}

/**
 * Normalizes an institution address typed by the owner to an origin, or null. Accepts "school.instructure.com",
 * "https://school.instructure.com" and "https://school.instructure.com/courses" (the path is dropped). Refuses http,
 * credentials in the URL, ports, IP literals and anything that does not parse as a host name.
 */
export function normalizeInstitutionOrigin(input: unknown): string | null {
  if (typeof input !== "string") return null;
  const text = input.trim();
  if (!text || text.length > 255 || /\s/.test(text)) return null;
  let url: URL;
  try { url = new URL(/^[a-z][a-z0-9+.-]*:/i.test(text) ? text : "https://" + text); } catch { return null; }
  if (url.protocol !== "https:" || url.username || url.password || url.port) return null;
  const host = url.hostname.toLowerCase();
  if (!/^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(host) || /^\d+(\.\d+)*$/.test(host)) return null;
  return "https://" + host;
}
