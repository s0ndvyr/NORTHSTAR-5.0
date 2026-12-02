import { describe, expect, it } from "vitest";
import { connectedEnvironment } from "../../server/test-support";
import { IDS } from "../../server/fixtures/canvas-fixture-data";
import { runProviderSync } from "./provider-sync";
import {
  applyOverlayOperation, commitScope, fieldProvenance, findRecordByExternal, forgetProviderRecords, freshnessForAge, markConnection, resolveConflict, scopeFreshness, scopeRefreshFailed, validateOverlayPatch,
  FRESHNESS_POLICY, MAX_HISTORY, MAX_RUNS,
  type ProviderState,
} from "./provider-store";
import { createMemoryProviderPersistence, evictRebuildableCache } from "./provider-persistence";
import { emptyProviderState } from "./provider-store";
import { MAX_PROVIDER_TEXT_CHARS } from "./provider-content";
import { createCanvasConfigFromEnv, createSimulatedConfig } from "../../server/bff/config";

const T0 = "2026-11-29T15:00:00.000Z";
const T1 = "2026-11-29T16:00:00.000Z";

async function synced() {
  const setup = await connectedEnvironment();
  const { state } = await runProviderSync(setup.env, "initial");
  const lab = findRecordByExternal(state, "assignment", "1000000000000000201")!;
  return { ...setup, state, lab };
}

function edit(state: ProviderState, entityId: string, patch: Record<string, unknown>, options: { id: string; base?: number; unverified?: boolean; at?: string }) {
  const valid = validateOverlayPatch("assignment", patch);
  if (!valid.ok) throw new Error(valid.reason);
  return applyOverlayOperation(state, {
    operationId: options.id, entityId, patch: valid.value, baseOverlayRevision: options.base ?? state.overlays[entityId]?.revision ?? 0,
    baseRecordRevision: state.records[entityId].localRevision, createdAt: options.at ?? T0, unverified: options.unverified ?? false, description: "test edit",
  }, options.at ?? T0);
}

describe("field authority in the store (NS-CAI-004, CAI-DEC-03)", () => {
  it("refuses any NORTHSTAR edit of an official field or a provider-owned status", () => {
    expect(validateOverlayPatch("assignment", { dueAt: "2026-12-01T00:00:00Z" })).toMatchObject({ ok: false });
    expect(validateOverlayPatch("assignment", { title: "renamed" })).toMatchObject({ ok: false });
    expect(validateOverlayPatch("assignment", { personalStatus: "submitted" })).toMatchObject({ ok: false });
    expect(validateOverlayPatch("assignment", { personalStatus: "graded" })).toMatchObject({ ok: false });
    expect(validateOverlayPatch("course", { name: "x" })).toMatchObject({ ok: false });
    expect(validateOverlayPatch("assignment", { priority: "high", personalNotes: "start early", personalStatus: "in_progress" })).toMatchObject({ ok: true });
  });

  it("a provider refresh never touches a personal overlay, and an overlay edit never touches official fields", async () => {
    const { state, lab, env, harness } = await synced();
    const edited = edit(state, lab.id, { priority: "urgent", personalNotes: "Draft intro tonight", personalTargetAt: "2026-11-30T20:00:00Z" }, { id: "op-1" }).state;
    expect(edited.records[lab.id]).toBe(state.records[lab.id]);
    await env.update(() => ({ ...edited, revision: edited.revision + 1 }));
    harness.scenario("due-date-changed");
    const after = (await runProviderSync(env, "manual")).state;
    expect(after.overlays[lab.id].fields).toEqual({ priority: "urgent", personalNotes: "Draft intro tonight", personalTargetAt: "2026-11-30T20:00:00.000Z" });
    expect(after.records[lab.id].fields).not.toEqual(state.records[lab.id].fields);
  });

  it("exposes field-level provenance for every official field", async () => {
    const { state, lab } = await synced();
    const provenance = fieldProvenance(state, lab, "dueAt", Date.parse(T0));
    expect(provenance).toMatchObject({ authority: "provider", provider: "canvas", externalId: "1000000000000000201", tenantScope: "canvas.simulated.northstar.invalid", transformVersion: "canvas-map-1", freshness: "current" });
    expect(provenance.observedAt).toBe(lab.observedAt);
  });
});

