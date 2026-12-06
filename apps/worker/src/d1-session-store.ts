import type { BffSessionRecord, BffSessionStore } from "../../web/server/bff/session-store";
import { sha256 } from "./hash";

/**
 * Durable BFF session store (Addendum §4). The row key is the SHA-256 of the session identifier, and the identifier is
 * not stored in the row, so reading the database does not yield a usable session cookie. Provider tokens are already
 * sealed (AES-GCM) by the BFF before they reach the store.
 */
export function createD1SessionStore(db: D1Database): BffSessionStore {
  return {
    async get(id) {
      const row = await db.prepare("SELECT record FROM bff_sessions WHERE id_hash = ?").bind(await sha256(id)).first<{ record: string }>();
      if (!row) return null;
      try {
        const record = JSON.parse(row.record) as Omit<BffSessionRecord, "id">;
        return { ...record, id };
      } catch {
        return null;
      }
    },
    async put(record) {
      const { id, ...rest } = record;
      await db.prepare("INSERT INTO bff_sessions (id_hash, created_at, record) VALUES (?, ?, ?) ON CONFLICT (id_hash) DO UPDATE SET record = excluded.record")
        .bind(await sha256(id), record.createdAt, JSON.stringify(rest)).run();
    },
    async delete(id) {
      await db.prepare("DELETE FROM bff_sessions WHERE id_hash = ?").bind(await sha256(id)).run();
    },
    async count() {
      return (await db.prepare("SELECT COUNT(*) AS n FROM bff_sessions").first<{ n: number }>())?.n ?? 0;
    },
  };
}

export async function pruneBffSessions(db: D1Database, maxAgeSeconds: number, now: number): Promise<void> {
  await db.prepare("DELETE FROM bff_sessions WHERE created_at < ?").bind(now - maxAgeSeconds * 1000).run();
}
