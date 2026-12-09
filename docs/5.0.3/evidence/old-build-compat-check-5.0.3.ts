// Run inside a worktree of commit 122d76f (apps/web/src/domain/), with compat-v1.json / compat-v2.json produced by the 5.0.3
// code (see old-build-compat-result-5.0.3.txt). Not part of the 5.0.3 source tree.
import { it, expect } from "vitest";
import { readFileSync, appendFileSync } from "node:fs";
import { loadAcademicSnapshotResult, isAcademicSnapshot, saveAcademicSnapshotResult, updateAssignmentStatus, ACADEMIC_STORAGE_KEY } from "./academic-repository";
import { projectWorkspace } from "./academic-projection";
import { emptyProviderState } from "./provider-store";
import { selectAcademicNotifications, searchWorkspaceResults } from "./workspace-intelligence";
const DIR = process.env.COMPAT_DIR!;
const log = (line: string) => appendFileSync(DIR + "/compat-result.txt", line + "\n");
for (const version of ["v2", "v1"]) it("5.0.2 build loads 5.0.3 " + version + " data", () => {
  const raw = readFileSync(DIR + "/compat-" + version + ".json", "utf8");
  const store = new Map<string, string>([[ACADEMIC_STORAGE_KEY, raw]]);
  (globalThis as any).window = { localStorage: { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => { store.set(k, v); }, removeItem: (k: string) => { store.delete(k); }, key: (i: number) => [...store.keys()][i] ?? null, get length() { return store.size; } } };
  (globalThis as any).localStorage = (globalThis as any).window.localStorage;
  const loaded = loadAcademicSnapshotResult();
  log(version + " load status=" + loaded.status + " storedVersion=" + (loaded as any).storedVersion);
  expect(loaded.status).toBe("loaded");
  expect(isAcademicSnapshot(loaded.snapshot)).toBe(true);
  const view = projectWorkspace(loaded.snapshot, emptyProviderState()).view;
  expect(view.events!.some(e => e.title === "Weekly seminar")).toBe(true);
  selectAcademicNotifications(view); searchWorkspaceResults(view, "seminar");
  const result = saveAcademicSnapshotResult(updateAssignmentStatus(loaded.snapshot, "a-eng-01", "in_progress"));
  log(version + " save " + JSON.stringify(result).slice(0, 160));
  const body = JSON.parse(store.get(ACADEMIC_STORAGE_KEY)!);
  log(version + " after-save visibility=" + body.courses.find((c: any) => c.id === "bio-112").visibility + " recurrence=" + Boolean(body.events.find((e: any) => e.title === "Weekly seminar")?.recurrence));
});
