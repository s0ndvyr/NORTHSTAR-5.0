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

  it("logout posts and reports success", async () => {
    const { client, calls } = server({ "/api/northstar/v1/owner/logout": { status: 200, body: { authenticated: false } } });
    expect(await client.ownerLogout()).toBe(true);
    expect(calls[0].init.method).toBe("POST");
  });
});
