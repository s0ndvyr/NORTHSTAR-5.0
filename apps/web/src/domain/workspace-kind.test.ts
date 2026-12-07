import { afterEach, describe, expect, it, vi } from "vitest";
import { ACADEMIC_STORAGE_KEY, createAssignment, initialSnapshot, loadAcademicSnapshotResult, saveAcademicSnapshot } from "./academic-repository";
import { readProtectedText } from "./artifact-audit";
import { ARCHIVED_WORKSPACES_KEY, emptyPersonalWorkspace, loadArchivedWorkspaces, restoreArchivedWorkspace, startPersonalWorkspace, workspaceKind } from "./workspace-kind";

/** In-memory localStorage double with write-failure injection. */
function stubStorage(initial: Record<string, string> = {}) {
  const values = new Map(Object.entries(initial));
  const failKeys = new Set<string>();
  vi.stubGlobal("window", { localStorage: {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => { if (failKeys.has(key)) throw new DOMException("quota", "QuotaExceededError"); values.set(key, String(value)); },
    removeItem: (key: string) => { values.delete(key); },
  } });
  return { values, failKeys };
}

afterEach(() => vi.unstubAllGlobals());
const NOW = new Date("2026-12-06T10:00:00Z");

describe("demo and personal workspaces (Addendum §10; AC-11)", () => {
  it("the kind is derived from the term: the seeded workspace is the demo, an empty personal workspace is personal", () => {
    expect(workspaceKind(initialSnapshot())).toBe("demo");
    const personal = emptyPersonalWorkspace(NOW, 3);
    expect(workspaceKind(personal)).toBe("personal");
    expect(personal).toMatchObject({ revision: 3, courses: [], assignments: [], resources: [], studyCards: [], events: [], gradeItems: [], artifacts: [], writingDrafts: [] });
  });

  it("starting a personal workspace archives the demo byte for byte, then saves an EMPTY workspace with no demo record", () => {
    const storage = stubStorage();
    const demo = initialSnapshot();
    expect(saveAcademicSnapshot(demo, true)).toBe(true);
    const demoText = storage.values.get(ACADEMIC_STORAGE_KEY)!;
    const outcome = startPersonalWorkspace(demo, NOW);
    expect(outcome.ok).toBe(true);
    const archive = loadArchivedWorkspaces();
    expect(archive).toHaveLength(1);
    expect(archive[0]).toMatchObject({ kind: "demo", archivedAt: NOW.toISOString(), raw: demoText });
    const loaded = loadAcademicSnapshotResult();
    expect(loaded.status).toBe("loaded");
    expect(workspaceKind(loaded.snapshot)).toBe("personal");
    const stored = storage.values.get(ACADEMIC_STORAGE_KEY)!;
    for (const course of demo.courses) expect(stored).not.toContain(course.id);
    expect(loaded.snapshot.courses).toEqual([]);
    expect(loaded.snapshot.assignments).toEqual([]);
    expect(loaded.snapshot.revision).toBe(demo.revision + 1);
  });

  it("nothing is replaced when the archive cannot be written or read", () => {
    const storage = stubStorage();
    const demo = initialSnapshot();
    saveAcademicSnapshot(demo, true);
    const before = storage.values.get(ACADEMIC_STORAGE_KEY);
    storage.failKeys.add(ARCHIVED_WORKSPACES_KEY);
    expect(startPersonalWorkspace(demo, NOW)).toEqual({ ok: false, reason: "archive-failed" });
    expect(storage.values.get(ACADEMIC_STORAGE_KEY)).toBe(before);
    storage.failKeys.clear();
    storage.values.set(ARCHIVED_WORKSPACES_KEY, "{damaged");
    expect(startPersonalWorkspace(demo, NOW)).toEqual({ ok: false, reason: "archive-failed" });
    expect(storage.values.get(ARCHIVED_WORKSPACES_KEY)).toBe("{damaged");
    expect(storage.values.get(ACADEMIC_STORAGE_KEY)).toBe(before);
  });

  it("restoring the demo archives the personal workspace first; neither is ever deleted", () => {
    stubStorage();
    const demo = initialSnapshot();
    saveAcademicSnapshot(demo, true);
    const personal = startPersonalWorkspace(demo, NOW);
    if (!personal.ok) throw new Error("setup");
    const course = { id: "my-course", code: "BIO 101", name: "Biology", instructor: "Dr. Lee", termId: "personal-term", color: "#3b82f6", progress: 0, source: "northstar" as const };
    const mine = { ...personal.snapshot, revision: personal.snapshot.revision + 1, courses: [course] };
    const withWork = createAssignment(mine, { courseId: "my-course", title: "Lab 1", description: "", dueAt: "2026-12-10T17:00:00.000Z", pointsPossible: 10, priority: "normal", estimatedMinutes: 30, personalNotes: "" });
    expect(saveAcademicSnapshot(withWork)).toBe(true);
    const demoEntry = loadArchivedWorkspaces()[0];
    const back = restoreArchivedWorkspace(demoEntry.id, withWork, NOW);
    expect(back.ok).toBe(true);
    if (back.ok) {
      expect(workspaceKind(back.snapshot)).toBe("demo");
      expect(back.snapshot.courses.map(item => item.id)).toEqual(demo.courses.map(item => item.id));
      expect(back.snapshot.revision).toBeGreaterThan(withWork.revision);
    }
    const archive = loadArchivedWorkspaces();
    expect(archive.map(entry => entry.kind)).toEqual(["demo", "personal"]);
    expect(archive[1].raw).toContain("Lab 1");
    // Back to the personal workspace: the restored demo (saved with a newer revision) is archived again; nothing is removed.
    const again = restoreArchivedWorkspace(archive[1].id, back.ok ? back.snapshot : demo, NOW);
    expect(again.ok).toBe(true);
    if (again.ok) expect(again.snapshot.assignments.map(item => item.title)).toContain("Lab 1");
    expect(loadArchivedWorkspaces().map(entry => entry.kind)).toEqual(["demo", "personal", "demo"]);
  });

  it("text that is already archived is not archived a second time", () => {
    const storage = stubStorage();
    const demo = initialSnapshot();
    saveAcademicSnapshot(demo, true);
    storage.values.set(ARCHIVED_WORKSPACES_KEY, JSON.stringify([{ id: "earlier", archivedAt: "2026-12-01T00:00:00.000Z", kind: "demo", raw: storage.values.get(ACADEMIC_STORAGE_KEY) }]));
    expect(startPersonalWorkspace(demo, NOW).ok).toBe(true);
    expect(loadArchivedWorkspaces().map(entry => entry.id)).toEqual(["earlier"]);
  });

  it("an unknown or unreadable archive entry restores nothing", () => {
    const storage = stubStorage();
    const demo = initialSnapshot();
    saveAcademicSnapshot(demo, true);
    const before = storage.values.get(ACADEMIC_STORAGE_KEY);
    expect(restoreArchivedWorkspace("missing", demo, NOW)).toEqual({ ok: false, reason: "not-found" });
    storage.values.set(ARCHIVED_WORKSPACES_KEY, JSON.stringify([{ id: "bad", archivedAt: NOW.toISOString(), kind: "demo", raw: "{not json" }]));
    expect(restoreArchivedWorkspace("bad", demo, NOW)).toEqual({ ok: false, reason: "unreadable" });
    expect(storage.values.get(ACADEMIC_STORAGE_KEY)).toBe(before);
  });

  it("files named by an archived workspace stay protected from attachment cleanup", () => {
    const storage = stubStorage();
    storage.values.set(ARCHIVED_WORKSPACES_KEY, JSON.stringify([{ id: "w", archivedAt: NOW.toISOString(), kind: "demo", raw: "{\"artifacts\":[{\"id\":\"artifact-kept-123\"}]}" }]));
    expect(readProtectedText()).toContain("artifact-kept-123");
  });
});
