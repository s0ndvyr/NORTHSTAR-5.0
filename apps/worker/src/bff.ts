import { BffConfigError, CredentialKeyConfigError, createCanvasConfigFromEnv, createSimulatedConfig, credentialKeysFromEnv, parseAuthMode, type BffConfig, type SafeLogEvent } from "../../web/server/bff/config";
import { deriveKeys, fromBase64url } from "../../web/server/bff/crypto";
import { createBffHandler, type BffHandler } from "../../web/server/bff/handler";
import { createD1CredentialStore, OWNER_ACCOUNT_ID } from "./d1-credential-store";
import { createD1SessionStore } from "./d1-session-store";
import type { WorkerEnv } from "./env";

/**
 * The existing NORTHSTAR BFF (apps/web/server/bff) mounted in the 5.0.5 Worker, unchanged except for its session store,
 * which is D1 here. The Canvas read-only boundary (12-entry GET allowlist, NSX-027 gate) is the BFF's own and is not
 * reimplemented or widened.
 *
 * Modes (NORTHSTAR_BFF_MODE):
 *   off        (default) Canvas is not configured. Canvas routes answer "unavailable".
 *   simulated  The deterministic fixture provider, for local qualification only. Refused unless the public origin is
 *              http://127.0.0.1 or http://localhost, so a deployed Worker can never present simulated data.
 *   canvas     A real tenant. Without NORTHSTAR_CANVAS_AUTHORIZATION_RECORD the NSX-027 gate is closed and the BFF
 *              refuses to begin authorization or call Canvas.
 *
 * Canvas authentication (NORTHSTAR_CANVAS_AUTH, 5.0.5.4): "oauth" (default; the institution's developer key) or
 * "personal-token" (owner decision D-5054-01): the owner's personal access token, stored encrypted in D1
 * (canvas_credentials) under the secret NORTHSTAR_CREDENTIAL_KEY_G<NORTHSTAR_CREDENTIAL_KEY_GENERATION>. Every owner
 * session maps to the one account "owner"; index.ts has already checked the owner session before any BFF route.
 */
export type BffSetup =
  | { kind: "off"; reason: string }
  | { kind: "misconfigured"; reason: string }
  | { kind: "ready"; handler: BffHandler; config: BffConfig };

const LOCAL_ORIGIN = /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/;

let cached: { key: string; setup: Promise<BffSetup> } | null = null;

export function publicOriginOf(env: WorkerEnv, request: Request): string {
  return env.NORTHSTAR_PUBLIC_ORIGIN?.trim().replace(/\/+$/, "") || new URL(request.url).origin;
}

export function bffFor(env: WorkerEnv, request: Request, log: (event: SafeLogEvent) => void): Promise<BffSetup> {
  const publicOrigin = publicOriginOf(env, request);
  const generation = env.NORTHSTAR_CREDENTIAL_KEY_GENERATION?.trim() || "1";
  const keyLength = (n: number) => { const value = credentialEnv(env)["NORTHSTAR_CREDENTIAL_KEY_G" + n]; return value ? value.length : null; };
  const key = JSON.stringify([env.NORTHSTAR_BFF_MODE, publicOrigin, env.NORTHSTAR_CANVAS_ORIGIN, env.NORTHSTAR_CANVAS_CLIENT_ID, env.NORTHSTAR_CANVAS_RESOURCES, env.NORTHSTAR_CANVAS_AUTHORIZATION_RECORD, env.NORTHSTAR_BFF_SECRET?.length, env.NORTHSTAR_CANVAS_CLIENT_SECRET?.length,
    env.NORTHSTAR_CANVAS_AUTH, generation, keyLength(Number(generation)), keyLength(Number(generation) - 1)]);
  if (cached?.key !== key) cached = { key, setup: build(env, publicOrigin, log) };
  return cached.setup;
}

