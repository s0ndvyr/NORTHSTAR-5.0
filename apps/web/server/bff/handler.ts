import { BFF_BASE_PATH, BFF_CONTRACT_VERSION, BFF_HEADER, type BffConnectionStatus, type BffReadResponse } from "../../src/domain/bff-contract";
import { scopeKeyOf, validateReadRequest, type ProviderReadRequest } from "../../src/domain/canvas-resources";
import type { ProviderErrorClass } from "../../src/domain/provider-store";
import { FIXTURE_SCENARIOS, type FixtureScenario } from "../fixtures/canvas-fixture-data";
import { canvasScopesFor, canvasUrlFor, nextLinkFrom, validateNextLink } from "./canvas-allowlist";
import { gateOf, type BffConfig } from "./config";
import { openJson, randomToken, redact, sealJson, signValue, verifyValue } from "./crypto";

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
 *
 * Controls: exact route and method allowlist; custom-header CSRF defence and Origin/Sec-Fetch-Site checks; HttpOnly
 * session cookie; sealed tokens; refresh before expiry and once after a 401; one upstream request per session at a
 * time; bounded upstream time and response size; next links validated and signed; no-store responses; redacted logs.
 */
export const SESSION_COOKIE = "northstar_bff_session";
const OAUTH_STATE_TTL_MS = 10 * 60_000;
const TOKEN_REFRESH_MARGIN_MS = 120_000;

interface SealedTokens { accessToken: string; refreshToken: string | null; expiresAt: number }
interface SessionRecord {
  id: string;
  createdAt: number;
  oauthState: { value: string; createdAt: number } | null;
  sealedTokens: string | null;
  user: { externalId: string; name: string | null } | null;
  connectedAt: string | null;
  needsReauthorization: boolean;
  queue: Promise<unknown>;
}

export interface BffHandler {
  (request: Request): Promise<Response>;
  /** Number of sessions held (tests). */
  sessionCount(): number;
}

const JSON_HEADERS = { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", "x-content-type-options": "nosniff", "referrer-policy": "no-referrer" };

function jsonResponse(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), { status, headers: { ...JSON_HEADERS, ...headers } });
}

