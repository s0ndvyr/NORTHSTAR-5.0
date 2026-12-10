import { createDiagnosticEvent, reviveDiagnosticEvent, errorFingerprint, likelyLayer, severityRank, suggestedStep, type DiagnosticEvent, type DiagnosticInput, type DiagnosticSeverity, type DiagnosticSubsystem } from "./diagnostics";
import { sanitizeText } from "./diagnostic-sanitize";

/**
 * NORTHSTAR 5.0.5.7 diagnostic store: a pure reducer (no storage, no React). It decides what is recorded under the
 * owner's Developer Settings, bounds history, and groups errors for the Error Center (docs/5.0.5.7/ARCHITECTURE-5.0.5.7.md §4, §7).
 */
export type Verbosity = "basic" | "standard" | "detailed";

export interface DeveloperSettings {
  verbosity: Verbosity;
  /** The console refreshes server state and the live event stream automatically while it is open. */
  liveMonitoring: boolean;
  canvasDiagnostics: boolean;
  networkDiagnostics: boolean;
  syncDiagnostics: boolean;
  performanceMonitoring: boolean;
  retentionDays: 1 | 7 | 30;
  maxEvents: 250 | 500 | 1000;
  /** How many recent events a full report includes. */
  exportEventLimit: 50 | 200 | 500;
  /** Whether a full report includes the server's recent events (owner session required). */
  exportIncludeServer: boolean;
}

export const DEFAULT_DEVELOPER_SETTINGS: DeveloperSettings = Object.freeze({
  verbosity: "standard", liveMonitoring: true, canvasDiagnostics: true, networkDiagnostics: true, syncDiagnostics: true,
  performanceMonitoring: true, retentionDays: 7, maxEvents: 500, exportEventLimit: 200, exportIncludeServer: true,
}) as DeveloperSettings;

const pick = <T>(value: unknown, allowed: readonly T[], fallback: T): T => (allowed.includes(value as T) ? value as T : fallback);

/** Validates settings read from storage; anything unknown falls back to its default. */
export function normalizeSettings(value: unknown): DeveloperSettings {
  const raw = typeof value === "object" && value !== null ? value as Record<string, unknown> : {};
  const bool = (key: keyof DeveloperSettings) => (typeof raw[key] === "boolean" ? raw[key] as boolean : DEFAULT_DEVELOPER_SETTINGS[key] as boolean);
  return {
    verbosity: pick(raw.verbosity, ["basic", "standard", "detailed"] as const, DEFAULT_DEVELOPER_SETTINGS.verbosity),
    liveMonitoring: bool("liveMonitoring"), canvasDiagnostics: bool("canvasDiagnostics"), networkDiagnostics: bool("networkDiagnostics"),
    syncDiagnostics: bool("syncDiagnostics"), performanceMonitoring: bool("performanceMonitoring"),
    retentionDays: pick(raw.retentionDays, [1, 7, 30] as const, DEFAULT_DEVELOPER_SETTINGS.retentionDays),
    maxEvents: pick(raw.maxEvents, [250, 500, 1000] as const, DEFAULT_DEVELOPER_SETTINGS.maxEvents),
    exportEventLimit: pick(raw.exportEventLimit, [50, 200, 500] as const, DEFAULT_DEVELOPER_SETTINGS.exportEventLimit),
    exportIncludeServer: bool("exportIncludeServer"),
  };
}

const MINIMUM: Record<Verbosity, DiagnosticSeverity> = { basic: "warning", standard: "info", detailed: "debug" };
/** Subsystems each optional toggle controls. Errors are recorded whatever the toggle says. */
const TOGGLED: Array<[keyof DeveloperSettings, DiagnosticSubsystem[]]> = [
  ["canvasDiagnostics", ["canvas-auth"]],
  ["syncDiagnostics", ["canvas-sync", "background"]],
  ["networkDiagnostics", ["network", "api"]],
  ["performanceMonitoring", ["performance"]],
];

/**
 * Whether an event is recorded. Always: error and critical events (necessary error handling) and the security subsystem.
 * Otherwise the verbosity threshold applies, and a disabled toggle drops its subsystems' non-error events.
 */
export function shouldRecord(event: Pick<DiagnosticEvent, "severity" | "subsystem"> & { code?: string }, settings: DeveloperSettings): boolean {
  if (severityRank(event.severity) >= severityRank("error") || event.subsystem === "security") return true;
  if (severityRank(event.severity) < severityRank(MINIMUM[settings.verbosity])) return false;
  // "Network diagnostics" records each request to the NORTHSTAR server, whichever subsystem the route belongs to (J128).
  if (!settings.networkDiagnostics && event.code === "api.request") return false;
  for (const [toggle, subsystems] of TOGGLED) if (!settings[toggle] && subsystems.includes(event.subsystem)) return false;
  return true;
}

export type ErrorStatus = "unresolved" | "recovered";

export interface ErrorGroup {
  fingerprint: string;
  subsystem: DiagnosticSubsystem;
  code: string;
  severity: DiagnosticSeverity;
  title: string;
  firstAt: string;
  lastAt: string;
  count: number;
  /** The most recent event ids (newest last) and correlation ids, bounded. */
  eventIds: string[];
  traces: string[];
  layer: string;
  suggestion: string;
  recoveryKey: string | null;
  status: ErrorStatus;
  recoveredAt: string | null;
  acknowledgedAt: string | null;
  dismissedAt: string | null;
}

export interface DiagnosticState { events: DiagnosticEvent[]; errors: ErrorGroup[] }

export const emptyDiagnosticState = (): DiagnosticState => ({ events: [], errors: [] });
export const MAX_ERROR_GROUPS = 100;

