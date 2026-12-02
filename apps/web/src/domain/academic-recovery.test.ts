import { afterEach, describe, expect, it, vi } from "vitest";
import {
  ACADEMIC_CONFLICTS_KEY,
  ACADEMIC_RECOVERY_KEY,
  ACADEMIC_STORAGE_KEY,
  ACADEMIC_STORAGE_PROBE_KEY,
  archiveUnreadableStoredData,
  clearAcademicConflict,
  clearAllAcademicConflicts,
  createAssignment,
  getUnreadableStoredData,
  initialSnapshot,
  isAcademicStorageWritable,
  loadAcademicConflicts,
  loadAcademicRecoveryEntries,
  loadAcademicSnapshot,
  loadAcademicSnapshotResult,
  removeAcademicRecoveryEntry,
  resetAcademicSnapshot,
  saveAcademicSnapshot,
  startFreshAfterArchiving,
  type AssignmentInput,
} from "./academic-repository";

interface TestStorage extends Storage {
  values: Map<string, string>;
  failWrites: boolean;
  blocked: boolean;
  /** Maximum total characters across keys and values; undefined means unlimited. */
  quota?: number;
}

function stubStorage(initial: Record<string, string> = {}): TestStorage {
  const values = new Map<string, string>(Object.entries(initial));
  const used = (extraKey?: string, extraValue?: string) => {
    let total = 0;
    for (const [key, value] of values) if (key !== extraKey) total += key.length + value.length;
    return total + (extraKey ? extraKey.length + (extraValue?.length ?? 0) : 0);
  };
  const storage = {
    values,
    failWrites: false,
    blocked: false,
    quota: undefined as number | undefined,
    getItem(key: string) { if (storage.blocked) throw new Error("SecurityError"); return values.get(key) ?? null; },
    setItem(key: string, value: string) {
      if (storage.blocked || storage.failWrites) throw new Error("QuotaExceededError");
      if (storage.quota !== undefined && used(key, String(value)) > storage.quota) throw new Error("QuotaExceededError");
      values.set(key, String(value));
    },
    removeItem(key: string) { if (storage.blocked || storage.failWrites) throw new Error("SecurityError"); values.delete(key); },
    clear() { values.clear(); },
    key(index: number) { return Array.from(values.keys())[index] ?? null; },
    get length() { return values.size; },
  } as unknown as TestStorage;
  vi.stubGlobal("window", { localStorage: storage });
  return storage;
}

afterEach(() => vi.unstubAllGlobals());

const newAssignment: AssignmentInput = {
  courseId: "eng-204", title: "Recovery test assignment", description: "", dueAt: "2026-12-10T17:00:00.000Z",
  pointsPossible: 10, priority: "normal", estimatedMinutes: 30, personalNotes: "",
};

