import { BFF_BASE_PATH } from "../../web/src/domain/bff-contract";
import webPackage from "../../web/package.json";
import { clientTag, listAudit, pendingAuditWrites, pruneAudit, recordAudit } from "./audit";
import { aiRoute } from "./ai-routes";
import { bffFor, publicOriginOf } from "./bff";
import { OWNER_ACCOUNT_ID } from "./d1-credential-store";
import { pruneBffSessions } from "./d1-session-store";
import { workerNameOf, type WorkerEnv } from "./env";
import { isTraceId } from "../../web/src/domain/diagnostics";
import type { SafeLogEvent } from "../../web/server/bff/config";
import { failure, json, readCookie, trustedAppRequest, withSecurityHeaders } from "./http";
import { createOwnerSession, CREDENTIAL_REAUTH_SECONDS, deleteOwnerSession, OWNER_COOKIE, OWNER_SESSION_SECONDS, ownerCookie, ownerSession, parsePassphraseHash, passphraseSetAt, verifyPassphrase } from "./owner-auth";
import { apiRule, countOf, credentialRule, hit, loginRules, pruneRateLimits, release, retryAfter, take } from "./rate-limit";

/**
 * NORTHSTAR 5.0.5 Worker, `northstar-505` (Addendum §4). One origin serves:
 *   - the application's static files (apps/web/dist) with security headers;
 *   - GET  /api/northstar/v1/health          public, no data
 *   - GET  /api/northstar/v1/owner/session   whether this browser holds an owner session
 *   - POST /api/northstar/v1/owner/login     owner passphrase login (rate-limited)
 *   - POST /api/northstar/v1/owner/logout
 *   - GET  /api/northstar/v1/owner/audit     recent audit events (owner only)
 *   - GET  /api/northstar/v1/owner/diagnostics  5.0.5.7 Developer Console server snapshot (owner only; reads only)
 *   - /api/northstar/v1/ai/*                 AI routes (owner only; ai-routes.ts), unavailable until every §8 gate is met
 *   - the Canvas BFF routes (owner only), unchanged and read-only. POST /credential (5.0.5.4 personal token) also needs a
 *     sign-in within the last 15 minutes and is limited to 10 per hour.
 * Anything else under /api/ is 404. Fail closed: a missing secret, an unknown mode or a database error never opens a route.
 */
const APP_VERSION: string = webPackage.version;

const OWNER = BFF_BASE_PATH + "/owner";
const MAX_LOGIN_BODY = 2048;

export default {
  async fetch(request, env, ctx): Promise<Response> {
    const https = new URL(request.url).protocol === "https:";
    let response: Response;
    try {
      response = await route(request, env);
    } catch {
      response = failure("server-error", 500, "The server could not complete the request");
    }
    ctx.waitUntil(pendingAuditWrites());
    const secured = withSecurityHeaders(response, https);
    // 5.0.5.7: echo a valid correlation id so the browser can join its events with the server's (the BFF sets its own).
    const trace = request.headers.get("x-northstar-trace");
    if (isTraceId(trace) && !secured.headers.has("x-northstar-trace")) { try { secured.headers.set("x-northstar-trace", trace); } catch { /* immutable */ } }
    return secured;
  },
} satisfies ExportedHandler<WorkerEnv>;

