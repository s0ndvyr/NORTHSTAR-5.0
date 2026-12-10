import { describe, expect, it } from "vitest";
import { deriveSystemHealth, overallHealth, type HealthInputs, type HealthRow } from "./system-health";
import { DEFAULT_DEVELOPER_SETTINGS, emptyDiagnosticState, recordDiagnostic, type DiagnosticState } from "./diagnostic-store";
import type { DiagnosticInput } from "./diagnostics";
import type { BuildInfo } from "./build-info";

const now = new Date(Date.UTC(2026, 11, 10, 12, 0));
const build: BuildInfo = { version: "5.0.5.7", channel: "development-preview", commit: "a".repeat(40), branch: "development/5.0.5.7-developer-console", dirty: false, builtAt: now.toISOString(), source: "GitHub Actions" };
function inputs(patch: Partial<HealthInputs> = {}, events: DiagnosticInput[] = []): HealthInputs {
  let state: DiagnosticState = emptyDiagnosticState();
  for (const event of events) state = recordDiagnostic(state, { at: new Date(now.getTime() - 60_000).toISOString(), ...event }, { ...DEFAULT_DEVELOPER_SETTINGS, verbosity: "detailed" }, now).state;
  return { build, production: true, events: state.events, errors: state.errors, settings: DEFAULT_DEVELOPER_SETTINGS, startedAt: new Date(now.getTime() - 3_600_000).toISOString(), now,
    online: true, serviceWorker: null, displayMode: "browser", bridge: null, server: { kind: "not-requested" }, syncing: false, ...patch };
}
const row = (rows: HealthRow[], id: HealthRow["id"]) => rows.find(item => item.id === id)!;
const serverOk = (canvas: Record<string, unknown>, extra: Record<string, unknown> = {}) => ({ kind: "ok" as const, durationMs: 40, at: now.toISOString(), snapshot: {
  worker: "northstar-preview", version: "5.0.5.7", environment: "preview", deployment: { versionId: "0f1e2d3c-aaaa-bbbb-cccc-000011112222", tag: null, timestamp: "2026-12-10T11:00:00Z" },
  signIn: { authenticated: true, reauthenticatedRecently: true }, database: { reachable: true, roundTripMs: 4, migrations: [{ name: "0001_init.sql" }, { name: "0003_canvas_credentials.sql" }], error: null },
  canvas: { available: true, mode: "canvas", authMode: "personal-token", tenantHost: "nnps.instructure.com", ...canvas }, events: [], ...extra } as never });

