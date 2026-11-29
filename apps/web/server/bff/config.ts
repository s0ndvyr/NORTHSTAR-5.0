import { PROVIDER_RESOURCES, type ProviderResource } from "../../src/domain/canvas-resources";
import { createFixtureCanvas, type FixtureCanvas } from "../fixtures/fixture-canvas";
import { FIXTURE_TENANT_ORIGIN, FIXTURE_TENANT_SCOPE } from "../fixtures/canvas-fixture-data";
import { deriveKeys, fromBase64url, type BffKeys } from "./crypto";

/**
 * BFF configuration (docs/5.0.1/PROVIDER-INTEGRATION-ARCHITECTURE.md section 5).
 *
 * Two modes, never mixed:
 * - "simulated": the deterministic fixture upstream (fixture-canvas.ts). No network, no institution, no real data.
 * - "canvas": a real Canvas tenant. Refuses to start unless every value is present AND the NSX-027 / NS-CAN-011
 *   written authorization record is configured (NORTHSTAR_CANVAS_AUTHORIZATION_RECORD). Without it the authorization
 *   gate is closed: the BFF answers status requests but will not begin OAuth or call Canvas.
 */
export type BffMode = "canvas" | "simulated";

export interface SafeLogEvent { at: string; route: string; resource?: string; status: number; errorClass?: string; durationMs?: number; cost?: number | null }

export interface BffConfig {
  mode: BffMode;
  publicOrigin: string;
  tenantOrigin: string;
  tenantScope: string;
  clientId: string;
  clientSecret: string;
  authorizationRecord: string | null;
  enabledResources: ProviderResource[];
  keys: BffKeys;
  cookieSecure: boolean;
  upstreamFetch: (input: string | URL | Request, init?: RequestInit) => Promise<Response>;
  upstreamTimeoutMs: number;
  maxResponseBytes: number;
  sessionMaxAgeSeconds: number;
  now: () => Date;
  log: (event: SafeLogEvent) => void;
  fixture: FixtureCanvas | null;
}

export class BffConfigError extends Error {}

const HTTPS_ORIGIN = /^https:\/\/[a-z0-9.-]+(:\d+)?$/i;
const ANY_ORIGIN = /^https?:\/\/[a-z0-9.-]+(:\d+)?$/i;

function parseResources(value: string | undefined): ProviderResource[] {
  if (!value) return [...PROVIDER_RESOURCES];
  const list = value.split(",").map(item => item.trim()).filter(Boolean);
  for (const item of list) if (!PROVIDER_RESOURCES.includes(item as ProviderResource)) throw new BffConfigError("Unknown resource in NORTHSTAR_CANVAS_RESOURCES: " + item);
  if (!list.includes("profile")) list.unshift("profile");
  return list as ProviderResource[];
}

export async function createSimulatedConfig(options: { publicOrigin: string; now?: () => Date; log?: (event: SafeLogEvent) => void; perPage?: number } ): Promise<BffConfig> {
  const now = options.now ?? (() => new Date());
  const fixture = createFixtureCanvas({ now, perPage: options.perPage });
  return {
    mode: "simulated", publicOrigin: options.publicOrigin, tenantOrigin: FIXTURE_TENANT_ORIGIN, tenantScope: FIXTURE_TENANT_SCOPE,
    clientId: "simulated-client", clientSecret: "simulated-secret", authorizationRecord: null, enabledResources: [...PROVIDER_RESOURCES],
    keys: await deriveKeys(crypto.getRandomValues(new Uint8Array(32))), cookieSecure: options.publicOrigin.startsWith("https://"),
    upstreamFetch: (input, init) => fixture.fetch(input, init), upstreamTimeoutMs: 10_000, maxResponseBytes: 5_000_000,
    sessionMaxAgeSeconds: 30 * 86_400, now, log: options.log ?? (() => {}), fixture,
  };
}

/** Real-Canvas configuration from environment variables. Secrets come only from the environment, never from files in the repository. */
export async function createCanvasConfigFromEnv(env: Record<string, string | undefined>, log: (event: SafeLogEvent) => void = () => {}): Promise<BffConfig> {
  const required = (name: string) => {
    const value = env[name]?.trim();
    if (!value) throw new BffConfigError(name + " is required for NORTHSTAR_BFF=canvas");
    return value;
  };
  const tenantOrigin = required("NORTHSTAR_CANVAS_ORIGIN").replace(/\/+$/, "");
  const publicOrigin = required("NORTHSTAR_PUBLIC_ORIGIN").replace(/\/+$/, "");
  if (!HTTPS_ORIGIN.test(tenantOrigin)) throw new BffConfigError("NORTHSTAR_CANVAS_ORIGIN must be an https origin");
  if (!ANY_ORIGIN.test(publicOrigin)) throw new BffConfigError("NORTHSTAR_PUBLIC_ORIGIN must be an origin");
  if (!publicOrigin.startsWith("https://") && !/^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(publicOrigin)) throw new BffConfigError("NORTHSTAR_PUBLIC_ORIGIN must be https (http is accepted only for 127.0.0.1/localhost development)");
  const secret = fromBase64url(required("NORTHSTAR_BFF_SECRET"));
  const record = env.NORTHSTAR_CANVAS_AUTHORIZATION_RECORD?.trim() || null;
  return {
    mode: "canvas", publicOrigin, tenantOrigin, tenantScope: new URL(tenantOrigin).host,
    clientId: required("NORTHSTAR_CANVAS_CLIENT_ID"), clientSecret: required("NORTHSTAR_CANVAS_CLIENT_SECRET"),
    authorizationRecord: record && /^[A-Za-z0-9 ._:#/-]{3,120}$/.test(record) ? record : null,
    enabledResources: parseResources(env.NORTHSTAR_CANVAS_RESOURCES), keys: await deriveKeys(secret), cookieSecure: publicOrigin.startsWith("https://"),
    upstreamFetch: (input, init) => fetch(input, init), upstreamTimeoutMs: 20_000, maxResponseBytes: 5_000_000, sessionMaxAgeSeconds: 30 * 86_400,
    now: () => new Date(), log, fixture: null,
  };
}

export function gateOf(config: BffConfig): { open: boolean; reason: string; authorizationRecord: string | null } {
  if (config.mode === "simulated") return { open: true, reason: "Simulated provider: no Canvas tenant is contacted.", authorizationRecord: null };
  if (!config.authorizationRecord) return { open: false, reason: "Canvas access is gated: the written authorization required by NSX-027 / NS-CAN-011 is not recorded.", authorizationRecord: null };
  return { open: true, reason: "Authorization record " + config.authorizationRecord + " is configured.", authorizationRecord: config.authorizationRecord };
}