describe("unreadable stored data (WC-09)", () => {
  it("reports malformed JSON as unreadable, shows temporary demo data and leaves the stored bytes untouched", () => {
    const original = '{"schemaVersion":1,"revision":4,"courses":[';
    const storage = stubStorage({ [ACADEMIC_STORAGE_KEY]: original });
    const result = loadAcademicSnapshotResult();
    expect(result.status).toBe("unreadable");
    expect(result.reason).toBe("malformed-json");
    expect(result.storedLength).toBe(original.length);
    expect(result.snapshot.courses.length).toBeGreaterThan(0);
    expect(storage.values.get(ACADEMIC_STORAGE_KEY)).toBe(original);
  });

  it("distinguishes a structurally invalid snapshot from a future schema version", () => {
    const base = initialSnapshot();
    stubStorage({ [ACADEMIC_STORAGE_KEY]: JSON.stringify({ ...base, courses: "not-a-list" }) });
    expect(loadAcademicSnapshotResult()).toMatchObject({ status: "unreadable", reason: "invalid-structure" });
    vi.unstubAllGlobals();
    // Since 5.0.2 this build reads schema versions 1 and 2; the next unknown version is 3.
    stubStorage({ [ACADEMIC_STORAGE_KEY]: JSON.stringify({ ...base, schemaVersion: 3 }) });
    expect(loadAcademicSnapshotResult()).toMatchObject({ status: "unreadable", reason: "unsupported-version" });
  });

  it("treats a truncated write as unreadable rather than as a saved workspace", () => {
    const full = JSON.stringify(initialSnapshot());
    const truncated = full.slice(0, Math.floor(full.length / 2));
    stubStorage({ [ACADEMIC_STORAGE_KEY]: truncated });
    expect(loadAcademicSnapshotResult()).toMatchObject({ status: "unreadable", reason: "malformed-json" });
  });

  it("reports loaded, seeded and storage-unavailable states distinctly", () => {
    const empty = stubStorage();
    expect(loadAcademicSnapshotResult().status).toBe("seeded");
    expect(empty.values.has(ACADEMIC_STORAGE_KEY)).toBe(true);
    expect(loadAcademicSnapshotResult().status).toBe("loaded");

    vi.unstubAllGlobals();
    const noWrite = stubStorage();
    noWrite.failWrites = true;
    expect(loadAcademicSnapshotResult().status).toBe("storage-unavailable");

    vi.unstubAllGlobals();
    const blocked = stubStorage();
    blocked.blocked = true;
    expect(loadAcademicSnapshotResult().status).toBe("storage-unavailable");
  });

  it("never overwrites unreadable data through a normal save", () => {
    const original = "{not json";
    const storage = stubStorage({ [ACADEMIC_STORAGE_KEY]: original });
    const temporary = loadAcademicSnapshot();
    expect(saveAcademicSnapshot(createAssignment(temporary, newAssignment))).toBe(false);
    expect(storage.values.get(ACADEMIC_STORAGE_KEY)).toBe(original);
  });

  it("archives the original byte-for-byte before a forced restore replaces it, and keeps it afterwards", () => {
    const original = JSON.stringify({ ...initialSnapshot(), schemaVersion: 3, note: "from a newer build" });
    const storage = stubStorage({ [ACADEMIC_STORAGE_KEY]: original });
    const restored = initialSnapshot();
    expect(saveAcademicSnapshot(restored, true)).toBe(true);
    // The replacement is written in the version a normal build writes: 2 since the owner's O-2 authorization (D-502-01).
    expect(JSON.parse(storage.values.get(ACADEMIC_STORAGE_KEY)!).schemaVersion).toBe(2);
    const entries = loadAcademicRecoveryEntries();
    expect(entries).toHaveLength(1);
    expect(entries[0].raw).toBe(original);
    expect(entries[0].reason).toBe("unsupported-version");
  });

  it("refuses a forced replace when the original cannot be archived, leaving it intact", () => {
    const original = "{broken";
    const storage = stubStorage({ [ACADEMIC_STORAGE_KEY]: original });
    storage.quota = ACADEMIC_STORAGE_KEY.length + original.length + 10;
    expect(saveAcademicSnapshot(initialSnapshot(), true)).toBe(false);
    expect(storage.values.get(ACADEMIC_STORAGE_KEY)).toBe(original);
    expect(storage.values.has(ACADEMIC_RECOVERY_KEY)).toBe(false);
  });

  it("start-fresh archives first; without an archive it requires the caller to confirm an export", () => {
    const original = "{broken";
    stubStorage({ [ACADEMIC_STORAGE_KEY]: original });
    const fresh = startFreshAfterArchiving();
    expect(fresh).not.toBeNull();
    expect(loadAcademicRecoveryEntries()[0].raw).toBe(original);
    expect(loadAcademicSnapshotResult().status).toBe("loaded");

    vi.unstubAllGlobals();
    const tight = stubStorage({ [ACADEMIC_STORAGE_KEY]: original });
    tight.quota = ACADEMIC_STORAGE_KEY.length + original.length + 5;
    expect(startFreshAfterArchiving()).toBeNull();
    expect(tight.values.get(ACADEMIC_STORAGE_KEY)).toBe(original);
    expect(startFreshAfterArchiving({ allowWithoutArchive: true })).toBeNull(); // still no room for the fresh snapshot
    expect(tight.values.get(ACADEMIC_STORAGE_KEY)).toBe(original);
    tight.quota = undefined;
    expect(startFreshAfterArchiving({ allowWithoutArchive: true })).not.toBeNull();
  });

  it("archives idempotently and removes an archived copy only on explicit request", () => {
    stubStorage({ [ACADEMIC_STORAGE_KEY]: "{broken" });
    const first = archiveUnreadableStoredData()!;
    const second = archiveUnreadableStoredData()!;
    expect(second.id).toBe(first.id);
    expect(loadAcademicRecoveryEntries()).toHaveLength(1);
    expect(removeAcademicRecoveryEntry("recovery-missing")).toBe(false);
    expect(loadAcademicRecoveryEntries()).toHaveLength(1);
    expect(removeAcademicRecoveryEntry(first.id)).toBe(true);
    expect(loadAcademicRecoveryEntries()).toHaveLength(0);
  });

  it("does not archive over a corrupted recovery store", () => {
    const corruptRecovery = "[{oops";
    const storage = stubStorage({ [ACADEMIC_STORAGE_KEY]: "{broken", [ACADEMIC_RECOVERY_KEY]: corruptRecovery });
    expect(archiveUnreadableStoredData()).toBeNull();
    expect(saveAcademicSnapshot(initialSnapshot(), true)).toBe(false);
    expect(storage.values.get(ACADEMIC_RECOVERY_KEY)).toBe(corruptRecovery);
    expect(storage.values.get(ACADEMIC_STORAGE_KEY)).toBe("{broken");
  });

  it("returns no unreadable data for loadable, absent or blocked storage", () => {
    const storage = stubStorage();
    expect(getUnreadableStoredData()).toBeNull();
    loadAcademicSnapshot();
    expect(getUnreadableStoredData()).toBeNull();
    storage.blocked = true;
    expect(getUnreadableStoredData()).toBeNull();
  });

  it("reports a failed reset and keeps the existing workspace", () => {
    const storage = stubStorage();
    const saved = createAssignment(loadAcademicSnapshot(), newAssignment);
    expect(saveAcademicSnapshot(saved)).toBe(true);
    const before = storage.values.get(ACADEMIC_STORAGE_KEY);
    storage.failWrites = true;
    expect(resetAcademicSnapshot()).toBeNull();
    storage.failWrites = false;
    expect(storage.values.get(ACADEMIC_STORAGE_KEY)).toBe(before);
    expect(resetAcademicSnapshot()).not.toBeNull();
  });
});

