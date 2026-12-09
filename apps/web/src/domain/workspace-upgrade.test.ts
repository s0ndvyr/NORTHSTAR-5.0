import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { selectAssignmentLifecycle } from "./academic";
import {
  ACADEMIC_CONFLICTS_KEY, ACADEMIC_PREMIGRATION_KEY, ACADEMIC_RECOVERY_KEY, ACADEMIC_STORAGE_KEY,
  clearAllAcademicConflicts, createAcademicBackup, createAssignment, createLossyV1Backup, initialSnapshot, isAcademicSnapshot,
  isAcademicSnapshotV1, loadAcademicConflicts, loadAcademicRecoveryEntries, loadAcademicSnapshotResult, loadPremigrationEntries,
  parseAcademicBackupDetailed, removePremigrationEntry, restorePremigrationEntry, saveAcademicSnapshot, saveAcademicSnapshotResult,
  saveWritingDraft, storedV1TextForExport, updateAssignment, updateAssignmentStatus, upgradeStoredWorkspace, type AssignmentInput,
} from "./academic-repository";
import { downgradeSnapshot, upgradeSnapshot, type AcademicSnapshotV1 } from "./academic-schema";
import { OWNER_AUTHORIZATION, setUpgradeGateForTests, upgradeGate } from "./data-upgrade-gate";

/**
 * Phase 5.0.2 — the wired v1 -> v2 upgrade (V1-TO-V2-MIGRATION-SPECIFICATION.md; T-M5..T-M13, T-M15 text part) and the
 * O-2 gate. Storage is an in-memory localStorage double with fault injection; nothing here touches a real browser.
 */
interface TestStorage {
  values: Map<string, string>;
  writes: string[];
  /** Keys whose next write throws (quota). */
  failKeys: Set<string>;
  /** Key whose next write silently stores a truncated value (read-back failure). */
  corruptKey: string | null;
}

function stubStorage(initial: Record<string, string> = {}): TestStorage {
  const state: TestStorage = { values: new Map(Object.entries(initial)), writes: [], failKeys: new Set(), corruptKey: null };
  const storage = {
    getItem: (key: string) => state.values.get(key) ?? null,
    setItem: (key: string, value: string) => {
      if (state.failKeys.has(key)) { state.failKeys.delete(key); throw new DOMException("quota", "QuotaExceededError"); }
      state.writes.push(key);
      const corrupt = state.corruptKey === key;
      if (corrupt) state.corruptKey = null;
      state.values.set(key, corrupt ? String(value).slice(0, -5) : String(value));
    },
    removeItem: (key: string) => { state.writes.push("remove:" + key); state.values.delete(key); },
  };
  vi.stubGlobal("window", { localStorage: storage });
  return state;
}

/** The exact text every build up to 5.0.1 stored for a fresh demo workspace. */
function v1Text(): string {
  const downgrade = downgradeSnapshot(initialSnapshot());
  expect(downgrade.losses).toEqual([]);
  return JSON.stringify(downgrade.snapshot);
}

const input: AssignmentInput = {
  courseId: "eng-204", title: "Upgrade test assignment", description: "", dueAt: "2026-12-10T17:00:00.000Z",
  pointsPossible: 10, priority: "normal", estimatedMinutes: 30, personalNotes: "",
};

beforeEach(() => setUpgradeGateForTests(null));
afterEach(() => { vi.unstubAllGlobals(); setUpgradeGateForTests(null); });

describe("O-2 gate", () => {
  it("is open in a normal build only by the owner's recorded written authorization (D-502-01, 2026-12-02)", () => {
    expect(upgradeGate()).toMatchObject({ open: true, mode: "owner-authorized", authorization: { authorizedAt: "2026-12-02", reference: expect.stringContaining("D-502-01") } });
    expect(OWNER_AUTHORIZATION?.reference).toContain("OWNER-DECISION-REGISTER-5.0.2.md");
  });
});

describe("T-M5: loading v1 converts in memory and writes nothing", () => {
  for (const gate of [false, true]) it(`gate ${gate ? "open" : "closed"}`, () => {
    setUpgradeGateForTests(gate);
    const original = v1Text();
    const storage = stubStorage({ [ACADEMIC_STORAGE_KEY]: original });
    const result = loadAcademicSnapshotResult();
    expect(result).toMatchObject({ status: "loaded", storedVersion: 1 });
    expect(result.snapshot.schemaVersion).toBe(2);
    expect(isAcademicSnapshot(result.snapshot)).toBe(true);
    // An unchanged save (the app saves once on mount) is not a save: still no write, no upgrade.
    expect(saveAcademicSnapshotResult(result.snapshot)).toEqual({ ok: true, kind: "unchanged", version: 1 });
    expect(storage.writes).toEqual([]);
    expect(storage.values.get(ACADEMIC_STORAGE_KEY)).toBe(original);
  });
});

