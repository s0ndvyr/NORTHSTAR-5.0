import { BFF_BASE_PATH, BFF_CONTRACT_VERSION, BFF_HEADER, type BffConnectionStatus, type BffEncryptionStatus, type BffReadResponse, type RevocationResult } from "../../src/domain/bff-contract";
import { scopeKeyOf, validateReadRequest, type ProviderReadRequest } from "../../src/domain/canvas-resources";
import type { ProviderErrorClass } from "../../src/domain/provider-store";
import { FIXTURE_SCENARIOS, type FixtureScenario } from "../fixtures/canvas-fixture-data";
import { canvasScopesFor, canvasUrlFor, nextLinkFrom, validateNextLink } from "./canvas-allowlist";
import { gateOf, type BffConfig } from "./config";
import { constantTimeEqual, credentialKeyGenerationOf, credentialSelfTest, openCredential, openJson, pkceChallenge, sealCredential, pkceVerifier, randomToken, redact, sealJson, signValue, verifyValue } from "./crypto";
import { createMemorySessionStore, type BffSessionRecord, type BffSessionStore } from "./session-store";
import { createMemoryCredentialStore, normalizeInstitutionOrigin, plausibleToken, type CanvasCredentialRecord, type CredentialStore } from "./credential-store";
import { classifyCanvasResponse, type CanvasClassification, type CanvasDiagnosis, type CanvasTraceStage } from "../../src/domain/canvas-response-classification";
import { isTraceId, newTraceId } from "../../src/domain/diagnostics";

/**
 * 5.0.5.7 per-request context: the correlation id (x-northstar-trace, validated, else generated) and the User-Agent the
 * requesting browser sent, which is forwarded to the configured Canvas origin only (owner decision D-5057-03).
 */
export interface RequestContext { trace: string; userAgent: string | null }
export const TRACE_HEADER = "x-northstar-trace";
/** Sent to Canvas when the browser sent no usable User-Agent. */
export const FALLBACK_USER_AGENT = "NORTHSTAR-bff/5.0";

/** The browser's User-Agent if it is printable ASCII and at most 256 characters; otherwise null. */
export function forwardableUserAgent(value: string | null): string | null {
  if (!value) return null;
  const trimmed = value.trim();
  return trimmed.length > 0 && trimmed.length <= 256 && /^[\x20-\x7e]+$/.test(trimmed) ? trimmed : null;
}

/**
 * Headers for one outbound request (D-5057-03): any User-Agent already present is removed; the configured Canvas origin
 * (exactly, scheme + host + port) gets the browser's User-Agent or the fixed fallback; every other host gets none.
 */
export function outboundHeaders(init: HeadersInit | undefined, target: URL, tenantOrigin: string, userAgent: string | null): Headers {
  const headers = new Headers(init ?? {});
  headers.delete("user-agent");
  if (target.origin === tenantOrigin) headers.set("user-agent", userAgent ?? FALLBACK_USER_AGENT);
  return headers;
}

export function requestContextOf(request: Request): RequestContext {
  const incoming = request.headers.get(TRACE_HEADER);
  return { trace: isTraceId(incoming) ? incoming : newTraceId(), userAgent: forwardableUserAgent(request.headers.get("user-agent")) };
}

/** Reads at most `max` characters of a body for classification only; the text is never stored or returned. */
async function sampleBody(response: Response, max = 4096): Promise<string> {
  try { return (await readCapped(response, 65_536))?.slice(0, max) ?? ""; } catch { return ""; }
}

/**
 * NORTHSTAR backend-for-frontend (NS-SEC-002, NS-SEC-003, NS-CAI-009, CAI-DEC-02): the narrowly scoped server-side
 * boundary for every Canvas operation. A standard (Request) => Response handler with no runtime-specific API, mounted
 * by the development/preview adapter (vite-plugin.ts) and portable to the host chosen in 5.0.6 (D-4).
 *
 * Routes (all under /api/northstar/v1):
 *   GET  /connection           connection and gate status (no secrets)
 *   GET  /oauth/start          begins OAuth 2.0 authorization (top-level navigation; gate must be open)
 *   GET  /oauth/callback       validates state, exchanges the code, seals tokens, rotates the session
 *   POST /disconnect           revokes the provider token (best effort) and forgets it
 *   GET  /provider/read        one allowlisted read-only Canvas GET, one page at a time
 *   POST /simulated/scenario   simulated mode only: switch the fixture scenario (tests/demos)
 *   GET  /simulated/requests   simulated mode only: the requests the fixture tenant received (method, path, query)
 *
 * Controls: exact route and method allowlist; custom-header CSRF defence and Origin/Sec-Fetch-Site checks; HttpOnly
 * session cookie; sealed tokens; refresh before expiry and once after a 401; one upstream request per session at a
 * time; bounded upstream time and response size; next links validated and signed; no-store responses; redacted logs.
 *
 * Sessions live in a BffSessionStore (session-store.ts): in memory for development and preview, D1 in the 5.0.5 Worker.
 * The handler reads a record, changes it and writes it back; it keeps no session state of its own.
 */
export const SESSION_COOKIE = "northstar_bff_session";
const OAUTH_STATE_TTL_MS = 10 * 60_000;
const TOKEN_REFRESH_MARGIN_MS = 120_000;

interface SealedTokens { accessToken: string; refreshToken: string | null; expiresAt: number }
/**
 * Result of a refresh (5.0.5.3 G-1). Only a definitive answer from Canvas's token endpoint (400 or 401, e.g.
 * `invalid_grant`: revoked, expired or replaced refresh token) ends the authorization. A temporary failure (5xx, 429,
 * timeout, network) keeps the sealed tokens so the next attempt can succeed: a Canvas outage must not force the owner
 * to authorize again.
 */
type RefreshResult = { kind: "renewed"; tokens: SealedTokens } | { kind: "rejected" } | { kind: "unavailable"; status: number };

type SessionRecord = BffSessionRecord;

/** How a read authenticates to Canvas: an OAuth browser session, or the account's personal token (5.0.5.4). */
interface ReadAuth {
  /** Binds pagination cursors to the session or account that obtained them. */
  binding: string;
  credential(): Promise<{ ok: true; token: string } | { ok: false; response: Response }>;
  /** After a 401: a renewed token to retry with, a response to return, or null (the authorization has ended). */
  afterUnauthorized(): Promise<{ retry: string } | { response: Response } | null>;
  /** Canvas refused the credential for good (401). */
  invalidate(): Promise<void>;
}

