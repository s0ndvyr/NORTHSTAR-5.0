import { describe, expect, it } from "vitest";
import { createHarness, TEST_ORIGIN } from "../test-support";
import { BFF_HEADER, disconnectMessage, parseRevocation } from "../../src/domain/bff-contract";
import { constantTimeEqual, pkceChallenge } from "./crypto";

// NORTHSTAR 5.0.5.3: OAuth and credential lifecycle (docs/5.0.5/CANVAS-INTEGRATION-AUDIT-5.0.5.3.md, G-1 to G-5, G-9).
// Everything here runs against the SIMULATED Canvas tenant; none of it proves the behaviour of a real Canvas tenant.

const headers = { [BFF_HEADER]: "1" };
const read = (resource: string) => "/api/northstar/v1/provider/read?resource=" + resource;
const T0 = Date.parse("2026-12-08T15:00:00Z");

/** A harness whose clock the test moves (the simulated tenant uses the same clock for token expiry). */
async function clockedHarness() {
  let now = T0;
  const harness = await createHarness({ now: () => new Date(now) });
  return { harness, advance: (ms: number) => { now += ms; } };
}

/** Wraps the upstream so a test can answer some Canvas requests itself; everything else reaches the simulated tenant. */
function intercept(harness: Awaited<ReturnType<typeof createHarness>>, answer: (method: string, url: URL, body: string) => Response | null) {
  const original = harness.config.upstreamFetch;
  const seen: Array<{ method: string; path: string; body: string }> = [];
  harness.config.upstreamFetch = async (input, init) => {
    const url = new URL(String(input));
    const method = (init?.method ?? "GET").toUpperCase();
    const body = typeof init?.body === "string" ? init.body : "";
    seen.push({ method, path: url.pathname, body });
    return answer(method, url, body) ?? original(input, init);
  };
  return { seen, restore: () => { harness.config.upstreamFetch = original; } };
}

const tokenOutage = (status = 503) => (method: string, url: URL) =>
  method === "POST" && url.pathname === "/login/oauth2/token" ? new Response(JSON.stringify({ errors: [{ message: "maintenance" }] }), { status }) : null;

describe("PKCE (RFC 7636, S256) on the authorization-code flow (G-2)", () => {
  it("sends an S256 challenge to Canvas and the matching verifier only in the server's token request", async () => {
    const harness = await createHarness();
    const { seen } = intercept(harness, () => null);
    const start = await harness.browserFetch("/api/northstar/v1/oauth/start", { headers: { "sec-fetch-site": "none" } });
    const authorize = harness.config.fixture!.log.find(entry => entry.startsWith("GET /login/oauth2/auth"))!;
    const params = new URLSearchParams(authorize.slice(authorize.indexOf("?") + 1));
    expect(params.get("code_challenge_method")).toBe("S256");
    expect(params.get("code_challenge")).toMatch(/^[A-Za-z0-9_-]{43}$/);
    // The browser never sees the verifier: not in the redirect, the cookie or any response.
    const callback = start.headers.get("location")!;
    expect(callback).not.toMatch(/verifier/);
    expect((await harness.browserFetch(callback)).headers.get("location")).toBe("/integrations/canvas?canvas=connected");
    const exchange = new URLSearchParams(seen.find(entry => entry.method === "POST" && entry.body.includes("grant_type=authorization_code"))!.body);
    expect(exchange.get("code_verifier")).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(await pkceChallenge(exchange.get("code_verifier")!)).toBe(params.get("code_challenge"));
  });

  it("a code exchanged with a different verifier is refused by the tenant, and nothing is connected", async () => {
    const harness = await createHarness();
    const original = harness.config.upstreamFetch;
    harness.config.upstreamFetch = async (input, init) => {
      const body = typeof init?.body === "string" ? init.body : "";
      if (body.includes("grant_type=authorization_code")) {
        const form = new URLSearchParams(body); form.set("code_verifier", "x".repeat(43));
        return original(input, { ...init, body: form.toString() });
      }
      return original(input, init);
    };
    const start = await harness.browserFetch("/api/northstar/v1/oauth/start", { headers: { "sec-fetch-site": "none" } });
    expect((await harness.browserFetch(start.headers.get("location")!)).headers.get("location")).toBe("/integrations/canvas?canvas=error");
    expect((await harness.browserFetch(read("courses"), { headers })).status).toBe(401);
  });
});

describe("OAuth state comparison (G-3)", () => {
  it("compares in constant time and refuses a forged state of the same length without consuming the real one", async () => {
    expect(constantTimeEqual("abc", "abc")).toBe(true);
    expect(constantTimeEqual("abc", "abd")).toBe(false);
    expect(constantTimeEqual("abc", "abcd")).toBe(false);
    expect(constantTimeEqual("", "")).toBe(true);
    const harness = await createHarness();
    const start = await harness.browserFetch("/api/northstar/v1/oauth/start", { headers: { "sec-fetch-site": "none" } });
    const callback = new URL(start.headers.get("location")!, TEST_ORIGIN);
    const real = callback.searchParams.get("state")!;
    const forged = new URL(callback);
    forged.searchParams.set("state", (real[0] === "A" ? "B" : "A") + real.slice(1));
    expect((await harness.browserFetch(forged.pathname + forged.search)).headers.get("location")).toBe("/integrations/canvas?canvas=error");
    expect((await harness.browserFetch(callback.pathname + callback.search)).headers.get("location")).toBe("/integrations/canvas?canvas=connected");
  });
});

