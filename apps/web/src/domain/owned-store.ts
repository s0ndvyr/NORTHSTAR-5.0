/**
 * NORTHSTAR 5.0.7: persistence for NORTHSTAR-owned documents (the school schedule, the planner). One owner for the
 * pattern the academic calendar and appearance stores established, so every personal document gets the same guarantees:
 *   - saved as revision + 1 and read back (a failed or silently truncated write restores the previous text);
 *   - another tab's newer save is adopted, never overwritten ("newer-elsewhere");
 *   - a document saved by a newer NORTHSTAR is shown but never overwritten ("future");
 *   - unreadable text is kept aside once under its own key, never deleted.
 * Nothing here is ever sent to Canvas. Keys are registered in SOURCE-TREE-AND-PERSISTENCE-INVENTORY.md (NS-MIG-004).
 */
export interface OwnedDocument { revision: number; updatedAt: string; extra: Record<string, unknown> }
export interface OwnedStoreSpec<T extends OwnedDocument> {
  key: string;
  unreadableKey: string;
  /** What the student calls it in messages ("your school schedule"). */
  noun: string;
  empty: (now: string) => T;
  parse: (raw: unknown) => { document: T; problems: string[]; future: boolean } | null;
}
export type OwnedLoad<T> = { status: "loaded" | "new" | "future" | "recovered" | "storage-unavailable"; document: T; problems: string[] };
export type OwnedSave<T> = { ok: true; document: T } | { ok: false; reason: "newer-elsewhere"; newer: T } | { ok: false; reason: "unavailable" | "future" | "write-failed" };

function storage(): Storage | null {
  try { return typeof window !== "undefined" && window.localStorage ? window.localStorage : null; } catch { return null; }
}
const safeGet = (store: Storage, key: string) => { try { return store.getItem(key); } catch { return null; } };

export function ownedStore<T extends OwnedDocument>(spec: OwnedStoreSpec<T>) {
  const keepAside = (store: Storage, text: string) => { try { if (store.getItem(spec.unreadableKey) === null) store.setItem(spec.unreadableKey, text); } catch { /* reported by the caller */ } };
  const parse = (text: string) => { try { return spec.parse(JSON.parse(text)); } catch { return null; } };
  return {
    key: spec.key,
    load(now = new Date().toISOString()): OwnedLoad<T> {
      const store = storage();
      if (!store) return { status: "storage-unavailable", document: spec.empty(now), problems: [`Browser storage is not available: changes to ${spec.noun} last only for this visit.`] };
      const text = safeGet(store, spec.key);
      if (text === null) return { status: "new", document: spec.empty(now), problems: [] };
      const parsed = parse(text);
      if (!parsed) { keepAside(store, text); return { status: "recovered", document: spec.empty(now), problems: [`${spec.noun[0].toUpperCase() + spec.noun.slice(1)} could not be read. The unreadable text is kept aside on this device; nothing was deleted.`] }; }
      if (parsed.future) return { status: "future", document: parsed.document, problems: [`${spec.noun[0].toUpperCase() + spec.noun.slice(1)} was saved by a newer NORTHSTAR. It is shown, and changes here last only for this visit.`] };
      if (parsed.problems.length) keepAside(store, text);
      return { status: "loaded", document: parsed.document, problems: parsed.problems };
    },
    save(next: T, baseRevision: number, now = new Date().toISOString()): OwnedSave<T> {
      const store = storage();
      if (!store) return { ok: false, reason: "unavailable" };
      const previous = safeGet(store, spec.key);
      const current = previous === null ? null : parse(previous);
      if (current?.future) return { ok: false, reason: "future" };
      if (current && current.document.revision > baseRevision) return { ok: false, reason: "newer-elsewhere", newer: current.document };
      if (previous !== null && !current) keepAside(store, previous);
      const saved = { ...next, revision: Math.max(baseRevision, current?.document.revision ?? 0) + 1, updatedAt: now };
      const { extra, ...known } = saved;
      const text = JSON.stringify({ ...extra, ...known });
      try {
        store.setItem(spec.key, text);
        if (store.getItem(spec.key) !== text) throw new Error("read-back mismatch");
        return { ok: true, document: saved };
      } catch {
        try { if (previous !== null) store.setItem(spec.key, previous); else store.removeItem(spec.key); } catch { /* nothing more to do */ }
        return { ok: false, reason: "write-failed" };
      }
    },
  };
}
