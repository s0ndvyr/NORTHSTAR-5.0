/**
 * The 5.0.5 Worker's environment: the bindings and variables declared in wrangler.jsonc (generated `Env`) plus the
 * secrets, which are never declared in a file. Every secret is optional here so that a missing one fails closed at
 * runtime instead of throwing.
 */
export interface WorkerEnv extends Env {
  /** PBKDF2-SHA-256 hash of the owner passphrase (`npm run owner:hash`). Missing: owner login is impossible. */
  NORTHSTAR_OWNER_PASSPHRASE_HASH?: string;
  /** 32+ random bytes, base64url. Seals Canvas tokens, signs cursors, keys the audit client HMAC. */
  NORTHSTAR_BFF_SECRET?: string;
  /** The school-issued developer key secret. Only after NSX-027 authorization. */
  NORTHSTAR_CANVAS_CLIENT_SECRET?: string;
  /**
   * The Workers AI binding. Deliberately NOT declared in wrangler.jsonc: in local development an AI binding always
   * calls the real account (remote), which Addendum §8 forbids until zero-spend is verified and the owner authorizes
   * it. Added only at an authorized deployment (LIVE-VERIFICATION-AND-DEPLOYMENT-GUIDE-5.0.5.md). Missing: AI unavailable.
   */
  AI?: unknown;
}

export const WORKER_NAME = "northstar-505";
