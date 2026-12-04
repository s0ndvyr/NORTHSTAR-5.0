/**
 * Dashboard Studio persistence (Phase 5.0.4; docs/5.0.4/DASHBOARD-PERSISTENCE-AND-RECOVERY.md; inventory §14).
 *
 * A NEW store, separate from the academic workspace (layout data is not academic data). No existing data is migrated:
 * a browser without a saved dashboard starts from the three mode templates.
 *
 *   localStorage `northstar-5-dashboard-v1`            the dashboard (layouts, preferences, snapshots)
 *   localStorage `northstar-5-dashboard-backup-v1`     the previous good copy, rotated before every write
 *   localStorage `northstar-5-dashboard-unreadable-v1` stored text this build could not read, kept aside, never deleted
 *                                                      automatically (the user may download or discard it in Settings)
 *
 * Every write is read back and compared; a failed write restores the previous text and reports failure (the UI never
 * shows "saved" for a write that did not land). A write is refused when another tab saved a newer revision first.
 */
import { createDefaultStore, parseDashboardStore, type DashboardStore } from "./dashboard-model";

export const DASHBOARD_KEY = "northstar-5-dashboard-v1";
export const DASHBOARD_BACKUP_KEY = "northstar-5-dashboard-backup-v1";
export const DASHBOARD_UNREADABLE_KEY = "northstar-5-dashboard-unreadable-v1";
const MAX_CHARS = 1_500_000;

export type DashboardLoad =
  | { status: "loaded"; store: DashboardStore; problems: string[] }
  | { status: "new"; store: DashboardStore; problems: string[] }
  | { status: "recovered"; store: DashboardStore; problems: string[] }
  | { status: "storage-unavailable"; store: DashboardStore; problems: string[] };

function storage(): Storage | null {
  try { return typeof window !== "undefined" && window.localStorage ? window.localStorage : null; } catch { return null; }
}
function parseText(text: string | null, now: string) {
  if (text === null) return null;
  try { return parseDashboardStore(JSON.parse(text), now); } catch { return null; }
}

/** Reads the dashboard: the saved copy, else the backup (keeping the unreadable text aside), else the templates. */
export function loadDashboardStore(now = new Date().toISOString()): DashboardLoad {
  const store = storage();
  if (!store) return { status: "storage-unavailable", store: createDefaultStore(now), problems: ["Browser storage is not available: dashboard changes last only for this visit."] };
  let main: string | null = null;
  try { main = store.getItem(DASHBOARD_KEY); } catch { return { status: "storage-unavailable", store: createDefaultStore(now), problems: ["Browser storage could not be read."] }; }
  if (main === null) return { status: "new", store: createDefaultStore(now), problems: [] };
  const parsed = parseText(main, now);
  if (parsed) return { status: "loaded", store: parsed.store, problems: parsed.problems };
  // The saved text is unreadable: keep it aside (once) and fall back to the backup or the templates.
  try { if (store.getItem(DASHBOARD_UNREADABLE_KEY) === null) store.setItem(DASHBOARD_UNREADABLE_KEY, main); } catch { /* reported below */ }
  const backup = parseText(safeGet(store, DASHBOARD_BACKUP_KEY), now);
  if (backup) return { status: "recovered", store: backup.store, problems: ["Your saved dashboard could not be read; the previous copy was restored. The unreadable text is kept: download or discard it in Customize › Layouts."] };
  return { status: "recovered", store: createDefaultStore(now), problems: ["Your saved dashboard could not be read and no previous copy exists; the starting layouts are shown. The unreadable text is kept: download or discard it in Customize › Layouts."] };
}

export type DashboardSave =
  | { ok: true; store: DashboardStore }
  | { ok: false; reason: "newer-elsewhere"; newer: DashboardStore }
  | { ok: false; reason: "unavailable" | "too-large" | "write-failed" };

/**
 * Saves `store` as revision base+1. `baseRevision` is the revision the edit started from: if storage already holds a
 * newer revision (another tab), nothing is written and the newer store is returned for the caller to adopt.
 */
export function saveDashboardStore(next: DashboardStore, baseRevision: number, now = new Date().toISOString()): DashboardSave {
  const store = storage();
  if (!store) return { ok: false, reason: "unavailable" };
  const previous = safeGet(store, DASHBOARD_KEY);
  const current = parseText(previous, now);
  if (current && current.store.revision > baseRevision) return { ok: false, reason: "newer-elsewhere", newer: current.store };
  const saved: DashboardStore = { ...next, revision: Math.max(baseRevision, current?.store.revision ?? 0) + 1, updatedAt: now };
  const text = JSON.stringify(saved);
  if (text.length > MAX_CHARS) return { ok: false, reason: "too-large" };
  try {
    if (previous !== null && current) store.setItem(DASHBOARD_BACKUP_KEY, previous);
    store.setItem(DASHBOARD_KEY, text);
    if (store.getItem(DASHBOARD_KEY) !== text) throw new Error("read-back mismatch");
    return { ok: true, store: saved };
  } catch {
    try { if (previous !== null) store.setItem(DASHBOARD_KEY, previous); else store.removeItem(DASHBOARD_KEY); } catch { /* the previous text is still the backup */ }
    return { ok: false, reason: "write-failed" };
  }
}

/** The stored text this build could not read (Settings › Dashboard › Download), or null. */
export function readUnreadableDashboardText(): string | null { const store = storage(); return store ? safeGet(store, DASHBOARD_UNREADABLE_KEY) : null; }
/** Only after the user confirms (Customize › Layouts › Unreadable saved data). */
export function discardUnreadableDashboardText(): boolean {
  const store = storage();
  if (!store) return false;
  try { store.removeItem(DASHBOARD_UNREADABLE_KEY); return true; } catch { return false; }
}
function safeGet(store: Storage, key: string): string | null { try { return store.getItem(key); } catch { return null; } }
