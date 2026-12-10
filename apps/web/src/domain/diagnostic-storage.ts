import { reviveDiagnosticEvent, type DiagnosticEvent } from "./diagnostics";
import { DEFAULT_DEVELOPER_SETTINGS, emptyDiagnosticState, normalizeSettings, type DeveloperSettings, type DiagnosticState, type ErrorGroup } from "./diagnostic-store";
import { sanitizeText } from "./diagnostic-sanitize";

/**
 * NORTHSTAR 5.0.5.7 Developer Console persistence (docs/5.0.0/SOURCE-TREE-AND-PERSISTENCE-INVENTORY.md section 16).
 * The event history lives in its OWN IndexedDB database (northstar-5-diagnostics), never in localStorage: localStorage
 * holds the academic workspace and has a small per-site quota, and diagnostics must never take the space a student's
 * save needs (found by J69: a diagnostics write could use the last bytes of a nearly full localStorage). Only the small
 * settings record stays in localStorage, written only when the owner changes a setting. Stored events were sanitized
 * when recorded and are sanitized again on load; they never hold academic records, Canvas data, bodies, tokens or keys.
 * Every function reports failure instead of throwing: diagnostics must never break NORTHSTAR.
 */
export const DIAGNOSTICS_DB = "northstar-5-diagnostics";
const STORE_NAME = "history";
const RECORD_KEY = "state";
/** Each page's own not-yet-merged events, keyed by page id: written at once, so an error just before a navigation or
 *  crash is never lost while the history is still loading (found by J125/J126/J131). The next page to load merges them. */
const PENDING_STORE = "pending";
export const DEVELOPER_SETTINGS_KEY = "northstar-5-developer-settings-v1";

function storage(): Storage | null {
  try { return typeof localStorage === "undefined" ? null : localStorage; } catch { return null; }
}

