import { describe, expect, it } from "vitest";
import { DEFAULT_DEVELOPER_SETTINGS, acknowledgeError, applySettings, dismissError, emptyDiagnosticState, errorViewOf, filterEvents, normalizeSettings, recordDiagnostic, shouldRecord, type DeveloperSettings, type DiagnosticState } from "./diagnostic-store";
import { createDiagnosticHub } from "./diagnostic-hub";
import { newTraceId, isTraceId } from "./diagnostics";
import type { DiagnosticInput } from "./diagnostics";

const TOKEN = "7~" + "QwErTy0123456789AsDfGhJkLzXcVbNm";
const settings = (patch: Partial<DeveloperSettings> = {}): DeveloperSettings => ({ ...DEFAULT_DEVELOPER_SETTINGS, ...patch });
const at = (minute: number) => new Date(Date.UTC(2026, 11, 10, 12, minute));
function record(state: DiagnosticState, input: DiagnosticInput, minute = 0, config = settings()) { return recordDiagnostic(state, input, config, at(minute)); }
const failure: DiagnosticInput = { severity: "error", subsystem: "canvas-sync", code: "sync.finish", outcome: "failure", message: "Canvas synchronization failed: 2/12 resources", recoveryKey: "sync" };

describe("recording policy (Developer Settings)", () => {
  it("verbosity sets the minimum severity; errors, critical and security events are always recorded", () => {
    const basic = settings({ verbosity: "basic" });
    expect(shouldRecord({ severity: "info", subsystem: "app" }, basic)).toBe(false);
    expect(shouldRecord({ severity: "warning", subsystem: "app" }, basic)).toBe(true);
    expect(shouldRecord({ severity: "debug", subsystem: "navigation" }, settings())).toBe(false);
    expect(shouldRecord({ severity: "debug", subsystem: "navigation" }, settings({ verbosity: "detailed" }))).toBe(true);
    const allOff = settings({ verbosity: "basic", canvasDiagnostics: false, networkDiagnostics: false, syncDiagnostics: false, performanceMonitoring: false });
    expect(shouldRecord({ severity: "error", subsystem: "canvas-auth" }, allOff)).toBe(true);
    expect(shouldRecord({ severity: "critical", subsystem: "network" }, allOff)).toBe(true);
    expect(shouldRecord({ severity: "info", subsystem: "security" }, allOff)).toBe(true);
  });

  it("each switch drops only its own subsystems' non-error events", () => {
    expect(shouldRecord({ severity: "info", subsystem: "canvas-auth" }, settings({ canvasDiagnostics: false }))).toBe(false);
    expect(shouldRecord({ severity: "info", subsystem: "canvas-sync" }, settings({ canvasDiagnostics: false }))).toBe(true);
    expect(shouldRecord({ severity: "info", subsystem: "api" }, settings({ networkDiagnostics: false }))).toBe(false);
    expect(shouldRecord({ severity: "info", subsystem: "worker", code: "api.request" }, settings({ networkDiagnostics: false }))).toBe(false);
    expect(shouldRecord({ severity: "info", subsystem: "worker", code: "api.request" }, settings())).toBe(true);
    expect(shouldRecord({ severity: "error", subsystem: "worker", code: "api.request" }, settings({ networkDiagnostics: false }))).toBe(true);
    expect(shouldRecord({ severity: "warning", subsystem: "performance" }, settings({ performanceMonitoring: false }))).toBe(false);
    expect(shouldRecord({ severity: "info", subsystem: "background" }, settings({ syncDiagnostics: false }))).toBe(false);
  });

  it("settings read from storage are validated; unknown values fall back to the defaults", () => {
    expect(normalizeSettings({ verbosity: "loud", retentionDays: 3, maxEvents: 1000, liveMonitoring: "yes" })).toEqual({ ...DEFAULT_DEVELOPER_SETTINGS, maxEvents: 1000 });
    expect(normalizeSettings(null)).toEqual(DEFAULT_DEVELOPER_SETTINGS);
  });
});