describe("System Monitor: nothing is assumed", () => {
  it("with no observations, nothing reports healthy except what the build itself states", () => {
    const rows = deriveSystemHealth(inputs({ online: null }));
    for (const id of ["app", "environment", "worker", "deployment", "database", "canvas-connection", "canvas-auth", "encryption", "sync", "network", "service-worker", "performance"] as const)
      expect(row(rows, id).state, id).not.toBe("healthy");
    expect(row(rows, "build").state).toBe("healthy");
    expect(overallHealth(rows).state).toBe("not-verified");
  });

  it("a saved token alone is not a healthy Canvas connection, and encryption 'configured' is not 'ready'", () => {
    const rows = deriveSystemHealth(inputs({ server: serverOk({ credentialState: "active", encryption: null }) }));
    expect(row(rows, "canvas-connection").state).toBe("not-verified");
    expect(row(rows, "canvas-auth").state).toBe("not-verified");
    expect(row(rows, "encryption").state).toBe("not-verified");
  });

  it("Canvas is healthy only after an observed successful read; a classified failure is degraded", () => {
    const ok = deriveSystemHealth(inputs({ server: serverOk({ credentialState: "active", encryption: { ready: true, keyGeneration: 1, previousKey: false } }) },
      [{ severity: "info", subsystem: "canvas-sync", code: "canvas.request", outcome: "success", message: "Canvas read GET courses → 200: OK" }, { severity: "info", subsystem: "canvas-sync", code: "sync.finish", outcome: "success", message: "Canvas synchronization succeeded" }]));
    expect(row(ok, "canvas-connection").state).toBe("healthy");
    expect(row(ok, "canvas-auth").state).toBe("healthy");
    expect(row(ok, "encryption").state).toBe("healthy");
    expect(row(ok, "sync").state).toBe("healthy");
    const blocked = deriveSystemHealth(inputs({}, [{ severity: "error", subsystem: "canvas-auth", code: "canvas.request", outcome: "failure", message: "Canvas validate GET profile → 403", context: { classification: "upstream-html-block" } }]));
    expect(row(blocked, "canvas-auth").state).toBe("degraded");
  });

  it("a server that answered is reported healthy only when identified as the Worker (J124)", () => {
    const bridge = { available: true as const, mode: "off", state: "disabled", authMode: "oauth", encryptionReady: null, keyGeneration: null, credentialState: null };
    const at = now.toISOString();
    expect(row(deriveSystemHealth(inputs({ bridge, server: { kind: "failed", reason: "owner-sign-in", status: 401, at } })), "worker").state).toBe("healthy");
    expect(row(deriveSystemHealth(inputs({ bridge, server: { kind: "failed", reason: "not-supported", status: 404, at } })), "worker").state).toBe("not-verified");
    expect(row(deriveSystemHealth(inputs({ bridge, server: { kind: "not-requested" } })), "worker").state).toBe("not-verified");
  });

  it("reports server, database and encryption failures as unavailable", () => {
    const down = deriveSystemHealth(inputs({ server: { kind: "failed", reason: "offline", status: null, at: now.toISOString() } }));
    expect(row(down, "worker").state).toBe("unavailable");
    const db = deriveSystemHealth(inputs({ server: serverOk({ credentialState: "none", encryption: { ready: false, keyGeneration: null, previousKey: false } }, { database: { reachable: false, roundTripMs: null, migrations: null, error: "The database did not answer" } }) }));
    expect(row(db, "database").state).toBe("unavailable");
    expect(row(db, "encryption").state).toBe("unavailable");
    expect(overallHealth(db).state).toBe("unavailable");
  });

  it("Canvas off on the server is disabled, not broken", () => {
    const rows = deriveSystemHealth(inputs({ server: serverOk({}, { canvas: { available: false, reason: "off", mode: "off" } }) }));
    for (const id of ["canvas-connection", "canvas-auth", "encryption", "sync"] as const) expect(row(rows, id).state, id).toBe("disabled");
  });

  it("network, service worker and errors follow what the browser and the history report", () => {
    expect(row(deriveSystemHealth(inputs({ online: false })), "network").state).toBe("unavailable");
    expect(row(deriveSystemHealth(inputs({}, [{ severity: "error", subsystem: "network", code: "network.timeout", outcome: "failure", message: "timed out" }])), "network").state).toBe("degraded");
    expect(row(deriveSystemHealth(inputs({ production: false, serviceWorker: { supported: true, controlled: false, registration: "none", updateWaiting: false } })), "service-worker").state).toBe("disabled");
    expect(row(deriveSystemHealth(inputs({ serviceWorker: { supported: true, controlled: true, registration: "registered", updateWaiting: false } })), "offline").state).toBe("healthy");
    expect(row(deriveSystemHealth(inputs({ serviceWorker: { supported: true, controlled: false, registration: "failed", updateWaiting: false } })), "service-worker").state).toBe("unavailable");
    expect(row(deriveSystemHealth(inputs({}, [{ severity: "critical", subsystem: "react", code: "react.render-failed", outcome: "failure", message: "screen failed" }])), "errors").state).toBe("unavailable");
  });

  it("a dirty or unknown build is not reported healthy", () => {
    expect(row(deriveSystemHealth(inputs({ build: { ...build, dirty: true } })), "build").state).toBe("degraded");
    expect(row(deriveSystemHealth(inputs({ build: { ...build, commit: "unknown" } })), "build").state).toBe("not-verified");
  });
});
