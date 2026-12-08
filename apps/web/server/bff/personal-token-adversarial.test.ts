import { describe, expect, it } from "vitest";
import { createHarness } from "../test-support";
import { BFF_HEADER } from "../../src/domain/bff-contract";
import { FIXTURE_PERSONAL_TOKEN } from "../fixtures/fixture-canvas";
import { FIXTURE_TENANT_ORIGIN, FIXTURE_TENANT_SCOPE } from "../fixtures/canvas-fixture-data";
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
    answerWith(url => url.pathname.endsWith("/courses") ? new Response("MARKER-forbidden-body", { status: 403 }) : null);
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
