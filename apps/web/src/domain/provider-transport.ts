import { parseAiAnswer, parseAiStatus, type AiAnswer, type AiRequestBody, type AiServerStatus } from "./ai-contract";
import { BFF_BASE_PATH, BFF_HEADER, credentialErrorMessage, parseBffError, parseConnectionStatus, parseReadResponse, parseRevocation, type BffConnectionStatus, type CredentialErrorClass, type DisconnectResult } from "./bff-contract";
import type { ProviderReadRequest } from "./canvas-resources";
import type { ProviderTransport, TransportResult } from "./provider-sync";
import { CANVAS_CLASSIFICATION_LABELS, parseCanvasDiagnosis, type CanvasDiagnosis } from "./canvas-response-classification";
import { newTraceId, type DiagnosticSeverity } from "./diagnostics";
import { recordDiagnosticEvent } from "./diagnostic-hub";
import { REPORT_LIMITS, sanitizeValue, type SafeValue } from "./diagnostic-sanitize";

/**
 * The ONLY module of the web app that performs network requests (NS-SEC-001 guard, scripts/check-architecture.mjs).
 * It talks exclusively to the same-origin NORTHSTAR BFF (connect-src 'self'); it never contacts Canvas, never holds a
 * provider credential and never builds a provider URL.
 */
const REQUEST_TIMEOUT_MS = 30_000;

type FetchLike = (input: string, init: RequestInit) => Promise<Response>;

/** The endpoint as diagnostics name it: the path without its query, plus the Canvas resource of a read. Never a value. */
function endpointOf(path: string): string {
  const [route, query = ""] = path.split("?");
  const resource = new URLSearchParams(query).get("resource");
  return route + (resource && /^[a-z-]{2,30}$/.test(resource) ? " (" + resource + ")" : "");
}

/** Which subsystem a NORTHSTAR server route belongs to, for the event model. */
const subsystemOf = (path: string) => (path.startsWith("/provider/read") ? "canvas-sync" as const : path.startsWith("/credential") ? "canvas-auth" as const : path.startsWith("/health") || path.startsWith("/owner/") ? "worker" as const : "api" as const);

/** The correlation id of the last request (the transport's own; tests and the console use it). */
/** 5.0.5.7: when the NORTHSTAR server last answered this page (any status): a connection failure before it has recovered. */
let lastServerAnswerAt: string | null = null;
export const lastServerAnswer = (): string | null => lastServerAnswerAt;
let lastTrace: string | null = null;
export const lastRequestTrace = (): string | null => lastTrace;

/**
 * Every request of the app goes through here (NS-SEC-002). 5.0.5.7: each carries a new correlation id
 * (x-northstar-trace) and is recorded as a diagnostic event with its endpoint, method, status, timing and outcome — never
 * its body, headers, cookies or query values.
 */
async function call(fetcher: FetchLike, path: string, init: RequestInit = {}, signal?: AbortSignal): Promise<Response> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  const onAbort = () => controller.abort();
  signal?.addEventListener("abort", onAbort, { once: true });
  const trace = newTraceId();
  lastTrace = trace;
  const started = typeof performance !== "undefined" ? performance.now() : Date.now();
  const elapsed = () => Math.round((typeof performance !== "undefined" ? performance.now() : Date.now()) - started);
  const method = (init.method ?? "GET").toUpperCase();
  const endpoint = endpointOf(path);
  try {
    const response = await fetcher(BFF_BASE_PATH + path, {
      ...init, credentials: "same-origin", cache: "no-store", redirect: "error", signal: controller.signal,
      headers: { [BFF_HEADER]: "1", accept: "application/json", "x-northstar-trace": trace, ...(init.headers ?? {}) },
    });
    const status = response.status;
    lastServerAnswerAt = new Date().toISOString();
    const severity: DiagnosticSeverity = status >= 500 ? "error" : status === 429 || status === 403 ? "warning" : status >= 400 ? "info" : "debug";
    const durationMs = elapsed();
    recordDiagnosticEvent({
      severity: durationMs > 5000 && severity === "debug" ? "warning" : severity, subsystem: subsystemOf(path), code: "api.request", trace,
      message: method + " " + endpoint + " → " + status + (durationMs > 5000 ? " (slow)" : ""), outcome: response.ok ? "success" : "failure", durationMs,
      context: { method, endpoint, status, contentType: (response.headers.get("content-type") ?? "").split(";")[0].slice(0, 40) || null, serverTrace: response.headers.get("x-northstar-trace") },
      recoveryKey: "api:" + endpoint,
    });
    return response;
  } catch (error) {
    const timedOut = error instanceof DOMException && error.name === "AbortError" && !signal?.aborted;
    if (!signal?.aborted) recordDiagnosticEvent({
      severity: "error", subsystem: "network", code: timedOut ? "network.timeout" : "network.request-failed", trace, outcome: "failure", durationMs: elapsed(),
      message: method + " " + endpoint + (timedOut ? " timed out after " + REQUEST_TIMEOUT_MS / 1000 + " s" : " could not reach the NORTHSTAR server"),
      context: { method, endpoint, online: typeof navigator !== "undefined" ? navigator.onLine : null, errorName: error instanceof Error ? error.name : "unknown" },
      recoveryKey: "api:" + endpoint,
    });
    throw error;
  } finally {
    clearTimeout(timeout);
    signal?.removeEventListener("abort", onAbort);
  }
}

