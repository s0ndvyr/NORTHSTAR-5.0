import { describe, expect, it } from "vitest";
import { restorePremigration, runMigration, type MigrationPlan, type TextStore } from "./migration-procedure";

const V1 = '{"v":1,"note":"é😀  original"}';
const V2 = '{"v":2,"note":"é😀  original"}';

class Store implements TextStore {
  data = new Map<string, string>();
  writes: string[] = [];
  /** Throw on writes to these keys; or, with corruptKey, store a different value silently. */
  failKeys = new Set<string>();
  corruptKey: string | null = null;
  setItem(key: string, value: string) {
    if (this.failKeys.has(key)) throw new DOMException("quota", "QuotaExceededError");
    this.writes.push(key);
    const corrupt = key === this.corruptKey;
    if (corrupt) this.corruptKey = null; // corrupt only the first write to this key
    this.data.set(key, corrupt ? value.slice(0, -3) : value);
  }
  getItem(key: string) { return this.data.get(key) ?? null; }
}

const plan: MigrationPlan = {
  storageKey: "main",
  premigrationKey: "pre",
  convert: text => (text === V1 ? V2 : null),
  verify: (converted, source) => converted === V2 && source === V1
};

function seeded() { const store = new Store(); store.data.set("main", V1); store.data.set("attachments-untouched", "bytes"); return store; }

describe("archive-first migration procedure (procedure level; wired-path tests: workspace-upgrade.test.ts)", () => {
  it("T-M6: archives the exact v1 text, then writes v2, in that order", () => {
    const store = seeded();
    expect(runMigration(store, plan)).toBe("migrated");
    expect(store.writes).toEqual(["pre", "main"]);
    expect(store.getItem("pre")).toBe(V1);
    expect(store.getItem("main")).toBe(V2);
  });

  it("T-M5: nothing is written when there is nothing to migrate or the text is not convertible", () => {
    const empty = new Store();
    expect(runMigration(empty, plan)).toBe("nothing-to-migrate");
    expect(empty.writes).toEqual([]);
    const other = new Store(); other.data.set("main", "{damaged");
    expect(runMigration(other, plan)).toBe("not-convertible");
    expect(other.writes).toEqual([]);
    expect(other.getItem("main")).toBe("{damaged");
  });

  it("refuses to write anything when the reversibility check fails", () => {
    const store = seeded();
    expect(runMigration(store, { ...plan, verify: () => false })).toBe("verification-failed");
    expect(store.writes).toEqual([]);
  });

  it("T-M7: an archive failure (quota) blocks the v2 write and leaves v1 untouched", () => {
    const store = seeded(); store.failKeys.add("pre");
    expect(runMigration(store, plan)).toBe("archive-failed");
    expect(store.getItem("main")).toBe(V1);
    expect(store.getItem("pre")).toBeNull();
  });

  it("T-M7: a silently corrupted archive write also blocks the v2 write", () => {
    const store = seeded(); store.corruptKey = "pre";
    expect(runMigration(store, plan)).toBe("archive-failed");
    expect(store.getItem("main")).toBe(V1);
  });

  it("T-M8: an interrupted v2 write leaves v1 readable, and a retry then succeeds", () => {
    const store = seeded(); store.failKeys.add("main");
    expect(runMigration(store, plan)).toBe("write-failed");
    expect(store.getItem("main")).toBe(V1);
    store.failKeys.clear();
    expect(runMigration(store, plan)).toBe("migrated");
    expect(store.getItem("main")).toBe(V2);
  });

  it("T-M9: a failed read-back restores the exact v1 text", () => {
    const store = seeded(); store.corruptKey = "main";
    expect(runMigration(store, plan)).toBe("restored-after-failed-readback");
    expect(store.getItem("main")).toBe(V1);
  });

  it("T-M9: if the restore also fails, the outcome says so and the exact original is still in the pre-migration copy", () => {
    const store = seeded();
    const realSet = store.setItem.bind(store);
    let mainWrites = 0;
    store.setItem = (key, value) => { if (key === "main" && ++mainWrites >= 1) { store.data.set(key, value.slice(0, -3)); store.writes.push(key); return; } realSet(key, value); };
    expect(runMigration(store, plan)).toBe("restore-failed");
    expect(store.getItem("pre")).toBe(V1);
  });

  it("T-M13: restore returns the exact original text, and reports nothing when no copy exists", () => {
    const store = seeded();
    expect(restorePremigration(store, plan)).toBeNull();
    runMigration(store, plan);
    expect(restorePremigration(store, plan)).toBe(V1);
    expect(store.getItem("main")).toBe(V1);
    expect(store.getItem("pre")).toBe(V1);
  });

  it("T-M15 (text-store part): unrelated keys, such as attachment bookkeeping, are never written", () => {
    const store = seeded();
    runMigration(store, plan);
    expect(store.writes.every(key => key === "pre" || key === "main")).toBe(true);
    expect(store.getItem("attachments-untouched")).toBe("bytes");
  });
});
