import { describe, expect, it } from "vitest";
import { createHarness } from "../test-support";
import { BFF_HEADER } from "../../src/domain/bff-contract";
import { FIXTURE_PERSONAL_TOKEN } from "../fixtures/fixture-canvas";
import { FIXTURE_TENANT_ORIGIN, FIXTURE_TENANT_SCOPE, IDS } from "../fixtures/canvas-fixture-data";
import { CANVAS_ENDPOINTS } from "./canvas-allowlist";
import { PROVIDER_RESOURCES } from "../../src/domain/canvas-resources";
import { createMemoryCredentialStore } from "./credential-store";
import { openCredential, redact } from "./crypto";

// NORTHSTAR 5.0.5.4 WP-12: adversarial tests of the personal-token mode (docs/5.0.5.4/SECURITY-TESTING-5.0.5.4.md).
// Simulated tenant, synthetic tokens. Each test names the attack it tries.

const app = { [BFF_HEADER]: "1", "content-type": "application/json" };
const read = (resource: string, extra = "") => "/api/northstar/v1/provider/read?resource=" + resource + extra;

async function setup(accountOf?: (request: Request) => string | null) {
  const store = createMemoryCredentialStore();
  const harness = await createHarness({ authMode: "personal-token", credentialStore: store, accountOf, perPage: 1 });
  const upstream: Array<{ url: string; authorization: string | null }> = [];
  const original = harness.config.upstreamFetch;
  let answer: ((url: URL) => Response | null) | null = null;
  harness.config.upstreamFetch = async (input, init) => {
    const url = new URL(String(input));
    upstream.push({ url: url.href, authorization: new Headers(init?.headers).get("authorization") });
    return answer?.(url) ?? original(input, init);
  };
  const connect = (headers: Record<string, string> = {}, token = FIXTURE_PERSONAL_TOKEN) =>
    harness.browserFetch("/api/northstar/v1/credential", { method: "POST", headers: { ...app, ...headers }, body: JSON.stringify({ institution: FIXTURE_TENANT_SCOPE, token }) });
  return { harness, store, upstream, connect, answerWith: (fn: typeof answer) => { answer = fn; } };
}

