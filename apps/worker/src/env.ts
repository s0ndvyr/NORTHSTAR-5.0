/**
 * The 5.0.5 Worker's environment: the bindings and variables declared in wrangler.jsonc (generated `Env`) plus the
 * secrets, which are never declared in a file. Every secret is optional here so that a missing one fails closed at
 * runtime instead of throwing.
 */
export interface WorkerEnv extends Env {
  /** PBKDF2-SHA-256 hash of the owner passphrase (`npm run owner:hash`). Missing: owner login is impossible. */
  NORTHSTAR_OWNER_PASSPHRASE_HASH?: string;
  /** 5.0.6.5: when the deploy workflow installed the hash (ISO time, not secret); shown so a pending GitHub change is visible. */
  NORTHSTAR_OWNER_PASSPHRASE_SET_AT?: string;
  /** 32+ random bytes, base64url. Seals Canvas tokens, signs cursors, keys the audit client HMAC. */
  NORTHSTAR_BFF_SECRET?: string;
  /** The school-issued developer key secret. Only after NSX-027 authorization. */
  NORTHSTAR_CANVAS_CLIENT_SECRET?: string;
  /**
   * 5.0.5.4 personal-token mode: 32+ random bytes, base64url, one secret per key generation (G1, G2, ...). Encrypts the
   * owner's Canvas token (AES-256-GCM, HKDF-derived key). Separate from NORTHSTAR_BFF_SECRET and never stored in D1.
   * Created by the deploy workflow at Stage D with personal-token auth; rotation = a new generation.
   */
  [name: `NORTHSTAR_CREDENTIAL_KEY_G${number}`]: string | undefined;
  /**
   * The Workers AI binding. Deliberately NOT declared in wrangler.jsonc: in local development an AI binding always
   * calls the real account (remote), which Addendum §8 forbids until zero-spend is verified and the owner authorizes
   * it. Added only at an authorized deployment (LIVE-VERIFICATION-AND-DEPLOYMENT-GUIDE-5.0.5.md). Missing: AI unavailable.
   */
  AI?: unknown;
  // 5.0.5.7: NORTHSTAR_ENVIRONMENT ("production" / "preview", vars) and CF_VERSION_METADATA (deployment identity) are
  // declared in wrangler.jsonc, so they come from the generated Env; the diagnostics code still treats both as possibly
  // absent and reports "unspecified" / no deployment identity instead of failing.
}

export const WORKER_NAME = "northstar-505";
/** 5.0.5.7 preview Worker (owner decision D-5057-02): its own name, database and keys; never northstar-505. */
export const PREVIEW_WORKER_NAME = "northstar-preview";

/** The Worker's own name as reported to the app: the preview Worker never claims to be northstar-505. */
export function workerNameOf(env: { NORTHSTAR_ENVIRONMENT?: string }): string {
  return env.NORTHSTAR_ENVIRONMENT === "preview" ? PREVIEW_WORKER_NAME : WORKER_NAME;
}
