import { parseAiAnswer, parseAiStatus, type AiAnswer, type AiRequestBody, type AiServerStatus } from "./ai-contract";
import { BFF_BASE_PATH, BFF_HEADER, credentialErrorMessage, parseBffError, parseConnectionStatus, parseReadResponse, parseRevocation, type BffConnectionStatus, type CredentialErrorClass, type DisconnectResult } from "./bff-contract";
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

/**
 * "owner-sign-in": the NORTHSTAR server (the 5.0.5 Worker) needs its owner to sign in first.
 * "not-configured": the server answered, but Canvas is not configured there (message says why).
 */
export type BridgeProbe =
  | { available: true; status: BffConnectionStatus }
  | { available: false; reason: "no-bridge" | "offline" | "invalid-response" | "owner-sign-in" | "not-configured"; message?: string };

/**
 * AI availability as the app shows it. "no-server": this host has no NORTHSTAR server (static hosting, development
 * without the Worker); "owner-sign-in": the server needs its owner first; "server": the server's own report.
 */
export type AiAvailability =
  | { kind: "server"; status: AiServerStatus }
  | { kind: "no-server" | "owner-sign-in" | "offline" | "invalid-response" };

export type AiResult = { ok: true; answer: AiAnswer } | { ok: false; reason: string; message: string };

/** Owner sign-in on the NORTHSTAR server. null: this host has no owner sign-in (development and preview). */
export interface ServerOwner { configured: boolean; authenticated: boolean }

/**
 * 5.0.5.4: the answer to saving a personal Canvas token. Success carries the server's status (never the token); a
 * failure carries only an error class, a message for the owner and, when limited, when to retry.
 */
export type TokenConnectResult =
  | { ok: true; status: BffConnectionStatus }
  | { ok: false; errorClass: CredentialErrorClass; message: string; retryAfterMs: number | null };

const CREDENTIAL_ERRORS: CredentialErrorClass[] = ["institution-invalid", "institution-not-allowed", "token-format", "token-rejected", "token-forbidden", "canvas-unavailable", "reauthentication-required", "rate-limited", "gate-closed", "invalid-request", "schema", "owner-auth-required", "network"];

/**
 * The NORTHSTAR server (the northstar-505 Worker) as this app reached it, from GET /health (5.0.5.2). "connected" only
 * when the server answered with its own well-formed identity; a static host's HTML, a 404 or anything malformed is not.
 */
export type ServerHealth =
  | { kind: "connected"; worker: string; version: string }
  | { kind: "no-server" | "offline" | "invalid-response" };

const HEALTH_FIELD = /^[A-Za-z0-9.@_-]{1,64}$/;