async function route(request: Request, env: WorkerEnv): Promise<Response> {
  const url = new URL(request.url);
  if (!url.pathname.startsWith("/api/")) return env.ASSETS.fetch(request);
  const method = request.method.toUpperCase();
  const now = Date.now();
  const publicOrigin = publicOriginOf(env, request);

  if (url.pathname === BFF_BASE_PATH + "/health" && method === "GET") return json({ worker: workerNameOf(env), version: APP_VERSION, ok: true });

  if (url.pathname.startsWith(OWNER + "/")) return ownerRoute(request, env, url.pathname.slice(OWNER.length), method, now, publicOrigin);

  if (!url.pathname.startsWith(BFF_BASE_PATH + "/")) return failure("invalid-request", 404, "Not found");

  // Everything below needs an owner session.
  const owner = await ownerSession(env.DB, readCookie(request, OWNER_COOKIE), now);
  const navigation = url.pathname === BFF_BASE_PATH + "/oauth/start" || url.pathname === BFF_BASE_PATH + "/oauth/callback";
  if (!owner) {
    if (navigation) return new Response(null, { status: 302, headers: { location: "/integrations/canvas?canvas=owner-sign-in", "cache-control": "no-store" } });
    return failure("owner-auth-required", 401, "Sign in to this NORTHSTAR server first");
  }
  const rule = apiRule(owner.tokenHash);
  if (await hit(env.DB, rule, now) > rule.limit) {
    recordAudit(env.DB, { event: "api", outcome: "rate-limited", client: await clientTag(request, env.NORTHSTAR_BFF_SECRET) });
    return failure("rate-limited", 429, "Too many requests", retryAfter(rule, now));
  }

  const AI = BFF_BASE_PATH + "/ai";
  if (url.pathname.startsWith(AI + "/")) {
    if (!trustedAppRequest(request, publicOrigin)) return failure("invalid-request", 403, "Request not accepted");
    return aiRoute(request, env, url.pathname.slice(AI.length), method, owner.tokenHash, now);
  }

  const setup = await bffFor(env, request, event => auditBffEvent(env.DB, event));
  if (setup.kind !== "ready") {
    if (navigation) return new Response(null, { status: 302, headers: { location: "/integrations/canvas?canvas=unavailable", "cache-control": "no-store" } });
    return failure("bridge-unavailable", 503, setup.reason);
  }
  if (url.pathname === BFF_BASE_PATH + "/credential" && method === "POST") {
    // Checked here, before the BFF reads the body or contacts Canvas.
    if (!trustedAppRequest(request, publicOrigin)) return failure("invalid-request", 403, "Request not accepted");
    if (now - owner.createdAt > CREDENTIAL_REAUTH_SECONDS * 1000) {
      recordAudit(env.DB, { event: "canvas-credential", outcome: "reauthentication-required" });
      return failure("reauthentication-required", 401, "Enter your NORTHSTAR passphrase again to save a Canvas token");
    }
    const limit = credentialRule();
    if (!(await take(env.DB, limit, now))) {
      recordAudit(env.DB, { event: "canvas-credential", outcome: "rate-limited" });
      return failure("rate-limited", 429, "Too many Canvas token attempts. Try again later.", retryAfter(limit, now));
    }
  }
  return setup.handler(request);
}

