import { emptyProviderState, type ProviderState } from "./provider-store";
import { PROVIDER_SCHEMA_VERSION, type ProviderRecord } from "./provider-model";

/**
 * Durable provider-store persistence (NS-CAI-006/007, NS-MIG-004; docs/5.0.0/SOURCE-TREE-AND-PERSISTENCE-INVENTORY.md
 * section 11). A NEW, additive IndexedDB database: the version-1 workspace snapshot in localStorage is not read,
 * changed or migrated by this module (owner decision O-2 keeps that migration in 5.0.2).
 *
 * Every write is one readwrite transaction over both object stores with a revision compare-and-swap, so two tabs
 * cannot interleave a sync commit and an overlay edit: the second transaction re-reads the newer state and re-applies
 * its (pure, idempotent) update to it.
 */
export const PROVIDER_DATABASE_NAME = "northstar-5-provider-v1";
const DATABASE_VERSION = 1;
const META_STORE = "meta";
const RECORD_STORE = "records";
const META_KEY = "state";

export type ProviderMeta = Omit<ProviderState, "records">;

export interface ProviderPersistence {
  readonly durable: boolean;
  load(): Promise<ProviderState>;
  /** Applies a synchronous, pure updater to the latest persisted state and stores the result atomically. */
  update(updater: (state: ProviderState) => ProviderState): Promise<ProviderState>;
  /** Releases the database connection (required before the database can be deleted). */
  close(): void;
}

export class ProviderStorageError extends Error {
  constructor(readonly reason: "quota" | "unavailable" | "corrupt", message: string) { super(message); }
}

function isProviderMeta(value: unknown): value is ProviderMeta {
  if (typeof value !== "object" || value === null) return false;
  const meta = value as Record<string, unknown>;
  return meta.schemaVersion === PROVIDER_SCHEMA_VERSION && Number.isInteger(meta.revision) && typeof meta.overlays === "object" && typeof meta.checkpoints === "object"
    && Array.isArray(meta.runs) && Array.isArray(meta.conflicts) && Array.isArray(meta.history) && Array.isArray(meta.operations) && typeof meta.externalIndex === "object";
}

function withDefaults(meta: ProviderMeta): ProviderMeta {
  const base = emptyProviderState();
  return { ...base, ...meta, settings: { ...base.settings, ...meta.settings } };
}

/**
 * Data-class eviction under quota pressure (OFFLINE-CACHE-RETENTION-AND-RECOVERY-POLICY.md section 4): rebuildable
 * provider cache goes first (staged pages, cached page bodies, old history); class A/B data (overlays, conflicts,
 * queued operations) is never evicted.
 */
export function evictRebuildableCache(state: ProviderState): ProviderState {
  const records: Record<string, ProviderRecord> = {};
  for (const [id, record] of Object.entries(state.records)) {
    records[id] = record.entityType === "page" && record.fields.bodyText !== null
      ? { ...record, fields: { ...record.fields, bodyText: null, bodyLinks: [], bodyTruncated: false, bodyVersion: null } }
      : record;
  }
  const checkpoints = Object.fromEntries(Object.entries(state.checkpoints).map(([key, checkpoint]) => [key, { ...checkpoint, staged: [], seenExternalIds: [], cursor: null, partial: false }]));
  return { ...state, records, checkpoints, history: state.history.slice(-100), runs: state.runs.slice(-10) };
}

// ---------------------------------------------------------------- in-memory (tests, and fallback when IndexedDB is unavailable)

export function createMemoryProviderPersistence(initial: ProviderState = emptyProviderState()): ProviderPersistence & { snapshot(): ProviderState } {
  let stored = structuredClone(initial);
  return {
    durable: false,
    async load() { return structuredClone(stored); },
    async update(updater) {
      const next = updater(structuredClone(stored));
      if (next.revision !== stored.revision) stored = structuredClone(next);
      return structuredClone(stored);
    },
    snapshot() { return structuredClone(stored); },
    close() {},
  };
}

// ---------------------------------------------------------------- IndexedDB

function openProviderDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") { reject(new ProviderStorageError("unavailable", "IndexedDB is not available")); return; }
    const request = indexedDB.open(PROVIDER_DATABASE_NAME, DATABASE_VERSION);
    request.onupgradeneeded = () => {
      const database = request.result;
      if (!database.objectStoreNames.contains(META_STORE)) database.createObjectStore(META_STORE);
      if (!database.objectStoreNames.contains(RECORD_STORE)) database.createObjectStore(RECORD_STORE, { keyPath: "id" });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(new ProviderStorageError("unavailable", "The provider store could not be opened"));
    request.onblocked = () => reject(new ProviderStorageError("unavailable", "The provider store is blocked by another tab"));
  });
}

function errorName(error: unknown): string | null {
  return typeof error === "object" && error !== null && "name" in error && typeof (error as { name: unknown }).name === "string" ? (error as { name: string }).name : null;
}

/** IndexedDB reports its own failures as DOMExceptions; anything else thrown inside a transaction is application logic. */
export function isStorageException(error: unknown): boolean {
  return error instanceof ProviderStorageError || (typeof DOMException !== "undefined" && error instanceof DOMException);
}

function isQuotaError(error: unknown): boolean {
  return typeof error === "object" && error !== null && "name" in error && (error as { name: string }).name === "QuotaExceededError";
}

export function createIndexedDbProviderPersistence(): ProviderPersistence {
  let database: Promise<IDBDatabase> | null = null;
  // Records cached at a known revision, so an unchanged revision needs only the small meta read.
  let cache: { revision: number; records: Record<string, ProviderRecord> } | null = null;
  // Another tab deleting or upgrading the database must not be blocked by this connection; the next call reopens it.
  // 5.0.5.7 (sync.storage diagnosis): a failed open is not cached (it used to fail every later call until a reload), and a
  // connection the browser closed (iPadOS closes IndexedDB connections of a backgrounded web app: "onclose") is reopened.
  const forget = () => { database = null; cache = null; };
  const db = () => (database ??= openProviderDatabase().then(handle => {
    handle.onversionchange = () => { handle.close(); forget(); };
    handle.onclose = forget;
    return handle;
  }, error => { forget(); throw error; }));

  async function transact(updater: ((state: ProviderState) => ProviderState) | null, reopened = false): Promise<ProviderState> {
    const handle = await db();
    let transaction: IDBTransaction;
    try {
      transaction = handle.transaction([META_STORE, RECORD_STORE], updater ? "readwrite" : "readonly");
    } catch (error) {
      // The connection is closing or closed (InvalidStateError). Nothing ran yet, so one retry on a new connection is safe.
      forget();
      if (!reopened && errorName(error) === "InvalidStateError") return transact(updater, true);
      throw new ProviderStorageError("unavailable", "The provider store connection was closed");
    }
    return new Promise<ProviderState>((resolve, reject) => {
      const metaStore = transaction.objectStore(META_STORE);
      const recordStore = transaction.objectStore(RECORD_STORE);
      let result: ProviderState | null = null;
      let failure: unknown = null;
      transaction.oncomplete = () => (result ? resolve(result) : reject(failure ?? new ProviderStorageError("corrupt", "no state")));
      transaction.onerror = () => { failure = transaction.error; };
      // An exception from the updater (application logic, not storage) is passed on unchanged: before 5.0.5.7 it was
      // reported as "The provider store write was aborted", i.e. as a storage failure.
      transaction.onabort = () => reject(failure instanceof ProviderStorageError ? failure
        : failure !== null && !isStorageException(failure) ? failure
        : isQuotaError(transaction.error ?? failure) ? new ProviderStorageError("quota", "Device storage is full")
        : new ProviderStorageError("unavailable", "The provider store write was aborted"));
      const metaRequest = metaStore.get(META_KEY);
      metaRequest.onsuccess = () => {
        const raw = metaRequest.result as unknown;
        if (raw !== undefined && !isProviderMeta(raw)) { failure = new ProviderStorageError("corrupt", "The provider store has an unknown format"); transaction.abort(); return; }
        const meta = raw === undefined ? null : withDefaults(raw);
        const continueWith = (records: Record<string, ProviderRecord>) => {
          const current: ProviderState = meta ? { ...meta, records } : emptyProviderState();
          cache = { revision: current.revision, records };
          if (!updater) { result = current; return; }
          let next: ProviderState;
          try { next = updater(current); } catch (error) { failure = error; transaction.abort(); return; }
          if (next.revision === current.revision) { result = current; return; }
          for (const [id, record] of Object.entries(next.records)) if (records[id] !== record) recordStore.put(record);
          for (const id of Object.keys(records)) if (!(id in next.records)) recordStore.delete(id);
          const { records: nextRecords, ...nextMeta } = next;
          metaStore.put(nextMeta, META_KEY);
          cache = { revision: next.revision, records: nextRecords };
          result = next;
        };
        if (meta && cache && cache.revision === meta.revision) { continueWith(cache.records); return; }
        const all = recordStore.getAll();
        all.onsuccess = () => {
          const records: Record<string, ProviderRecord> = {};
          for (const record of all.result as ProviderRecord[]) records[record.id] = record;
          continueWith(records);
        };
      };
    });
  }

  return {
    durable: true,
    close() { void database?.then(handle => handle.close()).catch(() => undefined); database = null; cache = null; },
    async load() { return transact(null); },
    async update(updater) {
      try {
        return await transact(updater);
      } catch (error) {
        if (!(error instanceof ProviderStorageError) || error.reason !== "quota") throw error;
        // Free rebuildable provider cache, then retry the same update once. Personal data is never evicted.
        cache = null;
        await transact(state => ({ ...evictRebuildableCache(state), revision: state.revision + 1 }));
        return transact(updater);
      }
    },
  };
}