describe("key order is never a change (regression: browser journeys found this in 5.0.2 development)", () => {
  for (const gate of [false, true]) it(`a freshly seeded workspace saved unchanged on mount is not a conflict (gate ${gate ? "open" : "closed"})`, () => {
    setUpgradeGateForTests(gate);
    const storage = stubStorage();
    const seeded = loadAcademicSnapshotResult();
    expect(seeded.status).toBe("seeded");
    const writesAfterSeed = storage.writes.length;
    // The app saves its in-memory workspace once on mount: identical content in another key order must be "unchanged".
    expect(saveAcademicSnapshotResult(seeded.snapshot)).toMatchObject({ ok: true, kind: "unchanged" });
    expect(storage.writes.length).toBe(writesAfterSeed);
    const next = createAssignment(seeded.snapshot, input);
    expect(saveAcademicSnapshotResult(next)).toMatchObject({ ok: true, kind: "written" });
    expect(loadAcademicConflicts()).toEqual([]);
    expect(storage.values.has(ACADEMIC_CONFLICTS_KEY)).toBe(false);
  });
});

describe("key order is never a change (stored text from another build)", () => {
  it("the same workspace stored with a different key order saves as unchanged, not as a conflict", () => {
    const v1 = downgradeSnapshot(initialSnapshot()).snapshot as unknown as Record<string, unknown>;
    const reordered = JSON.stringify(Object.fromEntries(Object.entries(v1).reverse()));
    const storage = stubStorage({ [ACADEMIC_STORAGE_KEY]: reordered });
    expect(saveAcademicSnapshotResult(initialSnapshot())).toMatchObject({ ok: true, kind: "unchanged" });
    expect(storage.writes).toEqual([]);
    expect(loadAcademicConflicts()).toEqual([]);
  });
});

describe("gate closed (a build that may not upgrade): the stored workspace stays version 1", () => {
  beforeEach(() => setUpgradeGateForTests(false));
  it("seeds a new browser with v1 text identical to what 5.0.1 stored", () => {
    const storage = stubStorage();
    expect(loadAcademicSnapshotResult()).toMatchObject({ status: "seeded", storedVersion: 1 });
    expect(storage.values.get(ACADEMIC_STORAGE_KEY)).toBe(v1Text());
  });

  it("saves lossless changes as v1, never writes v2 and never creates a pre-upgrade copy", () => {
    const storage = stubStorage({ [ACADEMIC_STORAGE_KEY]: v1Text() });
    const loaded = loadAcademicSnapshotResult().snapshot;
    const next = updateAssignmentStatus(createAssignment(loaded, input), loaded.assignments[0].id, "missing");
    expect(saveAcademicSnapshotResult(next)).toMatchObject({ ok: true, kind: "written", version: 1 });
    const stored: unknown = JSON.parse(storage.values.get(ACADEMIC_STORAGE_KEY)!);
    expect(isAcademicSnapshotV1(stored)).toBe(true);
    expect(upgradeSnapshot(stored as AcademicSnapshotV1)).toEqual(next);
    expect(storage.values.has(ACADEMIC_PREMIGRATION_KEY)).toBe(false);
    expect(upgradeStoredWorkspace()).toBe("gate-closed");
    expect(storage.values.has(ACADEMIC_PREMIGRATION_KEY)).toBe(false);
  });

  it("refuses to store a change v1 cannot hold (personal Completed, a target date) and leaves the stored bytes unchanged", () => {
    const original = v1Text();
    const storage = stubStorage({ [ACADEMIC_STORAGE_KEY]: original });
    const loaded = loadAcademicSnapshotResult().snapshot;
    const id = loaded.assignments.find(item => !item.providerState)!.id;
    const completed = updateAssignmentStatus(loaded, id, "completed");
    expect(saveAcademicSnapshotResult(completed)).toMatchObject({ ok: false, reason: "needs-upgrade", losses: [{ kind: "personal-completed", recordId: id, personalData: true }] });
    const targeted = updateAssignment(loaded, id, { personalTargetAt: "2026-12-08T17:00:00.000Z" });
    expect(saveAcademicSnapshotResult(targeted)).toMatchObject({ ok: false, reason: "needs-upgrade" });
    expect(storage.values.get(ACADEMIC_STORAGE_KEY)).toBe(original);
    expect(storage.writes).toEqual([]);
  });

  it("keeps reading and writing v2 once the workspace was upgraded (no silent downgrade)", () => {
    const v2 = JSON.stringify(initialSnapshot());
    const storage = stubStorage({ [ACADEMIC_STORAGE_KEY]: v2 });
    const loaded = loadAcademicSnapshotResult();
    expect(loaded.storedVersion).toBe(2);
    const next = updateAssignmentStatus(loaded.snapshot, loaded.snapshot.assignments[0].id, "completed");
    expect(saveAcademicSnapshotResult(next)).toMatchObject({ ok: true, version: 2 });
    expect(JSON.parse(storage.values.get(ACADEMIC_STORAGE_KEY)!).schemaVersion).toBe(2);
  });
});

