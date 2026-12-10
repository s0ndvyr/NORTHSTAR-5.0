import { describe, expect, it } from "vitest";
import { createHarness } from "../test-support";
import { BFF_HEADER, credentialErrorMessage } from "../../src/domain/bff-contract";
import { parseCanvasDiagnosis } from "../../src/domain/canvas-response-classification";
import { containsSecretShape } from "../../src/domain/diagnostic-sanitize";
import { FIXTURE_PERSONAL_TOKEN } from "../fixtures/fixture-canvas";
import { FIXTURE_TENANT_ORIGIN, FIXTURE_TENANT_SCOPE } from "../fixtures/canvas-fixture-data";
import { createMemoryCredentialStore } from "./credential-store";
import { FALLBACK_USER_AGENT, forwardableUserAgent, outboundHeaders, TRACE_HEADER } from "./handler";
import type { SafeLogEvent } from "./config";

// NORTHSTAR 5.0.5.7: Canvas request tracing, evidence-based 403 classification and the restricted User-Agent (D-5057-03).
// SIMULATED tenant and synthetic answers only; the owner's real token is never used. A passing test here does not prove
// what the school's real Canvas (or anything in front of it) answers: that needs the owner's live test.

const IPAD_SAFARI = "Mozilla/5.0 (iPad; CPU OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Mobile/15E148 Safari/604.1";
const app = { [BFF_HEADER]: "1", "content-type": "application/json" };
const read = (resource: string) => "/api/northstar/v1/provider/read?resource=" + resource;

const cloudflareBlock = () => new Response("<!DOCTYPE html><html><head><title>Attention Required! | Cloudflare</title></head><body>Sorry, you have been blocked</body></html>",
  { status: 403, headers: { "content-type": "text/html; charset=UTF-8", server: "cloudflare", "cf-ray": "8f1e2d3c4b5a6978-IAD" } });
const canvasPermission = () => new Response(JSON.stringify({ status: "unauthorized", errors: [{ message: "user not authorized to perform that action" }] }),
  { status: 403, headers: { "content-type": "application/json; charset=utf-8", "x-request-context-id": "abc-123", "x-canvas-meta": "q=1" } });
const canvasInvalidToken = () => new Response(JSON.stringify({ errors: [{ message: "Invalid access token." }] }), { status: 403, headers: { "content-type": "application/json" } });
const challenge = () => new Response("", { status: 403, headers: { "cf-mitigated": "challenge", server: "cloudflare" } });

async function setup(options: { userAgent?: string | null; answer?: (url: URL, userAgent: string | null) => Response | null } = {}) {
  const store = createMemoryCredentialStore();
  const logs: SafeLogEvent[] = [];
  const harness = await createHarness({ authMode: "personal-token", credentialStore: store });
  const original = harness.config.upstreamFetch;
  const log = harness.config.log;
  harness.config.log = event => { logs.push(event); log(event); };
  const upstream: Array<{ url: string; userAgent: string | null; authorization: string | null }> = [];
  harness.config.upstreamFetch = async (input, init) => {
    const url = new URL(String(input));
    const headers = new Headers(init?.headers);
    upstream.push({ url: url.href, userAgent: headers.get("user-agent"), authorization: headers.get("authorization") });
    return options.answer?.(url, headers.get("user-agent")) ?? original(input, init);
  };
  const browserHeaders = (extra: Record<string, string> = {}) => ({ ...app, ...(options.userAgent ? { "user-agent": options.userAgent } : {}), ...extra });
  const connect = (extra: Record<string, string> = {}) => harness.browserFetch("/api/northstar/v1/credential", { method: "POST", headers: browserHeaders(extra), body: JSON.stringify({ institution: FIXTURE_TENANT_SCOPE, token: FIXTURE_PERSONAL_TOKEN }) });
  return { harness, store, logs, upstream, connect, browserHeaders };
}

