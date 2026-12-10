import { describe, expect, it } from "vitest";
import { AUTO_REFRESH_CHECK_MS, autoRefreshDue, emptyProviderState, type ProviderState, type SyncRun } from "./provider-store";

// NORTHSTAR 5.0.5.3 G-6: scheduled synchronization while NORTHSTAR is open (docs/5.0.5/CANVAS-INTEGRATION-AUDIT-5.0.5.3.md).
const NOW = Date.parse("2026-12-08T15:00:00Z");
const MIN = 60_000;
const device = { online: true, visible: true };

function run(finishedAgoMs: number | null, status: SyncRun["status"] = "succeeded"): SyncRun {
  return { id: "r" + finishedAgoMs, trigger: "automatic", startedAt: new Date(NOW - (finishedAgoMs ?? 0) - 1000).toISOString(), finishedAt: finishedAgoMs === null ? null : new Date(NOW - finishedAgoMs).toISOString(), status,
    scopesTotal: 1, scopesSucceeded: 1, scopesFailed: 0, pagesRead: 1, recordsAccepted: 1, recordsRejected: 0, requestCost: 0, rateLimitRemaining: null, correlationId: "c", errorClass: null };
}

function state(runs: SyncRun[], options: { connection?: "connected" | "disconnected" | "needs-reauthorization" | null; minutes?: ProviderState["settings"]["autoRefreshMinutes"] } = {}): ProviderState {
  const base = emptyProviderState();
  const connectionState = options.connection === undefined ? "connected" : options.connection;
  return {
    ...base, runs, settings: { ...base.settings, autoRefreshMinutes: options.minutes ?? base.settings.autoRefreshMinutes },
    connection: connectionState === null ? null : { provider: "canvas", mode: "canvas", tenantScope: "school.instructure.com", tenantOrigin: "https://school.instructure.com", state: connectionState,
      userExternalId: "1", userName: null, connectedAt: new Date(NOW - 86_400_000).toISOString(), disconnectedAt: null, grantedResources: [] },
  };
}

describe("automatic refresh schedule (autoRefreshDue)", () => {
  it("defaults to every 30 minutes, checked once a minute", () => {
    expect(emptyProviderState().settings.autoRefreshMinutes).toBe(30);
    expect(AUTO_REFRESH_CHECK_MS).toBe(60_000);
  });

  it("is due at exactly the interval after the last finished run, not before", () => {
    expect(autoRefreshDue(state([run(30 * MIN - 1)]), NOW, device)).toBe(false);
    expect(autoRefreshDue(state([run(30 * MIN)]), NOW, device)).toBe(true);
    expect(autoRefreshDue(state([run(15 * MIN)], { minutes: 15 }), NOW, device)).toBe(true);
    expect(autoRefreshDue(state([run(59 * MIN)], { minutes: 60 }), NOW, device)).toBe(false);
  });

  it("is due when connected and no run has finished yet (first open after connecting)", () => {
    expect(autoRefreshDue(state([]), NOW, device)).toBe(true);
    expect(autoRefreshDue(state([run(null)]), NOW, device)).toBe(true);
  });

  it("uses the most recent finished run; a run still in progress is not finished", () => {
    expect(autoRefreshDue(state([run(5 * MIN), run(null)]), NOW, device)).toBe(false);
  });

  it("5.0.5.7: a run that did not read the data is retried with backoff 1, 2, 4 … minutes, never in a tight loop", () => {
    for (const status of ["failed", "waiting-for-network", "cancelled", "retry-scheduled"] as const) {
      expect(autoRefreshDue(state([run(90 * MIN), run(MIN - 1, status)]), NOW, device)).toBe(false);
      expect(autoRefreshDue(state([run(90 * MIN), run(MIN, status)]), NOW, device)).toBe(true);
    }
    // Two in a row: 2 minutes; three: 4 minutes.
    expect(autoRefreshDue(state([run(90 * MIN), run(10 * MIN, "failed"), run(2 * MIN - 1, "waiting-for-network")]), NOW, device)).toBe(false);
    expect(autoRefreshDue(state([run(90 * MIN), run(10 * MIN, "failed"), run(2 * MIN, "waiting-for-network")]), NOW, device)).toBe(true);
    expect(autoRefreshDue(state([run(90 * MIN), run(20 * MIN, "failed"), run(10 * MIN, "failed"), run(4 * MIN - 1, "failed")]), NOW, device)).toBe(false);
    // Never later than the configured interval, however many failures.
    const many = Array.from({ length: 12 }, (_, index) => run((60 - index) * MIN, "failed"));
    expect(autoRefreshDue(state([...many, run(30 * MIN, "failed")]), NOW, device)).toBe(true);
    expect(autoRefreshDue(state([...many, run(30 * MIN - 1, "failed")]), NOW, device)).toBe(false);
    // A successful or partial run resets the backoff to the configured interval.
    expect(autoRefreshDue(state([run(10 * MIN, "failed"), run(5 * MIN, "partial")]), NOW, device)).toBe(false);
  });

  it("never runs when off, not connected, offline or hidden", () => {
    const old = [run(10 * 3_600_000)];
    expect(autoRefreshDue(state(old, { minutes: 0 }), NOW, device)).toBe(false);
    expect(autoRefreshDue(state(old, { connection: "disconnected" }), NOW, device)).toBe(false);
    expect(autoRefreshDue(state(old, { connection: "needs-reauthorization" }), NOW, device)).toBe(false);
    expect(autoRefreshDue(state(old, { connection: null }), NOW, device)).toBe(false);
    expect(autoRefreshDue(state(old), NOW, { online: false, visible: true })).toBe(false);
    expect(autoRefreshDue(state(old), NOW, { online: true, visible: false })).toBe(false);
    expect(autoRefreshDue(state(old), NOW, device)).toBe(true);
  });

  it("a finish time in the future (clock moved backwards) is treated as just now", () => {
    expect(autoRefreshDue(state([run(-60 * MIN)]), NOW, device)).toBe(false);
  });
});