async function ownerRoute(request: Request, env: WorkerEnv, path: string, method: string, now: number, publicOrigin: string): Promise<Response> {
  const https = new URL(request.url).protocol === "https:";
  if (!trustedAppRequest(request, publicOrigin)) return failure("invalid-request", 403, "Request not accepted");
  const stored = parsePassphraseHash(env.NORTHSTAR_OWNER_PASSPHRASE_HASH);

  if (path === "/session" && method === "GET") {
    const owner = await ownerSession(env.DB, readCookie(request, OWNER_COOKIE), now);
    return json({ worker: workerNameOf(env), version: APP_VERSION, configured: stored !== null, authenticated: owner !== null, expiresAt: owner ? new Date(owner.expiresAt).toISOString() : null, passphraseSetAt: passphraseSetAt(env.NORTHSTAR_OWNER_PASSPHRASE_SET_AT) });
  }

  if (path === "/login" && method === "POST") {
    const client = (await clientTag(request, env.NORTHSTAR_BFF_SECRET)) ?? "unkeyed";
    if (!stored) {
      recordAudit(env.DB, { event: "owner-login", outcome: "not-configured", client });
      return failure("bridge-unavailable", 503, "Owner sign-in is not configured on this server");
    }
    const rules = loginRules(client);
    const limited = (rule: (typeof rules)[number]) => {
      recordAudit(env.DB, { event: "owner-login", outcome: "rate-limited", client });
      return failure("rate-limited", 429, "Too many failed sign-in attempts. Try again later.", retryAfter(rule, now));
    };
    // A read-only check first, so a locked-out client costs no database write.
    for (const rule of rules) if (await countOf(env.DB, rule, now) >= rule.limit) return limited(rule);
    if (!(request.headers.get("content-type") ?? "").startsWith("application/json")) return failure("invalid-request", 415, "JSON required");
    const text = await request.text();
    if (text.length > MAX_LOGIN_BODY) return failure("invalid-request", 413, "Request too large");
    let passphrase: unknown;
    try { passphrase = (JSON.parse(text) as { passphrase?: unknown }).passphrase; } catch { passphrase = null; }
    if (typeof passphrase !== "string" || passphrase.length === 0 || passphrase.length > 512) return failure("invalid-request", 400, "Passphrase required");
    // Count the attempt atomically BEFORE the PBKDF2 work, so concurrent guesses cannot all pass the check above
    // (security review WP-7, finding SR-01). A successful sign-in gives its attempts back.
    const taken: typeof rules = [];
    for (const rule of rules) {
      if (!(await take(env.DB, rule, now))) {
        for (const counted of taken) await release(env.DB, counted, now);
        return limited(rule);
      }
      taken.push(rule);
    }
    if (!(await verifyPassphrase(passphrase, stored))) {
      recordAudit(env.DB, { event: "owner-login", outcome: "failure", client });
      return failure("unauthorized", 401, "The passphrase is not correct");
    }
    for (const rule of rules) await release(env.DB, rule, now);
    const session = await createOwnerSession(env.DB, now);
    recordAudit(env.DB, { event: "owner-login", outcome: "success", client });
    // Housekeeping on the rare successful login, not on every request.
    await Promise.allSettled([
      env.DB.prepare("DELETE FROM owner_sessions WHERE expires_at <= ?").bind(now).run(),
      pruneRateLimits(env.DB, now), pruneAudit(env.DB, now), pruneBffSessions(env.DB, 30 * 86_400, now),
    ]);
    return json({ authenticated: true, expiresAt: new Date(session.expiresAt).toISOString() }, 200, { "set-cookie": ownerCookie(session.token, OWNER_SESSION_SECONDS, https) });
  }

  if (path === "/logout" && method === "POST") {
    const owner = await ownerSession(env.DB, readCookie(request, OWNER_COOKIE), now);
    if (owner) {
      await deleteOwnerSession(env.DB, owner.tokenHash);
      recordAudit(env.DB, { event: "owner-logout", outcome: "success", client: await clientTag(request, env.NORTHSTAR_BFF_SECRET) });
    }
    return json({ authenticated: false }, 200, { "set-cookie": ownerCookie("", 0, https) });
  }

  if (path === "/audit" && method === "GET") {
    const owner = await ownerSession(env.DB, readCookie(request, OWNER_COOKIE), now);
    if (!owner) return failure("owner-auth-required", 401, "Sign in to this NORTHSTAR server first");
    return json({ events: await listAudit(env.DB, 100) });
  }

  if (path === "/diagnostics" && method === "GET") {
    const owner = await ownerSession(env.DB, readCookie(request, OWNER_COOKIE), now);
    if (!owner) return failure("owner-auth-required", 401, "Sign in to this NORTHSTAR server first");
    return json(await serverDiagnostics(env, request, owner.createdAt, owner.expiresAt, now));
  }

  return failure("invalid-request", 404, "Not found");
}

/**
 * 5.0.5.7: what the BFF reports goes to the audit log. Canvas request trace stages are recorded with safe metadata only
 * (classification, status, content type, edge vendor, Cloudflare ray id, whether Canvas's own headers were present, which
 * User-Agent was sent). Successful page reads are not recorded (volume); validation stages always are.
 */