describe("conflict preservation and resolution (NS-CAI-005, CAI-DEC-04)", () => {
  it("two tabs editing the same personal field: the saved value stays and the other is preserved for review", async () => {
    const { state, lab } = await synced();
    const tabA = edit(state, lab.id, { personalNotes: "from tab A" }, { id: "op-a", base: 0 }).state;
    const both = edit(tabA, lab.id, { personalNotes: "from tab B", priority: "high" }, { id: "op-b", base: 0 });
    expect(both.state.overlays[lab.id].fields).toMatchObject({ personalNotes: "from tab A", priority: "high" }); // disjoint field merged
    expect(both.conflicts).toHaveLength(1);
    expect(both.conflicts[0]).toMatchObject({ kind: "overlay-concurrent-edit", fieldPath: "personalNotes", localValue: "from tab B", providerValue: "from tab A", state: "awaiting-user-review" });
    expect(both.state.overlays[lab.id].reconciliation).toBe("needs-review");
    const resolved = resolveConflict(both.state, both.conflicts[0].id, "use-mine", T1);
    if ("error" in resolved) throw new Error(resolved.error);
    expect(resolved.state.overlays[lab.id].fields.personalNotes).toBe("from tab B");
    expect(resolved.state.conflicts[0].state).toBe("resolved");
    expect(resolved.state.conflicts[0].transitions.map(item => item.state)).toEqual(["detected", "classified", "awaiting-user-review", "resolution-selected", "applying-resolution", "resolved"]);
    expect(resolved.state.overlays[lab.id].reconciliation).toBe("reconciled");
  });

  it("replaying the same operation is idempotent", async () => {
    const { state, lab } = await synced();
    const once = edit(state, lab.id, { priority: "high" }, { id: "op-1" }).state;
    const twice = edit(once, lab.id, { priority: "low" }, { id: "op-1" }).state;
    expect(twice).toBe(once);
  });

  it("an official due date moving before a personal target becomes a review notice; both dates are kept", async () => {
    const { state, lab, env, harness } = await synced();
    const official = state.records[lab.id];
    if (official.entityType !== "assignment") throw new Error("type");
    const target = new Date(Date.parse(official.fields.dueAt!) - 3600_000).toISOString();
    const edited = edit(state, lab.id, { personalTargetAt: target }, { id: "op-1" }).state;
    await env.update(() => ({ ...edited, revision: edited.revision + 1 }));
    harness.scenario("due-date-changed");
    const after = (await runProviderSync(env, "manual")).state;
    const notice = after.conflicts.find(item => item.kind === "official-change-after-plan")!;
    expect(notice).toMatchObject({ entityId: lab.id, classification: "notice", localValue: target, allowedChoices: ["acknowledge"] });
    expect(after.overlays[lab.id].fields.personalTargetAt).toBe(target);
    // Official values can never be chosen into an overlay.
    expect("error" in resolveConflict(after, notice.id, "use-mine", T1)).toBe(true);
  });

  it("an overlay whose record disappears is kept as orphaned personal data until the user decides", async () => {
    const { state, env, harness } = await synced();
    const map = findRecordByExternal(state, "assignment", "1000000000000000302")!;
    const edited = edit(state, map.id, { personalNotes: "keep me" }, { id: "op-1" }).state;
    await env.update(() => ({ ...edited, revision: edited.revision + 1 }));
    harness.scenario("assignment-removed");
    const after = (await runProviderSync(env, "manual")).state;
    const orphan = after.conflicts.find(item => item.kind === "orphaned-overlay")!;
    expect(orphan.entityId).toBe(map.id);
    expect(after.overlays[map.id].fields.personalNotes).toBe("keep me");
    const kept = resolveConflict(after, orphan.id, "acknowledge", T1);
    if ("error" in kept) throw new Error(kept.error);
    expect(kept.state.overlays[map.id].fields.personalNotes).toBe("keep me");
  });
});

