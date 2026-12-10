import { describe, expect, it } from "vitest";
import { buildDiagnosticReport, newReportId, REPORT_FORMAT, type ReportInput } from "./diagnostic-report";
import { DEFAULT_DEVELOPER_SETTINGS, emptyDiagnosticState, recordDiagnostic, type DiagnosticState } from "./diagnostic-store";
import { deriveSystemHealth } from "./system-health";
import { containsSecretShape } from "./diagnostic-sanitize";
import type { DiagnosticEvent, DiagnosticInput } from "./diagnostics";
import type { BuildInfo } from "./build-info";

const TOKEN = "1234~" + "AbCdEfGhIjKlMnOpQrStUvWxYz012345";
const now = new Date(Date.UTC(2026, 11, 10, 12, 0));
const build: BuildInfo = { version: "5.0.5.7", channel: "development-preview", commit: "b".repeat(40), branch: "development/5.0.5.7-developer-console", dirty: false, builtAt: now.toISOString(), source: "GitHub Actions" };
const device = { userAgent: "Mozilla/5.0 (iPad; CPU OS 18_0 like Mac OS X)", platform: "iPad", language: "en-US", timeZone: "America/New_York", viewport: "1194×834", screen: "1194×834", devicePixelRatio: 2, touchPoints: 5, standalone: true, reducedMotion: false, online: true, cookiesEnabled: true, storageEstimate: null };

function setup(events: DiagnosticInput[]): ReportInput {
  let state: DiagnosticState = emptyDiagnosticState();
  for (const event of events) state = recordDiagnostic(state, { at: new Date(now.getTime() - 60_000).toISOString(), ...event }, DEFAULT_DEVELOPER_SETTINGS, now).state;
  const server = { kind: "ok" as const, durationMs: 30, at: now.toISOString(), snapshot: { worker: "northstar-preview", version: "5.0.5.7", environment: "preview", database: { reachable: true, roundTripMs: 3, migrations: [], error: null },
    canvas: { available: true, mode: "canvas", authMode: "personal-token", credentialState: "active" }, events: [{ at: now.toISOString(), event: "canvas-request", outcome: "upstream-html-block", detail: "trace:abcd1234abcd1234 stage:validate status:403" }, { at: now.toISOString(), event: "owner-login", outcome: "ok", detail: null }] } as never };
  const base = { build, production: true, events: state.events, errors: state.errors, settings: DEFAULT_DEVELOPER_SETTINGS, startedAt: now.toISOString(), now, online: true, serviceWorker: null, displayMode: "standalone" as const, bridge: null, server, syncing: false };
  return { scope: { kind: "full" }, reportId: "NSR-20261210-test01", now, build, production: true, device, health: deriveSystemHealth(base), server, serverIncluded: true, events: state.events, errors: state.errors, settings: DEFAULT_DEVELOPER_SETTINGS, persistence: "saved" };
}
const canvasBlock: DiagnosticInput = { severity: "error", subsystem: "canvas-auth", code: "canvas.request", trace: "abcd1234abcd1234", outcome: "failure", durationMs: 120, message: "Canvas validate GET profile → 403: Blocked before Canvas (web page)", recoveryKey: "canvas:profile",
  context: { stage: "validate", resource: "profile", method: "GET", status: 403, classification: "upstream-html-block", edge: "cloudflare", ray: "8f1e2d3c4b5a6978-IAD", canvasHeaders: false, userAgentSent: "fallback", pageTitle: "Attention Required! | Cloudflare" } };
const jsonOf = (text: string) => JSON.parse(text.slice(text.indexOf("```json\n") + 8, text.lastIndexOf("\n```")));