describe("events and error groups", () => {
  it("sanitizes before anything is kept, including a ready-made event object", () => {
    let { state } = record(emptyDiagnosticState(), { severity: "error", subsystem: "api", code: "api.request", message: "failed Bearer " + TOKEN, context: { token: TOKEN, note: "x " + TOKEN } });
    state = recordDiagnostic(state, { id: "ev-forged", at: at(1).toISOString(), severity: "error", subsystem: "api", code: "x", message: TOKEN, context: { authorization: TOKEN }, source: "server", trace: null, outcome: null, durationMs: null, recoveryKey: null } as never, settings(), at(1)).state;
    expect(JSON.stringify(state)).not.toContain(TOKEN);
    expect(state.events).toHaveLength(2);
  });

  it("groups recurrences, keeps their history, and recovers only on an observed success", () => {
    let state = record(emptyDiagnosticState(), failure, 0).state;
    state = record(state, { ...failure, message: "Canvas synchronization failed: 3/12 resources", trace: "abcd1234abcd1234" }, 5).state;
    expect(state.errors).toHaveLength(1);
    expect(state.errors[0]).toMatchObject({ count: 2, firstAt: at(0).toISOString(), lastAt: at(5).toISOString(), status: "unresolved", traces: ["abcd1234abcd1234"] });
    expect(state.errors[0].eventIds).toHaveLength(2);
    // An unrelated success does not recover it; the matching success does.
    state = record(state, { severity: "info", subsystem: "api", code: "api.request", outcome: "success", message: "ok", recoveryKey: "api:/x" }, 6).state;
    expect(errorViewOf(state.errors[0])).toBe("active");
    state = record(state, { severity: "info", subsystem: "canvas-sync", code: "sync.finish", outcome: "success", message: "ok", recoveryKey: "sync" }, 7).state;
    expect(state.errors[0]).toMatchObject({ status: "recovered", recoveredAt: at(7).toISOString() });
    expect(errorViewOf(state.errors[0])).toBe("recovered");
    // A success below the recording threshold (a debug-level request at Standard verbosity) still recovers its group.
    let quiet = record(emptyDiagnosticState(), { ...failure, recoveryKey: "api:/connection" }, 0).state;
    const debugSuccess = recordDiagnostic(quiet, { severity: "debug", subsystem: "api", code: "api.request", outcome: "success", message: "GET /connection → 200", recoveryKey: "api:/connection" }, settings(), at(3));
    expect(debugSuccess.event).toBeNull();
    expect(debugSuccess.state.events).toHaveLength(1);
    quiet = debugSuccess.state;
    expect(quiet.errors[0].status).toBe("recovered");
    // It comes back as active when it happens again.
    state = record(state, failure, 9).state;
    expect(errorViewOf(state.errors[0])).toBe("active");
  });

  it("acknowledging or dismissing never marks a problem fixed, and a new occurrence re-surfaces it", () => {
    let state = record(emptyDiagnosticState(), failure, 0).state;
    const fingerprint = state.errors[0].fingerprint;
    state = acknowledgeError(state, fingerprint, at(1));
    expect(errorViewOf(state.errors[0])).toBe("acknowledged");
    expect(state.errors[0].status).toBe("unresolved");
    state = dismissError(state, fingerprint, at(2));
    expect(errorViewOf(state.errors[0])).toBe("dismissed");
    expect(state.errors[0].status).toBe("unresolved");
    state = record(state, failure, 3).state;
    expect(errorViewOf(state.errors[0])).toBe("active");
  });

  it("retention and the event limit bound the history", () => {
    let state = emptyDiagnosticState();
    for (let index = 0; index < 300; index += 1) state = record(state, { severity: "info", subsystem: "app", code: "x", message: "event " + index }, 0, settings({ maxEvents: 250 })).state;
    expect(state.events).toHaveLength(250);
    expect(state.events.at(-1)?.message).toBe("event 299");
    const old = recordDiagnostic(emptyDiagnosticState(), { severity: "warning", subsystem: "app", code: "x", message: "old", at: new Date(Date.UTC(2026, 11, 8)).toISOString() }, settings(), at(0)).state;
    expect(old.events).toHaveLength(1);
    expect(applySettings(old, settings({ retentionDays: 1 }), at(0)).events).toHaveLength(0);
    expect(applySettings(old, settings({ retentionDays: 30 }), at(0)).events).toHaveLength(1);
  });

  it("filters by search, severity, subsystem, date and trace, newest first", () => {
    let state = emptyDiagnosticState();
    state = record(state, { severity: "info", subsystem: "api", code: "api.request", message: "GET /connection → 200", trace: "aaaa1111aaaa1111" }, 1).state;
    state = record(state, { severity: "warning", subsystem: "canvas-auth", code: "canvas.request", message: "Canvas validate GET profile → 403", trace: "bbbb2222bbbb2222" }, 2).state;
    state = record(state, { severity: "error", subsystem: "network", code: "network.timeout", message: "timed out" }, 3).state;
    expect(filterEvents(state.events, {}).map(event => event.code)).toEqual(["network.timeout", "canvas.request", "api.request"]);
    expect(filterEvents(state.events, { search: "PROFILE" })).toHaveLength(1);
    expect(filterEvents(state.events, { severities: ["warning", "error", "critical"] })).toHaveLength(2);
    expect(filterEvents(state.events, { subsystems: ["api"] })).toHaveLength(1);
    expect(filterEvents(state.events, { trace: "bbbb2222bbbb2222" })).toHaveLength(1);
    expect(filterEvents(state.events, { from: at(2).toISOString(), to: at(2).toISOString() })).toHaveLength(1);
  });

  it("trace ids are lowercase base-36 and survive sanitizing", () => {
    for (let index = 0; index < 50; index += 1) expect(isTraceId(newTraceId())).toBe(true);
  });
});

