import { pkceChallenge } from "../bff/crypto";
import { FIXTURE_SCENARIOS, FIXTURE_TENANT_ORIGIN, IDS, createFixtureDataset, type FixtureDataset, type FixtureScenario } from "./canvas-fixture-data";

/**
 * SIMULATED CANVAS UPSTREAM — NOT CANVAS. An in-process, fetch-compatible stand-in for a Canvas tenant used ONLY when
 * the BFF runs in "simulated" mode (development and tests). It implements the HTTP behaviour the BFF relies on so the
 * real BFF code path (OAuth code exchange and refresh, bearer header, Link pagination, string IDs, throttling headers,
 * 401/403/404/429/5xx) is exercised without any network access or real institution data.
 */
/**
 * SYNTHETIC personal access token for simulated mode (5.0.5.4). It is not a Canvas credential and works nowhere but the
 * in-process fixture below; it exists so that the token form can be exercised in development, tests and journeys.
 */
export const FIXTURE_PERSONAL_TOKEN = "SIMULATED~northstar-synthetic-personal-token-0001";

export interface FixtureCanvas {
  origin: string;
  /** Issues another synthetic personal token (as a user creating one in Canvas › Account › Settings). */
  issuePersonalToken(): string;
  /** Deletes a synthetic personal token (as a user deleting it under Approved Integrations): Canvas then answers 401. */
  revokePersonalToken(token: string): void;
  fetch(input: string | URL | Request, init?: RequestInit): Promise<Response>;
  setScenario(scenario: FixtureScenario): void;
  scenario(): FixtureScenario;
  /** Requests received (method + path + query, no headers or tokens), for test assertions. */
  log: string[];
}

const PER_PAGE_DEFAULT = 3;