export interface BffHandler {
  (request: Request): Promise<Response>;
  /** Number of sessions held (tests). */
  sessionCount(): Promise<number>;
  /**
   * 5.0.5.7 Developer Console: the Canvas side of the server's state for one account. Reads only; never the token, the
   * ciphertext or a key. Used by the Worker's owner-only /owner/diagnostics route.
   */
  serverDiagnostics(accountId: string): Promise<BffServerDiagnostics>;
}

export interface BffServerDiagnostics {
  mode: BffConfig["mode"];
  authMode: BffConfig["authMode"];
  gate: { open: boolean; reason: string };
  tenantHost: string;
  enabledResources: number;
  encryption: BffEncryptionStatus | null;
  credentialState: "none" | "active" | "invalid" | "unreadable" | "other-host" | "not-applicable";
  credentialSavedAt: string | null;
  credentialValidatedAt: string | null;
  credentialProfile: "available" | "unavailable" | null;
  credentialKeyGeneration: number | null;
  userAgentPolicy: string;
}

export interface BffHandlerOptions {
  /** Where sessions are kept. Defaults to memory (development, preview, tests). */
  sessionStore?: BffSessionStore;
  /** 5.0.5.4 personal-token mode: where encrypted credentials are kept. Defaults to memory. */
  credentialStore?: CredentialStore;
  /**
   * 5.0.5.4: the NORTHSTAR account a request belongs to, or null (refused). The Worker has one account, the owner, and
   * authenticates it before the handler runs. Development, preview and tests default to one local account.
   */
  accountOf?: (request: Request) => string | null;
}

/** 5.0.5.4: failed token validations allowed per account per window before attempts are refused (in addition to the Worker's own limit). */
const CREDENTIAL_FAILURE_LIMIT = 5;
const CREDENTIAL_FAILURE_WINDOW_MS = 15 * 60_000;
const MAX_CREDENTIAL_BODY = 4096;
const MAX_PROFILE_BYTES = 65_536;

const JSON_HEADERS = { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", "x-content-type-options": "nosniff", "referrer-policy": "no-referrer" };

function jsonResponse(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), { status, headers: { ...JSON_HEADERS, ...headers } });
}

function errorResponse(errorClass: ProviderErrorClass, status: number, message: string, upstreamStatus: number | null = null, retryAfterMs: number | null = null, diagnosis: CanvasDiagnosis | null = null): Response {
  return jsonResponse({ error: { class: errorClass, status: upstreamStatus, retryAfterMs, message }, ...(diagnosis ? { diagnosis } : {}) }, status);
}

/** Reads at most `max` bytes of a body; null when it is longer (the rest is not read). */
/** How Canvas answered one personal-token validation GET (5.0.5.6). */
type ValidationProbe =
  | { kind: "ok"; body: unknown } | { kind: "unauthorized" } | { kind: "forbidden" } | { kind: "throttled" }
  | { kind: "unavailable" } | { kind: "schema" } | { kind: "unreachable"; timeout: boolean }
  /** 5.0.5.7: refused before Canvas judged the token (block page, security service) or an unclassifiable 403. */
  | { kind: "blocked" };

/** The identity in a users/self/profile answer, or null when it has no valid Canvas user id (none is ever invented). */
function profileIdentity(profile: unknown): { externalId: string; name: string | null } | null {
  if (typeof profile !== "object" || profile === null) return null;
  const { id, name: rawName } = profile as Record<string, unknown>;
  if (!(typeof id === "string" && /^[0-9]{1,24}$/.test(id)) && !(typeof id === "number" && Number.isSafeInteger(id) && id > 0)) return null;
  const name = typeof rawName === "string" ? rawName.replace(/[\u0000-\u001f<>]/g, "").trim().slice(0, 120) || null : null;
  return { externalId: String(id), name };
}

async function readCapped(response: Response, max: number): Promise<string | null> {
  if (!response.body) return "";
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > max) { await reader.cancel().catch(() => {}); return null; }
    chunks.push(value);
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
  return new TextDecoder().decode(bytes);
}

function redirect(location: string, headers: Record<string, string> = {}): Response {
  return new Response(null, { status: 302, headers: { location, "cache-control": "no-store", "referrer-policy": "no-referrer", ...headers } });
}

function readCookie(request: Request, name: string): string | null {
  const header = request.headers.get("cookie") ?? "";
  for (const part of header.split(";")) {
    const [key, ...rest] = part.trim().split("=");
    if (key === name) return rest.join("=") || null;
  }
  return null;
}

function retryAfterMs(response: Response): number | null {
  const value = response.headers.get("retry-after");
  if (!value) return null;
  const seconds = Number(value);
  if (Number.isFinite(seconds) && seconds >= 0) return Math.min(seconds * 1000, 600_000);
  const date = Date.parse(value);
  return Number.isFinite(date) ? Math.max(0, Math.min(date - Date.now(), 600_000)) : null;
}

function numberHeader(response: Response, name: string): number | null {
  const value = Number(response.headers.get(name));
  return response.headers.has(name) && Number.isFinite(value) ? value : null;
}

