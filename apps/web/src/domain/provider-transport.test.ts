import { describe, expect, it } from "vitest";
import { createBffClient } from "./provider-transport";

/** A fake same-origin server: records each request and answers from a table. */
function server(answers: Record<string, { status: number; body?: unknown; type?: string }>) {
  const calls: { path: string; init: RequestInit }[] = [];
  const fetcher = async (input: string, init: RequestInit) => {
    calls.push({ path: input, init });
    const answer = answers[input.split("?")[0]] ?? { status: 404, body: "<html></html>", type: "text/html" };
    return new Response(typeof answer.body === "string" ? answer.body : JSON.stringify(answer.body ?? null), { status: answer.status, headers: { "content-type": answer.type ?? "application/json" } });
  };
  return { client: createBffClient(fetcher), calls };
}

const error = (cls: string, message: string) => ({ error: { class: cls, status: null, retryAfterMs: null, message } });

describe("bridge probe against the 5.0.5 Worker (owner sign-in, unavailable states)", () => {
  it("an owner-auth-required answer means 'sign in to this server', not a broken bridge", async () => {
    const { client } = server({ "/api/northstar/v1/connection": { status: 401, body: error("owner-auth-required", "Sign in to this NORTHSTAR server first") } });
    expect(await client.probe()).toEqual({ available: false, reason: "owner-sign-in" });
  });

  it("a server without Canvas configured is reported truthfully, with the server's reason", async () => {
    const { client } = server({ "/api/northstar/v1/connection": { status: 503, body: error("bridge-unavailable", "Canvas is not configured on this NORTHSTAR server.") } });
    expect(await client.probe()).toEqual({ available: false, reason: "not-configured", message: "Canvas is not configured on this NORTHSTAR server." });
  });

  it("a static host (HTML answer) is still 'no bridge'; a 401 of another kind is not mistaken for owner sign-in", async () => {
    expect(await server({}).client.probe()).toEqual({ available: false, reason: "no-bridge" });
    const other = server({ "/api/northstar/v1/connection": { status: 401, body: error("unauthorized", "x") } });
    expect(await other.client.probe()).toEqual({ available: false, reason: "invalid-response" });
  });
});

describe("owner sign-in calls", () => {
  it("reads the owner session; a host without owner sign-in answers null", async () => {
    const worker = server({ "/api/northstar/v1/owner/session": { status: 200, body: { worker: "northstar-505", configured: true, authenticated: false } } });
    expect(await worker.client.serverOwner()).toEqual({ configured: true, authenticated: false });
    expect(await server({}).client.serverOwner()).toBeNull();
    const malformed = server({ "/api/northstar/v1/owner/session": { status: 200, body: { authenticated: "yes" } } });
    expect(await malformed.client.serverOwner()).toBeNull();
  });

  it("login posts JSON same-origin with the app header and reports the server's refusal", async () => {
    const ok = server({ "/api/northstar/v1/owner/login": { status: 200, body: { authenticated: true } } });
    expect(await ok.client.ownerLogin("secret words here")).toEqual({ ok: true, message: "Signed in to this NORTHSTAR server." });
    const call = ok.calls[0];
    expect(call.init.method).toBe("POST");
    expect(call.init.credentials).toBe("same-origin");
    expect((call.init.headers as Record<string, string>)["x-northstar-bff"]).toBe("1");
    expect(JSON.parse(String(call.init.body))).toEqual({ passphrase: "secret words here" });
    const refused = server({ "/api/northstar/v1/owner/login": { status: 429, body: error("rate-limited", "Too many failed sign-in attempts. Try again later.") } });
    expect(await refused.client.ownerLogin("x")).toEqual({ ok: false, message: "Too many failed sign-in attempts. Try again later." });
  });

  it("5.0.6.5: a wrong passphrase says when the server last received its passphrase from GitHub (never anything secret)", async () => {
    const wrong = server({ "/api/northstar/v1/owner/login": { status: 401, body: error("unauthorized", "The passphrase is not correct") },
      "/api/northstar/v1/owner/session": { status: 200, body: { configured: true, authenticated: false, passphraseSetAt: "2026-12-18T00:08:11Z" } } });
    const result = await wrong.client.ownerLogin("not it at all");
    expect(result.ok).toBe(false);
    expect(result.message).toMatch(/^The passphrase is not correct\. This server received its passphrase from GitHub on Dec 1[78], 2026, .+; a passphrase changed in GitHub after that works only after the deployment runs again\.$/);
    const unknown = server({ "/api/northstar/v1/owner/login": { status: 401, body: error("unauthorized", "The passphrase is not correct") },
      "/api/northstar/v1/owner/session": { status: 200, body: { configured: true, authenticated: false, passphraseSetAt: null } } });
    expect((await unknown.client.ownerLogin("x")).message).toBe("The passphrase is not correct"); // unchanged without a marker
  });

  it("logout posts and reports success", async () => {
    const { client, calls } = server({ "/api/northstar/v1/owner/logout": { status: 200, body: { authenticated: false } } });
    expect(await client.ownerLogout()).toBe(true);
    expect(calls[0].init.method).toBe("POST");
  });
});

