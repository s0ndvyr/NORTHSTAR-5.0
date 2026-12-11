import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  APPEARANCE_KEY, APPEARANCE_UNREADABLE_KEY, LEGACY_THEME_KEY, defaultAppearance, loadAppearance, moveCourse, orderCourses, parseAppearanceStore,
  saveAppearance, serializeAppearance, setCourseColour, setCourseIcon, setCoursePinned, setTheme, type AppearanceStore,
} from "./appearance-store";

// 5.0.6.1 (owner decision D-6): personal course appearance and organization, never Canvas data.
const NOW = "2026-12-11T12:00:00.000Z";
let map: Map<string, string>;
let failWrites = false;
beforeEach(() => {
  map = new Map(); failWrites = false;
  vi.stubGlobal("window", { localStorage: {
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => { if (failWrites) throw new Error("QuotaExceededError"); map.set(key, value); },
    removeItem: (key: string) => { map.delete(key); },
  } });
});
afterEach(() => vi.unstubAllGlobals());

const valid = (patch: Record<string, unknown> = {}) => ({ format: "northstar-appearance", schemaVersion: 1, revision: 3, updatedAt: NOW, theme: "light", courses: { "c-1": { color: "teal", icon: "book", pinned: true } }, courseOrder: ["c-2", "c-1"], ...patch });

describe("parseAppearanceStore", () => {
  it("reads a valid store exactly", () => {
    const parsed = parseAppearanceStore(valid(), NOW)!;
    expect(parsed.problems).toEqual([]);
    expect(parsed.future).toBe(false);
    expect(parsed.store).toMatchObject({ theme: "light", revision: 3, courses: { "c-1": { color: "teal", icon: "book", pinned: true } }, courseOrder: ["c-2", "c-1"] });
  });

  it("rejects what is not an appearance store", () => {
    for (const raw of [null, 7, "x", [], {}, { format: "northstar-dashboard", schemaVersion: 1 }, { format: "northstar-appearance" }, { format: "northstar-appearance", schemaVersion: 0 }, { format: "northstar-appearance", schemaVersion: 1.5 }])
      expect(parseAppearanceStore(raw, NOW)).toBeNull();
  });

  it("drops only the invalid parts and says so", () => {
    const parsed = parseAppearanceStore(valid({ theme: "neon", courses: { "c-1": { color: "chartreuse", icon: "rocket", pinned: "yes" }, "bad id!": { pinned: true }, "c-3": "x", "c-4": { color: "rose" } }, courseOrder: ["c-1", "c-1", 5, "c-4"] }), NOW)!;
    expect(parsed.store.theme).toBe("midnight");
    expect(parsed.store.courses).toEqual({ "c-4": { color: "rose" } });
    expect(parsed.store.courseOrder).toEqual(["c-1", "c-4"]);
    expect(parsed.problems.length).toBeGreaterThanOrEqual(6);
  });

  it("keeps unknown fields from a later build, top-level and per course, and writes them back", () => {
    const parsed = parseAppearanceStore(valid({ worlds: { active: "nebula" }, courses: { "c-1": { pinned: true, art: "aurora" } } }), NOW)!;
    expect(parsed.store.extra).toEqual({ worlds: { active: "nebula" } });
    expect(parsed.store.courses["c-1"]).toEqual({ pinned: true, art: "aurora" });
    const again = parseAppearanceStore(JSON.parse(serializeAppearance(parsed.store)), NOW)!;
    expect(again.store).toEqual(parsed.store);
  });

  it("marks a newer schema as future (read, never written)", () => {
    expect(parseAppearanceStore(valid({ schemaVersion: 2 }), NOW)!.future).toBe(true);
  });
});

describe("pure edits", () => {
  const base = defaultAppearance(NOW);
  it("sets and clears colour, icon and pin without touching other courses", () => {
    let store = setCourseColour(base, "c-1", "amber");
    store = setCourseIcon(store, "c-1", "target");
    store = setCoursePinned(store, "c-2", true);
    expect(store.courses).toEqual({ "c-1": { color: "amber", icon: "target" }, "c-2": { pinned: true } });
    store = setCourseColour(store, "c-1", null); store = setCourseIcon(store, "c-1", null); store = setCoursePinned(store, "c-2", false);
    expect(store.courses).toEqual({});
  });
  it("refuses unknown values and invalid ids", () => {
    expect(setCourseColour(base, "c-1", "neon" as never)).toBe(base);
    expect(setCourseIcon(base, "c-1", "rocket" as never)).toBe(base);
    expect(setCoursePinned(base, "bad id!", true)).toBe(base);
    expect(setTheme(base, "sepia" as never)).toBe(base);
  });
  it("orders pinned first, then the chosen order, then the natural order", () => {
    const items = ["a", "b", "c", "d"].map(id => ({ id }));
    let store: AppearanceStore = { ...base, courseOrder: ["c", "a"] };
    expect(orderCourses(items, store).map(item => item.id)).toEqual(["c", "a", "b", "d"]);
    store = setCoursePinned(store, "d", true);
    expect(orderCourses(items, store).map(item => item.id)).toEqual(["d", "c", "a", "b"]);
  });
  it("moves within the same pin group, keeps ids that are not shown, and stops at the ends", () => {
    let store: AppearanceStore = { ...base, courseOrder: ["gone", "a", "b"] };
    const shown = () => orderCourses(["a", "b", "c"].map(id => ({ id })), store).map(item => item.id);
    store = moveCourse(store, shown(), "c", -1);
    expect(shown()).toEqual(["a", "c", "b"]);
    expect(store.courseOrder).toContain("gone");
    expect(moveCourse(store, shown(), "a", -1)).toBe(store);
    store = setCoursePinned(store, "b", true);
    expect(shown()).toEqual(["b", "a", "c"]);
    expect(moveCourse(store, shown(), "a", -1)).toBe(store); // a cannot pass the pinned b
  });
});

