// Run inside the 5.0.4.2 tree (copied to src/domain temporarily; not part of the tree). Saves a dashboard store through
// the real 5.0.4.2 storage path: 24 layouts (the limit, unchanged from 5.0.4.1), starter ids (`preset`), and unsaved
// changes (`draft`) on the active Normal layout. Read back by old-build-compat-check-5.0.4.2.ts in a worktree of the
// 5.0.4.1 build (13ce01b). The second test reads back what 5.0.4.1 saved (forward direction).
import { it, expect } from "vitest";
import { readFileSync, writeFileSync, existsSync, appendFileSync } from "node:fs";
import { activeLayoutOf, createDefaultStore, createLayoutFrom, editDraft, moveWidget, removeWidget, replaceLayout } from "./dashboard-model";
import { DASHBOARD_KEY, loadDashboardStore, saveDashboardStore } from "./dashboard-storage";
const DIR = process.env.COMPAT_DIR!;
function useStorage(initial: Record<string, string> = {}) {
  const map = new Map(Object.entries(initial));
  (globalThis as any).window = { localStorage: { getItem: (k: string) => map.get(k) ?? null, setItem: (k: string, v: string) => { map.set(k, v); }, removeItem: (k: string) => { map.delete(k); }, key: (i: number) => [...map.keys()][i] ?? null, get length() { return map.size; } } };
  return map;
}
it("5.0.4.2 writes a dashboard store with 24 layouts, starters and unsaved changes", () => {
  const map = useStorage();
  const now = "2026-12-05T10:00:00.000Z";
  let store = createDefaultStore(now);
  for (let n = 1; n <= 21; n++) store = createLayoutFrom(store, { name: "Week " + n, mode: (["normal", "study", "exam"] as const)[n % 3], source: n % 2 ? { kind: "empty" } : { kind: "preset", presetId: "study-session" } }, now);
  store = { ...store, activeMode: "normal", activeLayout: { ...store.activeLayout, normal: store.layouts[0].id } };
  const active = activeLayoutOf(store);
  store = replaceLayout(store, editDraft(active, layout => removeWidget(moveWidget(layout, layout.widgets.find(w => w.type === "today")!.id, 0, now), layout.widgets.find(w => w.type === "reminders")!.id, now), now));
  expect(store.layouts).toHaveLength(24);
  expect(activeLayoutOf(store).draft).toBeDefined();
  const saved = saveDashboardStore(store, 0, now);
  expect(saved.ok).toBe(true);
  writeFileSync(DIR + "/dashboard-5.0.4.2.json", map.get(DASHBOARD_KEY)!);
});
it("5.0.4.2 reads what 5.0.4.1 saved", () => {
  if (!existsSync(DIR + "/dashboard-saved-by-5.0.4.1.json")) return;
  useStorage({ [DASHBOARD_KEY]: readFileSync(DIR + "/dashboard-saved-by-5.0.4.1.json", "utf8") });
  const loaded = loadDashboardStore("2026-12-05T12:00:00.000Z");
  appendFileSync(DIR + "/compat-result.txt", "5.0.4.2 reading 5.0.4.1's save: status=" + loaded.status + " layouts=" + loaded.store.layouts.length + " problems=" + JSON.stringify(loaded.problems) + "\n");
  expect(loaded.status).toBe("loaded");
});