/** Records a Canvas trace returned by the server (5.0.5.7) as one diagnostic event per stage. */
function recordCanvasDiagnosis(diagnosis: CanvasDiagnosis | null, subsystem: "canvas-auth" | "canvas-sync"): void {
  if (!diagnosis) return;
  for (const stage of diagnosis.stages) {
    const ok = stage.classification === "ok";
    recordDiagnosticEvent({
      severity: ok ? "info" : stage.classification === "canvas-permission" || stage.classification === "not-found" ? "warning" : "error",
      subsystem, code: "canvas.request", trace: diagnosis.trace, outcome: ok ? "success" : "failure", durationMs: stage.durationMs,
      message: "Canvas " + stage.stage + " GET " + stage.resource + " → " + (stage.status ?? "no answer") + ": " + CANVAS_CLASSIFICATION_LABELS[stage.classification],
      context: { stage: stage.stage, resource: stage.resource, method: stage.method, status: stage.status, classification: stage.classification, userAgentSent: stage.userAgentSent, ...(stage.evidence ?? {}) },
      recoveryKey: "canvas:" + stage.resource,
    });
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
  | { ok: true; status: BffConnectionStatus; diagnosis?: CanvasDiagnosis | null }
  | { ok: false; errorClass: CredentialErrorClass; message: string; retryAfterMs: number | null; diagnosis?: CanvasDiagnosis | null };

/**
 * 5.0.5.7: the owner-only server snapshot for the Developer Console, as received (every value sanitized again here), or why
 * it is unavailable. It is a report of observations; the app never takes academic data from it.
 */
export type ServerDiagnosticsResult =
  | { ok: true; snapshot: Record<string, SafeValue>; trace: string | null; durationMs: number }
  | { ok: false; reason: "no-server" | "owner-sign-in" | "offline" | "invalid-response" | "not-supported"; status: number | null };

const CREDENTIAL_ERRORS: CredentialErrorClass[] = ["institution-invalid", "institution-not-allowed", "token-format", "token-rejected", "token-forbidden", "canvas-unavailable", "reauthentication-required", "rate-limited", "gate-closed", "invalid-request", "schema", "owner-auth-required", "network", "encryption-unavailable", "canvas-blocked"];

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
      if (!response.ok) recordCanvasDiagnosis(parseCanvasDiagnosis((body as { diagnosis?: unknown } | undefined)?.diagnosis), "canvas-sync");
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
      } catch {
        recordDiagnosticEvent({ severity: "error", subsystem: "canvas-auth", code: "canvas.connect", outcome: "failure", message: "The token could not be sent: the NORTHSTAR server was not reachable", trace: lastTrace });
        return { ok: false, errorClass: "network", message: credentialErrorMessage("network", institutionHost), retryAfterMs: null };
      }
      const body = await json(response);
      const diagnosis = parseCanvasDiagnosis((body as { diagnosis?: unknown } | undefined)?.diagnosis);
      recordCanvasDiagnosis(diagnosis, "canvas-auth");
      if (response.ok) {
        const status = parseConnectionStatus(body);
        recordDiagnosticEvent({ severity: status ? "info" : "error", subsystem: "canvas-auth", code: "canvas.connect", outcome: status ? "success" : "failure", trace: diagnosis?.trace ?? lastTrace,
          message: status ? "Canvas accepted the personal token; it was saved encrypted on the server" : "The server answered the token save with an unreadable status", recoveryKey: "canvas:connect",
          context: { httpStatus: response.status, credentialState: status?.credential?.state ?? null, credentialProfile: status?.credential?.profile ?? null } });
        return status ? { ok: true, status, diagnosis } : { ok: false, errorClass: "schema", message: credentialErrorMessage("schema", institutionHost), retryAfterMs: null, diagnosis };
      }
      const error = errorOf(body) as { class?: unknown; retryAfterMs?: unknown };
      const errorClass = CREDENTIAL_ERRORS.includes(error.class as CredentialErrorClass) ? error.class as CredentialErrorClass
        : response.status === 503 ? "canvas-unavailable" : "invalid-request";
      const retryAfterMs = typeof error.retryAfterMs === "number" && Number.isFinite(error.retryAfterMs) ? error.retryAfterMs : null;
      recordDiagnosticEvent({ severity: errorClass === "reauthentication-required" || errorClass === "token-format" || errorClass === "institution-invalid" ? "warning" : "error", subsystem: "canvas-auth", code: "canvas.connect", outcome: "failure",
        trace: diagnosis?.trace ?? lastTrace, message: "Token not saved: " + errorClass, recoveryKey: "canvas:connect",
        context: { httpStatus: response.status, errorClass, stages: diagnosis?.stages.length ?? 0, classifications: diagnosis ? [...new Set(diagnosis.stages.map(stage => stage.classification))].join(", ") : null } });
      return { ok: false, errorClass, message: credentialErrorMessage(errorClass, institutionHost), retryAfterMs, diagnosis };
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
        const base = typeof message === "string" ? message.slice(0, 200) : "Sign-in did not succeed (status " + response.status + ").";
        if (response.status !== 401) return { ok: false, message: base };
        // 5.0.6.5: a passphrase changed in GitHub reaches this server only when its deployment runs again. Say when the
        // server last received one, so a pending change is recognisable (the time is not secret; nothing else is shown).
        let setAt: unknown = null;
        try { setAt = (await json(await call(fetcher, "/owner/session")) as { passphraseSetAt?: unknown } | undefined)?.passphraseSetAt; } catch { /* the hint is optional */ }
        const when = typeof setAt === "string" && Number.isFinite(Date.parse(setAt)) ? new Date(setAt).toLocaleString("en-US", { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" }) : null;
        return { ok: false, message: base + (when ? ". This server received its passphrase from GitHub on " + when + "; a passphrase changed in GitHub after that works only after the deployment runs again." : ".") };
      } catch { return { ok: false, message: "The NORTHSTAR server could not be reached." }; }
    },
    /** 5.0.5.7: the owner-only server snapshot (GET /owner/diagnostics). Reads only. */
    async serverDiagnostics(): Promise<ServerDiagnosticsResult> {
      const started = Date.now();
      let response: Response;
      try { response = await call(fetcher, "/owner/diagnostics"); } catch { return { ok: false, reason: "offline", status: null }; }
      const body = await json(response);
      if (body === undefined) return { ok: false, reason: "no-server", status: response.status };
      if (response.status === 401) return { ok: false, reason: "owner-sign-in", status: 401 };
      if (response.status === 404) return { ok: false, reason: "not-supported", status: 404 };
      const snapshot = response.ok ? sanitizeValue(body, 0, REPORT_LIMITS) : null;
      if (!snapshot || typeof snapshot !== "object" || Array.isArray(snapshot) || typeof snapshot.worker !== "string") return { ok: false, reason: "invalid-response", status: response.status };
      return { ok: true, snapshot, trace: response.headers.get("x-northstar-trace"), durationMs: Date.now() - started };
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