describe("adversarial: personal-token mode", () => {
  it("a bearer header sent by the browser is never forwarded: Canvas only ever sees the stored token", async () => {
    const { harness, connect, upstream } = await setup();
    await connect();
    const response = await harness.browserFetch(read("courses"), { headers: { ...app, authorization: "Bearer attacker-chosen-token-0000000000" } });
    expect(response.status).toBe(200);
    expect(upstream.at(-1)?.authorization).toBe("Bearer " + FIXTURE_PERSONAL_TOKEN);
    expect(upstream.some(entry => entry.authorization?.includes("attacker"))).toBe(false);
  });

  it("a token in the URL is not accepted anywhere (query parameters are refused or ignored)", async () => {
    const { harness, store, upstream } = await setup();
    expect((await harness.browserFetch(read("courses", "&token=" + FIXTURE_PERSONAL_TOKEN), { headers: app })).status).toBe(400);
    const viaQuery = await harness.browserFetch("/api/northstar/v1/credential?institution=" + FIXTURE_TENANT_SCOPE + "&token=" + FIXTURE_PERSONAL_TOKEN, { method: "POST", headers: app, body: "{}" });
    expect(viaQuery.status).toBe(400);
    expect(await store.get("local-owner")).toBeNull();
    expect(upstream).toEqual([]);
  });

  it("cross-site disconnect (CSRF) is refused and the credential is kept", async () => {
    const { harness, store, connect } = await setup();
    await connect();
    for (const headers of [{ "content-type": "application/json" }, { ...app, origin: "https://evil.example" }, { ...app, "sec-fetch-site": "cross-site" }]) {
      expect((await harness.browserFetch("/api/northstar/v1/disconnect", { method: "POST", headers })).status).toBe(403);
    }
    expect((await store.get("local-owner"))?.state).toBe("active");
  });

  it("no CORS: a preflight is never granted", async () => {
    const { harness } = await setup();
    const response = await harness.browserFetch("/api/northstar/v1/credential", { method: "OPTIONS", headers: { origin: "https://evil.example", "access-control-request-method": "POST" } });
    expect(response.status).toBe(405);
    expect(response.headers.get("access-control-allow-origin")).toBeNull();
  });

  it("Canvas error bodies are never echoed to the browser (no reflection of upstream content)", async () => {
    const { connect, harness, answerWith } = await setup();
    answerWith(url => url.pathname.endsWith("/profile") ? new Response(JSON.stringify({ errors: [{ message: "MARKER-from-canvas <script>" }] }), { status: 401, headers: { "content-type": "application/json" } }) : null);
    const refused = await connect();
    expect(await refused.text()).not.toContain("MARKER");
    answerWith(() => null);
    await connect();
    // 5.0.5.7: a 403 without Canvas's own error is not called "not permitted" (no evidence Canvas judged it): 502.
    answerWith(url => url.pathname.endsWith("/courses") ? new Response("MARKER-forbidden-body", { status: 403 }) : null);
    const refusedBeforeCanvas = await harness.browserFetch(read("courses"), { headers: app });
    expect(refusedBeforeCanvas.status).toBe(502);
    expect(await refusedBeforeCanvas.text()).not.toContain("MARKER");
    // Canvas's own permission refusal is still 403, and its message is not reflected either.
    answerWith(url => url.pathname.endsWith("/courses") ? new Response(JSON.stringify({ status: "unauthorized", errors: [{ message: "user not authorized to perform that action MARKER" }] }), { status: 403, headers: { "content-type": "application/json" } }) : null);
    const forbidden = await harness.browserFetch(read("courses"), { headers: app });
    expect(forbidden.status).toBe(403);
    expect(await forbidden.text()).not.toContain("MARKER");
  });

  it("a pagination cursor signed for one account is rejected for another (no cross-account replay)", async () => {
    const { harness, connect } = await setup(request => request.headers.get("x-account"));
    await connect({ "x-account": "account-with-a-long-identifier-alice" });
    await connect({ "x-account": "account-with-a-long-identifier-bob" });
    const first = await (await harness.browserFetch(read("courses"), { headers: { ...app, "x-account": "account-with-a-long-identifier-alice" } })).json() as { next: string | null };
    expect(first.next).toBeTruthy();
    const replay = await harness.browserFetch(read("courses", "&cursor=" + encodeURIComponent(first.next!)), { headers: { ...app, "x-account": "account-with-a-long-identifier-bob" } });
    expect(replay.status).toBe(409);
    const own = await harness.browserFetch(read("courses", "&cursor=" + encodeURIComponent(first.next!)), { headers: { ...app, "x-account": "account-with-a-long-identifier-alice" } });
    expect(own.status).toBe(200);
  });

  it("a pagination link from Canvas pointing elsewhere is not followed with the token", async () => {
    const { harness, connect, upstream, answerWith } = await setup();
    await connect();
    answerWith(url => url.pathname.endsWith("/courses") ? new Response("[]", { status: 200, headers: { "content-type": "application/json", link: "<https://evil.example/api/v1/courses?page=2>; rel=\"next\"" } }) : null);
    const response = await harness.browserFetch(read("courses"), { headers: app });
    expect(response.status).toBe(502);
    expect(upstream.every(entry => new URL(entry.url).origin === FIXTURE_TENANT_ORIGIN)).toBe(true);
  });

  it("a redirect during a read is not followed (the token never reaches the redirect target)", async () => {
    const { harness, connect, upstream, answerWith } = await setup();
    await connect();
    answerWith(url => url.pathname.endsWith("/courses") ? new Response(null, { status: 302, headers: { location: "https://evil.example/collect" } }) : null);
    expect((await harness.browserFetch(read("courses"), { headers: app })).status).toBe(502);
    expect(upstream.some(entry => entry.url.startsWith("https://evil.example"))).toBe(false);
  });

  it("concurrent saves leave one consistent, decryptable credential", async () => {
    const { harness, store, connect } = await setup();
    const second = harness.config.fixture!.issuePersonalToken();
    const results = await Promise.all([connect(), connect({}, second)]);
    expect(results.map(r => r.status)).toEqual([200, 200]);
    const record = (await store.get("local-owner"))!;
    const opened = await openCredential(harness.config.credentialKeys!, record.envelope!, "canvas-personal-token|local-owner|" + FIXTURE_TENANT_ORIGIN);
    expect(opened.ok && [FIXTURE_PERSONAL_TOKEN, second].includes(opened.plaintext)).toBe(true);
  });

  it("a record whose state was forged to active without an envelope is not used", async () => {
    const { harness, store, connect, upstream } = await setup();
    await connect();
    await store.put({ ...(await store.get("local-owner"))!, envelope: null, state: "active" });
    const before = upstream.length;
    expect((await harness.browserFetch(read("courses"), { headers: app })).status).toBe(401);
    expect(upstream.length).toBe(before);
  });

  it("the log redactor removes the secret part of a Canvas-shaped token", () => {
    const canvasShaped = "7~" + "AbCdEfGhIjKlMnOpQrStUvWxYz0123456789AbCdEfGhIjKlMnOpQrStUvWxYz01";
    const text = redact("request failed: Authorization: Bearer " + canvasShaped + " for " + canvasShaped);
    expect(text).not.toContain(canvasShaped.slice(2));
  });
});