export function createFixtureCanvas(options: { now?: () => Date; perPage?: number } = {}): FixtureCanvas {
  const now = options.now ?? (() => new Date());
  const perPageDefault = options.perPage ?? PER_PAGE_DEFAULT;
  let scenario: FixtureScenario = "baseline";
  let tokenCounter = 0;
  // Independent grants per authorization, as in Canvas: one session's refresh or revocation never invalidates another's.
  const accessTokens = new Map<string, { expiresAt: number; refresh: string }>();
  const refreshTokens = new Set<string>();
  /** Issued authorization codes and the PKCE challenge each was issued with (RFC 7636; null when none was sent). */
  const codes = new Map<string, string | null>();
  /** Personal tokens do not expire and cannot be refreshed; they stop working only when deleted. */
  const personalTokens = new Set<string>([FIXTURE_PERSONAL_TOKEN]);
  let rateLimited = false;
  const log: string[] = [];

  const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
    new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json; charset=utf-8", ...headers } });

  function dataset(): FixtureDataset { return createFixtureDataset(now(), scenario); }

  function issueTokens(refresh: string | null) {
    tokenCounter += 1;
    const access = "sim-access-" + tokenCounter + "-" + Math.random().toString(36).slice(2);
    const refreshToken = refresh ?? "sim-refresh-" + tokenCounter + "-" + Math.random().toString(36).slice(2);
    refreshTokens.add(refreshToken);
    accessTokens.set(access, { expiresAt: now().getTime() + 3600_000, refresh: refreshToken });
    return { access_token: access, token_type: "Bearer", refresh_token: refreshToken, expires_in: 3600, user: { id: IDS.user, name: "Simulated Student" } };
  }

  /** JSON serialization honouring Accept: application/json+canvas-string-ids (64-bit IDs as strings). */
  function serialize(value: unknown, stringIds: boolean): string {
    const text = JSON.stringify(value);
    if (stringIds) return text;
    // Without string IDs Canvas sends integers; reproduce that so the mapper's unsafe-number rejection is testable.
    return text.replace(/"(id|course_id|assignment_id|assignment_group_id|enrollment_term_id|content_id|module_id|user_id|course_section_id|page_id)":"(\d+)"/g, "\"$1\":$2");
  }

  function page(items: unknown[], url: URL, stringIds: boolean, failSecondPage = false): Response {
    // Like Canvas, the server caps per_page (the cap is not part of the public contract): the client must follow links.
    const perPage = Math.max(1, Math.min(perPageDefault, Number(url.searchParams.get("per_page")) || perPageDefault));
    const pageNumber = Math.max(1, Number(url.searchParams.get("page")) || 1);
    if (failSecondPage && pageNumber === 2) return json({ errors: [{ message: "simulated outage" }] }, 503);
    const slice = items.slice((pageNumber - 1) * perPage, pageNumber * perPage);
    const headers: Record<string, string> = { "content-type": "application/json; charset=utf-8", "x-request-cost": "0.5", "x-rate-limit-remaining": String(700 - log.length) };
    const links: string[] = [];
    const base = new URL(url.href);
    base.searchParams.set("per_page", String(perPage));
    const link = (number: number, rel: string) => { base.searchParams.set("page", String(number)); links.push("<" + base.href + ">; rel=\"" + rel + "\""); };
    link(pageNumber, "current");
    if (pageNumber * perPage < items.length) link(pageNumber + 1, "next");
    link(1, "first");
    headers.link = links.join(",");
    return new Response(serialize(slice, stringIds), { status: 200, headers });
  }

  async function handle(request: Request): Promise<Response> {
    const url = new URL(request.url);
    if (url.origin !== FIXTURE_TENANT_ORIGIN) return json({ error: "unknown host" }, 502);
    log.push(request.method + " " + url.pathname + (url.search ? url.search : ""));
    // OAuth authorization endpoint: the simulated user always approves.
    if (url.pathname === "/login/oauth2/auth" && request.method === "GET") {
      const redirect = url.searchParams.get("redirect_uri");
      const state = url.searchParams.get("state");
      if (!redirect || !state || url.searchParams.get("response_type") !== "code") return json({ error: "invalid_request" }, 400);
      const code = "sim-code-" + Math.random().toString(36).slice(2);
      const challenge = url.searchParams.get("code_challenge");
      if (challenge !== null && url.searchParams.get("code_challenge_method") !== "S256") return json({ error: "invalid_request" }, 400);
      codes.set(code, challenge);
      const target = new URL(redirect);
      target.searchParams.set("code", code);
      target.searchParams.set("state", state);
      return new Response(null, { status: 302, headers: { location: target.href } });
    }
    if (url.pathname === "/login/oauth2/token") {
      if (request.method === "DELETE") {
        const presented = (request.headers.get("authorization") ?? "").replace(/^Bearer /, "");
        const grant = accessTokens.get(presented);
        // As Canvas: the revocation must be authenticated by a valid, unexpired access token of the grant.
        if (!grant || grant.expiresAt <= now().getTime() || scenario === "revoke-token") return json({ errors: [{ message: "Invalid access token." }] }, 401);
        refreshTokens.delete(grant.refresh); for (const [token, value] of accessTokens) if (value.refresh === grant.refresh) accessTokens.delete(token);
        return json({});
      }
      if (request.method !== "POST") return json({ error: "method" }, 405);
      const form = new URLSearchParams(await request.text());
      if (form.get("client_id") !== "simulated-client" || form.get("client_secret") !== "simulated-secret") return json({ error: "invalid_client" }, 401);
      if (form.get("grant_type") === "authorization_code") {
        const code = form.get("code") ?? "";
        if (!codes.has(code)) return json({ error: "invalid_grant" }, 400);
        const challenge = codes.get(code)!;
        codes.delete(code);
        // A code issued for a PKCE challenge is exchanged only with the matching verifier.
        if (challenge !== null && (await pkceChallenge(form.get("code_verifier") ?? "")) !== challenge) return json({ error: "invalid_grant" }, 400);
        return json(issueTokens(null));
      }
      if (form.get("grant_type") === "refresh_token") {
        const presented = form.get("refresh_token") ?? "";
        if (!refreshTokens.has(presented) || scenario === "revoke-token") return json({ error: "invalid_grant" }, 400);
        const tokens = issueTokens(presented);
        return json({ access_token: tokens.access_token, token_type: "Bearer", expires_in: 3600 });
      }
      return json({ error: "unsupported_grant_type" }, 400);
    }
    if (!url.pathname.startsWith("/api/v1/")) return json({ errors: [{ message: "not found" }] }, 404);
    // 5.0.5.7: a security service in front of the simulated school (the behaviour found by the 4.x vs 5.0.5.6
    // investigation): "edge-block" refuses every API request with a Cloudflare-style HTML page before Canvas runs;
    // "edge-requires-browser-ua" refuses only requests without a browser User-Agent.
    if (scenario === "edge-block" || (scenario === "edge-requires-browser-ua" && !(request.headers.get("user-agent") ?? "").startsWith("Mozilla/"))) {
      return new Response("<!DOCTYPE html><html><head><title>Attention Required! | Cloudflare</title></head><body>Sorry, you have been blocked</body></html>", { status: 403, headers: { "content-type": "text/html; charset=UTF-8", server: "cloudflare", "cf-ray": "8f1e2d3c4b5a6978-IAD" } });
    }
    if (request.method !== "GET") return json({ errors: [{ message: "simulated tenant is read-only" }] }, 405);
    const presented = (request.headers.get("authorization") ?? "").replace(/^Bearer /, "");
    const personal = personalTokens.has(presented);
    const grant = personal ? { expiresAt: Number.POSITIVE_INFINITY, refresh: "" } : accessTokens.get(presented);
    if (scenario === "revoke-token" || !grant) return json({ errors: [{ message: "Invalid access token." }] }, 401, { "www-authenticate": "Bearer realm=\"canvas-lms\"" });
    if (!personal && (scenario === "expire-token" || grant.expiresAt <= now().getTime())) {
      // The access token expired: Canvas answers 401 until the client refreshes it.
      if (scenario === "expire-token") scenario = "baseline";
      accessTokens.delete(presented);
      return json({ errors: [{ message: "Invalid access token." }] }, 401, { "www-authenticate": "Bearer realm=\"canvas-lms\", error=\"invalid_token\"" });
    }
    // Slow tenant: every API answer takes 400 ms, so a full sync lasts long enough to be interrupted in a journey.
    if (scenario === "slow-responses") await new Promise(resolve => setTimeout(resolve, 400));
    const stringIds = (request.headers.get("accept") ?? "").includes("application/json+canvas-string-ids");
    const data = dataset();
    const path = url.pathname.slice("/api/v1".length);
    let match: RegExpMatchArray | null;
    if (scenario === "rate-limit-once" && !rateLimited && /\/assignments$/.test(path)) {
      rateLimited = true;
      return json({ errors: [{ message: "403 Forbidden (Rate Limit Exceeded)" }] }, 429, { "retry-after": "1", "x-rate-limit-remaining": "0" });
    }
    if (path === "/users/self/profile" && scenario === "profile-forbidden") return json({ status: "unauthorized", errors: [{ message: "user not authorized to perform that action" }] }, 403);
    if (path === "/users/self/profile") return new Response(serialize(data.profile, stringIds), { headers: { "content-type": "application/json" } });
    if (path === "/courses") return page(data.courses, url, stringIds);
    if (path === "/users/self/enrollments") return page(data.enrollments, url, stringIds);
    if ((match = path.match(/^\/courses\/(\d+)\/(assignment_groups|assignments|students\/submissions|modules|pages|files)$/))) {
      const [, course, kind] = match;
      if (!data.courses.some(item => item.id === course)) return json({ errors: [{ message: "The specified resource does not exist." }] }, 404);
      if (kind === "assignment_groups") return page(data.assignmentGroups[course] ?? [], url, stringIds);
      if (kind === "assignments") return page(data.assignments[course] ?? [], url, stringIds, scenario === "outage-page-2" && course === IDS.hist);
      if (kind === "students/submissions") return page(data.submissions[course] ?? [], url, stringIds);
      if (kind === "modules") return page(data.modules[course] ?? [], url, stringIds);
      if (kind === "pages") {
        if (scenario === "malformed-pages") return json({ unexpected: "shape" });
        if (scenario === "pages-disabled" && course === IDS.bio) return json({ message: "That page has been disabled for this course" }, 404);
        return page((data.pages[course] ?? []).map(({ body: _body, ...rest }) => rest), url, stringIds);
      }
      const files = data.files[course];
      if (files === "forbidden") return json({ status: "unauthorized", errors: [{ message: "user not authorized to perform that action" }] }, 403);
      return page(files ?? [], url, stringIds);
    }
    if ((match = path.match(/^\/courses\/(\d+)\/modules\/(\d+)\/items$/))) return page(data.moduleItems[match[2]] ?? [], url, stringIds);
    if ((match = path.match(/^\/courses\/(\d+)\/pages\/([a-z0-9_.~-]+)$/i))) {
      const found = (data.pages[match[1]] ?? []).find(item => item.url === match![2]);
      if (!found) return json({ errors: [{ message: "page not found" }] }, 404);
      if (found.locked_for_user) return json({ ...found, body: null }, 200);
      return new Response(serialize(found, stringIds), { headers: { "content-type": "application/json" } });
    }
    if (path === "/calendar_events") {
      const contexts = url.searchParams.getAll("context_codes[]");
      const start = url.searchParams.get("start_date") ?? "0000";
      const end = url.searchParams.get("end_date") ?? "9999";
      const events = data.calendarEvents.filter(item => contexts.includes(String(item.context_code)) && String(item.start_at).slice(0, 10) >= start && String(item.start_at).slice(0, 10) <= end);
      return page(events, url, stringIds);
    }
    return json({ errors: [{ message: "The specified resource does not exist." }] }, 404);
  }

  return {
    origin: FIXTURE_TENANT_ORIGIN,
    log,
    issuePersonalToken() {
      tokenCounter += 1;
      const token = "SIMULATED~personal-" + tokenCounter + "-" + Math.random().toString(36).slice(2).padEnd(10, "0");
      personalTokens.add(token);
      return token;
    },
    revokePersonalToken(token) { personalTokens.delete(token); },
    async fetch(input, init) {
      const request = input instanceof Request ? input : new Request(input, init);
      return handle(request);
    },
    setScenario(next) {
      if (!FIXTURE_SCENARIOS.includes(next)) throw new Error("unknown scenario");
      scenario = next;
      rateLimited = false;
    },
    scenario: () => scenario,
  };
}
