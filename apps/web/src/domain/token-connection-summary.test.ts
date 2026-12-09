import { describe, expect, it } from "vitest";
import { notPermittedResources, tokenConnectionSummary, type TokenSummaryInput } from "./token-connection-summary";
import { parseConnectionStatus, BFF_CONTRACT_VERSION } from "./bff-contract";
import type { SyncCheckpoint, SyncRun, SyncState } from "./provider-store";
import type { ProviderResource } from "./canvas-resources";

// NORTHSTAR 5.0.5.6: the five honest states of a personal-token connection (synthetic sync state; no Canvas involved).

const run = (status: SyncState, finishedAt: string | null = "2026-12-09T17:00:00.000Z"): SyncRun => ({
  id: "r", trigger: "manual", startedAt: "2026-12-09T16:59:00.000Z", finishedAt, status, scopesTotal: 3, scopesSucceeded: 2, scopesFailed: 1,
  pagesRead: 3, recordsAccepted: 10, recordsRejected: 0, requestCost: 0, rateLimitRemaining: null, correlationId: "c", errorClass: null,
});
const checkpoint = (resource: ProviderResource, status: SyncState, course?: string): SyncCheckpoint => ({
  scopeKey: resource + (course ?? ""), resource, params: course ? { course } : {}, status, cursor: null, pagesRead: 1, partial: false,
  lastAttemptAt: null, lastSuccessAt: null, retryAt: null, errorClass: status === "permission-denied" ? "forbidden" : null, attempts: 0, staged: [],
  seenExternalIds: [], identityIncomplete: false, transformVersion: "t",
});
const base: TokenSummaryInput = { credentialState: "active", connected: true, profile: "available", syncing: null, runs: [run("succeeded")], checkpoints: [checkpoint("courses", "succeeded")] };

describe("tokenConnectionSummary", () => {
  it("authentication rejected: Canvas no longer accepts the token", () => {
    expect(tokenConnectionSummary({ ...base, credentialState: "invalid", connected: false }).sync).toMatchObject({ kind: "authentication-rejected", text: expect.stringContaining("no longer accepts this token") });
  });

  it("connected, profile unavailable: reported on its own, and a profile 403 alone still counts as fully synchronized", () => {
    const summary = tokenConnectionSummary({ ...base, profile: "unavailable", runs: [run("partial")], checkpoints: [checkpoint("profile", "permission-denied"), checkpoint("courses", "succeeded")] });
    expect(summary.profileUnavailable).toBe(true);
    expect(summary.sync).toMatchObject({ kind: "synchronized", text: "Fully synchronized." });
  });

  it("connected, synchronization in progress", () => {
    expect(tokenConnectionSummary({ ...base, syncing: { pagesRead: 4 } }).sync).toMatchObject({ kind: "syncing", text: "Synchronizing with Canvas… 4 pages read so far." });
    expect(tokenConnectionSummary({ ...base, runs: [] }).sync!.kind).toBe("waiting-for-first-sync");
  });

  it("connected, some resources not permitted: each one named, with the number of courses", () => {
    const checkpoints = [checkpoint("courses", "succeeded"), checkpoint("files", "permission-denied", "1"), checkpoint("files", "permission-denied", "2"), checkpoint("pages", "permission-denied", "1"), checkpoint("assignments", "succeeded", "1")];
    const summary = tokenConnectionSummary({ ...base, runs: [run("partial")], checkpoints });
    expect(summary.sync).toMatchObject({ kind: "not-permitted", text: "Synchronized, except what Canvas does not let this token read: files (2 courses), pages (1 course). Everything else is current." });
    expect(notPermittedResources([checkpoint("profile", "permission-denied")])).toEqual([]);
  });

  it("fully synchronized", () => {
    expect(tokenConnectionSummary(base)).toEqual({ profileUnavailable: false, sync: { kind: "synchronized", text: "Fully synchronized.", at: "2026-12-09T17:00:00.000Z" } });
  });

  it("a failure other than permission is not presented as synchronized", () => {
    expect(tokenConnectionSummary({ ...base, runs: [run("partial")], checkpoints: [checkpoint("courses", "succeeded"), checkpoint("assignments", "retry-scheduled", "1")] }).sync!.kind).toBe("attention");
    expect(tokenConnectionSummary({ ...base, runs: [run("failed")] }).sync).toMatchObject({ kind: "attention", text: expect.stringContaining("failed") });
  });

  it("nothing is summarized when not connected and not rejected", () => {
    expect(tokenConnectionSummary({ ...base, connected: false, credentialState: null }).sync).toBeNull();
  });
});

describe("connection status contract: credential.profile (5.0.5.6)", () => {
  const status = (profile: unknown, user: unknown = null) => ({
    bridge: "northstar-bff", contractVersion: BFF_CONTRACT_VERSION, mode: "canvas", gate: { open: true, reason: "", authorizationRecord: null }, state: "connected",
    tenantScope: "school.example", tenantOrigin: "https://school.example", user, grantedResources: [], connectedAt: null, authMode: "personal-token",
    credential: { state: "active", savedAt: "x", validatedAt: "x", stateChangedAt: "x", keyGeneration: 1, ...(profile === undefined ? {} : { profile }) },
  });
  it("accepts available, unavailable or absent (an older server) and a null user; refuses anything else", () => {
    expect(parseConnectionStatus(status("unavailable"))).not.toBeNull();
    expect(parseConnectionStatus(status("available", { externalId: "7", name: null }))).not.toBeNull();
    expect(parseConnectionStatus(status(undefined))).not.toBeNull();
    expect(parseConnectionStatus(status("maybe"))).toBeNull();
    expect(parseConnectionStatus(status(true))).toBeNull();
  });
});
