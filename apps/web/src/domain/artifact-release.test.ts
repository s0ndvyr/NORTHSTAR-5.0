import { afterEach, describe, expect, it, vi } from "vitest";
import type { AcademicSnapshot, AssignmentArtifact } from "./academic";
import { ACADEMIC_CONFLICTS_KEY, ACADEMIC_RECOVERY_KEY, ACADEMIC_STORAGE_KEY, initialSnapshot } from "./academic-repository";
import { releaseArtifactBytes, selectReleasableArtifactIds } from "./artifact-audit";

const artifact = (id: string): AssignmentArtifact => ({ id, assignmentId: "a-eng-02", fileName: id + ".pdf", mimeType: "application/pdf", sizeBytes: 1, addedAt: "2026-11-01T00:00:00.000Z", source: "northstar" });
const withArtifacts = (...ids: string[]): AcademicSnapshot => ({ ...initialSnapshot(), artifacts: ids.map(artifact) });

function stubStorage(values: Record<string, string>, blocked = false) {
  const map = new Map(Object.entries(values));
  vi.stubGlobal("window", { localStorage: { getItem: (key: string) => { if (blocked) throw new Error("SecurityError"); return map.get(key) ?? null; }, setItem: (key: string, value: string) => { map.set(key, value); }, removeItem: (key: string) => { map.delete(key); } } });
}
afterEach(() => vi.unstubAllGlobals());

function recorder() { const removed: string[] = []; return { removed, remove: async (id: string) => { removed.push(id); } }; }

describe("releasing attachment bytes only when nothing persisted owns them (NSX-029)", () => {
  it("keeps every candidate when the persisted workspace cannot be trusted or protection text cannot be read", () => {
    expect(selectReleasableArtifactIds(["a", "b"], null, "")).toEqual({ release: [], keep: ["a", "b"] });
    expect(selectReleasableArtifactIds(["a"], withArtifacts(), null)).toEqual({ release: [], keep: ["a"] });
  });

  it("keeps files the persisted workspace still references and files named in conflict or recovery text", () => {
    expect(selectReleasableArtifactIds(["artifact-1", "artifact-2", "artifact-3"], withArtifacts("artifact-1"), "...artifact-2...")).toEqual({ release: ["artifact-3"], keep: ["artifact-1", "artifact-2"] });
  });

  it("keeps every candidate the persisted workspace still lists and frees only the rest", async () => {
    stubStorage({ [ACADEMIC_STORAGE_KEY]: JSON.stringify(withArtifacts("artifact-kept", "artifact-also-kept")) });
    const { removed, remove } = recorder();
    const outcome = await releaseArtifactBytes(["artifact-kept", "artifact-also-kept", "artifact-dropped"], remove);
    expect(removed).toEqual(["artifact-dropped"]);
    expect(outcome.kept.sort()).toEqual(["artifact-also-kept", "artifact-kept"]);
  });

  it("regression: a delete whose save failed or became a conflict keeps the bytes the saved workspace still lists", async () => {
    stubStorage({ [ACADEMIC_STORAGE_KEY]: JSON.stringify(withArtifacts("artifact-x")), [ACADEMIC_CONFLICTS_KEY]: "[]" });
    const { removed, remove } = recorder();
    expect((await releaseArtifactBytes(["artifact-x"], remove)).kept).toEqual(["artifact-x"]);
    expect(removed).toEqual([]);
  });

  it("deletes nothing while saved data is unreadable, absent or storage is blocked", async () => {
    const { removed, remove } = recorder();
    stubStorage({ [ACADEMIC_STORAGE_KEY]: "{damaged" });
    await releaseArtifactBytes(["artifact-a"], remove);
    stubStorage({});
    await releaseArtifactBytes(["artifact-a"], remove);
    stubStorage({ [ACADEMIC_STORAGE_KEY]: JSON.stringify(withArtifacts()) }, true);
    await releaseArtifactBytes(["artifact-a"], remove);
    expect(removed).toEqual([]);
  });

  it("frees unreferenced, unprotected bytes and reports deletions that fail", async () => {
    stubStorage({ [ACADEMIC_STORAGE_KEY]: JSON.stringify(withArtifacts()), [ACADEMIC_RECOVERY_KEY]: "[]" });
    const outcome = await releaseArtifactBytes(["artifact-ok", "artifact-fails"], async id => { if (id === "artifact-fails") throw new Error("blocked"); });
    expect(outcome).toEqual({ deleted: ["artifact-ok"], kept: [], failed: ["artifact-fails"] });
  });
});
