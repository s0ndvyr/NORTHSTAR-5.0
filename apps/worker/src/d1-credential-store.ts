import type { CanvasCredentialRecord, CredentialStore } from "../../web/server/bff/credential-store";

/**
 * Durable personal-token credential store (NORTHSTAR 5.0.5.4, migration 0003). The BFF seals the token (AES-256-GCM)
 * before a record reaches this store; the row therefore holds ciphertext and metadata only. Its key is a Worker secret.
 * A row that does not parse is treated as absent (fail closed: no token is ever recovered from a damaged row).
 */
export function createD1CredentialStore(db: D1Database): CredentialStore {
  return {
    async get(accountId) {
      const row = await db.prepare("SELECT record FROM canvas_credentials WHERE account_id = ?").bind(accountId).first<{ record: string }>();
      if (!row) return null;
      try {
        const record = JSON.parse(row.record) as CanvasCredentialRecord;
        return record && record.accountId === accountId ? record : null;
      } catch {
        return null;
      }
    },
    async put(record) {
      await db.prepare("INSERT INTO canvas_credentials (account_id, record, updated_at) VALUES (?, ?, ?) ON CONFLICT (account_id) DO UPDATE SET record = excluded.record, updated_at = excluded.updated_at")
        .bind(record.accountId, JSON.stringify(record), Date.now()).run();
    },
    async delete(accountId) {
      await db.prepare("DELETE FROM canvas_credentials WHERE account_id = ?").bind(accountId).run();
    },
  };
}

/** The Worker serves one NORTHSTAR account, the owner; every owner session maps to it. */
export const OWNER_ACCOUNT_ID = "owner";