export function createBffHandler(config: BffConfig, options: BffHandlerOptions = {}): BffHandler {
  const sessions = options.sessionStore ?? createMemorySessionStore();
  const credentials = options.credentialStore ?? createMemoryCredentialStore();
  const accountOf = options.accountOf ?? (() => "local-owner");
  const credentialFailures = new Map<string, number[]>();
  /** One upstream request per session at a time, within this process or isolate. */
  const queues = new Map<string, Promise<unknown>>();

  const cookie = (value: string, maxAge: number) =>
    [SESSION_COOKIE + "=" + value, "Path=" + BFF_BASE_PATH, "HttpOnly", "SameSite=Lax", "Max-Age=" + maxAge, config.cookieSecure ? "Secure" : ""].filter(Boolean).join("; ");

  async function session(request: Request): Promise<SessionRecord | null> {
    const id = readCookie(request, SESSION_COOKIE);
    if (!id || !/^[A-Za-z0-9_-]{20,100}$/.test(id)) return null;
    const record = await sessions.get(id);
    if (!record) return null;
    if (config.now().getTime() - record.createdAt > config.sessionMaxAgeSeconds * 1000) {
      // An expired session's grant is revoked at Canvas before it is forgotten (best effort; 5.0.5.3 G-5).
      await revokeGrant(record).catch(() => "not-confirmed");
      await sessions.delete(id);
      return null;
    }
    return record;
  }

  async function newSession(): Promise<SessionRecord> {
    const record: SessionRecord = { id: randomToken(32), createdAt: config.now().getTime(), oauthState: null, sealedTokens: null, user: null, connectedAt: null, needsReauthorization: false };
    await sessions.put(record);
    return record;
  }

  function statusOf(record: SessionRecord | null): BffConnectionStatus {
    const connected = Boolean(record?.sealedTokens) && !record?.needsReauthorization;
    return {
      bridge: "northstar-bff", contractVersion: BFF_CONTRACT_VERSION, mode: config.mode, gate: gateOf(config),
      state: connected ? "connected" : record?.needsReauthorization ? "needs-reauthorization" : "disconnected",
      tenantScope: config.tenantScope, tenantOrigin: config.tenantOrigin, user: connected ? record!.user : null,
      grantedResources: connected ? config.enabledResources : [], connectedAt: connected ? record!.connectedAt : null,
      authMode: "oauth", credential: null,
    };
  }

  // ---- 5.0.5.4 personal-token mode (owner decision D-5054-01) ------------------------------------------------------

  /** The ciphertext is bound to its account and to the Canvas host it was validated against. */
  const credentialAad = (accountId: string, tenantOrigin: string) => "canvas-personal-token|" + accountId + "|" + tenantOrigin;
  const credentialEvent = (outcome: string, status: number) => config.log({ at: config.now().toISOString(), route: "credential", status, errorClass: outcome });
  const credentialError = (errorClass: string, status: number, message: string, retryAfterMs: number | null = null, diagnosis: CanvasDiagnosis | null = null) =>
    jsonResponse({ error: { class: errorClass, status: null, retryAfterMs, message }, ...(diagnosis ? { diagnosis } : {}) }, status);

  /**
   * 5.0.5.7: one GET to Canvas with the token, the forwarded User-Agent (upstream() adds it for the Canvas origin only),
   * classified from evidence and recorded as a trace stage (SafeLogEvent; the Worker writes it to its audit log).
   */
  async function canvasGet(token: string, url: URL, ctx: RequestContext, stage: CanvasTraceStage["stage"], resource: string, stages: CanvasTraceStage[]):
    Promise<{ response: Response; classification: CanvasClassification; sample: string } | { error: "timeout" | "network" }> {
    const started = Date.now();
    const record = (status: number | null, classification: CanvasClassification, evidence: CanvasTraceStage["evidence"]) => {
      const entry: CanvasTraceStage = { stage, resource, method: "GET", status, classification, durationMs: Date.now() - started, evidence, userAgentSent: ctx.userAgent ? "browser" : "fallback" };
      stages.push(entry);
      config.log({ at: config.now().toISOString(), route: "canvas-request", resource, status: status ?? 0, errorClass: classification === "ok" ? undefined : classification, durationMs: entry.durationMs, trace: ctx.trace, stage, classification,
        contentType: evidence?.contentType, edge: evidence?.edge, ray: evidence?.ray ?? null, canvasHeaders: evidence?.canvasHeaders, userAgentSent: entry.userAgentSent });
    };
    let response: Response;
    try {
      response = await upstream(url, { method: "GET", headers: { authorization: "Bearer " + token, accept: "application/json+canvas-string-ids, application/json" } }, ctx);
    } catch (error) {
      const timeout = error instanceof DOMException && error.name === "AbortError";
      record(null, timeout ? "timeout" : "network", null);
      return { error: timeout ? "timeout" : "network" };
    }
    // A success body is read by the caller; only failures are sampled (at most 4 KiB, for classification only).
    const sample = response.ok ? "" : await sampleBody(response);
    const { classification, evidence } = classifyCanvasResponse(response.status, response.headers, sample);
    record(response.status, response.ok && classification === "unexpected-content" ? "unexpected-content" : classification, evidence);
    return { response, classification, sample };
  }

  /**
   * 5.0.5.5 encryption preflight. Before any token is entered, the status reports whether this server can actually
   * encrypt and authenticate-decrypt with its configured key (a throw-away self-test; no Canvas request, no secret
   * returned or logged). A success is remembered for this configuration; a failure is re-checked on the next request.
   */
  let encryptionCheck: Promise<BffEncryptionStatus> | null = null;
  function encryptionStatus(): Promise<BffEncryptionStatus> {
    encryptionCheck ??= (async () => {
      const ring = config.credentialKeys;
      const ready = ring ? await credentialSelfTest(ring, "canvas-personal-token|preflight|" + config.tenantOrigin) : false;
      if (!ready) { encryptionCheck = null; credentialEvent("encryption-not-ready", 503); }
      return { ready, keyGeneration: ring ? ring.current.generation : null, previousKey: Boolean(ring?.previous) };
    })();
    return encryptionCheck;
  }

  async function tokenStatus(record: CanvasCredentialRecord | null): Promise<BffConnectionStatus> {
    const connected = record?.state === "active" && record.tenantOrigin === config.tenantOrigin;
    return {
      bridge: "northstar-bff", contractVersion: BFF_CONTRACT_VERSION, mode: config.mode, gate: gateOf(config),
      state: connected ? "connected" : record ? "needs-reauthorization" : "disconnected",
      tenantScope: config.tenantScope, tenantOrigin: config.tenantOrigin, user: connected ? record!.user : null,
      grantedResources: connected ? config.enabledResources : [], connectedAt: connected ? record!.savedAt : null,
      authMode: "personal-token",
      credential: record ? {
        state: connected ? "active" : record.state === "active" ? "unreadable" : record.state, savedAt: record.savedAt, validatedAt: record.validatedAt, stateChangedAt: record.stateChangedAt,
        // Which key generation the stored envelope depends on (read from its key id; nothing is decrypted).
        keyGeneration: config.credentialKeys ? credentialKeyGenerationOf(config.credentialKeys, record.envelope) : null,
        // 5.0.5.6: whether Canvas shared the profile when the token was saved (no identity is stored when it did not).
        profile: record.user ? "available" : "unavailable",
      } : null,
      encryption: await encryptionStatus(),
    };
  }

  /** Failed validations in the current window for this account (development/preview limiter; the Worker adds a durable one). */
  function recentFailures(accountId: string): number[] {
    const now = config.now().getTime();
    const list = (credentialFailures.get(accountId) ?? []).filter(at => now - at < CREDENTIAL_FAILURE_WINDOW_MS);
    credentialFailures.set(accountId, list);
    return list;
  }

  /** The account's personal token, opened server-side for one read. The token never leaves this function's caller. */
  function tokenAuth(accountId: string): ReadAuth {
    return {
      // The whole account id (never truncated): a cursor signed for one account must not verify for another.
      binding: "acct:" + accountId,
      async credential() {
        const record = await credentials.get(accountId);
        if (!record || record.state !== "active" || !record.envelope) return { ok: false, response: errorResponse("unauthorized", 401, "Connect Canvas with a personal access token first") };
        // The token is sent only to the host it was validated against; a changed server configuration never redirects it.
        if (record.tenantOrigin !== config.tenantOrigin) return { ok: false, response: errorResponse("unauthorized", 401, "The saved token belongs to a different Canvas address; connect again") };
        const opened = await openCredential(config.credentialKeys!, record.envelope, credentialAad(accountId, record.tenantOrigin));
        if (!opened.ok) {
          record.state = "unreadable";
          record.stateChangedAt = config.now().toISOString();
          await credentials.put(record);
          credentialEvent("decrypt-failed:" + opened.reason, 500);
          return { ok: false, response: errorResponse("unauthorized", 401, "The saved Canvas token could not be decrypted; connect again") };
        }
        if (opened.needsRotation) {
          // Lazy re-encryption after a key rotation: the next read finds it under the current key.
          record.envelope = await sealCredential(config.credentialKeys!, opened.plaintext, credentialAad(accountId, record.tenantOrigin));
          await credentials.put(record);
          credentialEvent("re-encrypted", 200);
        }
        return { ok: true, token: opened.plaintext };
      },
      // A personal token cannot be refreshed.
      async afterUnauthorized() { return null; },
      async invalidate() {
        const record = await credentials.get(accountId);
        if (!record) return;
        // Canvas refused the token for good: erase the ciphertext, keep only what the owner needs to see why.
        record.envelope = null;
        record.state = "invalid";
        record.stateChangedAt = config.now().toISOString();
        await credentials.put(record);
        credentialEvent("revoked-detected", 401);
      },
    };
  }

  /** One approved validation GET with the candidate token, classified as Canvas documents its answers (5.0.5.6). */
  async function validationProbe(token: string, url: URL, ctx: RequestContext, resource: string, stages: CanvasTraceStage[]): Promise<ValidationProbe> {
    const answer = await canvasGet(token, url, ctx, "validate", resource, stages);
    if ("error" in answer) return { kind: "unreachable", timeout: answer.error === "timeout" };
    const { response, classification } = answer;
    // 5.0.5.7: from evidence, not from the status alone (canvas-response-classification.ts).
    if (classification === "credential-rejected" || classification === "canvas-authentication") return { kind: "unauthorized" };
    if (classification === "throttled") return { kind: "throttled" };
    if (classification === "canvas-permission") return { kind: "forbidden" };
    if (response.status === 403 || classification === "upstream-html-block" || classification === "proxy-security-block") return { kind: "blocked" };
    if (!response.ok) return { kind: "unavailable" };
    const text = /json/i.test(response.headers.get("content-type") ?? "") ? await readCapped(response, MAX_PROFILE_BYTES) : null;
    if (text === null) return { kind: "schema" };
    try { return { kind: "ok", body: JSON.parse(text.replace(/^while\(1\);/, "")) as unknown }; } catch { return { kind: "schema" }; }
  }

  /** POST /credential: validate a personal token with Canvas, then store it encrypted. Returns the status, never the token. */
  async function saveCredential(request: Request, ctx: RequestContext): Promise<Response> {
    const stages: CanvasTraceStage[] = [];
    const diagnosis = (): CanvasDiagnosis | null => (stages.length ? { trace: ctx.trace, stages: [...stages] } : null);
    if (!trustedAppRequest(request)) return credentialError("invalid-request", 403, "Request not accepted");
    if (!gateOf(config).open) return credentialError("gate-closed", 403, gateOf(config).reason);
    // 5.0.5.5: never accept a token the server could not encrypt; checked before the body is read or Canvas contacted.
    if (!(await encryptionStatus()).ready) return credentialError("encryption-unavailable", 503, "Encryption is not ready on this server. Nothing was sent to Canvas or saved.");
    const accountId = accountOf(request);
    if (!accountId) return credentialError("owner-auth-required", 401, "Sign in to this NORTHSTAR server first");
    if (!(request.headers.get("content-type") ?? "").startsWith("application/json")) return credentialError("invalid-request", 415, "JSON required");
    const text = await request.text();
    if (text.length > MAX_CREDENTIAL_BODY) return credentialError("invalid-request", 413, "Request too large");
    let body: { institution?: unknown; token?: unknown };
    try { body = JSON.parse(text) as typeof body; } catch { return credentialError("invalid-request", 400, "JSON required"); }
    if (typeof body !== "object" || body === null) return credentialError("invalid-request", 400, "JSON required");
    const origin = normalizeInstitutionOrigin(body.institution);
    if (!origin) return credentialError("institution-invalid", 400, "Enter your school's Canvas address");
    // SSRF boundary: the token is only ever sent to the one Canvas host this server is configured for.
    if (origin !== config.tenantOrigin) { credentialEvent("institution-refused", 400); return credentialError("institution-not-allowed", 400, "This server is configured for " + config.tenantScope + " only"); }
    if (!plausibleToken(body.token)) return credentialError("token-format", 400, "That is not a Canvas access token");
    const token = body.token;
    if (recentFailures(accountId).length >= CREDENTIAL_FAILURE_LIMIT) { credentialEvent("rate-limited", 429); return credentialError("rate-limited", 429, "Too many attempts", CREDENTIAL_FAILURE_WINDOW_MS); }
    const failed = (errorClass: string, status: number, message: string, outcome: string) => {
      recentFailures(accountId).push(config.now().getTime());
      credentialEvent(outcome, status);
      return credentialError(errorClass, status, message, null, diagnosis());
    };
    // 5.0.5.6: Canvas answers 401 to a token it does not accept, and 403 to an accepted token that may not read one
    // resource (role or account policy, or the token's scope); "403 Forbidden (Rate Limit Exceeded)" is throttling. So
    // the token is authenticated by Canvas accepting it on an approved read: the profile when it is permitted, otherwise
    // one page of the allowlisted courses list, then of the own enrollments. Only those approved GETs are made, and
    // nothing is saved unless Canvas accepted the token on one of them.
    const outcome = (answer: ValidationProbe, resource: string): Response => {
      if (answer.kind === "unauthorized") return failed("token-rejected", 401, "Canvas did not accept this token", "validation-failed");
      if (answer.kind === "throttled") { credentialEvent("validation-throttled", 429); return credentialError("rate-limited", 429, "Canvas is limiting requests; nothing was saved", CREDENTIAL_FAILURE_WINDOW_MS, diagnosis()); }
      if (answer.kind === "unreachable") { credentialEvent(answer.timeout ? "validation-timeout" : "validation-network", 504); return credentialError(answer.timeout ? "canvas-unavailable" : "network", 504, "Canvas could not be reached; nothing was saved", null, diagnosis()); }
      if (answer.kind === "schema") { credentialEvent("validation-schema", 502); return credentialError("schema", 502, "Canvas answered the " + resource + " check unexpectedly; nothing was saved", null, diagnosis()); }
      credentialEvent("validation-unavailable", 502);
      return credentialError("canvas-unavailable", 502, "Canvas could not check the token; nothing was saved", null, diagnosis());
    };
    const profile = await validationProbe(token, canvasUrlFor({ resource: "profile", params: {} }, config.tenantOrigin), ctx, "profile", stages);
    let user: CanvasCredentialRecord["user"] = null;
    let profileUnavailable: "forbidden" | "unreadable" | null = null;
    let blocked = false;
    if (profile.kind === "ok") {
      user = profileIdentity(profile.body);
      if (!user) profileUnavailable = "unreadable";
    } else if (profile.kind === "forbidden" || profile.kind === "blocked") {
      profileUnavailable = "forbidden";
      blocked = profile.kind === "blocked";
    } else if (profile.kind === "schema") {
      profileUnavailable = "unreadable";
    } else {
      return outcome(profile, "profile");
    }
    if (!user) {
      let accepted = false;
      for (const resource of ["courses", "enrollments"] as const) {
        const url = canvasUrlFor({ resource, params: {} }, config.tenantOrigin);
        url.searchParams.set("per_page", "1");
        const answer = await validationProbe(token, url, ctx, resource, stages);
        if (answer.kind === "forbidden") continue;
        if (answer.kind === "blocked") { blocked = true; continue; }
        if (answer.kind !== "ok") return outcome(answer, resource);
        if (!Array.isArray(answer.body)) return outcome({ kind: "schema" }, resource);
        accepted = true;
        break;
      }
      if (!accepted && blocked) {
        // 5.0.5.7: at least one answer did not come from Canvas's own permission check (a block page, a security service
        // or an unclassifiable 403): nothing shows that Canvas judged the token, so this is not called a token problem and
        // is not counted against the owner's attempts.
        credentialEvent("validation-blocked", 502);
        return credentialError("canvas-blocked", 502, "The school's Canvas server, or a security service in front of it, refused the request before Canvas checked the token; nothing was saved", null, diagnosis());
      }
      if (!accepted) return failed("token-forbidden", 403, "Canvas recognised the token but lets it read none of the profile, courses or enrollments; nothing was saved", "validation-forbidden");
    }
    const now = config.now().toISOString();
    const existing = await credentials.get(accountId);
    const record: CanvasCredentialRecord = {
      accountId, tenantOrigin: config.tenantOrigin, envelope: await sealCredential(config.credentialKeys!, token, credentialAad(accountId, config.tenantOrigin)),
      user, savedAt: now, validatedAt: now, state: "active", stateChangedAt: now,
    };
    await credentials.put(record);
    credentialFailures.delete(accountId);
    credentialEvent(existing ? "replaced" : "connected", 200);
    // Recorded as an outcome only: no identity is invented when Canvas does not share the profile.
    if (profileUnavailable) credentialEvent("profile-unavailable:" + profileUnavailable, 200);
    return jsonResponse({ ...(await tokenStatus(record)), diagnosis: diagnosis() });
  }

  /** Requests from the app itself: custom header present, and (when the browser sends them) same-origin signals. */
  function trustedAppRequest(request: Request): boolean {
    if (request.headers.get(BFF_HEADER) !== "1") return false;
    const origin = request.headers.get("origin");
    if (origin && origin !== config.publicOrigin) return false;
    const site = request.headers.get("sec-fetch-site");
    return !site || site === "same-origin";
  }

  async function upstream(url: URL | string, init: RequestInit, ctx: RequestContext | null = null): Promise<Response> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), config.upstreamTimeoutMs);
    const target = new URL(url.toString());
    const headers = outboundHeaders(init.headers, target, config.tenantOrigin, ctx?.userAgent ?? null);
    try {
      return await config.upstreamFetch(target.toString(), { ...init, headers, redirect: "manual", signal: controller.signal });
    } finally {
      clearTimeout(timer);
    }
  }

  async function tokenRequest(form: Record<string, string>): Promise<{ ok: true; body: Record<string, unknown> } | { ok: false; status: number }> {
    const response = await upstream(new URL("/login/oauth2/token", config.tenantOrigin), {
      method: "POST", headers: { "content-type": "application/x-www-form-urlencoded", accept: "application/json" },
      body: new URLSearchParams({ client_id: config.clientId, client_secret: config.clientSecret, ...form }).toString(),
    });
    if (!response.ok) return { ok: false, status: response.status };
    try {
      const body = await response.json() as Record<string, unknown>;
      return typeof body.access_token === "string" ? { ok: true, body } : { ok: false, status: 502 };
    } catch {
      return { ok: false, status: 502 };
    }
  }

  async function storeTokens(record: SessionRecord, body: Record<string, unknown>, previousRefresh: string | null): Promise<SealedTokens> {
    const expiresIn = typeof body.expires_in === "number" && body.expires_in > 0 ? body.expires_in : 3600;
    const tokens: SealedTokens = { accessToken: body.access_token as string, refreshToken: typeof body.refresh_token === "string" ? body.refresh_token : previousRefresh, expiresAt: config.now().getTime() + expiresIn * 1000 };
    record.sealedTokens = await sealJson(config.keys.seal, tokens);
    record.needsReauthorization = false;
    await sessions.put(record);
    return tokens;
  }

  async function refresh(record: SessionRecord, tokens: SealedTokens): Promise<RefreshResult> {
    if (!tokens.refreshToken) return { kind: "rejected" };
    let result: Awaited<ReturnType<typeof tokenRequest>>;
    try { result = await tokenRequest({ grant_type: "refresh_token", refresh_token: tokens.refreshToken }); }
    catch { return { kind: "unavailable", status: 0 }; }
    if (!result.ok) return result.status === 400 || result.status === 401 ? { kind: "rejected" } : { kind: "unavailable", status: result.status };
    return { kind: "renewed", tokens: await storeTokens(record, result.body, tokens.refreshToken) };
  }

  /**
   * Revokes the grant at Canvas (DELETE /login/oauth2/token, which also ends its refresh token). An expired access token
   * cannot authenticate the revocation, so it is renewed first. Reports what Canvas confirmed; never throws for Canvas.
   */
  async function revokeGrant(record: SessionRecord): Promise<RevocationResult> {
    // Canvas already refused this grant (needs reauthorization): nothing is left to revoke.
    if (!record.sealedTokens) return record.needsReauthorization ? "already-invalid" : "none";
    let tokens = await openJson<SealedTokens>(config.keys.seal, record.sealedTokens);
    if (!tokens) return "not-confirmed";
    if (tokens.expiresAt - TOKEN_REFRESH_MARGIN_MS <= config.now().getTime()) {
      const renewed = await refresh(record, tokens);
      if (renewed.kind === "rejected") return "already-invalid";
      if (renewed.kind === "renewed") tokens = renewed.tokens;
    }
    try {
      const response = await upstream(new URL("/login/oauth2/token", config.tenantOrigin), { method: "DELETE", headers: { authorization: "Bearer " + tokens.accessToken } });
      return response.ok ? "revoked" : "not-confirmed";
    } catch {
      return "not-confirmed";
    }
  }

  async function requireReauthorization(record: SessionRecord) {
    record.sealedTokens = null;
    record.needsReauthorization = true;
    await sessions.put(record);
  }

  /** OAuth credentials of a browser session: sealed tokens with refresh (5.0.1-5.0.5.3). */
  function oauthAuth(record: SessionRecord): ReadAuth {
    let tokens: SealedTokens | null = null;
    const renewalUnavailable = (status: number) => {
      config.log({ at: config.now().toISOString(), route: "read", status, errorClass: "server-error" });
      return errorResponse("server-error", 503, "Canvas could not renew the authorization right now; it is kept and the read will be retried", status || null);
    };
    return {
      binding: record.id.slice(0, 16),
      async credential() {
        const sealed = record.sealedTokens ? await openJson<SealedTokens>(config.keys.seal, record.sealedTokens) : null;
        if (!sealed) return { ok: false, response: errorResponse("unauthorized", 401, "Canvas authorization is required") };
        tokens = sealed;
        if (tokens.expiresAt - TOKEN_REFRESH_MARGIN_MS <= config.now().getTime()) {
          const refreshed = await refresh(record, tokens);
          if (refreshed.kind === "rejected") { await requireReauthorization(record); return { ok: false, response: errorResponse("unauthorized", 401, "Canvas authorization expired") }; }
          // Still inside its lifetime: read with the current token. Already expired: a retryable error, tokens kept.
          if (refreshed.kind === "unavailable" && tokens.expiresAt <= config.now().getTime()) return { ok: false, response: renewalUnavailable(refreshed.status) };
          if (refreshed.kind === "renewed") tokens = refreshed.tokens;
        }
        return { ok: true, token: tokens.accessToken };
      },
      async afterUnauthorized() {
        if (!tokens) return null;
        const refreshed = await refresh(record, tokens);
        if (refreshed.kind === "renewed") { tokens = refreshed.tokens; return { retry: tokens.accessToken }; }
        if (refreshed.kind === "unavailable") return { response: renewalUnavailable(refreshed.status) };
        return null;
      },
      invalidate: () => requireReauthorization(record),
    };
  }

  async function read(auth: ReadAuth, url: URL, ctx: RequestContext): Promise<Response> {
    const started = Date.now();
    const stages: CanvasTraceStage[] = [];
    const raw = {
      resource: url.searchParams.get("resource"),
      params: {
        course: url.searchParams.get("course") ?? undefined, module: url.searchParams.get("module") ?? undefined, page: url.searchParams.get("page") ?? undefined,
        contexts: url.searchParams.get("contexts")?.split(",") ?? undefined, startDate: url.searchParams.get("startDate") ?? undefined, endDate: url.searchParams.get("endDate") ?? undefined,
      } as Record<string, unknown>,
    };
    const known = new Set(["resource", "course", "module", "page", "contexts", "startDate", "endDate", "cursor"]);
    for (const key of url.searchParams.keys()) if (!known.has(key)) return errorResponse("invalid-request", 400, "Unexpected parameter");
    const validated = validateReadRequest(raw);
    if (!validated.ok) return errorResponse("invalid-request", 400, "Invalid read request: " + validated.reason);
    const readRequest: ProviderReadRequest = validated.value;
    if (!config.enabledResources.includes(readRequest.resource)) return errorResponse("forbidden", 403, "This read is not enabled for the connection");
    const base = canvasUrlFor(readRequest, config.tenantOrigin);
    let target = base;
    const cursor = url.searchParams.get("cursor");
    if (cursor) {
      const payload = await verifyValue<{ u: string; s: string; k: string }>(config.keys.sign, cursor);
      const next = payload && payload.s === auth.binding && payload.k === scopeKeyOf(readRequest) ? validateNextLink(payload.u, base) : null;
      if (!next) return errorResponse("cursor-rejected", 409, "The pagination cursor is not valid for this read");
      target = next;
    }
    const credential = await auth.credential();
    if (!credential.ok) return credential.response;
    let token = credential.token;
    let response: Response;
    let attemptedRefresh = false;
    let classification: CanvasClassification = "unknown";
    const diagnosis = (): CanvasDiagnosis => ({ trace: ctx.trace, stages: [...stages] });
    for (;;) {
      const answer = await canvasGet(token, target, ctx, "read", readRequest.resource, stages);
      if ("error" in answer) {
        const timeout = answer.error === "timeout";
        config.log({ at: config.now().toISOString(), route: "read", resource: readRequest.resource, status: 0, errorClass: timeout ? "timeout" : "network", durationMs: Date.now() - started, trace: ctx.trace });
        return errorResponse(timeout ? "timeout" : "network", 504, timeout ? "Canvas did not answer in time" : "Canvas could not be reached", null, null, diagnosis());
      }
      ({ response, classification } = answer);
      if (response.status === 401 && !attemptedRefresh) {
        attemptedRefresh = true;
        const next = await auth.afterUnauthorized();
        if (next && "retry" in next) { token = next.retry; continue; }
        if (next) return next.response;
      }
      break;
    }
    const cost = numberHeader(response, "x-request-cost");
    const remaining = numberHeader(response, "x-rate-limit-remaining");
    const log = (status: number, errorClass?: string) => config.log({ at: config.now().toISOString(), route: "read", resource: readRequest.resource, status, errorClass, durationMs: Date.now() - started, cost, trace: ctx.trace });
    if (response.status >= 300 && response.status < 400) { log(response.status, "invalid-request"); return errorResponse("invalid-request", 502, "Canvas answered with a redirect; it was not followed", response.status, null, diagnosis()); }
    if (!response.ok) {
      let errorClass: ProviderErrorClass;
      let status: number;
      let message = "Canvas answered " + response.status;
      if (response.status === 401) { await auth.invalidate(); errorClass = "unauthorized"; status = 401; }
      else if (classification === "throttled") { errorClass = "rate-limited"; status = 429; }
      // 5.0.5.7: "not permitted" only when Canvas itself said so; Canvas reporting an invalid token is an authorization problem.
      else if (classification === "canvas-permission") { errorClass = "forbidden"; status = 403; }
      else if (classification === "canvas-authentication") { errorClass = "unauthorized"; status = 401; message = "Canvas reported the token as not valid (" + response.status + ")"; }
      else if (response.status === 403) { errorClass = "server-error"; status = 502; message = "The request was refused before Canvas (" + classification + ", " + response.status + ")"; }
      else if (response.status === 404) { errorClass = "not-found"; status = 404; }
      else if (response.status === 400 || response.status === 422) { errorClass = "invalid-request"; status = 400; }
      else { errorClass = "server-error"; status = 502; }
      log(response.status, errorClass);
      return errorResponse(errorClass, status, message, response.status, retryAfterMs(response), diagnosis());
    }
    const length = Number(response.headers.get("content-length") ?? 0);
    if (length > config.maxResponseBytes) { log(response.status, "schema"); return errorResponse("schema", 502, "The Canvas response was larger than the allowed size"); }
    const text = await response.text();
    if (text.length > config.maxResponseBytes) { log(response.status, "schema"); return errorResponse("schema", 502, "The Canvas response was larger than the allowed size"); }
    let items: unknown;
    try { items = JSON.parse(text.replace(/^while\(1\);/, "")); } catch { log(response.status, "schema"); return errorResponse("schema", 502, "Canvas returned a response that is not JSON"); }
    const nextRaw = nextLinkFrom(response.headers.get("link"));
    let next: string | null = null;
    if (nextRaw) {
      const validNext = validateNextLink(nextRaw, base);
      if (!validNext) { log(response.status, "schema"); return errorResponse("schema", 502, "Canvas returned a pagination link outside the allowed endpoint"); }
      next = await signValue(config.keys.sign, { u: validNext.href, s: auth.binding, k: scopeKeyOf(readRequest) });
    }
    log(response.status);
    const body: BffReadResponse = { contractVersion: BFF_CONTRACT_VERSION, resource: readRequest.resource, items, next, rate: { cost, remaining } };
    return jsonResponse(body);
  }

  async function handle(request: Request, ctx: RequestContext): Promise<Response> {
    const url = new URL(request.url);
    if (!url.pathname.startsWith(BFF_BASE_PATH + "/")) return errorResponse("invalid-request", 404, "Not found");
    const route = url.pathname.slice(BFF_BASE_PATH.length);
    const method = request.method.toUpperCase();
    const gate = gateOf(config);

    if (method === "OPTIONS") return new Response(null, { status: 405, headers: { "cache-control": "no-store" } }); // no CORS, ever

    if (route === "/connection" && method === "GET") {
      if (!trustedAppRequest(request)) return errorResponse("invalid-request", 403, "Request not accepted");
      if (config.authMode === "personal-token") {
        const accountId = accountOf(request);
        return jsonResponse(await tokenStatus(accountId ? await credentials.get(accountId) : null));
      }
      return jsonResponse(statusOf(await session(request)));
    }

    if (route === "/credential" && config.authMode === "personal-token") {
      if (method === "POST") return saveCredential(request, ctx);
      return errorResponse("invalid-request", 405, "Not allowed");
    }

    // Personal-token mode has no OAuth flow.
    if ((route === "/oauth/start" || route === "/oauth/callback") && config.authMode === "personal-token") return redirect("/integrations/canvas?canvas=use-token");

    if (route === "/oauth/start" && method === "GET") {
      const site = request.headers.get("sec-fetch-site");
      if (site && site !== "same-origin" && site !== "none") return errorResponse("invalid-request", 403, "Authorization must start from NORTHSTAR");
      if (!gate.open) return redirect("/integrations/canvas?canvas=gate-closed");
      const record = (await session(request)) ?? (await newSession());
      // PKCE S256 (RFC 7636; 5.0.5.3 G-2): the verifier stays on the server and goes only into the token request.
      record.oauthState = { value: randomToken(24), createdAt: config.now().getTime(), verifier: pkceVerifier() };
      await sessions.put(record);
      const authorize = new URL("/login/oauth2/auth", config.tenantOrigin);
      authorize.searchParams.set("client_id", config.clientId);
      authorize.searchParams.set("response_type", "code");
      authorize.searchParams.set("redirect_uri", config.publicOrigin + BFF_BASE_PATH + "/oauth/callback");
      authorize.searchParams.set("state", record.oauthState.value);
      authorize.searchParams.set("scope", canvasScopesFor(config.enabledResources).join(" "));
      authorize.searchParams.set("code_challenge", await pkceChallenge(record.oauthState.verifier!));
      authorize.searchParams.set("code_challenge_method", "S256");
      config.log({ at: config.now().toISOString(), route: "oauth-start", status: 302 });
      if (config.mode === "simulated" && config.fixture) {
        // The simulated authorization server lives in-process; resolve its redirect here instead of sending the browser
        // to a host that does not exist.
        const answer = await config.fixture.fetch(authorize.href);
        const location = answer.headers.get("location");
        return redirect(location ?? "/integrations/canvas?canvas=error", { "set-cookie": cookie(record.id, config.sessionMaxAgeSeconds) });
      }
      return redirect(authorize.href, { "set-cookie": cookie(record.id, config.sessionMaxAgeSeconds) });
    }

    if (route === "/oauth/callback" && method === "GET") {
      const record = await session(request);
      const state = url.searchParams.get("state");
      const pending = record?.oauthState;
      if (!record || !pending || !state || !constantTimeEqual(state, pending.value) || config.now().getTime() - pending.createdAt > OAUTH_STATE_TTL_MS) {
        config.log({ at: config.now().toISOString(), route: "oauth-callback", status: 400, errorClass: "invalid-request" });
        return redirect("/integrations/canvas?canvas=error");
      }
      record.oauthState = null;
      await sessions.put(record);
      if (url.searchParams.get("error")) return redirect("/integrations/canvas?canvas=denied");
      const code = url.searchParams.get("code");
      if (!code || code.length > 512) return redirect("/integrations/canvas?canvas=error");
      let result: Awaited<ReturnType<typeof tokenRequest>>;
      const exchange: Record<string, string> = { grant_type: "authorization_code", code, redirect_uri: config.publicOrigin + BFF_BASE_PATH + "/oauth/callback" };
      if (pending.verifier) exchange.code_verifier = pending.verifier;
      try { result = await tokenRequest(exchange); }
      catch { return redirect("/integrations/canvas?canvas=error"); }
      if (!result.ok) { config.log({ at: config.now().toISOString(), route: "oauth-callback", status: result.status, errorClass: "unauthorized" }); return redirect("/integrations/canvas?canvas=error"); }
      // Session fixation defence: the authorized session gets a new identifier.
      await sessions.delete(record.id);
      const fresh = await newSession();
      const user = result.body.user as Record<string, unknown> | undefined;
      fresh.user = user && (typeof user.id === "string" || typeof user.id === "number") ? { externalId: String(user.id), name: typeof user.name === "string" ? user.name.slice(0, 120) : null } : null;
      fresh.connectedAt = config.now().toISOString();
      await storeTokens(fresh, result.body, null);
      config.log({ at: config.now().toISOString(), route: "oauth-callback", status: 302 });
      return redirect("/integrations/canvas?canvas=connected", { "set-cookie": cookie(fresh.id, config.sessionMaxAgeSeconds) });
    }

    if (route === "/disconnect" && method === "POST" && config.authMode === "personal-token") {
      if (!trustedAppRequest(request)) return errorResponse("invalid-request", 403, "Request not accepted");
      const accountId = accountOf(request);
      if (!accountId) return credentialError("owner-auth-required", 401, "Sign in to this NORTHSTAR server first");
      const existing = await credentials.get(accountId);
      if (existing) { await credentials.delete(accountId); queues.delete("acct:" + accountId); credentialEvent("deleted", 200); }
      // NORTHSTAR cannot revoke a personal token for the owner; the answer tells them to delete it in Canvas.
      return jsonResponse({ ...(await tokenStatus(null)), revocation: existing ? "deleted" : "none" });
    }

    if (route === "/disconnect" && method === "POST") {
      if (!trustedAppRequest(request)) return errorResponse("invalid-request", 403, "Request not accepted");
      const record = await session(request);
      // The session is forgotten whatever Canvas answers; the answer tells the owner whether Canvas confirmed it.
      const revocation = record ? await revokeGrant(record).catch((): RevocationResult => "not-confirmed") : "none";
      if (record) { await sessions.delete(record.id); queues.delete(record.id); }
      config.log({ at: config.now().toISOString(), route: "disconnect", status: 200, errorClass: revocation === "not-confirmed" ? "revocation-not-confirmed" : undefined });
      return jsonResponse({ ...statusOf(null), revocation }, 200, { "set-cookie": cookie("", 0) });
    }

    if (route === "/provider/read" && method === "GET") {
      if (!trustedAppRequest(request)) return errorResponse("invalid-request", 403, "Request not accepted");
      if (!gate.open) return errorResponse("gate-closed", 403, gate.reason);
      let id: string;
      let run: Promise<Response>;
      if (config.authMode === "personal-token") {
        const accountId = accountOf(request);
        if (!accountId) return errorResponse("unauthorized", 401, "Sign in to this NORTHSTAR server first");
        // One upstream request per account at a time (sequential reads, as for OAuth sessions).
        id = "acct:" + accountId;
        run = (queues.get(id) ?? Promise.resolve()).then(() => read(tokenAuth(accountId), url, ctx));
      } else {
        const current = await session(request);
        if (!current || !current.sealedTokens) return errorResponse("unauthorized", 401, "Canvas authorization is required");
        // One upstream request per session at a time (Canvas throttling guidance: sequential reads). The record is read
        // again inside the queue, so a refresh made by the previous read is seen.
        const sessionId = current.id;
        id = sessionId;
        run = (queues.get(id) ?? Promise.resolve()).then(async () => {
          const record = await sessions.get(sessionId);
          if (!record || !record.sealedTokens) return errorResponse("unauthorized", 401, "Canvas authorization is required");
          return read(oauthAuth(record), url, ctx);
        });
      }
      const settled = run.catch(() => undefined);
      queues.set(id, settled);
      void settled.then(() => { if (queues.get(id) === settled) queues.delete(id); });
      try { return await run; } catch (error) {
        config.log({ at: config.now().toISOString(), route: "read", status: 500, errorClass: redact(String(error)) });
        return errorResponse("server-error", 500, "The bridge could not complete the read");
      }
    }

    if (route === "/simulated/scenario" && method === "POST" && config.mode === "simulated" && config.fixture) {
      if (!trustedAppRequest(request)) return errorResponse("invalid-request", 403, "Request not accepted");
      let scenario: unknown;
      try { scenario = (await request.json() as { scenario?: unknown }).scenario; } catch { scenario = null; }
      if (!FIXTURE_SCENARIOS.includes(scenario as FixtureScenario)) return errorResponse("invalid-request", 400, "Unknown scenario");
      config.fixture.setScenario(scenario as FixtureScenario);
      return jsonResponse({ scenario });
    }

    // Simulated mode only (local qualification): what the simulated tenant received, as method + path + query. It never
    // holds headers or tokens. A deployed Worker never runs simulated mode (refused unless the origin is local).
    if (route === "/simulated/requests" && method === "GET" && config.mode === "simulated" && config.fixture) {
      return jsonResponse({ requests: [...config.fixture.log] });
    }

    return errorResponse("invalid-request", route === "/connection" || route === "/disconnect" || route === "/provider/read" ? 405 : 404, "Not found");
  }

  const handler = (async (request: Request) => {
    const ctx = requestContextOf(request);
    const response = await handle(request, ctx);
    // 5.0.5.7: the correlation id goes back to the browser (it is not a secret: a random id with no meaning outside this trace).
    try { response.headers.set(TRACE_HEADER, ctx.trace); } catch { /* immutable headers: the trace is still in the body and logs */ }
    return response;
  }) as BffHandler;
  handler.sessionCount = () => sessions.count();
  handler.serverDiagnostics = async (accountId: string): Promise<BffServerDiagnostics> => {
    const tokenMode = config.authMode === "personal-token";
    const record = tokenMode ? await credentials.get(accountId).catch(() => null) : null;
    const gate = gateOf(config);
    return {
      mode: config.mode, authMode: config.authMode, gate: { open: gate.open, reason: gate.reason },
      tenantHost: new URL(config.tenantOrigin).host, enabledResources: config.enabledResources.length,
      encryption: tokenMode ? await encryptionStatus() : null,
      credentialState: !tokenMode ? "not-applicable" : !record ? "none" : record.tenantOrigin !== config.tenantOrigin ? "other-host" : record.state,
      credentialSavedAt: record?.savedAt ?? null, credentialValidatedAt: record?.validatedAt ?? null,
      credentialProfile: record ? (record.user ? "available" : "unavailable") : null,
      credentialKeyGeneration: record && config.credentialKeys && record.envelope ? credentialKeyGenerationOf(config.credentialKeys, record.envelope) : null,
      userAgentPolicy: "browser User-Agent to " + new URL(config.tenantOrigin).host + " only (fallback " + FALLBACK_USER_AGENT + ")",
    };
  };
  return handler;
}