describe("gate open: the archive-first upgrade on the first changing save (spec section 5)", () => {
  beforeEach(() => setUpgradeGateForTests(true));

  it("T-M6: archives the exact v1 text, then writes v2, then the change; nothing else is written", () => {
    const original = v1Text();
    const storage = stubStorage({ [ACADEMIC_STORAGE_KEY]: original, "unrelated-key": "untouched" });
    const loaded = loadAcademicSnapshotResult().snapshot;
    const id = loaded.assignments.find(item => !item.providerState)!.id;
    const next = updateAssignmentStatus(loaded, id, "completed");
    expect(saveAcademicSnapshotResult(next)).toEqual({ ok: true, kind: "written", version: 2, upgrade: "migrated" });
    // Order: the archive first (BR-1), then the same-revision v2 text, then the user's change.
    expect(storage.writes).toEqual([ACADEMIC_PREMIGRATION_KEY, ACADEMIC_STORAGE_KEY, ACADEMIC_STORAGE_KEY]);
    const entries = loadPremigrationEntries();
    expect(entries).toHaveLength(1);
    expect(entries[0].raw).toBe(original);
    expect(entries[0].revision).toBe(loaded.revision);
    const stored = JSON.parse(storage.values.get(ACADEMIC_STORAGE_KEY)!);
    expect(stored).toEqual(next);
    expect(selectAssignmentLifecycle(stored.assignments.find((item: { id: string }) => item.id === id))).toMatchObject({ personal: "completed", provider: null });
    expect(storage.values.get("unrelated-key")).toBe("untouched");
  });

  it("T-M7: an archive failure (quota) blocks the v2 write; v1 is untouched and a lossless change still saves as v1", () => {
    const original = v1Text();
    const storage = stubStorage({ [ACADEMIC_STORAGE_KEY]: original });
    const loaded = loadAcademicSnapshotResult().snapshot;
    storage.failKeys.add(ACADEMIC_PREMIGRATION_KEY);
    const lossy = updateAssignmentStatus(loaded, loaded.assignments.find(item => !item.providerState)!.id, "completed");
    expect(saveAcademicSnapshotResult(lossy)).toMatchObject({ ok: false, reason: "upgrade-failed", upgrade: "archive-failed" });
    expect(storage.values.get(ACADEMIC_STORAGE_KEY)).toBe(original);
    storage.failKeys.add(ACADEMIC_PREMIGRATION_KEY);
    const lossless = createAssignment(loaded, input);
    expect(saveAcademicSnapshotResult(lossless)).toMatchObject({ ok: true, version: 1, upgrade: "archive-failed" });
    expect(isAcademicSnapshotV1(JSON.parse(storage.values.get(ACADEMIC_STORAGE_KEY)!))).toBe(true);
    expect(storage.values.has(ACADEMIC_PREMIGRATION_KEY)).toBe(false);
  });

  it("spec 5.2.2: with no room for the copy, the upgrade runs only for the exact text the user downloaded and confirmed", () => {
    const original = v1Text();
    const storage = stubStorage({ [ACADEMIC_STORAGE_KEY]: original });
    storage.failKeys.add(ACADEMIC_PREMIGRATION_KEY);
    expect(upgradeStoredWorkspace()).toBe("archive-failed");
    expect(storage.values.get(ACADEMIC_STORAGE_KEY)).toBe(original);
    // The download offered to the user is exactly the stored text; anything else is refused.
    expect(storedV1TextForExport()).toBe(original);
    expect(upgradeStoredWorkspace({ exportedOriginal: original + " " })).toBe("original-changed");
    expect(storage.values.get(ACADEMIC_STORAGE_KEY)).toBe(original);
    storage.failKeys.add(ACADEMIC_PREMIGRATION_KEY); // storage is still full for a copy
    expect(upgradeStoredWorkspace({ exportedOriginal: original })).toBe("migrated");
    expect(JSON.parse(storage.values.get(ACADEMIC_STORAGE_KEY)!).schemaVersion).toBe(2);
    expect(storage.values.has(ACADEMIC_PREMIGRATION_KEY)).toBe(false);
    expect(storedV1TextForExport()).toBeNull();
  });

  it("spec 5.2.2: the without-copy upgrade still verifies the write and restores the exact original on failure, then archives normally again", () => {
    const original = v1Text();
    const storage = stubStorage({ [ACADEMIC_STORAGE_KEY]: original });
    storage.corruptKey = ACADEMIC_STORAGE_KEY;
    expect(upgradeStoredWorkspace({ exportedOriginal: original })).toBe("restored-after-failed-readback");
    expect(storage.values.get(ACADEMIC_STORAGE_KEY)).toBe(original);
    // The exception applies to that one call only: the next upgrade archives first as usual.
    expect(upgradeStoredWorkspace()).toBe("migrated");
    expect(loadPremigrationEntries()[0].raw).toBe(original);
  });

  it("T-M8: a write interrupted between the archive and the v2 write leaves v1 readable, and a retry upgrades cleanly", () => {
    const original = v1Text();
    const storage = stubStorage({ [ACADEMIC_STORAGE_KEY]: original });
    const loaded = loadAcademicSnapshotResult().snapshot;
    storage.failKeys.add(ACADEMIC_STORAGE_KEY);
    const change = updateAssignmentStatus(loaded, loaded.assignments.find(item => !item.providerState)!.id, "completed");
    expect(saveAcademicSnapshotResult(change)).toMatchObject({ ok: false, upgrade: "write-failed" });
    expect(storage.values.get(ACADEMIC_STORAGE_KEY)).toBe(original);
    expect(loadAcademicSnapshotResult()).toMatchObject({ status: "loaded", storedVersion: 1 });
    expect(saveAcademicSnapshotResult(change)).toMatchObject({ ok: true, version: 2, upgrade: "migrated" });
    // The same original is archived once, not twice.
    expect(loadPremigrationEntries()).toHaveLength(1);
    expect(loadPremigrationEntries()[0].raw).toBe(original);
  });

  it("T-M9: a failed read-back of the v2 write restores the exact v1 text", () => {
    const original = v1Text();
    const storage = stubStorage({ [ACADEMIC_STORAGE_KEY]: original });
    storage.corruptKey = ACADEMIC_STORAGE_KEY;
    expect(upgradeStoredWorkspace()).toBe("restored-after-failed-readback");
    expect(storage.values.get(ACADEMIC_STORAGE_KEY)).toBe(original);
    expect(loadPremigrationEntries()[0].raw).toBe(original);
  });

  it("T-M10: the same-revision upgrade is not a conflict; a real same-revision conflict still is", () => {
    const storage = stubStorage({ [ACADEMIC_STORAGE_KEY]: v1Text() });
    const tabA = loadAcademicSnapshotResult().snapshot;
    const tabB = loadAcademicSnapshotResult().snapshot;
    expect(upgradeStoredWorkspace()).toBe("migrated");
    expect(JSON.parse(storage.values.get(ACADEMIC_STORAGE_KEY)!).revision).toBe(tabA.revision);
    expect(loadAcademicConflicts()).toEqual([]);
    // Both tabs edit the same revision: the first save wins, the second is preserved as a conflict, not written.
    const a = createAssignment(tabA, { ...input, title: "From tab A" });
    const b = createAssignment(tabB, { ...input, title: "From tab B" });
    expect(saveAcademicSnapshotResult(a)).toMatchObject({ ok: true, kind: "written", version: 2 });
    expect(saveAcademicSnapshotResult(b)).toMatchObject({ ok: true, kind: "conflict-preserved" });
    expect(JSON.parse(storage.values.get(ACADEMIC_STORAGE_KEY)!).assignments.some((item: { title: string }) => item.title === "From tab A")).toBe(true);
    expect(loadAcademicConflicts()).toHaveLength(1);
    expect(loadAcademicConflicts()[0].localSnapshot.assignments.some(item => item.title === "From tab B")).toBe(true);
  });

  it("T-M11: v1 conflict entries stay readable and byte-identical across the upgrade; clearing keeps unreadable entries", () => {
    setUpgradeGateForTests(false);
    const storage = stubStorage({ [ACADEMIC_STORAGE_KEY]: v1Text() });
    const base = loadAcademicSnapshotResult().snapshot;
    const winner = createAssignment(base, { ...input, title: "Winner" });
    const loser = createAssignment(base, { ...input, title: "Loser" });
    expect(saveAcademicSnapshot(winner)).toBe(true);
    expect(saveAcademicSnapshotResult(loser)).toMatchObject({ kind: "conflict-preserved" });
    const conflictsBefore = storage.values.get(ACADEMIC_CONFLICTS_KEY)!;
    const stored = JSON.parse(conflictsBefore);
    expect(isAcademicSnapshotV1(stored[0].localSnapshot)).toBe(true);
    setUpgradeGateForTests(true);
    expect(upgradeStoredWorkspace()).toBe("migrated");
    expect(storage.values.get(ACADEMIC_CONFLICTS_KEY)).toBe(conflictsBefore);
    expect(loadAcademicConflicts()[0].localSnapshot.assignments.some(item => item.title === "Loser")).toBe(true);
    // An entry this build cannot read survives "clear all".
    storage.values.set(ACADEMIC_CONFLICTS_KEY, JSON.stringify([...stored, { id: "from-a-future-build", localSnapshot: { schemaVersion: 9 } }]));
    expect(clearAllAcademicConflicts()).toBe(true);
    expect(JSON.parse(storage.values.get(ACADEMIC_CONFLICTS_KEY)!)).toEqual([{ id: "from-a-future-build", localSnapshot: { schemaVersion: 9 } }]);
  });

  it("T-M13: restoring the pre-upgrade copy returns the exact original text and keeps the replaced data", () => {
    const original = v1Text();
    const storage = stubStorage({ [ACADEMIC_STORAGE_KEY]: original });
    const loaded = loadAcademicSnapshotResult().snapshot;
    const changed = updateAssignmentStatus(loaded, loaded.assignments.find(item => !item.providerState)!.id, "completed");
    expect(saveAcademicSnapshot(changed)).toBe(true);
    const upgradedText = storage.values.get(ACADEMIC_STORAGE_KEY)!;
    const entry = loadPremigrationEntries()[0];
    const restored = restorePremigrationEntry(entry.id);
    expect(restored).toEqual(loaded);
    expect(storage.values.get(ACADEMIC_STORAGE_KEY)).toBe(original);
    expect(loadAcademicRecoveryEntries().some(item => item.raw === upgradedText)).toBe(true);
    // BR-2: the copy is never removed automatically; only the explicit action removes it.
    expect(loadPremigrationEntries()).toHaveLength(1);
    expect(removePremigrationEntry(entry.id)).toBe(true);
    expect(loadPremigrationEntries()).toHaveLength(0);
  });

  it("BR-2: the pre-upgrade copy survives a forced restore (import) and a reset", () => {
    const original = v1Text();
    const storage = stubStorage({ [ACADEMIC_STORAGE_KEY]: original });
    const loaded = loadAcademicSnapshotResult().snapshot;
    expect(saveAcademicSnapshot(createAssignment(loaded, input))).toBe(true);
    expect(saveAcademicSnapshot(initialSnapshot(), true)).toBe(true);
    expect(loadPremigrationEntries().map(entry => entry.raw)).toEqual([original]);
    expect(storage.values.has(ACADEMIC_PREMIGRATION_KEY)).toBe(true);
  });

  it("T-M15 (text part) / BR-6: the upgrade writes only the workspace and the pre-upgrade copy; attachment metadata is unchanged", () => {
    const base = initialSnapshot();
    const withFile = { ...base, artifacts: [{ id: "artifact-1", assignmentId: base.assignments[0].id, fileName: "essay.pdf", mimeType: "application/pdf", sizeBytes: 120, addedAt: "2026-11-30T10:00:00.000Z", source: "northstar" as const }] };
    const original = JSON.stringify(downgradeSnapshot(withFile).snapshot);
    const storage = stubStorage({ [ACADEMIC_STORAGE_KEY]: original, [ACADEMIC_RECOVERY_KEY]: "[]" });
    expect(upgradeStoredWorkspace()).toBe("migrated");
    expect(new Set(storage.writes)).toEqual(new Set([ACADEMIC_PREMIGRATION_KEY, ACADEMIC_STORAGE_KEY]));
    expect(JSON.parse(storage.values.get(ACADEMIC_STORAGE_KEY)!).artifacts).toEqual(withFile.artifacts);
  });
});

