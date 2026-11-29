import { BFF_BASE_PATH, BFF_HEADER, parseBffError, parseConnectionStatus, parseReadResponse, type BffConnectionStatus } from "./bff-contract";
import type { ProviderReadRequest } from "./canvas-resources";
import type { ProviderTransport, TransportResult } from "./provider-sync";

/**
 * The ONLY module of the web app that performs network requests (NS-SEC-001 guard, scripts/check-architecture.mjs).
 * It talks exclusively to the same-origin NORTHSTAR BFF (connect-src 'self'); it never contacts Canvas, never holds a
 * provider credential and never builds a provider URL.
 */
const REQUEST_TIMEOUT_MS = 30_000;

type FetchLike = (input: string, init: RequestInit) => Promise<Response>;

async function call(fetcher: FetchLike, path: string, init: RequestInit = {}, signal?: AbortSignal): Promise<Response> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  const onAbort = () => controller.abort();
  signal?.addEventListener("abort", onAbort, { once: true });
  try {
    return await fetcher(BFF_BASE_PATH + path, {
      ...init, credentials: "same-origin", cache: "no-store", redirect: "error", signal: controller.signal,
      headers: { [BFF_HEADER]: "1", accept: "application/json", ...(init.headers ?? {}) },
    });
  } finally {
    clearTimeout(timeout);
    signal?.removeEventListener("abort", onAbort);
  }
}

async function json(response: Response): Promise<unknown> {
  // A static host answers unknown paths with index.html (200, text/html): that is "no BFF", not a provider answer.
  if (!/^application\/json\b/i.test(response.headers.get("content-type") ?? "")) return undefined;
  try { return await response.json(); } catch { return undefined; }
}

export type BridgeProbe = { available: true; status: BffConnectionStatus } | { available: false; reason: "no-bridge" | "offline" | "invalid-response" };

export function createBffClient(fetcher: FetchLike = (input, init) => fetch(input, init)) {
  const transport: ProviderTransport = {
    async read(request: ProviderReadRequest, cursor: string | null, signal?: AbortSignal): Promise<TransportResult> {
      const query = new URLSearchParams({ resource: request.resource });
      const p = request.params;
      if (p.course) query.set("course", p.course);
      if (p.module) query.set("module", p.module);
      if (p.page) query.set("page", p.page);
      if (p.contexts) query.set("contexts", p.contexts.join(","));
      if (p.startDate) query.set("startDate", p.startDate);
      if (p.endDate) query.set("endDate", p.endDate);
      if (cursor) query.set("cursor", cursor);
      let response: Response;
      try {
        response = await call(fetcher, "/provider/read?" + query.toString(), {}, signal);
      } catch (error) {
        const timedOut = error instanceof DOMException && error.name === "AbortError" && !signal?.aborted;
        return { ok: false, status: null, errorClass: timedOut ? "timeout" : "network", retryAfterMs: null, message: timedOut ? "The request timed out" : "The NORTHSTAR bridge could not be reached" };
      }
      const body = await json(response);
      if (response.ok) {
        const parsed = parseReadResponse(body);
        if (!parsed || parsed.resource !== request.resource) return { ok: false, status: response.status, errorClass: body === undefined ? "bridge-unavailable" : "schema", retryAfterMs: null, message: "The bridge returned an unexpected response" };
        return { ok: true, body: parsed.items, next: parsed.next, requestCost: parsed.rate.cost, rateLimitRemaining: parsed.rate.remaining };
      }
      const error = parseBffError(body);
      if (!error) return { ok: false, status: response.status, errorClass: response.status >= 500 ? "server-error" : "bridge-unavailable", retryAfterMs: null, message: "The bridge returned status " + response.status };
      return { ok: false, status: error.status ?? response.status, errorClass: error.class, retryAfterMs: error.retryAfterMs, message: error.message };
    },
  };

  return {
    transport,
    async probe(): Promise<BridgeProbe> {
      let response: Response;
      try { response = await call(fetcher, "/connection"); } catch { return { available: false, reason: "offline" }; }
      const body = await json(response);
      if (body === undefined || response.status === 404) return { available: false, reason: "no-bridge" };
      const status = parseConnectionStatus(body);
      return status ? { available: true, status } : { available: false, reason: "invalid-response" };
    },
    /** Revokes the provider authorization server-side. NORTHSTAR-owned data is untouched. */
    async disconnect(): Promise<boolean> {
      try { const response = await call(fetcher, "/disconnect", { method: "POST" }); return response.ok; } catch { return false; }
    },
    /** Same-origin path the browser navigates to (top level) to begin authorization; the BFF redirects onward. */
    authorizationStartPath(): string { return BFF_BASE_PATH + "/oauth/start"; },
  };
}

export type BffClient = ReturnType<typeof createBffClient>;
