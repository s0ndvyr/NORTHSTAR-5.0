import { reviveDiagnosticEvent } from "./diagnostics";
import { DEFAULT_DEVELOPER_SETTINGS, emptyDiagnosticState, normalizeSettings, type DeveloperSettings, type DiagnosticState, type ErrorGroup } from "./diagnostic-store";
import { sanitizeText } from "./diagnostic-sanitize";

/**
 * NORTHSTAR 5.0.5.7 Developer Console persistence (docs/5.0.0/SOURCE-TREE-AND-PERSISTENCE-INVENTORY.md section 16).
 * Two localStorage keys, both bounded; the stored events were sanitized when recorded and are sanitized again on load.
 * They never hold academic records, Canvas data, request or response bodies, tokens or keys. Every function reports
 * failure instead of throwing: diagnostics must never break NORTHSTAR.
 */
export const DIAGNOSTICS_KEY = "northstar-5-diagnostics-v1";
export const DEVELOPER_SETTINGS_KEY = "northstar-5-developer-settings-v1";

function storage(): Storage | null {
  try { return typeof localStorage === "undefined" ? null : localStorage; } catch { return null; }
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

/** The stored history, re-validated and re-sanitized. Unreadable data yields an empty history (and is reported). */
/** True in a browser page with Web Storage (false in tests without a DOM and in workers). */
export const diagnosticStorageExists = (): boolean => typeof window !== "undefined" && typeof localStorage !== "undefined";

export function loadDiagnosticState(): { state: DiagnosticState; problem: "unavailable" | "unreadable" | null } {
  const store = storage();
  if (!store) return { state: emptyDiagnosticState(), problem: "unavailable" };
  let raw: string | null;
  try { raw = store.getItem(DIAGNOSTICS_KEY); } catch { return { state: emptyDiagnosticState(), problem: "unavailable" }; }
  if (!raw) return { state: emptyDiagnosticState(), problem: null };
  try {
    const parsed = JSON.parse(raw) as { version?: unknown; events?: unknown; errors?: unknown };
    if (parsed.version !== 1 || !Array.isArray(parsed.events) || !Array.isArray(parsed.errors)) return { state: emptyDiagnosticState(), problem: "unreadable" };
    const events = parsed.events.slice(-1000).map(reviveDiagnosticEvent).filter((event): event is NonNullable<typeof event> => event !== null);
    const errors = parsed.errors.slice(-100).map(reviveGroup).filter((group): group is ErrorGroup => group !== null);
    return { state: { events, errors }, problem: null };
  } catch {
    return { state: emptyDiagnosticState(), problem: "unreadable" };
  }
}

/** Saves the history. "quota" / "unavailable" when the browser refused; the caller keeps it in memory. */
export function saveDiagnosticState(state: DiagnosticState): "saved" | "quota" | "unavailable" {
  const store = storage();
  if (!store) return "unavailable";
  try {
    store.setItem(DIAGNOSTICS_KEY, JSON.stringify({ version: 1, events: state.events, errors: state.errors }));
    return "saved";
  } catch (error) {
    return error instanceof DOMException && (error.name === "QuotaExceededError" || error.code === 22) ? "quota" : "unavailable";
  }
}

export function clearDiagnosticState(): boolean {
  const store = storage();
  if (!store) return false;
  try { store.removeItem(DIAGNOSTICS_KEY); return true; } catch { return false; }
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
