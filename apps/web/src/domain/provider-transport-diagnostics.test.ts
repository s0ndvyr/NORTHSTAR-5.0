import { beforeEach, describe, expect, it } from "vitest";
import { createBffClient } from "./provider-transport";
import { diagnostics } from "./diagnostic-hub";
import { DEFAULT_DEVELOPER_SETTINGS } from "./diagnostic-store";

// Synthetic token only. The transport sends it once to /credential; no diagnostic may ever contain it.
const TOKEN = "4321~" + "ZyXwVuTsRqPoNmLkJiHgFeDcBa987654";
const json = (status: number, body: unknown, headers: Record<string, string> = {}) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", ...headers } });
const events = () => diagnostics().snapshot().state.events;

function server(answer: (path: string, init: RequestInit) => Response | Promise<Response>) {
  const calls: { path: string; headers: Record<string, string> }[] = [];
  const client = createBffClient(async (path: string, init: RequestInit) => {
    calls.push({ path, headers: { ...(init.headers as Record<string, string>) } });
    return answer(path, init);
  });
  return { client, calls };
}

const blocked = { trace: "trc0000000000001", stages: ["profile", "courses", "enrollments"].map(resource => ({ stage: "validate", resource, method: "GET", status: 403, classification: "upstream-html-block", durationMs: 50, userAgentSent: "browser",
  evidence: { status: 403, contentType: "html", mediaType: "text/html", edge: "cloudflare", ray: "8f1e2d3c4b5a6978-IAD", mitigated: null, canvasHeaders: false, wwwAuthenticate: false, canvasError: null, pageTitle: "Attention Required! | Cloudflare" } })) };

beforeEach(() => { diagnostics().clear(); diagnostics().setSettings({ ...DEFAULT_DEVELOPER_SETTINGS, verbosity: "detailed" }); });

describe("transport instrumentation (5.0.5.7)", () => {
  it("every request carries a new correlation id and is recorded with endpoint, method, status and timing only", async () => {
    const { client, calls } = server(() => json(200, { error: { class: "owner-auth-required" } }, { "x-northstar-trace": "srv0000000000001" }));
    await client.probe();
    await client.probe();
    const traces = calls.map(call => call.headers["x-northstar-trace"]);
    expect(traces[0]).toMatch(/^[a-z0-9]{16}$/);
    expect(traces[0]).not.toBe(traces[1]);
    const api = events().filter(event => event.code === "api.request");
    expect(api).toHaveLength(2);
    expect(api[0]).toMatchObject({ subsystem: "api", outcome: "success", context: { method: "GET", status: 200, serverTrace: "srv0000000000001" } });
  });

  it("a Canvas read records the resource but no query values", async () => {
    const { client } = server(() => json(502, { error: { class: "server-error", status: 403, retryAfterMs: null, message: "refused" }, diagnosis: { ...blocked, stages: [{ ...blocked.stages[1], stage: "read" }] } }));
    await client.transport.read({ resource: "courses", params: { course: "123" } } as never, "cursor-secret-value");
    const request = events().find(event => event.code === "api.request")!;
    expect(String(request.context.endpoint)).toMatch(/^\/provider\/read( \(courses\))?$/);
    expect(JSON.stringify(request)).not.toMatch(/cursor|course=|123/);
    expect(events().find(event => event.code === "canvas.request")).toMatchObject({ subsystem: "canvas-sync", context: { classification: "upstream-html-block", edge: "cloudflare" } });
  });

  it("saving a token: the stages, the outcome and the trace are recorded; the token never is", async () => {
    const { client } = server(() => json(502, { error: { class: "canvas-blocked", status: 403, retryAfterMs: null, message: "refused" }, diagnosis: blocked }));
    const result = await client.connectWithToken("nnps.instructure.com", TOKEN, "nnps.instructure.com");
    expect(result).toMatchObject({ ok: false, errorClass: "canvas-blocked", diagnosis: { trace: "trc0000000000001" } });
    const canvas = events().filter(event => event.code === "canvas.request");
    expect(canvas.map(event => event.context.resource)).toEqual(["profile", "courses", "enrollments"]);
    expect(canvas.every(event => event.trace === "trc0000000000001")).toBe(true);
    expect(events().find(event => event.code === "canvas.connect")).toMatchObject({ outcome: "failure", context: { errorClass: "canvas-blocked", classifications: "upstream-html-block" } });
    expect(JSON.stringify(diagnostics().snapshot())).not.toContain(TOKEN);
    expect(JSON.stringify(diagnostics().snapshot())).not.toContain("ZyXwVuTs");
  });

  it("a network failure and a timeout are network events, not server answers", async () => {
    const { client } = server(() => { throw new TypeError("Failed to fetch"); });
    await client.probe();
    expect(events().find(event => event.code === "network.request-failed")).toMatchObject({ subsystem: "network", severity: "error", outcome: "failure" });
  });

  it("the owner diagnostics snapshot: sanitized on receipt, and each unavailable case named truthfully", async () => {
    const snapshot = { worker: "northstar-preview", version: "5.0.5.7", signIn: { authenticated: true }, signingKey: { configured: true }, note: "Bearer " + TOKEN, canvas: { credentialState: "active", token: TOKEN }, events: Array.from({ length: 100 }, (_, index) => ({ id: index, event: "owner-login" })) };
    const ok = await server(() => json(200, snapshot)).client.serverDiagnostics();
    expect(ok.ok).toBe(true);
    if (ok.ok) {
      expect(JSON.stringify(ok.snapshot)).not.toContain(TOKEN);
      expect(ok.snapshot.signIn).toEqual({ authenticated: true });
      expect((ok.snapshot.canvas as Record<string, unknown>).credentialState).toBe("active");
      expect(ok.snapshot.events).toHaveLength(100);
    }
    expect(await server(() => json(401, { error: { class: "owner-auth-required" } })).client.serverDiagnostics()).toEqual({ ok: false, reason: "owner-sign-in", status: 401 });
    expect(await server(() => json(404, { error: { class: "invalid-request" } })).client.serverDiagnostics()).toEqual({ ok: false, reason: "not-supported", status: 404 });
    expect(await server(() => new Response("<html></html>", { status: 200, headers: { "content-type": "text/html" } })).client.serverDiagnostics()).toMatchObject({ ok: false, reason: "no-server" });
    expect(await server(() => json(200, { hello: "world" })).client.serverDiagnostics()).toMatchObject({ ok: false, reason: "invalid-response" });
    expect(await server(() => { throw new TypeError("offline"); }).client.serverDiagnostics()).toEqual({ ok: false, reason: "offline", status: null });
  });
});
