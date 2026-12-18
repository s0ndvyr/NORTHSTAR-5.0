import { fromBase64url, randomToken } from "../../web/server/bff/crypto";
import { constantTimeEqual, sha256 } from "./hash";

/**
 * Owner authentication (Addendum §4: "Include authentication, authorization"). NORTHSTAR has one user, the owner. Every
 * API route except /health and the login itself needs an owner session.
 *
 * - The passphrase is never stored: the Worker holds only a PBKDF2-SHA-256 hash (secret NORTHSTAR_OWNER_PASSPHRASE_HASH,
 *   format pbkdf2-sha256$<iterations>$<salt>$<hash>, produced by scripts/hash-passphrase.mjs on the owner's computer).
 * - A session is a random 256-bit token in an HttpOnly cookie. D1 stores only its SHA-256 hash.
 * - SameSite=Lax (not Strict) so the cookie accompanies the top-level return from Canvas's authorization screen; every
 *   state-changing route also requires the custom header and same-origin signals.
 */
export const OWNER_COOKIE = "northstar_owner";
/** 5.0.1 data default "session 30 days" (docs/5.0.5/OWNER-DECISION-REGISTER-5.0.5.md §2). */
export const OWNER_SESSION_SECONDS = 30 * 86_400;
/** The Workers runtime's PBKDF2 limit. */
export const PBKDF2_MAX_ITERATIONS = 100_000;
const PBKDF2_MIN_ITERATIONS = 100_000;

export interface PassphraseHash { iterations: number; salt: Uint8Array; hash: Uint8Array }

export function parsePassphraseHash(text: string | undefined): PassphraseHash | null {
  const match = /^pbkdf2-sha256\$(\d{6})\$([A-Za-z0-9_-]{22,})\$([A-Za-z0-9_-]{43})$/.exec(text?.trim() ?? "");
  if (!match) return null;
  const iterations = Number(match[1]);
  if (iterations < PBKDF2_MIN_ITERATIONS || iterations > PBKDF2_MAX_ITERATIONS) return null;
  try {
    const salt = fromBase64url(match[2]);
    const hash = fromBase64url(match[3]);
    return salt.length >= 16 && hash.length === 32 ? { iterations, salt, hash } : null;
  } catch {
    return null;
  }
}

export async function derivePassphrase(passphrase: string, salt: Uint8Array, iterations: number): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(passphrase), "PBKDF2", false, ["deriveBits"]);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt, iterations }, key, 256));
}

/**
 * 5.0.6.5: the same normalization when the hash is made (scripts/hash-passphrase.mjs) and when the owner signs in:
 * Unicode NFC and no surrounding whitespace. A value pasted into GitHub with a trailing newline or space, or typed with a
 * different Unicode form, no longer produces a hash the sign-in field can never match.
 */
export const normalizePassphrase = (passphrase: string) => passphrase.normalize("NFC").trim();

export async function verifyPassphrase(passphrase: string, stored: PassphraseHash): Promise<boolean> {
  const normalized = normalizePassphrase(passphrase);
  if (constantTimeEqual(await derivePassphrase(normalized, stored.salt, stored.iterations), stored.hash)) return true;
  // A hash installed before 5.0.6.5 was made from the exact text; accept that exact text too (only when it differs,
  // so the normal case costs one derivation).
  return normalized !== passphrase && constantTimeEqual(await derivePassphrase(passphrase, stored.salt, stored.iterations), stored.hash);
}

/** When the deploy workflow last installed the hash (`<ISO time>`), from the non-secret marker it writes beside it. */
export function passphraseSetAt(marker: string | undefined): string | null {
  const value = marker?.trim() ?? "";
  return /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z$/.test(value) ? value : null;
}

export function ownerCookie(value: string, maxAge: number, secure: boolean): string {
  return [OWNER_COOKIE + "=" + value, "Path=/", "HttpOnly", "SameSite=Lax", "Max-Age=" + maxAge, secure ? "Secure" : ""].filter(Boolean).join("; ");
}

export async function createOwnerSession(db: D1Database, now: number): Promise<{ token: string; expiresAt: number }> {
  const token = randomToken(32);
  const expiresAt = now + OWNER_SESSION_SECONDS * 1000;
  await db.prepare("INSERT INTO owner_sessions (token_hash, created_at, expires_at) VALUES (?, ?, ?)").bind(await sha256(token), now, expiresAt).run();
  return { token, expiresAt };
}

/**
 * 5.0.5.4: saving or replacing the Canvas personal token needs a recent sign-in: the owner session must have been created
 * (passphrase entered) within this window. A stolen long-lived session cookie alone cannot install another token.
 */
export const CREDENTIAL_REAUTH_SECONDS = 15 * 60;

/** The session's token hash when the cookie names a live session; null otherwise. */
export async function ownerSession(db: D1Database, token: string | null, now: number): Promise<{ tokenHash: string; expiresAt: number; createdAt: number } | null> {
  if (!token || !/^[A-Za-z0-9_-]{43}$/.test(token)) return null;
  const tokenHash = await sha256(token);
  const row = await db.prepare("SELECT created_at, expires_at FROM owner_sessions WHERE token_hash = ?").bind(tokenHash).first<{ created_at: number; expires_at: number }>();
  if (!row) return null;
  if (row.expires_at <= now) {
    await db.prepare("DELETE FROM owner_sessions WHERE token_hash = ?").bind(tokenHash).run();
    return null;
  }
  return { tokenHash, expiresAt: row.expires_at, createdAt: row.created_at };
}

export async function deleteOwnerSession(db: D1Database, tokenHash: string): Promise<void> {
  await db.prepare("DELETE FROM owner_sessions WHERE token_hash = ?").bind(tokenHash).run();
}
