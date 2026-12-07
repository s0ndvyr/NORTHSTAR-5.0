import { describe, expect, it } from "vitest";
import { createHarness, TEST_ORIGIN } from "../test-support";
import { BFF_HEADER } from "../../src/domain/bff-contract";
import { IDS } from "../fixtures/canvas-fixture-data";
import { createBffHandler, SESSION_COOKIE } from "./handler";
import { createCanvasConfigFromEnv, gateOf, BffConfigError } from "./config";
import { canvasScopesFor, canvasUrlFor, nextLinkFrom, validateNextLink } from "./canvas-allowlist";
import { base64url, redact } from "./crypto";
import { PROVIDER_RESOURCES } from "../../src/domain/canvas-resources";

const read = (resource: string, extra = "") => "/api/northstar/v1/provider/read?resource=" + resource + extra;

describe("BFF security boundary (NS-SEC-002, NS-SEC-003, NS-CAI-009)", () => {
  it("never sends a provider token or client secret to the browser", async () => {
    const harness = await createHarness();
    await harness.connect();
    const status = await harness.browserFetch("/api/northstar/v1/connection", { headers: { [BFF_HEADER]: "1" } });
    const page = await harness.browserFetch(read("courses"), { headers: { [BFF_HEADER]: "1" } });
    const text = (await status.text()) + (await page.text());
    expect(text).not.toMatch(/sim-access|sim-refresh|simulated-secret|access_token|refresh_token/);
    expect(harness.cookie()).toMatch(/^[A-Za-z0-9_-]{40,}$/);
  });

  it("issues an HttpOnly, SameSite, path-scoped session cookie and rotates it after authorization", async () => {
    const harness = await createHarness();
    const start = await harness.browserFetch("/api/northstar/v1/oauth/start", { headers: { "sec-fetch-site": "none" } });
    const before = harness.cookie();
    expect(start.headers.get("set-cookie")).toMatch(new RegExp("^" + SESSION_COOKIE + "=[^;]+; Path=/api/northstar/v1; HttpOnly; SameSite=Lax; Max-Age=\\d+$"));
    await harness.browserFetch(start.headers.get("location")!);
    expect(harness.cookie()).not.toBe(before);
  });

  it("rejects requests without the app header, from another origin, or cross-site", async () => {
    const harness = await createHarness();
    await harness.connect();
    expect((await harness.browserFetch(read("courses"))).status).toBe(403);
    expect((await harness.browserFetch(read("courses"), { headers: { [BFF_HEADER]: "1", origin: "https://evil.example" } })).status).toBe(403);
    expect((await harness.browserFetch(read("courses"), { headers: { [BFF_HEADER]: "1", "sec-fetch-site": "cross-site" } })).status).toBe(403);
    expect((await harness.browserFetch("/api/northstar/v1/disconnect", { method: "POST" })).status).toBe(403);
    expect((await harness.browserFetch("/api/northstar/v1/connection", { method: "OPTIONS" })).headers.get("access-control-allow-origin")).toBeNull();
  });

  it("rejects an OAuth callback with a wrong or replayed state", async () => {
    const harness = await createHarness();
    const start = await harness.browserFetch("/api/northstar/v1/oauth/start", { headers: { "sec-fetch-site": "none" } });
    const callback = new URL(start.headers.get("location")!, TEST_ORIGIN);
    const forged = new URL(callback); forged.searchParams.set("state", "forged");
    expect((await harness.browserFetch(forged.pathname + forged.search)).headers.get("location")).toBe("/integrations/canvas?canvas=error");
    // The legitimate state was consumed by the failed attempt? No: a forged state does not consume it; a replay after success does.
    expect((await harness.browserFetch(callback.pathname + callback.search)).headers.get("location")).toBe("/integrations/canvas?canvas=connected");
    expect((await harness.browserFetch(callback.pathname + callback.search)).headers.get("location")).toBe("/integrations/canvas?canvas=error");
  });

  it("refuses unknown resources, unexpected parameters and path injection (not a generic proxy)", async () => {
    const harness = await createHarness();
    await harness.connect();
    const headers = { [BFF_HEADER]: "1" };
    for (const path of [read("quizzes"), read("assignments"), read("assignments", "&course=1/../../admin"), read("courses", "&url=https://evil.example"), read("courses", "&course=1"), "/api/northstar/v1/provider/write"]) {
      const response = await harness.browserFetch(path, { headers });
      expect(response.status, path).toBeGreaterThanOrEqual(400);
    }
    expect((await harness.browserFetch(read("courses"), { method: "POST", headers })).status).toBe(405);
  });

  it("rejects a tampered pagination cursor or one replayed for a different scope", async () => {
    const harness = await createHarness();
    await harness.connect();
    const headers = { [BFF_HEADER]: "1" };
    const first = await (await harness.browserFetch(read("assignments", "&course=" + IDS.hist), { headers })).json() as { next: string };
    expect(first.next).toBeTruthy();
    const tampered = first.next.slice(0, -3) + "AAA";
    expect((await harness.browserFetch(read("assignments", "&course=" + IDS.hist + "&cursor=" + encodeURIComponent(tampered)), { headers })).status).toBe(409);
    expect((await harness.browserFetch(read("assignments", "&course=" + IDS.bio + "&cursor=" + encodeURIComponent(first.next)), { headers })).status).toBe(409);
    expect((await harness.browserFetch(read("assignments", "&course=" + IDS.hist + "&cursor=" + encodeURIComponent(first.next)), { headers })).status).toBe(200);
  });

  it("only follows next links on the same tenant endpoint with the same query", () => {
    const base = canvasUrlFor({ resource: "assignments", params: { course: "5" } }, "https://canvas.example.edu");
    expect(base.href).toBe("https://canvas.example.edu/api/v1/courses/5/assignments?order_by=due_at&per_page=50");
    expect(validateNextLink("https://canvas.example.edu/api/v1/courses/5/assignments?order_by=due_at&per_page=10&page=2", base)).not.toBeNull();
    expect(validateNextLink("https://canvas.example.edu/api/v1/courses/5/assignments?order_by=due_at&page=bookmark:WzEyM10", base)).not.toBeNull();
    expect(validateNextLink("https://evil.example/api/v1/courses/5/assignments?order_by=due_at&page=2", base)).toBeNull();
    expect(validateNextLink("https://canvas.example.edu/api/v1/courses/6/assignments?order_by=due_at&page=2", base)).toBeNull();
    expect(validateNextLink("https://canvas.example.edu/api/v1/courses/5/assignments?order_by=due_at&page=2&include[]=everything", base)).toBeNull();
    expect(validateNextLink("https://canvas.example.edu/api/v1/courses/5/assignments?page=2", base)).toBeNull();
    expect(nextLinkFrom('<https://a/x?page=1>; rel="current",<https://a/x?page=2>; rel="next",<https://a/x?page=1>; rel="first"')).toBe("https://a/x?page=2");
    expect(nextLinkFrom('<https://a/x?page=1>; rel="first"')).toBeNull();
  });

  it("requests least-privilege, read-only developer-key scopes", () => {
    const scopes = canvasScopesFor([...PROVIDER_RESOURCES]);
    expect(scopes.every(scope => scope.startsWith("url:GET|/api/v1/"))).toBe(true);
    expect(canvasScopesFor(["profile", "courses"])).toEqual(["url:GET|/api/v1/users/:user_id/profile", "url:GET|/api/v1/courses"]);
  });

  it("disconnect revokes upstream, forgets the session and later reads require authorization", async () => {
    const harness = await createHarness();
    await harness.connect();
    const headers = { [BFF_HEADER]: "1" };
    const response = await harness.browserFetch("/api/northstar/v1/disconnect", { method: "POST", headers });
    expect(response.status).toBe(200);
    expect(harness.config.fixture!.log).toContain("DELETE /login/oauth2/token");
    expect(harness.cookie()).toBeNull();
    expect((await harness.browserFetch(read("courses"), { headers })).status).toBe(401);
    expect(await harness.handler.sessionCount()).toBe(0);
  });

  it("logs no secrets, bodies or tokens", async () => {
    const harness = await createHarness();
    await harness.connect();
    await harness.browserFetch(read("courses"), { headers: { [BFF_HEADER]: "1" } });
    const logs = JSON.stringify(harness.logs);
    expect(harness.logs.length).toBeGreaterThan(0);
    expect(logs).not.toMatch(/sim-access|sim-refresh|sim-code|Bearer|Cell Biology|state=/);
    expect(redact("Authorization: Bearer abc.def access_token=xyz " + "q".repeat(40))).toBe("Authorization: [redacted] [redacted] access_token=[redacted] [redacted]");
  });

  it("the simulated scenario switch exists only in simulated mode", async () => {
    const harness = await createHarness();
    const ok = await harness.browserFetch("/api/northstar/v1/simulated/scenario", { method: "POST", headers: { [BFF_HEADER]: "1", "content-type": "application/json" }, body: JSON.stringify({ scenario: "grade-posted" }) });
    expect(ok.status).toBe(200);
    const canvas = createBffHandler(await createCanvasConfigFromEnv({ NORTHSTAR_CANVAS_ORIGIN: "https://canvas.example.edu", NORTHSTAR_PUBLIC_ORIGIN: "https://northstar.example", NORTHSTAR_BFF_SECRET: base64url(new Uint8Array(32).fill(7)), NORTHSTAR_CANVAS_CLIENT_ID: "1", NORTHSTAR_CANVAS_CLIENT_SECRET: "x" }));
    const refused = await canvas(new Request("https://northstar.example/api/northstar/v1/simulated/scenario", { method: "POST", headers: { [BFF_HEADER]: "1" }, body: "{}" }));
    expect(refused.status).toBe(404);
  });
});