describe("offline queued reconciliation (NS-CAI-007, CAI-DEC-05)", () => {
  it("an edit saved while unverified is pending until a validated read, then reconciled", async () => {
    const { state, lab, env } = await synced();
    const offline = edit(state, lab.id, { personalStatus: "in_progress" }, { id: "op-off", unverified: true });
    expect(offline.state.overlays[lab.id].reconciliation).toBe("pending-reconciliation");
    expect(offline.state.operations.find(item => item.operationId === "op-off")?.state).toBe("pending-reconciliation");
    await env.update(() => ({ ...offline.state, revision: offline.state.revision + 1 }));
    const after = (await runProviderSync(env, "reconnect")).state;
    expect(after.overlays[lab.id].reconciliation).toBe("reconciled");
    expect(after.operations.find(item => item.operationId === "op-off")?.state).toBe("reconciled");
    expect(after.overlays[lab.id].fields.personalStatus).toBe("in_progress");
  });

  it("a commit that loses a compare-and-swap race is re-applied to the newer state, never lost", async () => {
    const { state, lab } = await synced();
    const persistence = createMemoryProviderPersistence(state);
    // Tab A and tab B both start from the same state; B commits first.
    await persistence.update(current => edit(current, lab.id, { priority: "high" }, { id: "op-b", base: 0 }).state);
    const final = await persistence.update(current => edit(current, lab.id, { personalNotes: "tab A note" }, { id: "op-a", base: 0 }).state);
    expect(final.overlays[lab.id].fields).toMatchObject({ priority: "high", personalNotes: "tab A note" });
    expect(final.conflicts).toHaveLength(0);
  });
});

describe("lifecycle, disconnect and storage pressure (NS-CAI-006, OFFLINE policy sections 4 and 7)", () => {
  it("disconnect keeps cached records (stale) and every personal overlay", async () => {
    const { state, lab } = await synced();
    const edited = edit(state, lab.id, { personalNotes: "mine" }, { id: "op-1" }).state;
    const disconnected = markConnection(edited, { ...edited.connection!, state: "disconnected", disconnectedAt: T1 }, T1);
    expect(Object.keys(disconnected.records).length).toBe(Object.keys(edited.records).length);
    expect(disconnected.overlays[lab.id].fields.personalNotes).toBe("mine");
    expect(fieldProvenance(disconnected, disconnected.records[lab.id], "dueAt", Date.parse(T1)).freshness).toBe("stale");
  });

  it("forgetting provider records keeps overlays unless removal is explicitly chosen", async () => {
    const { state, lab } = await synced();
    const edited = edit(state, lab.id, { personalNotes: "mine" }, { id: "op-1" }).state;
    expect(forgetProviderRecords(edited, false).overlays[lab.id].fields.personalNotes).toBe("mine");
    expect(forgetProviderRecords(edited, false).records).toEqual({});
    expect(forgetProviderRecords(edited, true).overlays).toEqual({});
  });

  it("quota eviction drops rebuildable cache only, never personal data", async () => {
    const { state, lab } = await synced();
    const edited = edit(state, lab.id, { personalNotes: "mine" }, { id: "op-1" }).state;
    const page = Object.values(edited.records).find(record => record.entityType === "page")!;
    const withBody = { ...edited, records: { ...edited.records, [page.id]: { ...page, fields: { ...page.fields, bodyText: "cached body" } } as typeof page } };
    const evicted = evictRebuildableCache(withBody);
    expect((evicted.records[page.id].fields as { bodyText: string | null }).bodyText).toBeNull();
    expect(evicted.overlays).toEqual(withBody.overlays);
    expect(evicted.conflicts).toEqual(withBody.conflicts);
    expect(evicted.operations).toEqual(withBody.operations);
  });

  it("a scope commit of the same objects twice is a no-op for revisions (idempotent merge)", async () => {
    const { state } = await synced();
    const course = findRecordByExternal(state, "course", IDS.bio)!;
    const object = { entityType: course.entityType, externalRef: course.externalRef, sourceUpdatedAt: course.sourceUpdatedAt, fields: course.fields } as never;
    const once = commitScope(state, { scopeKey: "courses", objects: [object], seenExternalIds: [IDS.bio], ownsMembership: false, identityIncomplete: false }, T1);
    expect(once.changes).toEqual([]);
    expect(once.state.records[course.id].localRevision).toBe(course.localRevision);
  });

  // Owner decision A (2026-11-30): exact freshness boundaries and special cases.
  it("freshness boundaries: current ≤ 6 h < aging ≤ 24 h < stale; negative age counts as 0", () => {
    const H = 3_600_000;
    expect(FRESHNESS_POLICY).toEqual({ currentHours: 6, agingHours: 24 });
    expect(freshnessForAge(0)).toBe("current");
    expect(freshnessForAge(6 * H)).toBe("current");
    expect(freshnessForAge(6 * H + 1)).toBe("aging");
    expect(freshnessForAge(24 * H)).toBe("aging");
    expect(freshnessForAge(24 * H + 1)).toBe("stale");
    expect(freshnessForAge(-5 * H)).toBe("current");
  });

  it("freshness special cases: missing timestamp unknown; disconnected stale; a failed refresh does not change the age class but is reported", async () => {
    const { state } = await synced();
    const key = "assignments/course:" + IDS.bio;
    const at = Date.parse(state.checkpoints[key].lastSuccessAt!);
    expect(scopeFreshness(state, "never-read", at)).toBe("unknown");
    expect(scopeFreshness(state, key, at + 6 * 3_600_000)).toBe("current");
    const failed = { ...state, checkpoints: { ...state.checkpoints, [key]: { ...state.checkpoints[key], status: "retry-scheduled" as const } } };
    expect(scopeFreshness(failed, key, at + 3_600_000)).toBe("current");
    expect(scopeRefreshFailed(failed, key)).toBe(true);
    expect(scopeRefreshFailed(state, key)).toBe(false);
    const disconnected = markConnection(state, { ...state.connection!, state: "disconnected" }, T1);
    expect(scopeFreshness(disconnected, key, at)).toBe("stale");
    expect(scopeFreshness(disconnected, "never-read", at)).toBe("unknown");
  });

  it("approved academic data defaults (decision A) are the implemented constants", async () => {
    expect(MAX_HISTORY).toBe(400);
    expect(MAX_RUNS).toBe(30);
    expect(emptyProviderState().settings.autoRefreshMinutes).toBe(30);
    expect(MAX_PROVIDER_TEXT_CHARS).toBe(20000);
    const simulated = await createSimulatedConfig({ publicOrigin: "http://127.0.0.1:4173" });
    expect(simulated.sessionMaxAgeSeconds).toBe(30 * 86_400);
    const canvas = await createCanvasConfigFromEnv({ NORTHSTAR_CANVAS_ORIGIN: "https://canvas.example.edu", NORTHSTAR_PUBLIC_ORIGIN: "https://northstar.example", NORTHSTAR_BFF_SECRET: "a".repeat(43), NORTHSTAR_CANVAS_CLIENT_ID: "1", NORTHSTAR_CANVAS_CLIENT_SECRET: "x" });
    expect(canvas.sessionMaxAgeSeconds).toBe(30 * 86_400);
  });
});

