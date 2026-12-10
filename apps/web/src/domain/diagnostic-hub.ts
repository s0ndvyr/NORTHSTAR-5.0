import type { DiagnosticEvent, DiagnosticInput } from "./diagnostics";
import { acknowledgeError, applySettings, DEFAULT_DEVELOPER_SETTINGS, dismissError, emptyDiagnosticState, recordDiagnostic, type DeveloperSettings, type DiagnosticState } from "./diagnostic-store";
import { clearDiagnosticState, diagnosticStorageExists, loadDeveloperSettings, loadDiagnosticState, saveDeveloperSettings, saveDiagnosticState, savePendingEvents } from "./diagnostic-storage";

/**
 * NORTHSTAR 5.0.5.7: the in-page diagnostics hub every part of the app records into (no React dependency, so the transport
 * and the sync engine can use it). It owns the current history and settings, persists them with a short delay, and
 * notifies subscribers (the Developer Console). Nothing here ever throws into the caller.
 */
export type PersistenceState = "loading" | "saved" | "pending" | "memory-only: storage unavailable" | "memory-only: storage full" | "loaded-empty: stored history was unreadable";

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
  /** Storage for the history (tests inject one); default: the IndexedDB functions of diagnostic-storage.ts. */
  store?: { load: typeof loadDiagnosticState; save: typeof saveDiagnosticState; savePending: typeof savePendingEvents; clear: typeof clearDiagnosticState };
  persist?: boolean;
  delayMs?: number;
  schedule?: (callback: () => void, ms: number) => unknown;
}

export function createDiagnosticHub(options: HubOptions = {}): DiagnosticHub {
  const now = options.now ?? (() => new Date());
  const persist = options.persist !== false;
  const schedule = options.schedule ?? ((callback: () => void, ms: number) => setTimeout(callback, ms));
  const store = options.store ?? { load: loadDiagnosticState, save: saveDiagnosticState, savePending: savePendingEvents, clear: clearDiagnosticState };
  // This page's key for its pending record (see diagnostic-storage.ts): only this page writes it.
  const pageKey = "page-" + Math.random().toString(36).slice(2, 12) + Date.now().toString(36);
  let settings: DeveloperSettings;
  try { settings = persist ? loadDeveloperSettings() : loadDeveloperSettingsDefault(); } catch { settings = loadDeveloperSettingsDefault(); }
  // The stored history loads asynchronously (IndexedDB). Until it has loaded, events are kept in memory and nothing is
  // written, so the stored history is never overwritten by this page's first few events.
  let state: DiagnosticState = emptyDiagnosticState();
  let loaded = !persist;
  let persistence: PersistenceState = persist ? "loading" : "saved";
  const startedAt = now().toISOString();
  const listeners = new Set<Listener>();
  let timer: unknown = null;
  let writing = false;
  let clearedBeforeLoad = false;
  let snapshot: HubSnapshot = { state, settings, persistence, startedAt };

  let again = false;
  let mergedPending: string[] = [pageKey];
  const delay = options.delayMs ?? 750;
  const write = () => {
    timer = null;
    if (!persist) return;
    // One write at a time; a change during a write is written right after it.
    if (writing) { again = true; return; }
    writing = true;
    const saving = state;
    // Before the stored history has loaded, this page's own events go to its pending record (never the history, which
    // would overwrite what is stored). Afterwards, the merged history is written and merged pending records removed.
    const done = loaded ? store.save(saving, mergedPending) : store.savePending(pageKey, saving.events);
    const wasLoaded = loaded;
    done.then(result => {
      if (result === "saved" && wasLoaded) mergedPending = [pageKey];
      const next: PersistenceState = result === "saved" ? (state === saving && wasLoaded ? "saved" : "pending") : result === "quota" ? "memory-only: storage full" : "memory-only: storage unavailable";
      if (next !== persistence && !(next === "pending" && !loaded)) { persistence = next; publish(); }
    }, () => { persistence = "memory-only: storage unavailable"; publish(); }).finally(() => {
      writing = false;
      if (again || (!wasLoaded && loaded)) { again = false; write(); }
    });
  };
  const publish = () => {
    snapshot = { state, settings, persistence, startedAt };
    for (const listener of [...listeners]) { try { listener(snapshot); } catch { /* a broken listener never stops recording */ } }
  };
  /** urgent: an error or critical event is written at once, so a crash or navigation right after it cannot lose it. */
  const changed = (urgent = false) => {
    if (persist) {
      if (urgent) write();
      else if (timer === null) timer = schedule(write, delay);
      if (persistence === "saved") persistence = "pending";
    }
    publish();
  };

  if (persist) {
    void store.load().then(result => {
      // Merge, skipping events already present (ids survive storage): the stored history, then events other pages
      // recorded before their history loaded, then every event this page recorded while it loaded (re-recorded, so
      // grouping and recoveries apply in order).
      let merged = applySettings(clearedBeforeLoad ? emptyDiagnosticState() : result.state, settings, now());
      const seen = new Set(merged.events.map(event => event.id));
      const others = clearedBeforeLoad ? [] : result.pending.filter(record => record.key !== pageKey).flatMap(record => record.events).sort((a, b) => a.at.localeCompare(b.at));
      for (const event of [...others, ...state.events]) {
        if (seen.has(event.id)) continue;
        seen.add(event.id);
        merged = recordDiagnostic(merged, event, settings, now()).state;
      }
      state = merged;
      mergedPending = [pageKey, ...result.pending.map(record => record.key).filter(key => key !== pageKey)];
      loaded = true;
      persistence = result.problem === "unavailable" ? "memory-only: storage unavailable" : result.problem === "unreadable" ? "loaded-empty: stored history was unreadable" : "pending";
      if (result.problem !== "unavailable") write();
      publish();
    }, () => { loaded = true; persistence = "memory-only: storage unavailable"; publish(); });
  }

  return {
    record(input) {
      try {
        const result = recordDiagnostic(state, input, settings, now());
        // An unrecorded success can still have recovered an error group: keep that change.
        if (result.state !== state) { state = result.state; changed(result.event !== null && (result.event.severity === "error" || result.event.severity === "critical")); }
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
      if (!loaded) clearedBeforeLoad = true;
      if (persist) void store.clear();
      publish();
    },
    flush() { if (timer !== null || !loaded) write(); },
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
