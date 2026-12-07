// Run inside a worktree of the 5.0.4.1 build (13ce01b), with the store written by 5.0.4.2
// (old-build-compat-generate-5.0.4.2.ts). Not part of the tree. Records what 5.0.4.1 does with 5.0.4.2 dashboard data.
import { it, expect } from "vitest";
import { readFileSync, writeFileSync, appendFileSync } from "node:fs";
import { activeLayoutOf } from "./dashboard-model";
import { DASHBOARD_BACKUP_KEY, DASHBOARD_KEY, loadDashboardStore, saveDashboardStore } from "./dashboard-storage";
const DIR = process.env.COMPAT_DIR!;
const log = (line: string) => appendFileSync(DIR + "/compat-result.txt", line + "\n");
it("5.0.4.1 loads, edits and saves 5.0.4.2 dashboard data", () => {
  const text = readFileSync(DIR + "/dashboard-5.0.4.2.json", "utf8");
  const written = JSON.parse(text);
  const map = new Map<string, string>([[DASHBOARD_KEY, text]]);
  (globalThis as any).window = { localStorage: { getItem: (k: string) => map.get(k) ?? null, setItem: (k: string, v: string) => { map.set(k, v); }, removeItem: (k: string) => { map.delete(k); }, key: (i: number) => [...map.keys()][i] ?? null, get length() { return map.size; } } };
  log("5.0.4.2 wrote: layouts=" + written.layouts.length + " withPreset=" + written.layouts.filter((l: any) => l.preset).length + " withDraft=" + written.layouts.filter((l: any) => l.draft).length);
  const loaded = loadDashboardStore("2026-12-05T11:00:00.000Z");
  log("5.0.4.1 load: status=" + loaded.status + " layouts=" + loaded.store.layouts.length + " problems=" + JSON.stringify(loaded.problems));
  expect(loaded.status).toBe("loaded");
  const active = activeLayoutOf(loaded.store);
  log("5.0.4.1 active Normal layout shows: " + active.widgets.map(w => w.type).join(",") + " (the SAVED arrangement; the unsaved changes are not shown)");
  const kept = loaded.store.layouts.map(l => l.name);
  const missing = written.layouts.map((l: any) => l.name).filter((name: string) => !kept.includes(name));
  log("5.0.4.1 layouts not loaded: " + (missing.length ? missing.join(", ") : "none"));
  const result = saveDashboardStore(loaded.store, loaded.store.revision, "2026-12-05T11:00:00.000Z");
  expect(result.ok).toBe(true);
  const after = JSON.parse(map.get(DASHBOARD_KEY)!);
  log("5.0.4.1 save: layouts=" + after.layouts.length + " withPreset=" + after.layouts.filter((l: any) => l.preset).length + " withDraft=" + after.layouts.filter((l: any) => l.draft).length);
  log("5.0.4.1 save: backup copy holds the 5.0.4.2 text unchanged: " + (map.get(DASHBOARD_BACKUP_KEY) === text));
  writeFileSync(DIR + "/dashboard-saved-by-5.0.4.1.json", map.get(DASHBOARD_KEY)!);
});