describe("refresh: only a definitive refusal ends the authorization (G-1)", () => {
  it("a Canvas outage at the token endpoint after the access token expired keeps the authorization and answers a retryable error", async () => {
    const { harness, advance } = await clockedHarness();
    await harness.connect();
    advance(3_700_000); // past the simulated token lifetime (3600 s)
    const outage = intercept(harness, tokenOutage(503));
    const failed = await harness.browserFetch(read("courses"), { headers });
    expect(failed.status).toBe(503);
    expect(((await failed.json()) as { error: { class: string } }).error.class).toBe("server-error");
    // Still connected: the sealed tokens were kept.
    const status = await (await harness.browserFetch("/api/northstar/v1/connection", { headers })).json() as { state: string };
    expect(status.state).toBe("connected");
    outage.restore();
    expect((await harness.browserFetch(read("courses"), { headers })).status).toBe(200);
  });

  it("an outage during the early refresh (token still valid) does not interrupt reading", async () => {
    const { harness, advance } = await clockedHarness();
    await harness.connect();
    advance(3_600_000 - 60_000); // inside the 120 s refresh margin, not yet expired
    const outage = intercept(harness, tokenOutage(502));
    expect((await harness.browserFetch(read("courses"), { headers })).status).toBe(200);
    expect(outage.seen.some(entry => entry.method === "POST" && entry.path === "/login/oauth2/token")).toBe(true);
  });

  it("a network failure at the token endpoint is temporary too", async () => {
    const { harness, advance } = await clockedHarness();
    await harness.connect();
    advance(3_700_000);
    const original = harness.config.upstreamFetch;
    harness.config.upstreamFetch = async (input, init) => {
      if ((init?.method ?? "GET") === "POST") throw new TypeError("network down");
      return original(input, init);
    };
    expect((await harness.browserFetch(read("courses"), { headers })).status).toBe(503);
    harness.config.upstreamFetch = original;
    expect((await harness.browserFetch(read("courses"), { headers })).status).toBe(200);
  });

  it("a revoked refresh token (invalid_grant) still requires authorizing again", async () => {
    const { harness, advance } = await clockedHarness();
    await harness.connect();
    advance(3_700_000);
    harness.scenario("revoke-token");
    expect((await harness.browserFetch(read("courses"), { headers })).status).toBe(401);
    const status = await (await harness.browserFetch("/api/northstar/v1/connection", { headers })).json() as { state: string };
    expect(status.state).toBe("needs-reauthorization");
  });
});

describe("revocation (G-4, G-5, G-9)", () => {
  const disconnect = async (harness: Awaited<ReturnType<typeof createHarness>>) => {
    const response = await harness.browserFetch("/api/northstar/v1/disconnect", { method: "POST", headers });
    expect(response.status).toBe(200);
    return parseRevocation(await response.json());
  };

  it("disconnect revokes at Canvas and reports it", async () => {
    const harness = await createHarness();
    await harness.connect();
    expect(await disconnect(harness)).toBe("revoked");
    expect(await harness.browserFetch(read("courses"), { headers }).then(r => r.status)).toBe(401);
  });

  it("with an expired access token, the grant is renewed first so the revocation is authenticated", async () => {
    const { harness, advance } = await clockedHarness();
    await harness.connect();
    advance(3_700_000);
    const log = harness.config.fixture!.log;
    const before = log.length;
    expect(await disconnect(harness)).toBe("revoked");
    expect(log.slice(before)).toEqual(["POST /login/oauth2/token", "DELETE /login/oauth2/token"]);
  });

  it("when Canvas does not confirm, NORTHSTAR still forgets the session and says so", async () => {
    const harness = await createHarness();
    await harness.connect();
    intercept(harness, method => method === "DELETE" ? new Response("{}", { status: 500 }) : null);
    expect(await disconnect(harness)).toBe("not-confirmed");
    expect(harness.cookie()).toBeNull();
    expect(await harness.handler.sessionCount()).toBe(0);
  });

  it("a grant Canvas already refuses is reported as already invalid; no session reports none", async () => {
    const { harness, advance } = await clockedHarness();
    await harness.connect();
    advance(3_700_000);
    harness.scenario("revoke-token");
    expect(await disconnect(harness)).toBe("already-invalid");
    expect(await disconnect(harness)).toBe("none");
  });

  it("the simulated tenant refuses a revocation that is not authenticated by a valid token (as Canvas)", async () => {
    const harness = await createHarness();
    const answer = await harness.config.fixture!.fetch(harness.config.tenantOrigin + "/login/oauth2/token", { method: "DELETE", headers: { authorization: "Bearer not-a-token" } });
    expect(answer.status).toBe(401);
  });

  it("a session that reaches its 30-day limit is revoked at Canvas before it is forgotten", async () => {
    const { harness, advance } = await clockedHarness();
    await harness.connect();
    advance(31 * 86_400_000);
    const log = harness.config.fixture!.log;
    const before = log.length;
    const status = await (await harness.browserFetch("/api/northstar/v1/connection", { headers })).json() as { state: string };
    expect(status.state).toBe("disconnected");
    expect(log.slice(before)).toContain("DELETE /login/oauth2/token");
    expect(await harness.handler.sessionCount()).toBe(0);
  });

  it("the owner is told exactly what to do when the revocation is not confirmed", () => {
    expect(disconnectMessage("revoked", "Canvas").tone).toBe("ok");
    expect(disconnectMessage("not-confirmed", "Canvas")).toEqual({ tone: "action", text: expect.stringContaining("Account › Settings › Approved Integrations") });
    expect(disconnectMessage("failed", "Canvas").tone).toBe("action");
    expect(parseRevocation({ revocation: "revoked" })).toBe("revoked");
    expect(parseRevocation({ revocation: "anything" })).toBeNull();
    expect(parseRevocation(null)).toBeNull();
  });
});
