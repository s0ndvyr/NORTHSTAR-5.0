import { BffConfigError, createCanvasConfigFromEnv, createSimulatedConfig, type BffConfig, type SafeLogEvent } from "../../web/server/bff/config";
import { deriveKeys, fromBase64url } from "../../web/server/bff/crypto";
import { createBffHandler, type BffHandler } from "../../web/server/bff/handler";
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
  const key = JSON.stringify([env.NORTHSTAR_BFF_MODE, publicOrigin, env.NORTHSTAR_CANVAS_ORIGIN, env.NORTHSTAR_CANVAS_CLIENT_ID, env.NORTHSTAR_CANVAS_RESOURCES, env.NORTHSTAR_CANVAS_AUTHORIZATION_RECORD, env.NORTHSTAR_BFF_SECRET?.length, env.NORTHSTAR_CANVAS_CLIENT_SECRET?.length]);
  if (cached?.key !== key) cached = { key, setup: build(env, publicOrigin, log) };
  return cached.setup;
}

async function build(env: WorkerEnv, publicOrigin: string, log: (event: SafeLogEvent) => void): Promise<BffSetup> {
  const mode = (env.NORTHSTAR_BFF_MODE ?? "off").trim() || "off";
  const sessionStore = createD1SessionStore(env.DB);
  try {
    if (mode === "off") return { kind: "off", reason: "Canvas is not configured on this NORTHSTAR server." };
    if (!env.NORTHSTAR_BFF_SECRET) return { kind: "misconfigured", reason: "The server secret is not configured." };
    if (mode === "simulated") {
      if (!LOCAL_ORIGIN.test(publicOrigin)) return { kind: "misconfigured", reason: "The simulated provider is available only for local qualification." };
      const config = await createSimulatedConfig({ publicOrigin, log });
      // Keys from the Worker secret (not random per isolate) so sealed tokens in D1 open in every isolate.
      config.keys = await deriveKeys(fromBase64url(env.NORTHSTAR_BFF_SECRET));
      return { kind: "ready", handler: createBffHandler(config, { sessionStore }), config };
    }
    if (mode === "canvas") {
      const config = await createCanvasConfigFromEnv({
        NORTHSTAR_CANVAS_ORIGIN: env.NORTHSTAR_CANVAS_ORIGIN, NORTHSTAR_PUBLIC_ORIGIN: publicOrigin,
        NORTHSTAR_CANVAS_CLIENT_ID: env.NORTHSTAR_CANVAS_CLIENT_ID, NORTHSTAR_CANVAS_CLIENT_SECRET: env.NORTHSTAR_CANVAS_CLIENT_SECRET,
        NORTHSTAR_BFF_SECRET: env.NORTHSTAR_BFF_SECRET, NORTHSTAR_CANVAS_RESOURCES: env.NORTHSTAR_CANVAS_RESOURCES || undefined,
        NORTHSTAR_CANVAS_AUTHORIZATION_RECORD: env.NORTHSTAR_CANVAS_AUTHORIZATION_RECORD || undefined,
      }, log);
      return { kind: "ready", handler: createBffHandler(config, { sessionStore }), config };
    }
    return { kind: "misconfigured", reason: "Unknown NORTHSTAR_BFF_MODE." };
  } catch (error) {
    return { kind: "misconfigured", reason: error instanceof BffConfigError ? error.message : "The Canvas configuration could not be loaded." };
  }
}