describe("T-M12: backups across versions (BR-4, BR-5)", () => {
  it("imports a v1 backup (as 5.0.1 wrote it) and a v2 backup; both yield the same v2 workspace", () => {
    const snapshot = initialSnapshot();
    const v1 = createAcademicBackup(snapshot, 1);
    const v2 = createAcademicBackup(snapshot, 2);
    expect(JSON.parse(v1)).toMatchObject({ format: "northstar-academic-backup", version: 1, snapshot: { schemaVersion: 1 } });
    expect(JSON.parse(v2)).toMatchObject({ format: "northstar-academic-backup", version: 2, snapshot: { schemaVersion: 2 } });
    const fromV1 = parseAcademicBackupDetailed(v1)!;
    const fromV2 = parseAcademicBackupDetailed(v2)!;
    expect(fromV1.version).toBe(1);
    expect(fromV2.version).toBe(2);
    expect(fromV1.snapshot).toEqual(fromV2.snapshot);
  });

  it("refuses a silent lossy v1 backup; the explicit older-version export states every loss", () => {
    const snapshot = initialSnapshot();
    const id = snapshot.assignments.find(item => !item.providerState)!.id;
    const completed = updateAssignmentStatus(snapshot, id, "completed");
    expect(() => createAcademicBackup(completed, 1)).toThrow();
    const lossy = createLossyV1Backup(completed);
    expect(lossy.losses).toEqual([{ kind: "personal-completed", recordId: id, personalData: true }]);
    const parsed = JSON.parse(lossy.text);
    expect(parsed.version).toBe(1);
    expect(parsed.downgradeNotice).toContain("personal-completed");
    // The older build would see it as In progress (spec section 4 reverse rule).
    expect(parsed.snapshot.assignments.find((item: { id: string }) => item.id === id).status).toBe("in_progress");
    expect(isAcademicSnapshotV1(parsed.snapshot)).toBe(true);
  });

  it("flags a backup that claims Submitted/Graded for a NORTHSTAR-created assignment, keeping it as demo provenance", () => {
    const snapshot = createAssignment(initialSnapshot(), input);
    const v1 = JSON.parse(createAcademicBackup(snapshot, 1));
    const local = v1.snapshot.assignments.find((item: { source: string }) => item.source === "northstar");
    local.status = "graded";
    const parsed = parseAcademicBackupDetailed(JSON.stringify(v1))!;
    expect(parsed.unverifiedProviderStates).toEqual([local.id]);
    expect(parsed.snapshot.assignments.find(item => item.id === local.id)!.providerState).toMatchObject({ status: "graded", source: "demo" });
  });
});

describe("NS-DATA-004 schema gaps closed in v2, reversibly", () => {
  it("adds term.source and draft.updatedAt, and v1 -> v2 -> v1 reproduces the stored v1 text byte for byte", () => {
    const withDraft = saveWritingDraft(initialSnapshot(), { title: "Essay", body: "Text" });
    expect(withDraft.term.source).toBe("demo");
    expect(withDraft.writingDrafts![0].updatedAt).toBe(withDraft.writingDrafts![0].savedAt);
    const v1 = downgradeSnapshot(withDraft);
    expect(v1.losses).toEqual([]);
    const text = JSON.stringify(v1.snapshot);
    expect(JSON.stringify(downgradeSnapshot(upgradeSnapshot(JSON.parse(text))).snapshot)).toBe(text);
    expect(upgradeSnapshot(JSON.parse(text))).toEqual(withDraft);
  });

  it("T-M4: an older (v1-only) validator rejects v2 text, so a rollback build shows the unsupported-version recovery path", () => {
    expect(isAcademicSnapshotV1(JSON.parse(JSON.stringify(initialSnapshot())))).toBe(false);
    expect(isAcademicSnapshot(JSON.parse(v1Text()))).toBe(false);
  });
});
