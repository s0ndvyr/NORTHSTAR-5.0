import { base64url, fromBase64url } from "../../web/server/bff/crypto";

/**
 * Audit log (Addendum §4: "auditability"). Records security-relevant events only: owner login, logout, rate limiting,
 * Canvas authorization, disconnection and failed reads. Never a secret, token, passphrase, request body or academic
 * content. The client is an HMAC of the connecting address keyed by the Worker secret, so events can be correlated
 * without storing the address.
 */
export interface AuditEvent { event: string; outcome: string; client?: string | null; detail?: string | null }
export interface AuditRow { id: number; at: string; event: string; outcome: string; client: string | null; detail: string | null }

export const AUDIT_RETENTION_DAYS = 90;

const pending = new Set<Promise<unknown>>();

/** Writes an event without delaying the response; the request handler hands the pending writes to waitUntil. */
export function recordAudit(db: D1Database, event: AuditEvent, now: Date = new Date()): void {
  const clean = (value: string | null | undefined, max: number) => value == null ? null : String(value).replace(/[^\w .:/@#-]/g, "").slice(0, max);
  const write = db.prepare("INSERT INTO audit_events (at, event, outcome, client, detail) VALUES (?, ?, ?, ?, ?)")
    .bind(now.toISOString(), clean(event.event, 60), clean(event.outcome, 60), clean(event.client, 32), clean(event.detail, 200)).run()
    .catch(() => undefined);
  pending.add(write);
  void write.finally(() => pending.delete(write));
}

export function pendingAuditWrites(): Promise<unknown> {
  return Promise.allSettled([...pending]);
}

export async function listAudit(db: D1Database, limit: number): Promise<AuditRow[]> {
  const result = await db.prepare("SELECT id, at, event, outcome, client, detail FROM audit_events ORDER BY id DESC LIMIT ?").bind(Math.max(1, Math.min(limit, 200))).all<AuditRow>();
  return result.results;
}

export async function pruneAudit(db: D1Database, now: number): Promise<void> {
  await db.prepare("DELETE FROM audit_events WHERE at < ?").bind(new Date(now - AUDIT_RETENTION_DAYS * 86_400_000).toISOString()).run();
}

let clientKey: { secret: string; key: Promise<CryptoKey> } | null = null;

/** A stable, non-reversible tag for the connecting client (null when the Worker secret is not configured). */
export async function clientTag(request: Request, secret: string | undefined): Promise<string | null> {
  if (!secret) return null;
  if (clientKey?.secret !== secret) {
    clientKey = { secret, key: (async () => {
      const base = await crypto.subtle.importKey("raw", fromBase64url(secret), "HKDF", false, ["deriveKey"]);
      return crypto.subtle.deriveKey({ name: "HKDF", hash: "SHA-256", salt: new TextEncoder().encode("northstar-505-audit"), info: new TextEncoder().encode("client-tag") }, base, { name: "HMAC", hash: "SHA-256", length: 256 }, false, ["sign"]);
    })() };
  }
  const address = request.headers.get("cf-connecting-ip") ?? "local";
  const signature = new Uint8Array(await crypto.subtle.sign("HMAC", await clientKey.key, new TextEncoder().encode(address)));
  return base64url(signature).slice(0, 16);
}
