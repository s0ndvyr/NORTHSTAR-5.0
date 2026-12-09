import { createBffClient } from "../src/domain/provider-transport";
import { BFF_HEADER, type BffConnectionStatus } from "../src/domain/bff-contract";
import { createMemoryProviderPersistence } from "../src/domain/provider-persistence";
import { emptyProviderState, markConnection, type ProviderState } from "../src/domain/provider-store";
import type { SyncEnvironment } from "../src/domain/provider-sync";
import { createSimulatedConfig, type BffConfig, type CanvasAuthMode, type SafeLogEvent } from "./bff/config";
import type { CredentialStore } from "./bff/credential-store";
import { createBffHandler, SESSION_COOKIE, type BffHandler } from "./bff/handler";
import type { BffSessionStore } from "./bff/session-store";
import type { FixtureScenario } from "./fixtures/canvas-fixture-data";

/**
 * Test harness (tests only): the real BFF handler over the simulated upstream, a browser-like cookie jar, and the real
 * browser BFF client. Every request goes through Request/Response exactly as in a browser + server deployment.
 */
export const TEST_ORIGIN = "http://127.0.0.1:4173";

export interface Harness {
  config: BffConfig;
  handler: BffHandler;
  client: ReturnType<typeof createBffClient>;
  browserFetch: (input: string, init?: RequestInit) => Promise<Response>;
  logs: SafeLogEvent[];
  cookie(): string | null;
  connect(): Promise<BffConnectionStatus>;
  scenario(name: FixtureScenario): void;
  newBrowser(): ReturnType<typeof createBrowser>;
}

export async function createHarness(options: { now?: () => Date; perPage?: number; sessionStore?: BffSessionStore; authMode?: CanvasAuthMode; credentialStore?: CredentialStore; accountOf?: (request: Request) => string | null; configure?: (config: BffConfig) => void } = {}): Promise<Harness> {
  const logs: SafeLogEvent[] = [];
  const config = await createSimulatedConfig({ publicOrigin: TEST_ORIGIN, now: options.now, log: event => logs.push(event), perPage: options.perPage, authMode: options.authMode });
  options.configure?.(config);
  const handler = createBffHandler(config, { sessionStore: options.sessionStore, credentialStore: options.credentialStore, accountOf: options.accountOf });
  const browser = createBrowser(handler);
  return { config, handler, ...browser, logs, scenario(name) { config.fixture!.setScenario(name); }, newBrowser: () => createBrowser(handler) };
}

/** A browser-like client with its own cookie jar against a shared BFF handler (one jar = one browser profile). */
export function createBrowser(handler: BffHandler) {
  let jar: string | null = null;
  const browserFetch = async (input: string, init: RequestInit = {}) => {
    const headers = new Headers(init.headers);
    if (jar) headers.set("cookie", SESSION_COOKIE + "=" + jar);
    if (!headers.has("sec-fetch-site")) headers.set("sec-fetch-site", "same-origin");
    const response = await handler(new Request(new URL(input, TEST_ORIGIN), { ...init, headers }));
    const setCookie = response.headers.get("set-cookie");
    if (setCookie) {
      const match = setCookie.match(new RegExp("^" + SESSION_COOKIE + "=([^;]*)"));
      jar = match && match[1] && !/Max-Age=0/.test(setCookie) ? match[1] : null;
    }
    return response;
  };
  const client = createBffClient((input, init) => browserFetch(input, init));
  return {
    client, browserFetch,
    cookie: () => jar,
    async connect(): Promise<BffConnectionStatus> {
      // Top-level navigation to /oauth/start, then follow the redirect to the callback, as a browser would.
      const start = await browserFetch("/api/northstar/v1/oauth/start", { headers: { "sec-fetch-site": "none" } });
      const location = start.headers.get("location");
      if (start.status !== 302 || !location) throw new Error("oauth start did not redirect");
      const callback = await browserFetch(location);
      if (callback.headers.get("location") !== "/integrations/canvas?canvas=connected") throw new Error("oauth callback failed: " + callback.headers.get("location"));
      const probe = await client.probe();
      if (!probe.available) throw new Error("bridge unavailable");
      return probe.status;
    },
  };
}

export function connectionFrom(status: BffConnectionStatus, now: string): NonNullable<ProviderState["connection"]> {
  return {
    provider: "canvas", mode: status.mode, tenantScope: status.tenantScope!, tenantOrigin: status.tenantOrigin!, state: status.state === "connected" ? "connected" : status.state === "needs-reauthorization" ? "needs-reauthorization" : "disconnected",
    userExternalId: status.user?.externalId ?? null, userName: status.user?.name ?? null, connectedAt: status.connectedAt ?? now, disconnectedAt: null,
    grantedResources: status.grantedResources,
  };
}

export async function connectedEnvironment(options: { now?: () => Date; perPage?: number; online?: () => boolean } = {}) {
  const now = options.now ?? (() => new Date("2026-11-29T15:00:00Z"));
  const harness = await createHarness({ now, perPage: options.perPage });
  const status = await harness.connect();
  const persistence = createMemoryProviderPersistence(markConnection(emptyProviderState(), connectionFrom(status, now().toISOString()), now().toISOString()));
  const sleeps: number[] = [];
  const env: SyncEnvironment = {
    transport: harness.client.transport,
    update: updater => persistence.update(updater),
    now, sleep: async ms => { sleeps.push(ms); }, random: () => 0.5, isOnline: options.online ?? (() => true), holder: "tab-a",
  };
  return { harness, persistence, env, sleeps, now };
}

export { BFF_HEADER };