let opening: Promise<IDBDatabase | null> | null = null;
/** Opens (or creates) the diagnostics database; null when IndexedDB is unavailable or refused. */
function openDiagnosticsDatabase(): Promise<IDBDatabase | null> {
  opening ??= new Promise(resolve => {
    try {
      if (typeof indexedDB === "undefined") { resolve(null); return; }
      const request = indexedDB.open(DIAGNOSTICS_DB, 1);
      request.onupgradeneeded = () => {
        for (const name of [STORE_NAME, PENDING_STORE]) if (!request.result.objectStoreNames.contains(name)) request.result.createObjectStore(name);
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => resolve(null);
      request.onblocked = () => resolve(null);
    } catch { resolve(null); }
  });
  return opening;
}

/** Asks the browser to commit at once instead of when the task ends: a write started while the page is being hidden or
 *  left (the page-hide flush) then still completes (found by J131). Older browsers without commit() auto-commit. */
function commitNow(transaction: IDBTransaction): void {
  try { (transaction as IDBTransaction & { commit?: () => void }).commit?.(); } catch { /* auto-commit still applies */ }
}

const ERROR_STATUS = new Set(["unresolved", "recovered"]);

function reviveGroup(value: unknown): ErrorGroup | null {
  if (typeof value !== "object" || value === null) return null;
  const raw = value as Record<string, unknown>;
  const str = (key: string) => (typeof raw[key] === "string" ? raw[key] as string : null);
  if (!str("fingerprint") || !str("firstAt") || !str("lastAt") || !str("title") || typeof raw.count !== "number" || !ERROR_STATUS.has(raw.status as string)) return null;
  const list = (key: string) => (Array.isArray(raw[key]) ? (raw[key] as unknown[]).filter((item): item is string => typeof item === "string").slice(-20) : []);
  return {
    fingerprint: sanitizeText(str("fingerprint")!, 120), subsystem: raw.subsystem as ErrorGroup["subsystem"], code: sanitizeText(str("code") ?? "event", 60),
    severity: raw.severity === "critical" ? "critical" : "error", title: sanitizeText(str("title")!, 160), firstAt: str("firstAt")!, lastAt: str("lastAt")!,
    count: Math.max(1, Math.floor(raw.count)), eventIds: list("eventIds"), traces: list("traces").filter(trace => /^[a-z0-9]{8,32}$/.test(trace)),
    layer: sanitizeText(str("layer") ?? "Not determined", 120), suggestion: sanitizeText(str("suggestion") ?? "", 400), recoveryKey: str("recoveryKey") ? sanitizeText(str("recoveryKey")!, 80) : null,
    status: raw.status as ErrorGroup["status"], recoveredAt: str("recoveredAt"), acknowledgedAt: str("acknowledgedAt"), dismissedAt: str("dismissedAt"),
  };
}

/** True in a browser page with IndexedDB (false in tests without a DOM and in workers). */
export const diagnosticStorageExists = (): boolean => typeof window !== "undefined" && typeof indexedDB !== "undefined";

/** Re-validates and re-sanitizes a stored history. Unreadable data yields an empty history (and is reported). */
export function parseStoredDiagnostics(raw: unknown): { state: DiagnosticState; problem: "unreadable" | null } {
  if (raw === undefined || raw === null) return { state: emptyDiagnosticState(), problem: null };
  try {
    const parsed = (typeof raw === "string" ? JSON.parse(raw) : raw) as { version?: unknown; events?: unknown; errors?: unknown };
    if (parsed.version !== 1 || !Array.isArray(parsed.events) || !Array.isArray(parsed.errors)) return { state: emptyDiagnosticState(), problem: "unreadable" };
    const events = parsed.events.slice(-1000).map(reviveDiagnosticEvent).filter((event): event is NonNullable<typeof event> => event !== null);
    const errors = parsed.errors.slice(-100).map(reviveGroup).filter((group): group is ErrorGroup => group !== null);
    return { state: { events, errors }, problem: null };
  } catch {
    return { state: emptyDiagnosticState(), problem: "unreadable" };
  }
}

export interface PendingRecord { key: string; events: DiagnosticEvent[] }
export interface LoadedDiagnostics { state: DiagnosticState; pending: PendingRecord[]; problem: "unavailable" | "unreadable" | null }

function parsePending(key: unknown, raw: unknown): PendingRecord | null {
  if (typeof key !== "string" || !/^page-[a-z0-9]{6,40}$/.test(key)) return null;
  try {
    const parsed = (typeof raw === "string" ? JSON.parse(raw) : raw) as { version?: unknown; events?: unknown };
    if (parsed.version !== 1 || !Array.isArray(parsed.events)) return { key, events: [] };
    return { key, events: parsed.events.slice(-PENDING_LIMIT).map(reviveDiagnosticEvent).filter((event): event is DiagnosticEvent => event !== null) };
  } catch { return { key, events: [] }; }
}
const PENDING_LIMIT = 200;

/** The stored history, plus every page's pending events (to be merged and then removed by the caller's next save). */
export async function loadDiagnosticState(): Promise<LoadedDiagnostics> {
  const db = await openDiagnosticsDatabase();
  if (!db) return { state: emptyDiagnosticState(), pending: [], problem: "unavailable" };
  const read = await new Promise<{ raw: unknown; keys: unknown[]; values: unknown[] } | null>(resolve => {
    try {
      const transaction = db.transaction([STORE_NAME, PENDING_STORE], "readonly");
      const history = transaction.objectStore(STORE_NAME).get(RECORD_KEY);
      const keys = transaction.objectStore(PENDING_STORE).getAllKeys();
      const values = transaction.objectStore(PENDING_STORE).getAll();
      transaction.oncomplete = () => resolve({ raw: history.result, keys: keys.result as unknown[], values: values.result as unknown[] });
      transaction.onerror = () => resolve(null);
      transaction.onabort = () => resolve(null);
    } catch { resolve(null); }
  });
  if (!read) return { state: emptyDiagnosticState(), pending: [], problem: "unavailable" };
  const pending = read.keys.map((key, index) => parsePending(key, read.values[index])).filter((record): record is PendingRecord => record !== null);
  return { ...parseStoredDiagnostics(read.raw), pending };
}

/** Saves one page's own events before its history has loaded (replacing that page's earlier pending record). */
export async function savePendingEvents(key: string, events: DiagnosticEvent[]): Promise<"saved" | "quota" | "unavailable"> {
  const db = await openDiagnosticsDatabase();
  if (!db) return "unavailable";
  return new Promise(resolve => {
    try {
      const transaction = db.transaction(PENDING_STORE, "readwrite");
      transaction.objectStore(PENDING_STORE).put(JSON.stringify({ version: 1, events: events.slice(-PENDING_LIMIT) }), key);
      commitNow(transaction);
      transaction.oncomplete = () => resolve("saved");
      const failed = () => resolve(transaction.error?.name === "QuotaExceededError" ? "quota" : "unavailable");
      transaction.onerror = failed;
      transaction.onabort = failed;
    } catch { resolve("unavailable"); }
  });
}

/** Saves the history and, in the same transaction, removes the pending records it now contains. "quota" /
 *  "unavailable" when the browser refused; the caller keeps the history in memory. */
export async function saveDiagnosticState(state: DiagnosticState, mergedPending: string[] = []): Promise<"saved" | "quota" | "unavailable"> {
  const db = await openDiagnosticsDatabase();
  if (!db) return "unavailable";
  return new Promise(resolve => {
    try {
      const transaction = db.transaction([STORE_NAME, PENDING_STORE], "readwrite");
      transaction.objectStore(STORE_NAME).put(JSON.stringify({ version: 1, events: state.events, errors: state.errors }), RECORD_KEY);
      for (const key of mergedPending) transaction.objectStore(PENDING_STORE).delete(key);
      commitNow(transaction);
      transaction.oncomplete = () => resolve("saved");
      const failed = () => resolve(transaction.error?.name === "QuotaExceededError" ? "quota" : "unavailable");
      transaction.onerror = failed;
      transaction.onabort = failed;
    } catch { resolve("unavailable"); }
  });
}

export async function clearDiagnosticState(): Promise<boolean> {
  const db = await openDiagnosticsDatabase();
  if (!db) return false;
  return new Promise(resolve => {
    try {
      const transaction = db.transaction([STORE_NAME, PENDING_STORE], "readwrite");
      transaction.objectStore(STORE_NAME).delete(RECORD_KEY);
      transaction.objectStore(PENDING_STORE).clear();
      commitNow(transaction);
      transaction.oncomplete = () => resolve(true);
      transaction.onerror = () => resolve(false);
      transaction.onabort = () => resolve(false);
    } catch { resolve(false); }
  });
}

export function loadDeveloperSettings(): DeveloperSettings {
  const store = storage();
  if (!store) return { ...DEFAULT_DEVELOPER_SETTINGS };
  try {
    const raw = store.getItem(DEVELOPER_SETTINGS_KEY);
    return raw ? normalizeSettings(JSON.parse(raw)) : { ...DEFAULT_DEVELOPER_SETTINGS };
  } catch { return { ...DEFAULT_DEVELOPER_SETTINGS }; }
}

export function saveDeveloperSettings(settings: DeveloperSettings): boolean {
  const store = storage();
  if (!store) return false;
  try { store.setItem(DEVELOPER_SETTINGS_KEY, JSON.stringify(normalizeSettings(settings))); return true; } catch { return false; }
}