describe("5.0.5.7 restricted User-Agent (D-5057-03)", () => {
  it("forwards the requesting browser's User-Agent to the configured Canvas origin on every validation and read request", async () => {
    const { upstream, connect, harness, browserHeaders } = await setup({ userAgent: IPAD_SAFARI });
    expect((await connect()).status).toBe(200);
    expect((await harness.browserFetch(read("courses"), { headers: browserHeaders() })).status).toBe(200);
    expect(upstream.length).toBeGreaterThan(1);
    for (const entry of upstream) {
      expect(new URL(entry.url).origin).toBe(FIXTURE_TENANT_ORIGIN);
      expect(entry.userAgent).toBe(IPAD_SAFARI);
    }
  });

  it("uses the fixed fallback when the browser sent none or an unusable one (never an arbitrary client header)", async () => {
    for (const userAgent of [null, "x".repeat(300), "Mozilla/5.0 éè"]) {
      const { upstream, connect } = await setup({ userAgent });
      await connect({ "x-user-agent": "Evil/1.0", "x-forwarded-user-agent": "Evil/1.0" });
      expect(upstream.length).toBeGreaterThan(0);
      for (const entry of upstream) expect(entry.userAgent).toBe(FALLBACK_USER_AGENT);
    }
    expect(forwardableUserAgent("  " + IPAD_SAFARI + " ")).toBe(IPAD_SAFARI);
    expect(forwardableUserAgent("bad\nheader")).toBeNull();
  });

  it("is never sent to a host other than the configured Canvas origin, and a preset User-Agent is always replaced", () => {
    const tenant = "https://school.instructure.com";
    for (const foreign of ["https://other.example.org/api/v1/courses", "https://school.instructure.com.evil.example/x", "http://school.instructure.com/api/v1/courses", "https://school.instructure.com:8443/api/v1/courses", "https://inst-fs-iad-prod.inscloudgate.net/file"]) {
      const headers = outboundHeaders({ "user-agent": "Preset/1.0", accept: "application/json" }, new URL(foreign), tenant, IPAD_SAFARI);
      expect(headers.get("user-agent")).toBeNull();
      expect(headers.get("accept")).toBe("application/json");
    }
    expect(outboundHeaders({ "user-agent": "Preset/1.0" }, new URL(tenant + "/api/v1/courses"), tenant, IPAD_SAFARI).get("user-agent")).toBe(IPAD_SAFARI);
    expect(outboundHeaders(undefined, new URL(tenant + "/api/v1/courses"), tenant, null).get("user-agent")).toBe(FALLBACK_USER_AGENT);
  });
});

describe("5.0.5.7 regression: an edge that refuses requests without a browser User-Agent (the 5.0.5.6 production failure)", () => {
  // Models the 4.4.7.6/4.4.7.7 evidence: the school's Canvas host refused a Worker request without the browser UA.
  const edge = (_url: URL, userAgent: string | null) => (userAgent && userAgent.startsWith("Mozilla/") ? null : cloudflareBlock());

  it("without the browser's User-Agent: reported as blocked before Canvas, not as a token or permission problem, nothing saved", async () => {
    const { connect, store } = await setup({ userAgent: null, answer: edge });
    const response = await connect();
    expect(response.status).toBe(502);
    const body = await response.json() as { error: { class: string; message: string }; diagnosis: unknown };
    expect(body.error.class).toBe("canvas-blocked");
    expect(body.error.message).not.toMatch(/recogni[sz]ed/i);
    const diagnosis = parseCanvasDiagnosis(body.diagnosis);
    expect(diagnosis?.stages.map(stage => [stage.resource, stage.classification, stage.evidence?.edge, stage.userAgentSent])).toEqual([
      ["profile", "upstream-html-block", "cloudflare", "fallback"], ["courses", "upstream-html-block", "cloudflare", "fallback"], ["enrollments", "upstream-html-block", "cloudflare", "fallback"],
    ]);
    expect(diagnosis?.stages[0].evidence).toMatchObject({ status: 403, contentType: "html", mediaType: "text/html", ray: "8f1e2d3c4b5a6978-IAD", canvasHeaders: false, pageTitle: "Attention Required! | Cloudflare" });
    expect(await store.get("local-owner")).toBeNull();
    expect(credentialErrorMessage("canvas-blocked", null)).toMatch(/do not create another/i);
  });

  it("with the browser's User-Agent forwarded: the same edge lets the request through and the token is saved", async () => {
    const { connect, store } = await setup({ userAgent: IPAD_SAFARI, answer: edge });
    const response = await connect();
    expect(response.status).toBe(200);
    expect((await store.get("local-owner"))?.state).toBe("active");
  });

  it("the simulated tenant's own edge scenarios (used by the browser journeys) behave the same way", async () => {
    const blocked = await setup({ userAgent: null });
    blocked.harness.scenario("edge-requires-browser-ua");
    expect((await blocked.connect()).status).toBe(502);
    expect(await blocked.store.get("local-owner")).toBeNull();

    const allowed = await setup({ userAgent: IPAD_SAFARI });
    allowed.harness.scenario("edge-requires-browser-ua");
    expect((await allowed.connect()).status).toBe(200);
    expect((await allowed.harness.browserFetch(read("courses"), { headers: allowed.browserHeaders() })).status).toBe(200);

    const always = await setup({ userAgent: IPAD_SAFARI });
    always.harness.scenario("edge-block");
    const response = await always.connect();
    expect(response.status).toBe(502);
    expect(((await response.json()) as { error: { class: string } }).error.class).toBe("canvas-blocked");
  });
});

