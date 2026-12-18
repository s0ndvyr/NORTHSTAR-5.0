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

// ---- 5.0.6.5 card library preferences (inventory §19) -----------------------------------------------------------------
/**
 * localStorage `northstar-5-card-library-v1`: the student's favorite cards and the cards added most recently, so the
 * library can show them first. Card types only (never layout or academic data); unknown types are dropped when read,
 * so a card removed in a later build never breaks the library. Losing this key loses only the shortcuts.
 */
export const CARD_LIBRARY_KEY = "northstar-5-card-library-v1";
export interface CardLibraryPrefs { favorites: string[]; recent: string[] }
const LIBRARY_LIMITS = { favorites: 40, recent: 8 } as const;

export function parseCardLibrary(raw: unknown, known: (type: string) => boolean): CardLibraryPrefs {
  const list = (value: unknown, max: number) => Array.isArray(value) ? [...new Set(value.filter((item): item is string => typeof item === "string" && known(item)))].slice(0, max) : [];
  const value = raw && typeof raw === "object" ? raw as Record<string, unknown> : {};
  return { favorites: list(value.favorites, LIBRARY_LIMITS.favorites), recent: list(value.recent, LIBRARY_LIMITS.recent) };
}

export function loadCardLibrary(known: (type: string) => boolean): CardLibraryPrefs {
  const store = storage();
  let text: string | null = null;
  try { text = store ? store.getItem(CARD_LIBRARY_KEY) : null; } catch { text = null; }
  try { return parseCardLibrary(text ? JSON.parse(text) : null, known); } catch { return { favorites: [], recent: [] }; }
}

/** Saves the shortcuts; false when browser storage refused (the library still works for this visit). */
export function saveCardLibrary(prefs: CardLibraryPrefs): boolean {
  const store = storage();
  if (!store) return false;
  try { store.setItem(CARD_LIBRARY_KEY, JSON.stringify({ favorites: prefs.favorites.slice(0, LIBRARY_LIMITS.favorites), recent: prefs.recent.slice(0, LIBRARY_LIMITS.recent) })); return true; } catch { return false; }
}

/** The card just added goes to the front of the recent list (no duplicates). */
export const withRecent = (prefs: CardLibraryPrefs, type: string): CardLibraryPrefs => ({ ...prefs, recent: [type, ...prefs.recent.filter(item => item !== type)].slice(0, LIBRARY_LIMITS.recent) });
export const toggleFavorite = (prefs: CardLibraryPrefs, type: string): CardLibraryPrefs => ({ ...prefs, favorites: prefs.favorites.includes(type) ? prefs.favorites.filter(item => item !== type) : [...prefs.favorites, type] });