export function auditBffEvent(db: D1Database, event: SafeLogEvent): void {
  if (event.route === "canvas-request") {
    if (event.stage !== "validate" && !event.errorClass) return;
    const detail = ["trace:" + (event.trace ?? "-"), "stage:" + (event.stage ?? "-"), "resource:" + (event.resource ?? "-"), "status:" + event.status,
      "ct:" + (event.contentType ?? "-"), "edge:" + (event.edge ?? "-"), "ray:" + (event.ray ?? "-"), "canvas:" + (event.canvasHeaders ? "yes" : "no"),
      "ua:" + (event.userAgentSent ?? "-"), "ms:" + (event.durationMs ?? 0)].join(" ");
    recordAudit(db, { event: "canvas-request", outcome: event.classification ?? "unknown", detail });
    return;
  }
  if (event.route !== "read" || event.errorClass) recordAudit(db, { event: "canvas-" + event.route, outcome: event.errorClass ?? String(event.status), detail: [event.resource, event.trace ? "trace:" + event.trace : null].filter(Boolean).join(" ") || null });
}

interface MigrationRow { name: string; applied_at: string }

/** 5.0.5.7 Developer Console server snapshot (owner only). Reads only; never a secret, token, ciphertext or key. */
async function serverDiagnostics(env: WorkerEnv, request: Request, sessionCreatedAt: number, sessionExpiresAt: number, now: number) {
  const started = Date.now();
  let database: { reachable: boolean; roundTripMs: number | null; migrations: MigrationRow[] | null; error: string | null };
  try {
    await env.DB.prepare("SELECT 1 AS ok").first();
    const roundTripMs = Date.now() - started;
    let migrations: MigrationRow[] | null = null;
    try { migrations = (await env.DB.prepare("SELECT name, applied_at FROM d1_migrations ORDER BY id").all<MigrationRow>()).results.map(row => ({ name: String(row.name).slice(0, 80), applied_at: String(row.applied_at).slice(0, 40) })); }
    catch { migrations = null; }
    database = { reachable: true, roundTripMs, migrations, error: null };
  } catch {
    database = { reachable: false, roundTripMs: null, migrations: null, error: "The database did not answer" };
  }
  const setup = await bffFor(env, request, event => auditBffEvent(env.DB, event));
  let canvas: Record<string, unknown>;
  if (setup.kind === "ready") {
    try { canvas = { available: true, ...(await setup.handler.serverDiagnostics(OWNER_ACCOUNT_ID)) }; }
    catch { canvas = { available: false, reason: "The Canvas state could not be read" }; }
  } else canvas = { available: false, reason: setup.reason, mode: (env.NORTHSTAR_BFF_MODE ?? "off") || "off" };
  let events: unknown[] = [];
  try { events = database.reachable ? await listAudit(env.DB, 100) : []; } catch { events = []; }
  const metadata = env.CF_VERSION_METADATA;
  const safe = (value: unknown, max: number) => (typeof value === "string" ? value.replace(/[^A-Za-z0-9 .:_-]/g, "").slice(0, max) || null : null);
  return {
    worker: workerNameOf(env), version: APP_VERSION, environment: safe(env.NORTHSTAR_ENVIRONMENT, 20) ?? "unspecified",
    deployment: metadata ? { versionId: safe(metadata.id, 64), tag: safe(metadata.tag, 64), timestamp: safe(metadata.timestamp, 40) } : null,
    observedAt: new Date(now).toISOString(),
    signIn: { authenticated: true, createdAt: new Date(sessionCreatedAt).toISOString(), expiresAt: new Date(sessionExpiresAt).toISOString(), reauthenticatedRecently: now - sessionCreatedAt <= CREDENTIAL_REAUTH_SECONDS * 1000 },
    ownerSignIn: { configured: parsePassphraseHash(env.NORTHSTAR_OWNER_PASSPHRASE_HASH) !== null },
    signingKey: { configured: Boolean(env.NORTHSTAR_BFF_SECRET) },
    database, canvas, events,
  };
}