describe("5.0.5.7 evidence-based classification of Canvas answers", () => {
  it("Canvas's own JSON permission refusal on all three checks stays token-forbidden (Canvas did judge the token)", async () => {
    const { connect } = await setup({ userAgent: IPAD_SAFARI, answer: () => canvasPermission() });
    const response = await connect();
    expect(response.status).toBe(403);
    const body = await response.json() as { error: { class: string }; diagnosis: unknown };
    expect(body.error.class).toBe("token-forbidden");
    expect(parseCanvasDiagnosis(body.diagnosis)?.stages.every(stage => stage.classification === "canvas-permission" && stage.evidence?.canvasHeaders)).toBe(true);
  });

  it("a Canvas JSON 'Invalid access token' 403 is an authentication refusal (token-rejected), not a permission problem", async () => {
    const { connect } = await setup({ userAgent: IPAD_SAFARI, answer: () => canvasInvalidToken() });
    const body = await (await connect()).json() as { error: { class: string }; diagnosis: unknown };
    expect(body.error.class).toBe("token-rejected");
    expect(parseCanvasDiagnosis(body.diagnosis)?.stages[0].classification).toBe("canvas-authentication");
  });

  it("an empty 403 carrying a Cloudflare challenge marker is a network security block", async () => {
    const { connect } = await setup({ userAgent: IPAD_SAFARI, answer: () => challenge() });
    const body = await (await connect()).json() as { error: { class: string }; diagnosis: unknown };
    expect(body.error.class).toBe("canvas-blocked");
    expect(parseCanvasDiagnosis(body.diagnosis)?.stages[0]).toMatchObject({ classification: "proxy-security-block", evidence: { mitigated: "challenge", edge: "cloudflare" } });
  });

  it("reads: an HTML block page on a resource is a refused-before-Canvas server error, never 'not permitted'", async () => {
    const { connect, harness, browserHeaders } = await setup({ userAgent: IPAD_SAFARI });
    expect((await connect()).status).toBe(200);
    harness.config.upstreamFetch = async () => cloudflareBlock();
    const response = await harness.browserFetch(read("courses"), { headers: browserHeaders() });
    expect(response.status).toBe(502);
    const body = await response.json() as { error: { class: string }; diagnosis: unknown };
    expect(body.error.class).toBe("server-error");
    expect(parseCanvasDiagnosis(body.diagnosis)?.stages[0]).toMatchObject({ stage: "read", resource: "courses", classification: "upstream-html-block" });
  });

  it("every response carries the correlation id: the browser's valid one, or a generated one", async () => {
    const { harness, browserHeaders } = await setup({ userAgent: IPAD_SAFARI });
    const given = await harness.browserFetch("/api/northstar/v1/connection", { headers: browserHeaders({ [TRACE_HEADER]: "abcdef0123456789" }) });
    expect(given.headers.get(TRACE_HEADER)).toBe("abcdef0123456789");
    const bad = await harness.browserFetch("/api/northstar/v1/connection", { headers: browserHeaders({ [TRACE_HEADER]: "NOT a trace; drop table" }) });
    expect(bad.headers.get(TRACE_HEADER)).toMatch(/^[a-z0-9]{16}$/);
  });

  it("trace stages are logged with safe metadata only: never the token, the Authorization header or the body", async () => {
    const { connect, logs, upstream } = await setup({ userAgent: IPAD_SAFARI, answer: () => cloudflareBlock() });
    await connect({ [TRACE_HEADER]: "trace0123456789a" });
    const stages = logs.filter(event => event.route === "canvas-request");
    expect(stages.length).toBe(3);
    expect(stages.every(event => event.trace === "trace0123456789a" && event.classification === "upstream-html-block")).toBe(true);
    const text = JSON.stringify(logs);
    expect(text).not.toContain(FIXTURE_PERSONAL_TOKEN);
    expect(text).not.toMatch(/bearer/i);
    expect(text).not.toContain("Sorry, you have been blocked");
    expect(containsSecretShape(text)).toBe(false);
    // The token went to Canvas only, as a bearer header (never in a URL).
    expect(upstream.every(entry => entry.authorization === "Bearer " + FIXTURE_PERSONAL_TOKEN && !entry.url.includes(FIXTURE_PERSONAL_TOKEN))).toBe(true);
  });

  it("server diagnostics report the Canvas state without the token or the ciphertext", async () => {
    const { connect, harness } = await setup({ userAgent: IPAD_SAFARI });
    await connect();
    const snapshot = await harness.handler.serverDiagnostics("local-owner");
    expect(snapshot).toMatchObject({ authMode: "personal-token", credentialState: "active", credentialProfile: "available", encryption: { ready: true } });
    const text = JSON.stringify(snapshot);
    expect(text).not.toContain(FIXTURE_PERSONAL_TOKEN);
    expect(text).not.toContain("nscred1.");
  });
});