/**
 * Reads the stored provider data without validating it, for the recovery download offered when the store cannot be
 * loaded (unknown format or corruption). Read-only: nothing is changed or deleted.
 */
export async function readRawProviderData(): Promise<string | null> {
  if (typeof indexedDB === "undefined") return null;
  return new Promise(resolve => {
    const request = indexedDB.open(PROVIDER_DATABASE_NAME);
    request.onerror = () => resolve(null);
    request.onsuccess = () => {
      const handle = request.result;
      if (!handle.objectStoreNames.contains(META_STORE) || !handle.objectStoreNames.contains(RECORD_STORE)) { handle.close(); resolve(null); return; }
      const transaction = handle.transaction([META_STORE, RECORD_STORE], "readonly");
      const meta = transaction.objectStore(META_STORE).get(META_KEY);
      const records = transaction.objectStore(RECORD_STORE).getAll();
      transaction.oncomplete = () => { handle.close(); resolve(JSON.stringify({ database: PROVIDER_DATABASE_NAME, meta: meta.result ?? null, records: records.result ?? [] })); };
      transaction.onerror = () => { handle.close(); resolve(null); };
    };
  });
}

/** Storage estimate for the Canvas page (bytes used/quota for the whole origin, when the browser reports it). */
export async function estimateProviderStorage(): Promise<{ usage: number; quota: number; persisted: boolean } | null> {
  if (typeof navigator === "undefined" || !navigator.storage?.estimate) return null;
  try {
    const estimate = await navigator.storage.estimate();
    const persisted = navigator.storage.persisted ? await navigator.storage.persisted() : false;
    return { usage: estimate.usage ?? 0, quota: estimate.quota ?? 0, persisted };
  } catch { return null; }
}

/** Asks the browser to keep this site's data under storage pressure (best effort; Safari may decline). */
export async function requestPersistentProviderStorage(): Promise<boolean> {
  try { return navigator.storage?.persist ? await navigator.storage.persist() : false; } catch { return false; }
}

/** IndexedDB when the browser offers it; otherwise an in-memory store (data then lasts for this session only). */
export function createDefaultProviderPersistence(): ProviderPersistence {
  return typeof indexedDB === "undefined" ? createMemoryProviderPersistence() : createIndexedDbProviderPersistence();
}

/** Deletes the provider database (explicit, user-confirmed "remove Canvas data from this device" only). */
export async function deleteProviderDatabase(): Promise<boolean> {
  if (typeof indexedDB === "undefined") return false;
  return new Promise(resolve => {
    const request = indexedDB.deleteDatabase(PROVIDER_DATABASE_NAME);
    request.onsuccess = () => resolve(true);
    request.onerror = () => resolve(false);
    request.onblocked = () => resolve(false);
  });
}