describe("persistence failure and recovery qualification (NSX-022)", () => {
  it("keeps the last good snapshot when a write is interrupted", () => {
    const storage = stubStorage();
    const base = loadAcademicSnapshot();
    const good = createAssignment(base, newAssignment);
    expect(saveAcademicSnapshot(good)).toBe(true);
    const savedText = storage.values.get(ACADEMIC_STORAGE_KEY);
    storage.failWrites = true;
    expect(saveAcademicSnapshot(createAssignment(good, { ...newAssignment, title: "Interrupted" }))).toBe(false);
    storage.failWrites = false;
    expect(storage.values.get(ACADEMIC_STORAGE_KEY)).toBe(savedText);
    expect(loadAcademicSnapshot().assignments.some(item => item.title === "Interrupted")).toBe(false);
    expect(loadAcademicSnapshot().assignments.some(item => item.title === newAssignment.title)).toBe(true);
  });

  it("fails cleanly at the storage quota and still loads the previous snapshot", () => {
    const storage = stubStorage();
    const base = loadAcademicSnapshot();
    const baseText = storage.values.get(ACADEMIC_STORAGE_KEY)!;
    storage.quota = ACADEMIC_STORAGE_KEY.length + baseText.length + 20;
    const bigger = createAssignment(base, { ...newAssignment, description: "x".repeat(500) });
    expect(saveAcademicSnapshot(bigger)).toBe(false);
    expect(storage.values.get(ACADEMIC_STORAGE_KEY)).toBe(baseText);
    expect(loadAcademicSnapshotResult().status).toBe("loaded");
  });

  it("restores the saved workspace after a browser restart", () => {
    const first = stubStorage();
    const edited = createAssignment(loadAcademicSnapshot(), newAssignment);
    expect(saveAcademicSnapshot(edited)).toBe(true);
    const persisted = Object.fromEntries(first.values);
    vi.unstubAllGlobals();
    stubStorage(persisted);
    const result = loadAcademicSnapshotResult();
    expect(result.status).toBe("loaded");
    expect(result.snapshot.assignments.some(item => item.title === newAssignment.title)).toBe(true);
    expect(result.snapshot.revision).toBe(edited.revision);
  });

  it("preserves both sides when two tabs edit the same revision, and keeps the first tab's data saved", () => {
    const storage = stubStorage();
    const tabA = createAssignment(loadAcademicSnapshot(), { ...newAssignment, title: "Tab A edit" });
    const tabB = createAssignment(loadAcademicSnapshot(), { ...newAssignment, title: "Tab B edit" });
    expect(saveAcademicSnapshot(tabA)).toBe(true);
    expect(saveAcademicSnapshot(tabB)).toBe(true);
    expect(storage.values.get(ACADEMIC_STORAGE_KEY)).toContain("Tab A edit");
    expect(storage.values.get(ACADEMIC_STORAGE_KEY)).not.toContain("Tab B edit");
    const conflicts = loadAcademicConflicts();
    expect(conflicts).toHaveLength(1);
    expect(JSON.stringify(conflicts[0].localSnapshot)).toContain("Tab B edit");
    expect(JSON.stringify(conflicts[0].persistedSnapshot)).toContain("Tab A edit");
  });

  it("refuses to overwrite a conflict store it cannot read and keeps the saved workspace", () => {
    const corrupt = "not-an-array";
    const storage = stubStorage({ [ACADEMIC_CONFLICTS_KEY]: corrupt });
    const base = loadAcademicSnapshot();
    const tabA = createAssignment(base, { ...newAssignment, title: "Tab A edit" });
    const tabB = createAssignment(base, { ...newAssignment, title: "Tab B edit" });
    expect(saveAcademicSnapshot(tabA)).toBe(true);
    expect(saveAcademicSnapshot(tabB)).toBe(false);
    expect(storage.values.get(ACADEMIC_CONFLICTS_KEY)).toBe(corrupt);
    expect(clearAllAcademicConflicts()).toBe(true);
    expect(storage.values.get(ACADEMIC_CONFLICTS_KEY)).toBe(corrupt);
  });

  it("keeps conflict entries this build cannot validate when valid ones are cleared", () => {
    const storage = stubStorage();
    const base = loadAcademicSnapshot();
    const tabA = createAssignment(base, { ...newAssignment, title: "Tab A edit" });
    const tabB = createAssignment(base, { ...newAssignment, title: "Tab B edit" });
    saveAcademicSnapshot(tabA);
    saveAcademicSnapshot(tabB);
    const foreign = { id: "conflict-from-newer-build", detectedAt: "2026-11-26T00:00:00.000Z", localSnapshot: { schemaVersion: 2 }, persistedSnapshot: { schemaVersion: 2 } };
    const stored = JSON.parse(storage.values.get(ACADEMIC_CONFLICTS_KEY)!);
    storage.values.set(ACADEMIC_CONFLICTS_KEY, JSON.stringify([foreign, ...stored]));
    const validId = loadAcademicConflicts()[0].id;
    expect(clearAcademicConflict(validId)).toBe(true);
    expect(JSON.parse(storage.values.get(ACADEMIC_CONFLICTS_KEY)!)).toEqual([foreign]);
    expect(loadAcademicConflicts()).toHaveLength(0);
    expect(clearAllAcademicConflicts()).toBe(true);
    expect(JSON.parse(storage.values.get(ACADEMIC_CONFLICTS_KEY)!)).toEqual([foreign]);
  });

  it("reports whether storage accepts writes without touching the workspace", () => {
    const store = stubStorage();
    store.setItem(ACADEMIC_STORAGE_KEY, "{\"keep\":true}");
    expect(isAcademicStorageWritable()).toBe(true);
    expect(store.getItem(ACADEMIC_STORAGE_PROBE_KEY)).toBeNull();
    store.failWrites = true;
    expect(isAcademicStorageWritable()).toBe(false);
    expect(store.getItem(ACADEMIC_STORAGE_KEY)).toBe("{\"keep\":true}");
  });
});
