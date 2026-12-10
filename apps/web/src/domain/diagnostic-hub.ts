import type { DiagnosticEvent, DiagnosticInput } from "./diagnostics";
import { acknowledgeError, applySettings, DEFAULT_DEVELOPER_SETTINGS, dismissError, emptyDiagnosticState, recordDiagnostic, type DeveloperSettings, type DiagnosticState } from "./diagnostic-store";
import { clearDiagnosticState, diagnosticStorageExists, loadDeveloperSettings, loadDiagnosticState, saveDeveloperSettings, saveDiagnosticState } from "./diagnostic-storage";

/**
 * NORTHSTAR 5.0.5.7: the in-page diagnostics hub every part of the app records into (no React dependency, so the transport
 * and the sync engine can use it). It owns the current history and settings, persists them with a short delay, and
 * notifies subscribers (the Developer Console). Nothing here ever throws into the caller.
 */
export type PersistenceState = "saved" | "pending" | "memory-only: storage unavailable" | "memory-only: storage full" | "loaded-empty: stored history was unreadable";

export interface HubSnapshot {
  state: DiagnosticState;
  settings: DeveloperSettings;
  persistence: PersistenceState;
  /** When this page started recording (the app's start). */
  startedAt: string;
}

type Listener = (snapshot: HubSnapshot) => void;

export interface DiagnosticHub {
  record(input: DiagnosticInput): DiagnosticEvent | null;
  snapshot(): HubSnapshot;
  subscribe(listener: Listener): () => void;
  setSettings(next: DeveloperSettings): void;
  acknowledge(fingerprint: string): void;
  dismiss(fingerprint: string): void;
  clear(): void;
  /** Writes pending changes now (tests, page hide). */
  flush(): void;
}

export interface HubOptions {
  now?: () => Date;
  persist?: boolean;
  delayMs?: number;
  schedule?: (callback: () => void, ms: number) => unknown;
}

export function createDiagnosticHub(options: HubOptions = {}): DiagnosticHub {
  const now = options.now ?? (() => new Date());
  const persist = options.persist !== false;
  const schedule = options.schedule ?? ((callback: () => void, ms: number) => setTimeout(callback, ms));
  let settings: DeveloperSettings;
  let state: DiagnosticState;
  let persistence: PersistenceState = "saved";
  try {
    settings = persist ? loadDeveloperSettings() : loadDeveloperSettingsDefault();
    const loaded = persist ? loadDiagnosticState() : { state: emptyDiagnosticState(), problem: null };
    state = applySettings(loaded.state, settings, now());
    if (loaded.problem === "unavailable") persistence = "memory-only: storage unavailable";
    if (loaded.problem === "unreadable") persistence = "loaded-empty: stored history was unreadable";
  } catch {
    settings = loadDeveloperSettingsDefault();
    state = emptyDiagnosticState();
    persistence = "memory-only: storage unavailable";
  }
  const startedAt = now().toISOString();
  const listeners = new Set<Listener>();
  let timer: unknown = null;
  let snapshot: HubSnapshot = { state, settings, persistence, startedAt };

  const write = () => {
    timer = null;
    if (!persist) return;
    const result = saveDiagnosticState(state);
    const next: PersistenceState = result === "saved" ? "saved" : result === "quota" ? "memory-only: storage full" : "memory-only: storage unavailable";
    if (next !== persistence) { persistence = next; publish(); }
  };
  const publish = () => {
    snapshot = { state, settings, persistence, startedAt };
    for (const listener of [...listeners]) { try { listener(snapshot); } catch { /* a broken listener never stops recording */ } }
  };
  const changed = () => {
    if (persist && timer === null) { timer = schedule(write, options.delayMs ?? 750); if (persistence === "saved") persistence = "pending"; }
    publish();
  };

  return {
    record(input) {
      try {
        const result = recordDiagnostic(state, input, settings, now());
        // An unrecorded success can still have recovered an error group: keep that change.
        if (result.state !== state) { state = result.state; changed(); }
        return result.event;
      } catch { return null; }
    },
    snapshot: () => snapshot,
    subscribe(listener) { listeners.add(listener); return () => { listeners.delete(listener); }; },
    setSettings(next) {
      try {
        settings = { ...next };
        if (persist) saveDeveloperSettings(settings);
        state = applySettings(state, settings, now());
        changed();
      } catch { /* settings stay as they were */ }
    },
    acknowledge(fingerprint) { state = acknowledgeError(state, fingerprint, now()); changed(); },
    dismiss(fingerprint) { state = dismissError(state, fingerprint, now()); changed(); },
    clear() {
      state = emptyDiagnosticState();
      if (persist) clearDiagnosticState();
      publish();
    },
    flush() { if (timer !== null) write(); },
  };
}

const loadDeveloperSettingsDefault = (): DeveloperSettings => ({ ...DEFAULT_DEVELOPER_SETTINGS });

let shared: DiagnosticHub | null = null;

/** The page's hub (created on first use). Tests create their own with createDiagnosticHub. */
export function diagnostics(): DiagnosticHub {
  shared ??= createDiagnosticHub({ persist: diagnosticStorageExists() });
  return shared;
}

/** Records without ever throwing, for instrumentation call sites. */
export function recordDiagnosticEvent(input: DiagnosticInput): void {
  try { diagnostics().record(input); } catch { /* never break the caller */ }
}