describe("diagnostic reports (5.0.5.7)", () => {
  it("a full report has a readable summary and one JSON document with every required section", () => {
    const report = buildDiagnosticReport(setup([canvasBlock, { severity: "info", subsystem: "api", code: "api.request", message: "GET /connection → 200", outcome: "success" }]));
    expect(report.text).toMatch(/^NORTHSTAR Full diagnostic report\nReport NSR-20261210-test01/);
    expect(report.text).toContain("Canvas requests (newest first):");
    expect(report.text).toContain("edge cloudflare");
    const doc = jsonOf(report.text);
    expect(doc.format).toBe(REPORT_FORMAT);
    for (const key of ["reportId", "generatedAt", "northstar", "device", "overall", "health", "server", "canvasTimeline", "errors", "events", "settings", "diagnosticsStorage"]) expect(doc, key).toHaveProperty(key);
    expect(doc.northstar).toMatchObject({ version: "5.0.5.7", commit: "b".repeat(40) });
    expect(doc.canvasTimeline[0]).toMatchObject({ stage: "validate", resource: "profile", status: 403, classification: "upstream-html-block", ray: "8f1e2d3c4b5a6978-IAD", userAgentSent: "fallback" });
    expect(doc.server.auditEvents).toHaveLength(2);
    expect(doc.errors[0]).toMatchObject({ view: "active", count: 1 });
    expect(report.scrubbed).toBe(0);
  });

  it("never exports a secret, even one smuggled into an event that bypassed the recorder", () => {
    const input = setup([{ ...canvasBlock, message: "failed with Bearer " + TOKEN, context: { ...canvasBlock.context, authorization: TOKEN, note: TOKEN } }]);
    const smuggled: DiagnosticEvent = { id: "ev-smuggled", at: now.toISOString(), source: "client", severity: "error", subsystem: "api", code: "x", trace: null, message: "raw " + TOKEN, outcome: "failure", durationMs: null, context: { leaked: TOKEN }, recoveryKey: null };
    const report = buildDiagnosticReport({ ...input, events: [...input.events, smuggled] });
    expect(report.text).not.toContain(TOKEN);
    expect(containsSecretShape(report.text)).toBe(false);
  });

  it("scopes: Canvas, subsystem, one error (with its trace), selected events; server snapshot follows the setting", () => {
    const input = setup([canvasBlock, { severity: "warning", subsystem: "storage", code: "storage.x", message: "storage warning" }, { severity: "info", subsystem: "canvas-auth", code: "canvas.connect", trace: "abcd1234abcd1234", message: "Token not saved: canvas-blocked", outcome: "failure" }]);
    const canvas = jsonOf(buildDiagnosticReport({ ...input, scope: { kind: "canvas" } }).text);
    expect(canvas.events.every((event: { subsystem: string }) => event.subsystem.startsWith("canvas"))).toBe(true);
    expect(canvas.server.auditEvents.map((row: { event: string }) => row.event)).toEqual(["canvas-request"]);
    expect(canvas.settings).toBeUndefined();
    const storage = jsonOf(buildDiagnosticReport({ ...input, scope: { kind: "subsystem", subsystem: "storage" } }).text);
    expect(storage.events).toHaveLength(1);
    expect(storage.server).toBeUndefined();
    const fingerprint = input.errors[0].fingerprint;
    const error = jsonOf(buildDiagnosticReport({ ...input, scope: { kind: "error", fingerprint } }).text);
    expect(error.errors).toHaveLength(1);
    expect(error.events.map((event: { code: string }) => event.code).sort()).toEqual(["canvas.connect", "canvas.request"]);
    const picked = jsonOf(buildDiagnosticReport({ ...input, scope: { kind: "events", ids: [input.events[1].id] } }).text);
    expect(picked.events).toHaveLength(1);
    const noServer = jsonOf(buildDiagnosticReport({ ...input, serverIncluded: false }).text);
    expect(noServer.server).toEqual({ observed: false, reason: "left out by Developer Settings" });
  });

  it("the event limit setting bounds a full report", () => {
    const many = Array.from({ length: 80 }, (_, index) => ({ severity: "warning" as const, subsystem: "app" as const, code: "x", message: "event " + index }));
    const input = setup(many);
    expect(jsonOf(buildDiagnosticReport({ ...input, settings: { ...DEFAULT_DEVELOPER_SETTINGS, exportEventLimit: 50 } }).text).events).toHaveLength(50);
  });

  it("report ids are unique-looking and dated", () => {
    expect(newReportId(now, () => 0.5)).toBe("NSR-20261210-iiiiii");
    expect(newReportId(now)).toMatch(/^NSR-20261210-[a-z0-9]{6}$/);
  });
});