async function build(env: WorkerEnv, publicOrigin: string, log: (event: SafeLogEvent) => void): Promise<BffSetup> {
  const mode = (env.NORTHSTAR_BFF_MODE ?? "off").trim() || "off";
  const sessionStore = createD1SessionStore(env.DB);
  const options = { sessionStore, credentialStore: createD1CredentialStore(env.DB), accountOf: () => OWNER_ACCOUNT_ID };
  try {
    if (mode === "off") return { kind: "off", reason: "Canvas is not configured on this NORTHSTAR server." };
    if (!env.NORTHSTAR_BFF_SECRET) return { kind: "misconfigured", reason: "The server secret is not configured." };
    if (mode === "simulated") {
      if (!LOCAL_ORIGIN.test(publicOrigin)) return { kind: "misconfigured", reason: "The simulated provider is available only for local qualification." };
      const authMode = parseAuthMode(env.NORTHSTAR_CANVAS_AUTH);
      const config = await createSimulatedConfig({ publicOrigin, log, authMode });
      // Keys from the Worker secrets (not random per isolate) so sealed tokens in D1 open in every isolate.
      config.keys = await deriveKeys(fromBase64url(env.NORTHSTAR_BFF_SECRET));
      if (authMode === "personal-token") config.credentialKeys = await credentialKeysFromEnv(credentialEnv(env));
      return { kind: "ready", handler: createBffHandler(config, options), config };
    }
    if (mode === "canvas") {
      const config = await createCanvasConfigFromEnv({
        NORTHSTAR_CANVAS_ORIGIN: env.NORTHSTAR_CANVAS_ORIGIN, NORTHSTAR_PUBLIC_ORIGIN: publicOrigin,
        NORTHSTAR_CANVAS_CLIENT_ID: env.NORTHSTAR_CANVAS_CLIENT_ID, NORTHSTAR_CANVAS_CLIENT_SECRET: env.NORTHSTAR_CANVAS_CLIENT_SECRET,
        NORTHSTAR_BFF_SECRET: env.NORTHSTAR_BFF_SECRET, NORTHSTAR_CANVAS_RESOURCES: env.NORTHSTAR_CANVAS_RESOURCES || undefined,
        NORTHSTAR_CANVAS_AUTHORIZATION_RECORD: env.NORTHSTAR_CANVAS_AUTHORIZATION_RECORD || undefined,
        NORTHSTAR_CANVAS_AUTH: env.NORTHSTAR_CANVAS_AUTH || undefined, ...credentialEnv(env),
      }, log);
      return { kind: "ready", handler: createBffHandler(config, options), config };
    }
    return { kind: "misconfigured", reason: "Unknown NORTHSTAR_BFF_MODE." };
  } catch (error) {
    // 5.0.5.5: a key problem is reported as an encryption problem with its recovery, before any token is entered. The
    // message names the secret, never its value; it is shown only to the signed-in owner (index.ts checks first).
    // Kept under the client's 300-character limit for server messages (bff-contract parseBffError), so the recovery shows.
    if (error instanceof CredentialKeyConfigError) return { kind: "misconfigured", reason: "Encryption is not ready on this NORTHSTAR server (" + error.message.slice(0, 120) + "). No Canvas token can be saved; do not create one yet. Recovery: re-run the approved deployment, which creates a missing key." };
    return { kind: "misconfigured", reason: error instanceof BffConfigError ? error.message : "The Canvas configuration could not be loaded." };
  }
}

/** Only the credential-key variables (NORTHSTAR_CREDENTIAL_KEY_GENERATION and NORTHSTAR_CREDENTIAL_KEY_G<n>). */
function credentialEnv(env: WorkerEnv): Record<string, string | undefined> {
  const out: Record<string, string | undefined> = {};
  for (const [name, value] of Object.entries(env as unknown as Record<string, unknown>))
    if (typeof value === "string" && /^NORTHSTAR_CREDENTIAL_KEY_(GENERATION|G[1-9][0-9]?)$/.test(name)) out[name] = value;
  return out;
}
