// Run inside a worktree of commit 3279a7f (the closed 5.0.3 build), with data written by the 5.0.4 code
// (old-build-compat-generate-5.0.4.ts). Not part of the 5.0.4 tree. Records what 5.0.3 does; asserts no data is lost.
import { it, expect } from "vitest";
import { readFileSync, appendFileSync } from "node:fs";
import { loadAcademicSnapshotResult, isAcademicSnapshot, saveAcademicSnapshotResult, updateAssignmentStatus, updateAcademicEvent, initialSnapshot, ACADEMIC_STORAGE_KEY } from "./academic-repository";
import { projectWorkspace } from "./academic-projection";
import { emptyProviderState } from "./provider-store";
import { runProviderSync } from "./provider-sync";
import { createProviderPersonalExport, previewProviderPersonalRestore, verifyProviderIntegrity } from "./provider-lifecycle";
import { connectedEnvironment } from "../../server/test-support";
import { buildCalendarItems } from "./calendar-model";
import { selectAcademicNotifications, searchWorkspaceResults } from "./workspace-intelligence";
const DIR = process.env.COMPAT_DIR!;
const log = (line: string) => appendFileSync(DIR + "/compat-result.txt", line + "\n");
for (const version of ["v2", "v1"]) it("5.0.3 build loads 5.0.4 " + version + " academic data", () => {
  const store = new Map<string, string>([[ACADEMIC_STORAGE_KEY, readFileSync(DIR + "/compat-" + version + ".json", "utf8")]]);
  (globalThis as any).window = { localStorage: { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => { store.set(k, v); }, removeItem: (k: string) => { store.delete(k); }, key: (i: number) => [...store.keys()][i] ?? null, get length() { return store.size; } } };
  (globalThis as any).localStorage = (globalThis as any).window.localStorage;
  const loaded = loadAcademicSnapshotResult();
  log(version + " load status=" + loaded.status + " storedVersion=" + (loaded as any).storedVersion);
  expect(loaded.status).toBe("loaded");
  expect(isAcademicSnapshot(loaded.snapshot)).toBe(true);
  const view = projectWorkspace(loaded.snapshot, emptyProviderState()).view;
  expect(view.events!.some(e => e.title === "Writing seminar (moved)")).toBe(true);
  buildCalendarItems(view, { viewerTimeZone: "UTC", includeArchived: true });
  selectAcademicNotifications(view); searchWorkspaceResults(view, "seminar");
  const own = loaded.snapshot.events!.find(e => e.title === "Office visit")!;
  const edited = updateAcademicEvent(updateAssignmentStatus(loaded.snapshot, "a-eng-01", "in_progress"), own.id, { title: "Office visit (edited in 5.0.3)" });
  const result = saveAcademicSnapshotResult(edited);
  log(version + " save " + JSON.stringify(result).slice(0, 160));
  const events = JSON.parse(store.get(ACADEMIC_STORAGE_KEY)!).events;
  const demo = events.find((e: any) => e.id === "event-eng-seminar"); const mine = events.find((e: any) => e.id === own.id);
  log(version + " after-save demo: title=" + demo.title + " location=" + demo.location + " reminderMinutes=" + demo.reminderMinutes + "; own: title=" + mine.title + " location=" + mine.location + " reminderMinutes=" + mine.reminderMinutes);
  expect(demo).toMatchObject({ location: "Library room 3", reminderMinutes: 2880 });
  expect(mine).toMatchObject({ title: "Office visit (edited in 5.0.3)", location: "Room 12", reminderMinutes: 15 });
});
it("5.0.3 build with 5.0.4 Canvas event adjustments (calendar-event overlays)", async () => {
  const { recordId, clearedId, officialTitle, state, export: exported } = JSON.parse(readFileSync(DIR + "/compat-provider.json", "utf8"));
  const shown = projectWorkspace(initialSnapshot(), state).view.events!.find(e => e.id === recordId)!;
  log("provider projection: title shown=" + JSON.stringify(shown.title) + " (Canvas " + JSON.stringify(officialTitle) + "; the adjustment is not shown by 5.0.3)");
  expect(shown.title).toBe(officialTitle);
  const setup = await connectedEnvironment();
  await setup.env.update(() => state);
  const refreshed = (await runProviderSync(setup.env, "manual")).state;
  log("provider refresh by 5.0.3: adjustment kept=" + JSON.stringify(refreshed.overlays[recordId]?.fields) + " cleared one kept=" + JSON.stringify(refreshed.overlays[clearedId]?.fields));
  expect(refreshed.overlays[recordId].fields).toMatchObject({ eventTitle: "My lab slot", eventLocation: "Library 3F", reminderMinutes: 30 });
  const ownExport = JSON.parse(JSON.stringify(createProviderPersonalExport(refreshed, "2026-12-04T16:00:00.000Z")));
  log("personal export by 5.0.3 includes the adjustments: " + ownExport.overlays.filter((o: any) => o.entityType === "calendar-event").length);
  let integrity: string;
  try { const r = verifyProviderIntegrity(refreshed); integrity = "ok=" + r.ok + " problems=" + r.problems.length; } catch (e) { integrity = "THROWS " + (e as Error).constructor.name + ": " + (e as Error).message; }
  log("Verify data integrity (5.0.3): " + integrity);
  const preview = previewProviderPersonalRestore(refreshed, exported);
  log("restore preview of a 5.0.4 personal export (5.0.3): " + JSON.stringify(preview.ok ? { ok: true } : preview));
});