describe("diagnostics hub", () => {
  it("records, notifies, survives a broken listener, and clears", () => {
    const hub = createDiagnosticHub({ persist: false, now: () => at(0) });
    const seen: number[] = [];
    hub.subscribe(() => { throw new Error("broken listener"); });
    hub.subscribe(snapshot => seen.push(snapshot.state.events.length));
    expect(hub.record({ severity: "info", subsystem: "app", code: "a", message: "one" })).not.toBeNull();
    expect(hub.record({ severity: "debug", subsystem: "app", code: "a", message: "dropped at standard" })).toBeNull();
    expect(seen).toEqual([1]);
    hub.clear();
    expect(hub.snapshot().state.events).toHaveLength(0);
  });

  it("settings changes apply at once and trim the history", () => {
    const hub = createDiagnosticHub({ persist: false, now: () => at(0) });
    for (let index = 0; index < 5; index += 1) hub.record({ severity: "info", subsystem: "app", code: "a", message: "m" + index });
    hub.setSettings(settings({ verbosity: "basic" }));
    expect(hub.record({ severity: "info", subsystem: "app", code: "a", message: "ignored" })).toBeNull();
    expect(hub.snapshot().settings.verbosity).toBe("basic");
    expect(hub.snapshot().state.events).toHaveLength(5);
  });

  type Loaded = Awaited<ReturnType<typeof import("./diagnostic-storage").loadDiagnosticState>>;
  const tick = () => new Promise(resolve => setTimeout(resolve, 0));
  function fakeStore(saveResult: "saved" | "quota" = "saved") {
    let resolveLoad: (value: Loaded) => void = () => {};
    const saved: Array<{ state: DiagnosticState; merged: string[] }> = [];
    const pendingWrites: Array<{ key: string; messages: string[] }> = [];
    const store = {
      load: () => new Promise<Loaded>(resolve => { resolveLoad = resolve; }),
      save: async (state: DiagnosticState, merged: string[] = []) => { saved.push({ state, merged }); return saveResult; },
      savePending: async (key: string, events: DiagnosticState["events"]) => { pendingWrites.push({ key, messages: events.map(event => event.message) }); return saveResult; },
      clear: async () => true,
    };
    return { store, saved, pendingWrites, load: (value: Loaded) => resolveLoad(value) };
  }

  it("loads the stored history asynchronously: never overwrites it before it has loaded, then merges this page's events after it", async () => {
    const fake = fakeStore();
    const timers: Array<() => void> = [];
    const hub = createDiagnosticHub({ persist: true, now: () => at(5), store: fake.store, schedule: callback => { timers.push(callback); return timers.length; } });
    expect(hub.snapshot().persistence).toBe("loading");
    hub.record({ severity: "info", subsystem: "app", code: "page", message: "recorded while loading" });
    timers.shift()!();
    await tick();
    // Before the history has loaded, only this page's own pending record is written; the history is never touched.
    expect(fake.saved).toHaveLength(0);
    expect(fake.pendingWrites.map(write => write.messages)).toEqual([["recorded while loading"]]);
    expect(fake.pendingWrites[0].key).toMatch(/^page-[a-z0-9]+$/);
    const stored = record(emptyDiagnosticState(), { severity: "info", subsystem: "app", code: "old", message: "from an earlier visit" }, 1).state;
    fake.load({ state: stored, pending: [{ key: fake.pendingWrites[0].key, events: [] }], problem: null });
    await tick(); await tick();
    expect(hub.snapshot().state.events.map(event => event.message)).toEqual(["from an earlier visit", "recorded while loading"]);
    expect(fake.saved).toHaveLength(1);
    expect(fake.saved[0].state.events).toHaveLength(2);
    // The history write removes this page's pending record in the same transaction.
    expect(fake.saved[0].merged).toEqual([fake.pendingWrites[0].key]);
    expect(hub.snapshot().persistence).toBe("saved");
  });

  it("an error is written at once (no delay), so a navigation or crash right after it cannot lose it (J125/J126/J131)", async () => {
    const fake = fakeStore();
    const timers: Array<() => void> = [];
    const hub = createDiagnosticHub({ persist: true, now: () => at(5), store: fake.store, schedule: callback => { timers.push(callback); return timers.length; } });
    hub.record({ severity: "error", subsystem: "network", code: "api.failed", message: "could not reach the server" });
    await tick();
    expect(fake.pendingWrites.map(write => write.messages)).toEqual([["could not reach the server"]]);
    fake.load({ state: emptyDiagnosticState(), pending: [], problem: null });
    await tick(); await tick();
    const before = fake.saved.length;
    hub.record({ severity: "critical", subsystem: "app", code: "render", message: "a screen failed" });
    await tick();
    expect(fake.saved.length).toBe(before + 1);
    expect(fake.saved.at(-1)!.state.events.map(event => event.message)).toContain("a screen failed");
  });

  it("merges events other pages left pending, once each, in time order, and removes their records", async () => {
    const fake = fakeStore();
    const hub = createDiagnosticHub({ persist: true, now: () => at(9), store: fake.store, schedule: () => 1 });
    const earlier = record(emptyDiagnosticState(), { severity: "error", subsystem: "network", code: "api.failed", message: "lost before navigation" }, 2).event!;
    const stored = recordDiagnostic(emptyDiagnosticState(), earlier, settings(), at(2)).state;
    const later = record(emptyDiagnosticState(), { severity: "warning", subsystem: "app", code: "slow", message: "slow start" }, 3).event!;
    // "earlier" is already in the stored history and also still pending (another tab merged it first): kept once.
    fake.load({ state: stored, pending: [{ key: "page-othertab01", events: [later, earlier] }], problem: null });
    await tick(); await tick();
    const messages = hub.snapshot().state.events.map(event => event.message);
    expect(messages).toEqual(["lost before navigation", "slow start"]);
    expect(hub.snapshot().state.errors).toHaveLength(1);
    expect(hub.snapshot().state.errors[0].count).toBe(1);
    expect(fake.saved.at(-1)!.merged).toContain("page-othertab01");
  });

  it("clearing before the stored history loaded discards it and other pages' pending events; a refused store keeps the history in memory and says so", async () => {
    const fake = fakeStore("quota");
    const hub = createDiagnosticHub({ persist: true, now: () => at(5), store: fake.store, schedule: callback => { callback(); return 1; } });
    hub.clear();
    const old = record(emptyDiagnosticState(), { severity: "info", subsystem: "app", code: "old", message: "old" }, 1);
    fake.load({ state: old.state, pending: [{ key: "page-othertab02", events: [old.event!] }], problem: null });
    await tick(); await tick();
    expect(hub.snapshot().state.events).toHaveLength(0);
    hub.record({ severity: "warning", subsystem: "app", code: "x", message: "kept in memory" });
    await tick(); await tick();
    expect(hub.snapshot().state.events).toHaveLength(1);
    expect(hub.snapshot().persistence).toBe("memory-only: storage full");
  });
});
