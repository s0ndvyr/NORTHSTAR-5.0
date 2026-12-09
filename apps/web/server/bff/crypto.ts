/**
 * BFF secret handling (NS-SEC-002; docs/5.0.1/SECURITY-PRIVACY-AND-PERMISSIONS.md section 3). Web Crypto only, so
 * the BFF runs unchanged on any host that provides the standard runtime (the hosting choice stays deferred to 5.0.6).
 * - Provider tokens are sealed with AES-256-GCM before they are stored (the session store never holds plaintext).
 * - Pagination cursors are HMAC-SHA-256 signed and bound to the session and scope, so a browser cannot substitute a
 *   different provider URL.
 */
const encoder = new TextEncoder();
const decoder = new TextDecoder();

export function base64url(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function fromBase64url(text: string): Uint8Array {
  const normalized = text.replace(/-/g, "+").replace(/_/g, "/");
  const binary = atob(normalized + "=".repeat((4 - normalized.length % 4) % 4));
  return Uint8Array.from(binary, char => char.charCodeAt(0));
}

export function randomToken(bytes = 32): string {
  return base64url(crypto.getRandomValues(new Uint8Array(bytes)));
}

/** Equality of two strings in time that does not depend on where they first differ (OAuth state, 5.0.5.3 G-3). */
export function constantTimeEqual(a: string, b: string): boolean {
  const left = encoder.encode(a), right = encoder.encode(b);
  let difference = left.length ^ right.length;
  for (let i = 0; i < Math.max(left.length, right.length); i++) difference |= (left[i] ?? 0) ^ (right[i] ?? 0);
  return difference === 0;
}

/** PKCE (RFC 7636): a 43-character verifier from 32 random bytes, and its S256 challenge (5.0.5.3 G-2). */
export function pkceVerifier(): string {
  return randomToken(32);
}

export async function pkceChallenge(verifier: string): Promise<string> {
  return base64url(new Uint8Array(await crypto.subtle.digest("SHA-256", encoder.encode(verifier))));
}

export interface BffKeys { seal: CryptoKey; sign: CryptoKey }

/** Derives independent sealing and signing keys from one high-entropy secret (>= 32 bytes, base64url). */
export async function deriveKeys(secret: Uint8Array): Promise<BffKeys> {
  if (secret.byteLength < 32) throw new Error("NORTHSTAR_BFF_SECRET must be at least 32 bytes of random data");
  const base = await crypto.subtle.importKey("raw", secret as BufferSource, "HKDF", false, ["deriveKey"]);
  // Parameter types taken from the runtime's own declaration (DOM and Workers name them differently).
  const derive = (info: string, algorithm: Parameters<typeof crypto.subtle.deriveKey>[2], usages: Parameters<typeof crypto.subtle.deriveKey>[4]) =>
    crypto.subtle.deriveKey({ name: "HKDF", hash: "SHA-256", salt: encoder.encode("northstar-bff-v1"), info: encoder.encode(info) }, base, algorithm, false, usages);
  return {
    seal: await derive("token-seal", { name: "AES-GCM", length: 256 }, ["encrypt", "decrypt"]),
    sign: await derive("cursor-sign", { name: "HMAC", hash: "SHA-256", length: 256 }, ["sign", "verify"]),
  };
}

export async function sealJson(key: CryptoKey, value: unknown): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ciphertext = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, encoder.encode(JSON.stringify(value))));
  const out = new Uint8Array(iv.length + ciphertext.length);
  out.set(iv); out.set(ciphertext, iv.length);
  return base64url(out);
}

export async function openJson<T>(key: CryptoKey, sealed: string): Promise<T | null> {
  try {
    const bytes = fromBase64url(sealed);
    const plaintext = await crypto.subtle.decrypt({ name: "AES-GCM", iv: bytes.slice(0, 12) }, key, bytes.slice(12));
    return JSON.parse(decoder.decode(plaintext)) as T;
  } catch {
    return null;
  }
}