/** How the Error Center shows a group. Dismissal hides a group but never calls it fixed. */
export type ErrorView = "active" | "acknowledged" | "dismissed" | "recovered";
export function errorViewOf(group: ErrorGroup): ErrorView {
  if (group.status === "recovered") return "recovered";
  // A new occurrence after a dismissal or acknowledgement brings the group back.
  if (group.dismissedAt && group.lastAt <= group.dismissedAt) return "dismissed";
  if (group.acknowledgedAt && group.lastAt <= group.acknowledgedAt) return "acknowledged";
  return "active";
}

function prune(state: DiagnosticState, settings: DeveloperSettings, now: Date): DiagnosticState {
  const cutoff = new Date(now.getTime() - settings.retentionDays * 86_400_000).toISOString();
  const events = state.events.filter(event => event.at >= cutoff).slice(-settings.maxEvents);
  const errors = state.errors.filter(group => group.lastAt >= cutoff).sort((a, b) => (a.lastAt < b.lastAt ? -1 : 1)).slice(-MAX_ERROR_GROUPS);
  return { events, errors };
}

/** Records one event (sanitized by createDiagnosticEvent) and updates error groups and recoveries. */
export function recordDiagnostic(state: DiagnosticState, input: DiagnosticInput | DiagnosticEvent, settings: DeveloperSettings, now: Date = new Date()): { state: DiagnosticState; event: DiagnosticEvent | null } {
  // A ready-made event (e.g. from the server) is validated and sanitized again: nothing reaches the history unsanitized.
  const event = "id" in input && typeof input.id === "string" ? reviveDiagnosticEvent(input) : createDiagnosticEvent(input as DiagnosticInput, now);
  if (!event) return { state, event: null };
  let errors = state.errors;
  // A success recovers its error group even when the success itself is below the recording threshold (a successful
  // request is debug-level, so at Standard verbosity it is not kept; J125 found errors never reaching Recovered).
  if (event.outcome === "success" && event.recoveryKey) {
    errors = errors.map(group => (group.recoveryKey === event.recoveryKey && group.status === "unresolved" && group.lastAt <= event.at ? { ...group, status: "recovered", recoveredAt: event.at } : group));
  }
  if (!shouldRecord(event, settings)) return { state: errors === state.errors ? state : { ...state, errors }, event: null };
  if (severityRank(event.severity) >= severityRank("error")) {
    const fingerprint = errorFingerprint(event);
    const existing = errors.find(group => group.fingerprint === fingerprint);
    if (existing) {
      const updated: ErrorGroup = {
        ...existing, count: existing.count + 1, lastAt: event.at, severity: severityRank(event.severity) > severityRank(existing.severity) ? event.severity : existing.severity,
        eventIds: [...existing.eventIds, event.id].slice(-20), traces: event.trace ? [...existing.traces.filter(trace => trace !== event.trace), event.trace].slice(-10) : existing.traces,
        status: "unresolved", recoveredAt: null, recoveryKey: event.recoveryKey ?? existing.recoveryKey,
        layer: likelyLayer(event), suggestion: suggestedStep(event),
      };
      errors = errors.map(group => (group === existing ? updated : group));
    } else {
      errors = [...errors, {
        fingerprint, subsystem: event.subsystem, code: event.code, severity: event.severity, title: sanitizeText(event.message, 160),
        firstAt: event.at, lastAt: event.at, count: 1, eventIds: [event.id], traces: event.trace ? [event.trace] : [],
        layer: likelyLayer(event), suggestion: suggestedStep(event), recoveryKey: event.recoveryKey, status: "unresolved",
        recoveredAt: null, acknowledgedAt: null, dismissedAt: null,
      }];
    }
  }
  return { state: prune({ events: [...state.events, event], errors }, settings, now), event };
}

export function acknowledgeError(state: DiagnosticState, fingerprint: string, now: Date = new Date()): DiagnosticState {
  return { ...state, errors: state.errors.map(group => (group.fingerprint === fingerprint ? { ...group, acknowledgedAt: now.toISOString() } : group)) };
}

/** Hides a group from Active. Its status stays unresolved (or recovered) — dismissing fixes nothing. */
export function dismissError(state: DiagnosticState, fingerprint: string, now: Date = new Date()): DiagnosticState {
  return { ...state, errors: state.errors.map(group => (group.fingerprint === fingerprint ? { ...group, dismissedAt: now.toISOString() } : group)) };
}

/** Applies new settings: history is trimmed at once to the new bounds. */
export function applySettings(state: DiagnosticState, settings: DeveloperSettings, now: Date = new Date()): DiagnosticState {
  return prune(state, settings, now);
}

export interface EventFilter {
  search?: string;
  severities?: DiagnosticSeverity[];
  subsystems?: DiagnosticSubsystem[];
  from?: string | null;
  to?: string | null;
  trace?: string | null;
  source?: "client" | "server" | null;
}

/** Filters events (newest first) for the Diagnostic Console. */
export function filterEvents(events: DiagnosticEvent[], filter: EventFilter): DiagnosticEvent[] {
  const search = filter.search?.trim().toLowerCase() ?? "";
  return events.filter(event => {
    if (filter.severities?.length && !filter.severities.includes(event.severity)) return false;
    if (filter.subsystems?.length && !filter.subsystems.includes(event.subsystem)) return false;
    if (filter.from && event.at < filter.from) return false;
    if (filter.to && event.at > filter.to) return false;
    if (filter.trace && event.trace !== filter.trace) return false;
    if (filter.source && event.source !== filter.source) return false;
    if (search) {
      const haystack = (event.message + " " + event.code + " " + event.subsystem + " " + (event.trace ?? "") + " " + JSON.stringify(event.context)).toLowerCase();
      if (!haystack.includes(search)) return false;
    }
    return true;
  }).sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0));
}