describe("persistence and migration", () => {
  it("with no store, starts from the 5.0.5.7 theme preference and leaves it in place", () => {
    map.set(LEGACY_THEME_KEY, "light");
    const loaded = loadAppearance(NOW);
    expect(loaded.status).toBe("new");
    expect(loaded.store.theme).toBe("light");
    expect(map.get(LEGACY_THEME_KEY)).toBe("light");
    expect(map.has(APPEARANCE_KEY)).toBe(false); // nothing is written just by opening the app
  });

  it("saves with read-back, keeps the old theme key in step, and round-trips", () => {
    const loaded = loadAppearance(NOW);
    const saved = saveAppearance(setCoursePinned(setTheme(loaded.store, "light"), "c-9", true), loaded.store.revision, NOW);
    expect(saved.ok).toBe(true);
    expect(map.get(LEGACY_THEME_KEY)).toBe("light");
    const again = loadAppearance(NOW);
    expect(again.status).toBe("loaded");
    expect(again.store).toMatchObject({ theme: "light", revision: 1, courses: { "c-9": { pinned: true } } });
  });

  it("an unreadable store is kept aside, defaults are shown, and the first save does not lose the original", () => {
    map.set(APPEARANCE_KEY, "{not json"); map.set(LEGACY_THEME_KEY, "light");
    const loaded = loadAppearance(NOW);
    expect(loaded.status).toBe("recovered");
    expect(loaded.store.theme).toBe("light");
    expect(map.get(APPEARANCE_UNREADABLE_KEY)).toBe("{not json");
    expect(saveAppearance(loaded.store, 0, NOW).ok).toBe(true);
    expect(map.get(APPEARANCE_UNREADABLE_KEY)).toBe("{not json");
  });

  it("a store with dropped parts keeps the original text aside before it is rewritten", () => {
    const text = JSON.stringify(valid({ courses: { "c-1": { color: "neon" } } }));
    map.set(APPEARANCE_KEY, text);
    expect(loadAppearance(NOW).problems.length).toBe(1);
    expect(map.get(APPEARANCE_UNREADABLE_KEY)).toBe(text);
  });

  it("a newer-schema store is shown but never overwritten", () => {
    const text = JSON.stringify(valid({ schemaVersion: 2 }));
    map.set(APPEARANCE_KEY, text);
    const loaded = loadAppearance(NOW);
    expect(loaded.status).toBe("future");
    expect(saveAppearance(setTheme(loaded.store, "midnight"), loaded.store.revision, NOW)).toEqual({ ok: false, reason: "future" });
    expect(map.get(APPEARANCE_KEY)).toBe(text);
  });

  it("another tab's newer save is adopted, never overwritten", () => {
    const first = loadAppearance(NOW);
    const other = saveAppearance(setCoursePinned(first.store, "c-1", true), 0, NOW);
    expect(other.ok).toBe(true);
    const mine = saveAppearance(setCourseColour(first.store, "c-2", "rose"), 0, NOW);
    expect(mine).toMatchObject({ ok: false, reason: "newer-elsewhere" });
    expect(loadAppearance(NOW).store.courses).toEqual({ "c-1": { pinned: true } });
  });

  it("a failed write restores the previous text and reports failure", () => {
    const saved = saveAppearance(setCoursePinned(defaultAppearance(NOW), "c-1", true), 0, NOW);
    expect(saved.ok).toBe(true);
    const before = map.get(APPEARANCE_KEY);
    failWrites = true;
    expect(saveAppearance(setCoursePinned(loadAppearance(NOW).store, "c-2", true), 1, NOW)).toEqual({ ok: false, reason: "write-failed" });
    failWrites = false;
    expect(map.get(APPEARANCE_KEY)).toBe(before);
  });

  it("preferences for a course that is missing, archived or concluded are kept and come back with it", () => {
    let store = setCourseColour(setCoursePinned(defaultAppearance(NOW), "canvas-course-77", true), "canvas-course-77", "violet");
    expect(saveAppearance(store, 0, NOW).ok).toBe(true);
    // The course is not in the current view (lost Canvas access): ordering ignores it, the store keeps it.
    store = loadAppearance(NOW).store;
    expect(orderCourses([{ id: "other" }], store).map(item => item.id)).toEqual(["other"]);
    const saved = saveAppearance(setTheme(store, "light"), store.revision, NOW);
    expect(saved.ok && saved.store.courses["canvas-course-77"]).toEqual({ pinned: true, color: "violet" });
  });

  it("without browser storage, defaults are used and nothing throws", () => {
    vi.stubGlobal("window", {});
    expect(loadAppearance(NOW).status).toBe("storage-unavailable");
    expect(saveAppearance(defaultAppearance(NOW), 0, NOW)).toEqual({ ok: false, reason: "unavailable" });
  });
});