const errorOf = (body: unknown): { class?: unknown; message?: unknown } =>
  typeof body === "object" && body !== null && typeof (body as { error?: unknown }).error === "object" && (body as { error: unknown }).error !== null ? (body as { error: { class?: unknown; message?: unknown } }).error : {};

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
    /** Whether this address has a NORTHSTAR server at all, and which version it runs. Public; reveals no data. */
    async health(): Promise<ServerHealth> {
      let response: Response;
      try { response = await call(fetcher, "/health"); } catch { return { kind: "offline" }; }
      const body = await json(response) as { worker?: unknown; version?: unknown; ok?: unknown } | undefined;
      if (body === undefined || response.status === 404) return { kind: "no-server" };
      if (!response.ok || body === null || typeof body !== "object" || body.ok !== true) return { kind: "invalid-response" };
      const { worker, version } = body;
      return typeof worker === "string" && typeof version === "string" && HEALTH_FIELD.test(worker) && HEALTH_FIELD.test(version)
        ? { kind: "connected", worker, version } : { kind: "invalid-response" };
    },
    async probe(): Promise<BridgeProbe> {
      let response: Response;
      try { response = await call(fetcher, "/connection"); } catch { return { available: false, reason: "offline" }; }
      const body = await json(response);
      if (body === undefined || response.status === 404) return { available: false, reason: "no-bridge" };
      if (response.status === 401 && errorOf(body).class === "owner-auth-required") return { available: false, reason: "owner-sign-in" };
      const unavailable = response.status === 503 ? parseBffError(body) : null;
      if (unavailable?.class === "bridge-unavailable") return { available: false, reason: "not-configured", message: unavailable.message };
      const status = parseConnectionStatus(body);
      return status ? { available: true, status } : { available: false, reason: "invalid-response" };
    },
    /**
     * 5.0.5.4 personal-token mode: sends the token ONCE, in the body of a same-origin POST, to the NORTHSTAR server, which
     * validates it with Canvas and stores it encrypted. Nothing here keeps, logs or returns the token; messages are
     * NORTHSTAR's own (credentialErrorMessage), never text from Canvas.
     */
    async connectWithToken(institution: string, token: string, institutionHost: string | null): Promise<TokenConnectResult> {
      let response: Response;
      try {
        response = await call(fetcher, "/credential", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ institution, token }) });
      } catch { return { ok: false, errorClass: "network", message: credentialErrorMessage("network", institutionHost), retryAfterMs: null }; }
      const body = await json(response);
      if (response.ok) {
        const status = parseConnectionStatus(body);
        return status ? { ok: true, status } : { ok: false, errorClass: "schema", message: credentialErrorMessage("schema", institutionHost), retryAfterMs: null };
      }
      const error = errorOf(body) as { class?: unknown; retryAfterMs?: unknown };
      const errorClass = CREDENTIAL_ERRORS.includes(error.class as CredentialErrorClass) ? error.class as CredentialErrorClass
        : response.status === 503 ? "canvas-unavailable" : "invalid-request";
      const retryAfterMs = typeof error.retryAfterMs === "number" && Number.isFinite(error.retryAfterMs) ? error.retryAfterMs : null;
      return { ok: false, errorClass, message: credentialErrorMessage(errorClass, institutionHost), retryAfterMs };
    },
    /** Revokes the provider authorization server-side and reports what Canvas confirmed. NORTHSTAR-owned data is untouched. */
    async disconnect(): Promise<DisconnectResult> {
      try {
        const response = await call(fetcher, "/disconnect", { method: "POST" });
        if (!response.ok) return "failed";
        return parseRevocation(await json(response)) ?? "not-confirmed";
      } catch { return "failed"; }
    },
    async serverOwner(): Promise<ServerOwner | null> {
      try {
        const response = await call(fetcher, "/owner/session");
        const body = await json(response) as Partial<ServerOwner> | undefined;
        return response.ok && body && typeof body.configured === "boolean" && typeof body.authenticated === "boolean" ? { configured: body.configured, authenticated: body.authenticated } : null;
      } catch { return null; }
    },
    /** Owner passphrase sign-in to the NORTHSTAR server. The passphrase goes only to the same-origin server. */
    async ownerLogin(passphrase: string): Promise<{ ok: boolean; message: string }> {
      try {
        const response = await call(fetcher, "/owner/login", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ passphrase }) });
        if (response.ok) return { ok: true, message: "Signed in to this NORTHSTAR server." };
        const message = errorOf(await json(response)).message;
        return { ok: false, message: typeof message === "string" ? message.slice(0, 200) : "Sign-in did not succeed (status " + response.status + ")." };
      } catch { return { ok: false, message: "The NORTHSTAR server could not be reached." }; }
    },
    async ownerLogout(): Promise<boolean> {
      try { return (await call(fetcher, "/owner/logout", { method: "POST" })).ok; } catch { return false; }
    },
    async aiStatus(): Promise<AiAvailability> {
      let response: Response;
      try { response = await call(fetcher, "/ai/status"); } catch { return { kind: "offline" }; }
      const body = await json(response);
      if (body === undefined || response.status === 404) return { kind: "no-server" };
      if (response.status === 401) return { kind: "owner-sign-in" };
      const status = response.ok ? parseAiStatus(body) : null;
      return status ? { kind: "server", status } : { kind: "invalid-response" };
    },
    /** One grounded AI request. Only the fields the user chose are sent (AiRequestBody); never a credential. */
    async aiRespond(request: AiRequestBody, signal?: AbortSignal): Promise<AiResult> {
      let response: Response;
      try {
        response = await call(fetcher, "/ai/respond", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(request) }, signal);
      } catch { return { ok: false, reason: "network", message: "The NORTHSTAR server could not be reached." }; }
      const body = await json(response);
      if (response.ok) {
        const answer = parseAiAnswer(body);
        return answer ? { ok: true, answer } : { ok: false, reason: "invalid-response", message: "The server returned an answer NORTHSTAR could not read." };
      }
      const error = errorOf(body) as { reason?: unknown; class?: unknown; message?: unknown };
      const reason = typeof error.reason === "string" ? error.reason : typeof error.class === "string" ? error.class : "status-" + response.status;
      return { ok: false, reason, message: typeof error.message === "string" ? error.message.slice(0, 300) : "AI is unavailable (status " + response.status + ")." };
    },
    /** Same-origin path the browser navigates to (top level) to begin authorization; the BFF redirects onward. */
    authorizationStartPath(): string { return BFF_BASE_PATH + "/oauth/start"; },
  };
}

export type BffClient = ReturnType<typeof createBffClient>;