export async function signValue(key: CryptoKey, value: unknown): Promise<string> {
  const payload = base64url(encoder.encode(JSON.stringify(value)));
  const signature = new Uint8Array(await crypto.subtle.sign("HMAC", key, encoder.encode(payload)));
  return payload + "." + base64url(signature);
}

export async function verifyValue<T>(key: CryptoKey, token: string): Promise<T | null> {
  const [payload, signature, extra] = token.split(".");
  if (!payload || !signature || extra !== undefined || token.length > 4096) return null;
  try {
    const valid = await crypto.subtle.verify("HMAC", key, fromBase64url(signature) as BufferSource, encoder.encode(payload));
    return valid ? JSON.parse(decoder.decode(fromBase64url(payload))) as T : null;
  } catch {
    return null;
  }
}

/** Removes anything token-shaped from a diagnostic string before it is logged (defence in depth). */
export function redact(text: string): string {
  return text
    .replace(/\bbearer\s+[^\s"'&,;]+/gi, "Bearer [redacted]")
    .replace(/(authorization|access_token|refresh_token|client_secret|code|verifier)(["'=:\s]+)[^\s"'&,;]+/gi, "$1$2[redacted]")
    .replace(/[A-Za-z0-9_-]{32,}/g, "[redacted]")
    .slice(0, 500);
}

/*
 * Canvas personal-token encryption (NORTHSTAR 5.0.5.4, docs/5.0.5.4/CREDENTIAL-SECURITY-5.0.5.4.md).
 *
 * - AES-256-GCM, 96-bit random nonce per encryption, 128-bit authentication tag (verified on every open).
 * - A dedicated key, separate from the token-seal and cursor-sign keys above and from the stored ciphertext: it is
 *   derived (HKDF-SHA-256) from a Worker secret NORTHSTAR_CREDENTIAL_KEY_G<n>, while the ciphertext is in D1.
 * - Versioned envelope: "nscred1.<keyId>.<nonce>.<ciphertext+tag>". keyId is an HKDF output that identifies the key
 *   generation without revealing anything about the key.
 * - Additional authenticated data binds the ciphertext to its account and Canvas host: an envelope copied to another
 *   account, or presented for another host, fails authentication instead of decrypting.
 * - Rotation: the keyring holds the current generation and, when configured, the previous one. An envelope sealed with
 *   the previous key still opens, and the caller re-seals it with the current key (lazy re-encryption).
 */
export const CREDENTIAL_ENVELOPE_VERSION = "nscred1";
export interface CredentialKey { id: string; generation: number; key: CryptoKey }
export interface CredentialKeyring { current: CredentialKey; previous: CredentialKey | null }
export type CredentialOpenResult =
  | { ok: true; plaintext: string; keyId: string; needsRotation: boolean }
  | { ok: false; reason: "malformed" | "unknown-key" | "authentication-failed" };

export async function deriveCredentialKey(secret: Uint8Array, generation: number): Promise<CredentialKey> {
  if (secret.byteLength < 32) throw new Error("A credential key must be at least 32 bytes of random data");
  if (!Number.isInteger(generation) || generation < 1 || generation > 99) throw new Error("Credential key generation must be 1-99");
  const base = await crypto.subtle.importKey("raw", secret as BufferSource, "HKDF", false, ["deriveKey", "deriveBits"]);
  const params = (info: string) => ({ name: "HKDF", hash: "SHA-256", salt: encoder.encode("northstar-credential-v1"), info: encoder.encode(info) });
  const key = await crypto.subtle.deriveKey(params("canvas-personal-token-aes-gcm"), base, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
  const id = base64url(new Uint8Array(await crypto.subtle.deriveBits(params("canvas-personal-token-key-id"), base, 48)));
  return { id, generation, key };
}

export async function credentialKeyring(current: { secret: Uint8Array; generation: number }, previous?: { secret: Uint8Array; generation: number } | null): Promise<CredentialKeyring> {
  const ring: CredentialKeyring = { current: await deriveCredentialKey(current.secret, current.generation), previous: previous ? await deriveCredentialKey(previous.secret, previous.generation) : null };
  if (ring.previous && ring.previous.id === ring.current.id) throw new Error("The previous credential key is the same key as the current one");
  return ring;
}

const credentialAad = (keyId: string, aad: string) => encoder.encode(CREDENTIAL_ENVELOPE_VERSION + "|" + keyId + "|" + aad);

export async function sealCredential(ring: CredentialKeyring, plaintext: string, aad: string): Promise<string> {
  const nonce = crypto.getRandomValues(new Uint8Array(12));
  const { id, key } = ring.current;
  const ciphertext = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv: nonce, additionalData: credentialAad(id, aad), tagLength: 128 }, key, encoder.encode(plaintext)));
  return [CREDENTIAL_ENVELOPE_VERSION, id, base64url(nonce), base64url(ciphertext)].join(".");
}

/**
 * 5.0.5.5 encryption preflight: seals and opens a random, throw-away value with the current key (and opens it with nothing
 * else). True only when AES-256-GCM encryption and authenticated decryption both work in this runtime with this key.
 * The probe value is random, never stored, never logged and never returned; the key is never exposed.
 */
export async function credentialSelfTest(ring: CredentialKeyring, aad: string): Promise<boolean> {
  try {
    const probe = base64url(crypto.getRandomValues(new Uint8Array(32)));
    const sealed = await sealCredential(ring, probe, aad);
    const opened = await openCredential(ring, sealed, aad);
    const tampered = await openCredential(ring, sealed, aad + "|other");
    return opened.ok && opened.plaintext === probe && !opened.needsRotation && !tampered.ok;
  } catch {
    return false;
  }
}

/**
 * Which key generation sealed an envelope, read from its key id WITHOUT decrypting it: the current or the previous
 * generation's number, or null when no configured key matches (the envelope cannot be opened) or there is no envelope.
 * Used to show whether a stored credential still depends on the previous key during a rotation.
 */
export function credentialKeyGenerationOf(ring: CredentialKeyring, envelope: string | null): number | null {
  const parts = typeof envelope === "string" ? envelope.split(".") : [];
  if (parts.length !== 4 || parts[0] !== CREDENTIAL_ENVELOPE_VERSION) return null;
  const match = [ring.current, ring.previous].find(candidate => candidate && candidate.id === parts[1]);
  return match ? match.generation : null;
}

export async function openCredential(ring: CredentialKeyring, envelope: string, aad: string): Promise<CredentialOpenResult> {
  const parts = typeof envelope === "string" ? envelope.split(".") : [];
  if (parts.length !== 4 || parts[0] !== CREDENTIAL_ENVELOPE_VERSION || envelope.length > 4096) return { ok: false, reason: "malformed" };
  const [, keyId, nonceText, ciphertextText] = parts;
  const match = [ring.current, ring.previous].find(candidate => candidate && candidate.id === keyId);
  if (!match) return { ok: false, reason: "unknown-key" };
  let nonce: Uint8Array, ciphertext: Uint8Array;
  try { nonce = fromBase64url(nonceText); ciphertext = fromBase64url(ciphertextText); } catch { return { ok: false, reason: "malformed" }; }
  if (nonce.length !== 12 || ciphertext.length < 17) return { ok: false, reason: "malformed" };
  try {
    const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv: nonce as BufferSource, additionalData: credentialAad(keyId, aad), tagLength: 128 }, match.key, ciphertext as BufferSource);
    return { ok: true, plaintext: decoder.decode(plain), keyId, needsRotation: match !== ring.current };
  } catch {
    return { ok: false, reason: "authentication-failed" };
  }
}