describe("NSX-027 / NS-CAN-011 authorization gate", () => {
  const env = { NORTHSTAR_CANVAS_ORIGIN: "https://canvas.example.edu", NORTHSTAR_PUBLIC_ORIGIN: "https://northstar.example", NORTHSTAR_BFF_SECRET: base64url(new Uint8Array(32).fill(9)), NORTHSTAR_CANVAS_CLIENT_ID: "10000000000001", NORTHSTAR_CANVAS_CLIENT_SECRET: "secret" };

  it("without a written authorization record the gate is closed: no OAuth start and no Canvas read", async () => {
    let upstreamCalls = 0;
    const config = await createCanvasConfigFromEnv(env);
    config.upstreamFetch = async () => { upstreamCalls += 1; return new Response("{}"); };
    expect(gateOf(config).open).toBe(false);
    const handler = createBffHandler(config);
    const start = await handler(new Request("https://northstar.example/api/northstar/v1/oauth/start"));
    expect(start.headers.get("location")).toBe("/integrations/canvas?canvas=gate-closed");
    const status = await (await handler(new Request("https://northstar.example/api/northstar/v1/connection", { headers: { [BFF_HEADER]: "1" } }))).json() as { gate: { open: boolean; reason: string } };
    expect(status.gate.open).toBe(false);
    expect(status.gate.reason).toMatch(/NSX-027/);
    const readResponse = await handler(new Request("https://northstar.example" + read("courses"), { headers: { [BFF_HEADER]: "1" } }));
    expect(readResponse.status).toBe(403);
    expect(upstreamCalls).toBe(0);
  });

  it("with a record the gate opens and OAuth starts at the configured tenant with read-only scopes", async () => {
    const handler = createBffHandler(await createCanvasConfigFromEnv({ ...env, NORTHSTAR_CANVAS_AUTHORIZATION_RECORD: "AUTH-2026-001" }));
    const start = await handler(new Request("https://northstar.example/api/northstar/v1/oauth/start"));
    const location = new URL(start.headers.get("location")!);
    expect(location.origin + location.pathname).toBe("https://canvas.example.edu/login/oauth2/auth");
    expect(location.searchParams.get("redirect_uri")).toBe("https://northstar.example/api/northstar/v1/oauth/callback");
    expect(location.searchParams.get("scope")!.split(" ").every(scope => scope.startsWith("url:GET|"))).toBe(true);
    expect(start.headers.get("set-cookie")).toContain("Secure");
  });

  it("refuses insecure or incomplete real-Canvas configuration", async () => {
    await expect(createCanvasConfigFromEnv({ ...env, NORTHSTAR_CANVAS_ORIGIN: "http://canvas.example.edu" })).rejects.toBeInstanceOf(BffConfigError);
    await expect(createCanvasConfigFromEnv({ ...env, NORTHSTAR_PUBLIC_ORIGIN: "http://northstar.example" })).rejects.toBeInstanceOf(BffConfigError);
    await expect(createCanvasConfigFromEnv({ ...env, NORTHSTAR_BFF_SECRET: base64url(new Uint8Array(8)) })).rejects.toThrow(/32 bytes/);
    await expect(createCanvasConfigFromEnv({ ...env, NORTHSTAR_CANVAS_CLIENT_SECRET: "" })).rejects.toBeInstanceOf(BffConfigError);
  });

  // Regression for D3 (2026-11-30): one authorization must never invalidate another (the simulated upstream used to keep
  // a single global token, so a second session's sign-in made the first one look revoked).
  it("two browser sessions hold independent authorizations; refreshing or revoking one leaves the other working", async () => {
    const harness = await createHarness();
    await harness.connect();
    const second = harness.newBrowser();
    await second.connect();
    const headers = { [BFF_HEADER]: "1" };
    expect((await harness.browserFetch(read("courses"), { headers })).status).toBe(200);
    expect((await second.browserFetch(read("courses"), { headers })).status).toBe(200);
    harness.scenario("expire-token"); // the next call answers 401 once; that session refreshes server-side
    expect((await second.browserFetch(read("courses"), { headers })).status).toBe(200);
    expect((await harness.browserFetch(read("courses"), { headers })).status).toBe(200);
    expect((await second.browserFetch("/api/northstar/v1/disconnect", { method: "POST", headers })).status).toBe(200);
    expect((await second.browserFetch(read("courses"), { headers })).status).toBe(401);
    expect((await harness.browserFetch(read("courses"), { headers })).status).toBe(200);
  });
});