// Stage D (5.0.5.4): Canvas is only ever asked for allowlisted GETs, whatever the browser sends. The simulated tenant
// records every request it receives (method, path and query; never headers), so the test sees exactly what Canvas
// would have received.
describe("adversarial: no route, method or parameter can make Canvas perform a write (personal-token mode)", () => {
  const allowed = Object.values(CANVAS_ENDPOINTS).map(endpoint => new RegExp("^" + endpoint.path.replace(/:[a-z]+/g, "[^/?#]+") + "(\\?|$)"));
  const isAllowlistedGet = (entry: string) => {
    const [method, target] = entry.split(" ", 2);
    return method === "GET" && allowed.some(pattern => pattern.test(target));
  };

  it("every upstream request is an allowlisted GET after a battery of write-shaped requests", async () => {
    const { harness, connect } = await setup();
    expect((await connect()).status).toBe(200);
    const course = IDS.hist;
    const scoped: Record<string, string> = { profile: "", courses: "", enrollments: "", "calendar-events": "&contexts=" + IDS.bio + "&startDate=2026-12-01&endDate=2026-12-31", "module-items": "&course=" + IDS.bio + "&module=801", "page-body": "&course=" + IDS.bio + "&page=enzyme-kinetics-overview" };
    for (const resource of PROVIDER_RESOURCES) {
      const response = await harness.browserFetch(read(resource, scoped[resource] ?? "&course=" + IDS.bio), { headers: app });
      expect([resource, response.status]).toEqual([resource, 200]);
    }
    const methods = ["POST", "PUT", "PATCH", "DELETE"];
    const targets = [
      read("courses"), read("assignments", "&course=" + course), read("submissions", "&course=" + course),
      "/api/northstar/v1/provider/write", "/api/northstar/v1/provider/proxy?url=https://canvas.simulated.northstar.invalid/api/v1/courses",
      "/api/northstar/v1/canvas/api/v1/courses/" + course + "/assignments/1/submissions", "/api/northstar/v1/proxy?url=%2Fapi%2Fv1%2Fcourses",
    ];
    const outcomes: number[] = [];
    for (const method of methods) for (const target of targets) {
      const response = await harness.browserFetch(target, { method, headers: app, body: method === "DELETE" ? undefined : JSON.stringify({ submission: { body: "x" } }) });
      outcomes.push(response.status);
    }
    expect(outcomes.every(status => status === 404 || status === 405 || status === 400 || status === 403)).toBe(true);
    // Method-override headers and parameters are not honoured.
    for (const override of ["POST", "PUT", "DELETE"]) {
      const response = await harness.browserFetch(read("assignments", "&course=" + course), { headers: { ...app, "x-http-method-override": override, "x-method-override": override } });
      expect(response.status).toBe(200);
      expect((await harness.browserFetch(read("courses", "&_method=" + override), { headers: app })).status).toBe(400);
      expect((await harness.browserFetch(read("courses", "&method=" + override), { headers: app })).status).toBe(400);
    }
    // Path and parameter injection cannot reach another Canvas path.
    for (const injected of ["1/submissions", "1%2Fsubmissions", "1/../../users/self", "1?x=1", "../accounts/1"]) {
      expect((await harness.browserFetch(read("assignments", "&course=" + encodeURIComponent(injected)), { headers: app })).status).toBe(400);
    }
    expect((await harness.browserFetch("/api/northstar/v1/disconnect", { method: "POST", headers: app })).status).toBe(200);
    const log = harness.config.fixture!.log;
    expect(log.length).toBeGreaterThan(PROVIDER_RESOURCES.length);
    expect(log.filter(entry => !isAllowlistedGet(entry))).toEqual([]);
  });

  it("the read route answers only GET; every other method is refused before Canvas is contacted", async () => {
    const { harness, connect, upstream } = await setup();
    await connect();
    const before = upstream.length;
    for (const method of ["POST", "PUT", "PATCH", "DELETE"]) {
      expect((await harness.browserFetch(read("courses"), { method, headers: app, body: method === "DELETE" ? undefined : "{}" })).status).toBe(405);
    }
    expect(upstream.length).toBe(before);
  });
});