describe("AI calls (5.0.5 Worker AI routes)", () => {
  const status = { live: false, refusals: ["verification-missing", "ai-not-bound", "no-qualified-model"], messages: ["AI is off: …"], model: null, verificationRecorded: false, usage: { day: "2026-12-06", cap: 9000, charged: 0, remaining: 9000 }, registry: { candidates: 8, qualified: 0, pricingSource: "x" } };

  it("reports the server's AI status; no server, owner sign-in and malformed answers are distinct, never 'live'", async () => {
    const worker = server({ "/api/northstar/v1/ai/status": { status: 200, body: status } });
    expect(await worker.client.aiStatus()).toMatchObject({ kind: "server", status: { live: false, refusals: status.refusals, usage: { cap: 9000 } } });
    expect(await server({}).client.aiStatus()).toEqual({ kind: "no-server" });
    expect(await server({ "/api/northstar/v1/ai/status": { status: 401, body: error("owner-auth-required", "x") } }).client.aiStatus()).toEqual({ kind: "owner-sign-in" });
    expect(await server({ "/api/northstar/v1/ai/status": { status: 200, body: { live: true } } }).client.aiStatus()).toEqual({ kind: "invalid-response" });
    // "live: true" with a refusal listed is not live.
    const contradictory = await server({ "/api/northstar/v1/ai/status": { status: 200, body: { ...status, live: true } } }).client.aiStatus();
    expect(contradictory.kind === "server" && contradictory.status.live).toBe(false);
  });

  it("sends exactly the request body to the same-origin server and reads the answer or the refusal reason", async () => {
    const body = { task: "ask" as const, question: "When is the lab due?", context: "[S1] …", history: [] };
    const ok = server({ "/api/northstar/v1/ai/respond": { status: 200, body: { text: "Dec 11 [S1]", model: "@cf/x", neurons: { reserved: 30, charged: 12, measured: 12 } } } });
    expect(await ok.client.aiRespond(body)).toEqual({ ok: true, answer: { text: "Dec 11 [S1]", model: "@cf/x", neurons: { reserved: 30, charged: 12, measured: 12 } } });
    expect(ok.calls[0].path).toBe("/api/northstar/v1/ai/respond");
    expect(JSON.parse(String(ok.calls[0].init.body))).toEqual(body);
    expect(ok.calls[0].init.credentials).toBe("same-origin");
    const refused = server({ "/api/northstar/v1/ai/respond": { status: 503, body: { error: { class: "ai-unavailable", reason: "cap-reached", status: null, retryAfterMs: null, message: "Today's free AI allowance…" } } } });
    expect(await refused.client.aiRespond(body)).toEqual({ ok: false, reason: "cap-reached", message: "Today's free AI allowance…" });
    expect(await server({}).client.aiRespond(body)).toMatchObject({ ok: false, reason: "status-404" });
  });
});

describe("server health (5.0.5.2): connected only on the server's own identity", () => {
  it("reads the Worker's identity; a static host, a 404, an error status or a malformed answer is never 'connected'", async () => {
    const worker = server({ "/api/northstar/v1/health": { status: 200, body: { worker: "northstar-505", version: "5.0.5.2", ok: true } } });
    expect(await worker.client.health()).toEqual({ kind: "connected", worker: "northstar-505", version: "5.0.5.2" });
    expect(worker.calls[0].init.credentials).toBe("same-origin");
    expect(await server({}).client.health()).toEqual({ kind: "no-server" });
    expect(await server({ "/api/northstar/v1/health": { status: 404, body: error("invalid-request", "Not found") } }).client.health()).toEqual({ kind: "no-server" });
    expect(await server({ "/api/northstar/v1/health": { status: 500, body: { worker: "northstar-505", version: "5.0.5.2", ok: true } } }).client.health()).toEqual({ kind: "invalid-response" });
    expect(await server({ "/api/northstar/v1/health": { status: 200, body: { worker: "northstar-505", version: "5.0.5.2", ok: false } } }).client.health()).toEqual({ kind: "invalid-response" });
    expect(await server({ "/api/northstar/v1/health": { status: 200, body: { worker: "<b>x</b>", version: "5.0.5.2", ok: true } } }).client.health()).toEqual({ kind: "invalid-response" });
  });
  it("a network failure is 'offline'", async () => {
    const client = createBffClient(async () => { throw new TypeError("Failed to fetch"); });
    expect(await client.health()).toEqual({ kind: "offline" });
  });
});