describe("5.0.3 resource version references in the sync history", () => {
  it("a Canvas file rename is recorded with its previous name, size and Canvas time; a page body change records no value", async () => {
    const { state } = await synced();
    const file = Object.values(state.records).find(record => record.entityType === "file")!;
    const before = file.fields as { displayName: string; sizeBytes: number | null; providerUpdatedAt: string | null };
    const renamed = { entityType: "file", externalRef: file.externalRef, sourceUpdatedAt: "2026-11-29T15:30:00.000Z", fields: { ...file.fields, displayName: "Renamed handout.pdf", sizeBytes: 999, providerUpdatedAt: "2026-11-29T15:30:00.000Z" } } as never;
    const result = commitScope(state, { scopeKey: "files/course:" + IDS.bio, objects: [renamed], seenExternalIds: [file.externalRef.externalId], ownsMembership: false, identityIncomplete: false }, T1);
    const entry = result.state.history.filter(item => item.entityId === file.id).at(-1)!;
    expect(entry).toMatchObject({ kind: "changed", at: T1 });
    expect(entry.fields).toEqual(expect.arrayContaining(["displayName", "sizeBytes", "providerUpdatedAt"]));
    expect(entry.detail).toMatchObject({
      displayName: { from: before.displayName, to: "Renamed handout.pdf" },
      sizeBytes: { from: before.sizeBytes, to: 999 },
      providerUpdatedAt: { from: before.providerUpdatedAt, to: "2026-11-29T15:30:00.000Z" },
    });
    // Negative control: the official record itself now carries the new name (history is a record of change, not a copy).
    expect((result.state.records[file.id].fields as { displayName: string }).displayName).toBe("Renamed handout.pdf");

    const page = Object.values(state.records).find(record => record.entityType === "page")!;
    const withBody = { entityType: "page", externalRef: page.externalRef, sourceUpdatedAt: page.sourceUpdatedAt, fields: { ...page.fields, bodyText: "A private page body" } } as never;
    const pageResult = commitScope(result.state, { scopeKey: "pages/course:" + IDS.bio, objects: [withBody], seenExternalIds: [page.externalRef.externalId], ownsMembership: false, identityIncomplete: false }, T1);
    const pageEntry = pageResult.state.history.filter(item => item.entityId === page.id).at(-1);
    if (pageEntry?.fields.includes("bodyText")) expect(pageEntry.detail?.bodyText).toBeUndefined();
    expect(JSON.stringify(pageResult.state.history)).not.toContain("A private page body");
  });
});
