import { afterEach, describe, expect, it } from "vitest";
import { createIndexedDbProviderPersistence, isStorageException, ProviderStorageError } from "./provider-persistence";

/**
 * 5.0.5.7 sync.storage diagnosis. A minimal in-memory IndexedDB (only what provider-persistence.ts uses) that can
 * (a) fail the first open, (b) report a closed connection the way iPadOS does after a web app was in the background,
 * (c) run an updater that throws. Each case failed (or was mislabelled) before the fix.
 */
type Listener = (() => void) | null;
interface FakeDb { closing: boolean; onclose: Listener; onversionchange: Listener; objectStoreNames: { contains(): boolean }; transaction(names: string[], mode: string): unknown; close(): void; createObjectStore(): void }

function fakeIndexedDb(options: { failOpens?: number } = {}) {
  const stores: Record<string, Map<string, unknown>> = { meta: new Map(), records: new Map() };
  const handles: FakeDb[] = [];
  let opens = 0;
  const later = (fn: () => void) => setTimeout(fn, 0);
  const makeDb = (): FakeDb => {
    const db: FakeDb = {
      closing: false, onclose: null, onversionchange: null,
      objectStoreNames: { contains: () => true }, createObjectStore() { /* stores exist */ },
      close() { db.closing = true; },
      transaction() {
        if (db.closing) throw new DOMException("The database connection is closing.", "InvalidStateError");
        let pending = 0, aborted = false, finished = false;
        const writes: Array<() => void> = [];
        const tx = {
          error: null as unknown, oncomplete: null as Listener, onerror: null as Listener, onabort: null as Listener,
          abort() { if (finished) return; aborted = true; finished = true; later(() => tx.onabort?.()); },
          objectStore(name: string) {
            const store = stores[name];
            const request = <T,>(read: () => T) => {
              const req = { result: undefined as T | undefined, onsuccess: null as Listener };
              pending += 1;
              later(() => { if (aborted) return; req.result = read(); req.onsuccess?.(); pending -= 1; settle(); });
              return req;
            };
            return {
              get: (key: string) => request(() => store.get(key)),
              getAll: () => request(() => [...store.values()]),
              put: (value: { id?: string }, key?: string) => { writes.push(() => store.set(key ?? value.id!, structuredClone(value))); },
              delete: (key: string) => { writes.push(() => store.delete(key)); },
            };
          },
        };
        const settle = () => { if (pending === 0 && !aborted && !finished) { finished = true; for (const write of writes) write(); later(() => tx.oncomplete?.()); } };
        return tx;
      },
    };
    handles.push(db);
    return db;
  };
  const api = {
    open() {
      const req = { result: undefined as FakeDb | undefined, onsuccess: null as Listener, onerror: null as Listener, onblocked: null as Listener, onupgradeneeded: null as Listener };
      later(() => { opens += 1; if (opens <= (options.failOpens ?? 0)) { req.onerror?.(); return; } req.result = makeDb(); req.onsuccess?.(); });
      return req;
    },
  };
  return { api, handles, opens: () => opens };
}

const original = (globalThis as { indexedDB?: unknown }).indexedDB;
afterEach(() => { (globalThis as { indexedDB?: unknown }).indexedDB = original; });

describe("provider store persistence: failures are recovered or reported as what they are (5.0.5.7)", () => {
  it("a failed open is not cached: the next call opens the database again", async () => {
    const fake = fakeIndexedDb({ failOpens: 1 });
    (globalThis as { indexedDB?: unknown }).indexedDB = fake.api;
    const persistence = createIndexedDbProviderPersistence();
    await expect(persistence.load()).rejects.toBeInstanceOf(ProviderStorageError);
    const state = await persistence.load();
    expect(state.revision).toBe(0);
    expect(fake.opens()).toBe(2);
  });

  it("a connection the browser closed (InvalidStateError) is reopened once and the write still lands", async () => {
    const fake = fakeIndexedDb();
    (globalThis as { indexedDB?: unknown }).indexedDB = fake.api;
    const persistence = createIndexedDbProviderPersistence();
    await persistence.load();
    fake.handles[0].closing = true; // iPadOS closed the connection while the app was in the background; no onclose yet
    const next = await persistence.update(state => ({ ...state, revision: state.revision + 1 }));
    expect(next.revision).toBe(1);
    expect(fake.handles.length).toBe(2);
    expect((await persistence.load()).revision).toBe(1);
  });

  it("onclose drops the closed connection before it is used again", async () => {
    const fake = fakeIndexedDb();
    (globalThis as { indexedDB?: unknown }).indexedDB = fake.api;
    const persistence = createIndexedDbProviderPersistence();
    await persistence.load();
    fake.handles[0].closing = true;
    fake.handles[0].onclose?.();
    await persistence.load();
    expect(fake.handles.length).toBe(2);
  });

  it("an application error inside an update is passed on unchanged, not called a storage failure", async () => {
    const fake = fakeIndexedDb();
    (globalThis as { indexedDB?: unknown }).indexedDB = fake.api;
    const persistence = createIndexedDbProviderPersistence();
    const failure = await persistence.update(() => { throw new TypeError("mapping bug"); }).catch(error => error);
    expect(failure).toBeInstanceOf(TypeError);
    expect(isStorageException(failure)).toBe(false);
    expect((await persistence.load()).revision).toBe(0);
  });

  it("storage failures are still storage failures", () => {
    expect(isStorageException(new ProviderStorageError("quota", "full"))).toBe(true);
    expect(isStorageException(new DOMException("x", "QuotaExceededError"))).toBe(true);
    expect(isStorageException(new RangeError("x"))).toBe(false);
  });
});