function errorResponse(errorClass: ProviderErrorClass, status: number, message: string, upstreamStatus: number | null = null, retryAfterMs: number | null = null): Response {
  return jsonResponse({ error: { class: errorClass, status: upstreamStatus, retryAfterMs, message } }, status);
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

export function createBffHandler(config: BffConfig): BffHandler {
  const sessions = new Map<string, SessionRecord>();

  const cookie = (value: string, maxAge: number) =>
    [SESSION_COOKIE + "=" + value, "Path=" + BFF_BASE_PATH, "HttpOnly", "SameSite=Lax", "Max-Age=" + maxAge, config.cookieSecure ? "Secure" : ""].filter(Boolean).join("; ");

  function session(request: Request): SessionRecord | null {
    const id = readCookie(request, SESSION_COOKIE);
    if (!id || !/^[A-Za-z0-9_-]{20,100}$/.test(id)) return null;
    const record = sessions.get(id);
    if (!record) return null;
    if (config.now().getTime() - record.createdAt > config.sessionMaxAgeSeconds * 1000) { sessions.delete(id); return null; }
    return record;
  }

  function newSession(): SessionRecord {
    const record: SessionRecord = { id: randomToken(32), createdAt: config.now().getTime(), oauthState: null, sealedTokens: null, user: null, connectedAt: null, needsReauthorization: false, queue: Promise.resolve() };
    sessions.set(record.id, record);
    return record;
  }

  function statusOf(record: SessionRecord | null): BffConnectionStatus {
    const connected = Boolean(record?.sealedTokens) && !record?.needsReauthorization;
    return {
      bridge: "northstar-bff", contractVersion: BFF_CONTRACT_VERSION, mode: config.mode, gate: gateOf(config),
      state: connected ? "connected" : record?.needsReauthorization ? "needs-reauthorization" : "disconnected",
      tenantScope: config.tenantScope, tenantOrigin: config.tenantOrigin, user: connected ? record!.user : null,
      grantedResources: connected ? config.enabledResources : [], connectedAt: connected ? record!.connectedAt : null,
    };
  }

  /** Requests from the app itself: custom header present, and (when the browser sends them) same-origin signals. */
  function trustedAppRequest(request: Request): boolean {
    if (request.headers.get(BFF_HEADER) !== "1") return false;
    const origin = request.headers.get("origin");
    if (origin && origin !== config.publicOrigin) return false;
    const site = request.headers.get("sec-fetch-site");
    return !site || site === "same-origin";
  }

  async function upstream(url: URL | string, init: RequestInit): Promise<Response> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), config.upstreamTimeoutMs);
    try {
      return await config.upstreamFetch(url.toString(), { ...init, redirect: "manual", signal: controller.signal });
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
    return tokens;
  }

  async function refresh(record: SessionRecord, tokens: SealedTokens): Promise<SealedTokens | null> {
    if (!tokens.refreshToken) return null;
    const result = await tokenRequest({ grant_type: "refresh_token", refresh_token: tokens.refreshToken });
    if (!result.ok) return null;
    return storeTokens(record, result.body, tokens.refreshToken);
  }

  function requireReauthorization(record: SessionRecord) {
    record.sealedTokens = null;
    record.needsReauthorization = true;
  }

  async function read(record: SessionRecord, url: URL): Promise<Response> {
    const started = Date.now();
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
      const next = payload && payload.s === record.id.slice(0, 16) && payload.k === scopeKeyOf(readRequest) ? validateNextLink(payload.u, base) : null;
      if (!next) return errorResponse("cursor-rejected", 409, "The pagination cursor is not valid for this read");
      target = next;
    }
    const sealed = record.sealedTokens ? await openJson<SealedTokens>(config.keys.seal, record.sealedTokens) : null;
    if (!sealed) return errorResponse("unauthorized", 401, "Canvas authorization is required");
    let tokens: SealedTokens = sealed;
    if (tokens.expiresAt - TOKEN_REFRESH_MARGIN_MS <= config.now().getTime()) {
      const refreshed = await refresh(record, tokens);
      if (!refreshed) { requireReauthorization(record); return errorResponse("unauthorized", 401, "Canvas authorization expired"); }
      tokens = refreshed;
    }
    let response: Response;
    let attemptedRefresh = false;
    for (;;) {
      try {
        response = await upstream(target, { method: "GET", headers: { authorization: "Bearer " + tokens.accessToken, accept: "application/json+canvas-string-ids, application/json" } });
      } catch (error) {
        const timeout = error instanceof DOMException && error.name === "AbortError";
        config.log({ at: config.now().toISOString(), route: "read", resource: readRequest.resource, status: 0, errorClass: timeout ? "timeout" : "network", durationMs: Date.now() - started });
        return errorResponse(timeout ? "timeout" : "network", 504, timeout ? "Canvas did not answer in time" : "Canvas could not be reached");
      }
      if (response.status === 401 && !attemptedRefresh) {
        attemptedRefresh = true;
        const refreshed = await refresh(record, tokens);
        if (refreshed) { tokens = refreshed; continue; }
        requireReauthorization(record);
      }
      break;
    }
    const cost = numberHeader(response, "x-request-cost");
    const remaining = numberHeader(response, "x-rate-limit-remaining");
    const log = (status: number, errorClass?: string) => config.log({ at: config.now().toISOString(), route: "read", resource: readRequest.resource, status, errorClass, durationMs: Date.now() - started, cost });
    if (response.status >= 300 && response.status < 400) { log(response.status, "invalid-request"); return errorResponse("invalid-request", 502, "Canvas answered with a redirect; it was not followed", response.status); }
    if (!response.ok) {
      const text = (await response.text().catch(() => "")).slice(0, 2000);
      let errorClass: ProviderErrorClass;
      let status: number;
      if (response.status === 401) { requireReauthorization(record); errorClass = "unauthorized"; status = 401; }
      else if (response.status === 429 || (response.status === 403 && /rate limit exceeded/i.test(text))) { errorClass = "rate-limited"; status = 429; }
      else if (response.status === 403) { errorClass = "forbidden"; status = 403; }
      else if (response.status === 404) { errorClass = "not-found"; status = 404; }
      else if (response.status === 400 || response.status === 422) { errorClass = "invalid-request"; status = 400; }
      else { errorClass = "server-error"; status = 502; }
      log(response.status, errorClass);
      return errorResponse(errorClass, status, "Canvas answered " + response.status, response.status, retryAfterMs(response));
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
      next = await signValue(config.keys.sign, { u: validNext.href, s: record.id.slice(0, 16), k: scopeKeyOf(readRequest) });
    }
    log(response.status);
    const body: BffReadResponse = { contractVersion: BFF_CONTRACT_VERSION, resource: readRequest.resource, items, next, rate: { cost, remaining } };
    return jsonResponse(body);
  }

  async function handle(request: Request): Promise<Response> {
    const url = new URL(request.url);
    if (!url.pathname.startsWith(BFF_BASE_PATH + "/")) return errorResponse("invalid-request", 404, "Not found");
    const route = url.pathname.slice(BFF_BASE_PATH.length);
    const method = request.method.toUpperCase();
    const gate = gateOf(config);

    if (method === "OPTIONS") return new Response(null, { status: 405, headers: { "cache-control": "no-store" } }); // no CORS, ever

    if (route === "/connection" && method === "GET") {
      if (!trustedAppRequest(request)) return errorResponse("invalid-request", 403, "Request not accepted");
      return jsonResponse(statusOf(session(request)));
    }

    if (route === "/oauth/start" && method === "GET") {
      const site = request.headers.get("sec-fetch-site");
      if (site && site !== "same-origin" && site !== "none") return errorResponse("invalid-request", 403, "Authorization must start from NORTHSTAR");
      if (!gate.open) return redirect("/integrations/canvas?canvas=gate-closed");
      const record = session(request) ?? newSession();
      record.oauthState = { value: randomToken(24), createdAt: config.now().getTime() };
      const authorize = new URL("/login/oauth2/auth", config.tenantOrigin);
      authorize.searchParams.set("client_id", config.clientId);
      authorize.searchParams.set("response_type", "code");
      authorize.searchParams.set("redirect_uri", config.publicOrigin + BFF_BASE_PATH + "/oauth/callback");
      authorize.searchParams.set("state", record.oauthState.value);
      authorize.searchParams.set("scope", canvasScopesFor(config.enabledResources).join(" "));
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
      const record = session(request);
      const state = url.searchParams.get("state");
      const pending = record?.oauthState;
      if (!record || !pending || !state || state !== pending.value || config.now().getTime() - pending.createdAt > OAUTH_STATE_TTL_MS) {
        config.log({ at: config.now().toISOString(), route: "oauth-callback", status: 400, errorClass: "invalid-request" });
        return redirect("/integrations/canvas?canvas=error");
      }
      record.oauthState = null;
      if (url.searchParams.get("error")) return redirect("/integrations/canvas?canvas=denied");
      const code = url.searchParams.get("code");
      if (!code || code.length > 512) return redirect("/integrations/canvas?canvas=error");
      let result: Awaited<ReturnType<typeof tokenRequest>>;
      try { result = await tokenRequest({ grant_type: "authorization_code", code, redirect_uri: config.publicOrigin + BFF_BASE_PATH + "/oauth/callback" }); }
      catch { return redirect("/integrations/canvas?canvas=error"); }
      if (!result.ok) { config.log({ at: config.now().toISOString(), route: "oauth-callback", status: result.status, errorClass: "unauthorized" }); return redirect("/integrations/canvas?canvas=error"); }
      // Session fixation defence: the authorized session gets a new identifier.
      sessions.delete(record.id);
      const fresh = newSession();
      await storeTokens(fresh, result.body, null);
      const user = result.body.user as Record<string, unknown> | undefined;
      fresh.user = user && (typeof user.id === "string" || typeof user.id === "number") ? { externalId: String(user.id), name: typeof user.name === "string" ? user.name.slice(0, 120) : null } : null;
      fresh.connectedAt = config.now().toISOString();
      config.log({ at: config.now().toISOString(), route: "oauth-callback", status: 302 });
      return redirect("/integrations/canvas?canvas=connected", { "set-cookie": cookie(fresh.id, config.sessionMaxAgeSeconds) });
    }

    if (route === "/disconnect" && method === "POST") {
      if (!trustedAppRequest(request)) return errorResponse("invalid-request", 403, "Request not accepted");
      const record = session(request);
      if (record?.sealedTokens) {
        const tokens = await openJson<SealedTokens>(config.keys.seal, record.sealedTokens);
        if (tokens) {
          try { await upstream(new URL("/login/oauth2/token", config.tenantOrigin), { method: "DELETE", headers: { authorization: "Bearer " + tokens.accessToken } }); } catch { /* best effort; the token is forgotten either way */ }
        }
      }
      if (record) sessions.delete(record.id);
      config.log({ at: config.now().toISOString(), route: "disconnect", status: 200 });
      return jsonResponse(statusOf(null), 200, { "set-cookie": cookie("", 0) });
    }

    if (route === "/provider/read" && method === "GET") {
      if (!trustedAppRequest(request)) return errorResponse("invalid-request", 403, "Request not accepted");
      if (!gate.open) return errorResponse("gate-closed", 403, gate.reason);
      const record = session(request);
      if (!record || !record.sealedTokens) return errorResponse("unauthorized", 401, "Canvas authorization is required");
      // One upstream request per session at a time (Canvas throttling guidance: sequential reads).
      const run = record.queue.then(() => read(record, url));
      record.queue = run.catch(() => undefined);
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

    return errorResponse("invalid-request", route === "/connection" || route === "/disconnect" || route === "/provider/read" ? 405 : 404, "Not found");
  }

  const handler = (async (request: Request) => handle(request)) as BffHandler;
  handler.sessionCount = () => sessions.size;
  return handler;
}
