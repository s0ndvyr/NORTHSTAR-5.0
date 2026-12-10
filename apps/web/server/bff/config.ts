import { PROVIDER_RESOURCES, type ProviderResource } from "../../src/domain/canvas-resources";
import { createFixtureCanvas, type FixtureCanvas } from "../fixtures/fixture-canvas";
import { FIXTURE_TENANT_ORIGIN, FIXTURE_TENANT_SCOPE } from "../fixtures/canvas-fixture-data";
import { credentialKeyring, deriveKeys, fromBase64url, type BffKeys, type CredentialKeyring } from "./crypto";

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
/**
 * How NORTHSTAR authenticates to Canvas (5.0.5.4):
 * - "oauth": the institution's developer key, per browser session (5.0.1-5.0.5.3).
 * - "personal-token": the owner's personal Canvas access token, validated and stored encrypted on the server, one per
 *   NORTHSTAR account (owner decision D-5054-01). The browser sends the token once; it is never returned.
 */
export type CanvasAuthMode = "oauth" | "personal-token";

export interface SafeLogEvent {
  at: string; route: string; resource?: string; status: number; errorClass?: string; durationMs?: number; cost?: number | null;
  /** 5.0.5.7 Canvas request trace (canvas-response-classification.ts): safe metadata only, never a header value that authenticates. */
  trace?: string; stage?: string; classification?: string; contentType?: string; edge?: string; ray?: string | null; canvasHeaders?: boolean; userAgentSent?: string;
}

export interface BffConfig {
  mode: BffMode;
  authMode: CanvasAuthMode;
  publicOrigin: string;
  tenantOrigin: string;
  tenantScope: string;
  clientId: string;
  clientSecret: string;
  authorizationRecord: string | null;
  enabledResources: ProviderResource[];
  keys: BffKeys;
  /** Personal-token encryption keys (current and previous generation); null in OAuth mode. */
  credentialKeys: CredentialKeyring | null;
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

export async function createSimulatedConfig(options: { publicOrigin: string; now?: () => Date; log?: (event: SafeLogEvent) => void; perPage?: number; authMode?: CanvasAuthMode } ): Promise<BffConfig> {
  const now = options.now ?? (() => new Date());
  const fixture = createFixtureCanvas({ now, perPage: options.perPage });
  return {
    mode: "simulated", authMode: options.authMode ?? "oauth", publicOrigin: options.publicOrigin, tenantOrigin: FIXTURE_TENANT_ORIGIN, tenantScope: FIXTURE_TENANT_SCOPE,
    clientId: "simulated-client", clientSecret: "simulated-secret", authorizationRecord: null, enabledResources: [...PROVIDER_RESOURCES],
    keys: await deriveKeys(crypto.getRandomValues(new Uint8Array(32))),
    credentialKeys: options.authMode === "personal-token" ? await credentialKeyring({ secret: crypto.getRandomValues(new Uint8Array(32)), generation: 1 }) : null,
    cookieSecure: options.publicOrigin.startsWith("https://"),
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
  const authMode = parseAuthMode(env.NORTHSTAR_CANVAS_AUTH);
  if (authMode === "personal-token" && !/^https:\/\/[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(tenantOrigin)) throw new BffConfigError("NORTHSTAR_CANVAS_ORIGIN must be a lower-case https host without port or path in personal-token mode");
  return {
    mode: "canvas", authMode, publicOrigin, tenantOrigin, tenantScope: new URL(tenantOrigin).host,
    // The OAuth client is not used (and not required) in personal-token mode.
    clientId: authMode === "oauth" ? required("NORTHSTAR_CANVAS_CLIENT_ID") : "", clientSecret: authMode === "oauth" ? required("NORTHSTAR_CANVAS_CLIENT_SECRET") : "",
    credentialKeys: authMode === "personal-token" ? await credentialKeysFromEnv(env) : null,
    authorizationRecord: record && /^[A-Za-z0-9 ._:#/-]{3,120}$/.test(record) ? record : null,
    enabledResources: parseResources(env.NORTHSTAR_CANVAS_RESOURCES), keys: await deriveKeys(secret), cookieSecure: publicOrigin.startsWith("https://"),
    upstreamFetch: (input, init) => fetch(input, init), upstreamTimeoutMs: 20_000, maxResponseBytes: 5_000_000, sessionMaxAgeSeconds: 30 * 86_400,
    now: () => new Date(), log, fixture: null,
  };
}

export function parseAuthMode(value: string | undefined): CanvasAuthMode {
  const mode = value?.trim() || "oauth";
  if (mode !== "oauth" && mode !== "personal-token") throw new BffConfigError("NORTHSTAR_CANVAS_AUTH must be \"oauth\" or \"personal-token\"");
  return mode;
}

/**
 * Credential keys by generation (5.0.5.4 key rotation): NORTHSTAR_CREDENTIAL_KEY_GENERATION = n (default 1) selects the
 * secret NORTHSTAR_CREDENTIAL_KEY_G<n> as the current key; NORTHSTAR_CREDENTIAL_KEY_G<n-1>, when present, opens
 * envelopes sealed before the rotation (they are re-sealed with the current key on their next use). A new generation is
 * a new secret name, so rotating never needs the old value. Missing current key: fail closed.
 */
/** 5.0.5.5: a problem with the personal-token encryption key (missing, malformed or unusable). Its message names the
 * secret, never its value. */
export class CredentialKeyConfigError extends BffConfigError {}

export async function credentialKeysFromEnv(env: Record<string, string | undefined>): Promise<CredentialKeyring> {
  const generationText = env.NORTHSTAR_CREDENTIAL_KEY_GENERATION?.trim() || "1";
  if (!/^[1-9][0-9]?$/.test(generationText)) throw new CredentialKeyConfigError("NORTHSTAR_CREDENTIAL_KEY_GENERATION must be 1-99");
  const generation = Number(generationText);
  const secretOf = (n: number) => { const value = env["NORTHSTAR_CREDENTIAL_KEY_G" + n]?.trim(); if (!value) return null; try { return fromBase64url(value); } catch { throw new CredentialKeyConfigError("NORTHSTAR_CREDENTIAL_KEY_G" + n + " is not base64url"); } };
  const current = secretOf(generation);
  if (!current) throw new CredentialKeyConfigError("NORTHSTAR_CREDENTIAL_KEY_G" + generation + " is required in personal-token mode");
  const previous = generation > 1 ? secretOf(generation - 1) : null;
  try {
    return await credentialKeyring({ secret: current, generation }, previous ? { secret: previous, generation: generation - 1 } : null);
  } catch (error) {
    throw new CredentialKeyConfigError("NORTHSTAR_CREDENTIAL_KEY_G" + generation + (previous ? " or NORTHSTAR_CREDENTIAL_KEY_G" + (generation - 1) : "") + " is not usable: " + (error instanceof Error ? error.message : "the key could not be derived"));
  }
}

export function gateOf(config: BffConfig): { open: boolean; reason: string; authorizationRecord: string | null } {
  if (config.mode === "simulated") return { open: true, reason: "Simulated provider: no Canvas tenant is contacted.", authorizationRecord: null };
  if (!config.authorizationRecord) return { open: false, reason: "Canvas access is gated: the written authorization required by NSX-027 / NS-CAN-011 is not recorded.", authorizationRecord: null };
  return { open: true, reason: "Authorization record " + config.authorizationRecord + " is configured.", authorizationRecord: config.authorizationRecord };
}
