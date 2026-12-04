import { afterEach, describe, expect, it } from "vitest";
import {
  activeLayoutOf, addWidget, columnsFor, configureWidget, createDefaultStore, createLayout, deleteLayout, duplicateLayout, duplicateWidget,
  exportLayouts, importLayouts, LIMITS, moveWidget, parseDashboardStore, removeWidget, renameLayout, replaceLayout, resetLayout, resizeWidget,
  restoreSnapshot, saveSnapshot, spanFor, switchLayout, switchMode, type DashboardLayout, type DashboardStore,
} from "./dashboard-model";
import { MAX_NOTE_TEXT, WIDGET_DEFINITIONS, defaultConfig, sanitizeWidgetConfig, searchWidgets, widgetDefinition } from "./dashboard-widgets";
import { DASHBOARD_BACKUP_KEY, DASHBOARD_KEY, DASHBOARD_UNREADABLE_KEY, loadDashboardStore, saveDashboardStore } from "./dashboard-storage";

const NOW = "2026-12-04T15:00:00.000Z";
let counter = 0;
const ids = () => "id" + (++counter).toString(36);
const fresh = (): DashboardStore => createDefaultStore(NOW, ids);
const json = (value: unknown) => JSON.parse(JSON.stringify(value));

describe("widget registry", () => {
  it("covers every required category with descriptions, sources and at least one size", () => {
    for (const category of ["academic", "calendar", "tasks", "visual", "text", "lists", "time", "custom"]) expect(WIDGET_DEFINITIONS.some(item => item.category === category), category).toBe(true);
    for (const definition of WIDGET_DEFINITIONS) {
      expect(definition.description.length).toBeGreaterThan(10);
      expect(definition.sources.length).toBeGreaterThan(0);
      expect(definition.sizes).toContain(definition.defaultSize);
    }
    const sizes = new Set(WIDGET_DEFINITIONS.flatMap(item => item.sizes));
    expect([...sizes].sort()).toEqual(["large", "medium", "small", "wide"]);
    expect(new Set(WIDGET_DEFINITIONS.map(item => item.type)).size).toBe(WIDGET_DEFINITIONS.length);
  });
  it("searches by words across name, description and sources, within a category", () => {
    expect(searchWidgets("countdown").map(item => item.type)).toContain("countdown");
    expect(searchWidgets("canvas grade").map(item => item.type)).toContain("grades");
    expect(searchWidgets("", "calendar").every(item => item.category === "calendar")).toBe(true);
    expect(searchWidgets("zzzz-nothing")).toEqual([]);
  });
  it("keeps only known, valid settings (untrusted input)", () => {
    const note = widgetDefinition("note")!;
    const clean = sanitizeWidgetConfig(note, { title: "x".repeat(500), text: "y".repeat(MAX_NOTE_TEXT + 10), script: "alert(1)", __proto__: { polluted: true } });
    expect(Object.keys(clean).sort()).toEqual(["text", "title"]);
    expect((clean.text as string).length).toBe(MAX_NOTE_TEXT);
    expect((clean.title as string).length).toBe(120);
    const list = sanitizeWidgetConfig(widgetDefinition("custom-list")!, { items: [{ id: "a", text: "Safe", url: "https://example.edu/x" }, { id: "b", text: "Bad", url: "javascript:alert(1)" }, { id: "a", text: "duplicate id" }, { text: "no id" }] });
    expect(list.items).toEqual([{ id: "a", text: "Safe", url: "https://example.edu/x" }, { id: "b", text: "Bad" }]);
    const countdown = sanitizeWidgetConfig(widgetDefinition("countdown")!, { target: "drop-tables", date: "not a date" });
    expect(countdown).toMatchObject({ target: "next-deadline", date: "" });
    expect(sanitizeWidgetConfig(widgetDefinition("schedule")!, { limit: 9999 })).toMatchObject({ limit: 5 });
  });
});

describe("layouts: add, remove, move, resize, configure (each returns a new layout)", () => {
  it("adds instances with defaults; single-instance widgets are not added twice", () => {
    const store = fresh();
    const layout = activeLayoutOf(store);
    const added = addWidget(layout, "note", NOW, ids, "large");
    expect(added.widgets.at(-1)).toMatchObject({ type: "note", size: "large", config: defaultConfig(widgetDefinition("note")!) });
    expect(layout.widgets).not.toBe(added.widgets);
    const twice = addWidget(added, "note", NOW, ids);
    expect(twice.widgets.filter(item => item.type === "note")).toHaveLength(2);
    expect(addWidget(layout, "today", NOW, ids)).toBe(layout); // the Normal template already has Today (single instance)
    expect(addWidget(layout, "not-a-widget", NOW, ids)).toBe(layout);
  });
  it("moves, resizes (only to supported sizes) and removes by instance id", () => {
    const layout = activeLayoutOf(fresh());
    const [first, second] = layout.widgets;
    const moved = moveWidget(layout, first.id, 1, NOW);
    expect(moved.widgets.slice(0, 2).map(item => item.id)).toEqual([second.id, first.id]);
    expect(moveWidget(layout, first.id, 99, NOW).widgets.at(-1)!.id).toBe(first.id);
    const today = layout.widgets.find(item => item.type === "today")!;
    expect(resizeWidget(layout, today.id, "large", NOW)).toBe(layout); // Today supports small and medium only
    expect(resizeWidget(layout, today.id, "medium", NOW).widgets.find(item => item.id === today.id)!.size).toBe("medium");
    const removed = removeWidget(layout, first.id, NOW);
    expect(removed.widgets.some(item => item.id === first.id)).toBe(false);
    expect(removed.widgets).toHaveLength(layout.widgets.length - 1);
  });
  it("configures one instance without touching another instance of the same type", () => {
    let layout = activeLayoutOf(fresh());
    layout = addWidget(addWidget(layout, "note", NOW, ids), "note", NOW, ids);
    const [a, b] = layout.widgets.filter(item => item.type === "note");
    const configured = configureWidget(layout, a.id, { config: { text: "Only A" }, title: "Plan A" }, NOW);
    expect(configured.widgets.find(item => item.id === a.id)).toMatchObject({ title: "Plan A", config: { text: "Only A" } });
    expect(configured.widgets.find(item => item.id === b.id)).toEqual(b);
    const copy = duplicateWidget(configured, a.id, NOW, ids);
    const copies = copy.widgets.filter(item => item.config.text === "Only A");
    expect(copies).toHaveLength(2);
    expect(new Set(copies.map(item => item.id)).size).toBe(2);
  });
  it("is bounded: at most 40 widgets in a layout", () => {
    let layout: DashboardLayout = { ...activeLayoutOf(fresh()), widgets: [] };
    for (let index = 0; index < 45; index += 1) layout = addWidget(layout, "note", NOW, ids);
    expect(layout.widgets).toHaveLength(LIMITS.widgetsPerLayout);
  });
});

describe("saved layouts and modes", () => {
  it("starts with one layout per mode (Normal, Study, Exam Prep) built from the mode's starting arrangement", () => {
    const store = fresh();
    expect(store.layouts.map(item => item.mode)).toEqual(["normal", "study", "exam"]);
    expect(activeLayoutOf(store).mode).toBe("normal");
    expect(store.layouts.find(item => item.mode === "exam")!.widgets.some(item => item.type === "exam-prep")).toBe(true);
    expect(store.layouts.find(item => item.mode === "study")!.widgets.some(item => item.type === "study-queue")).toBe(true);
  });
  it("switching modes changes which layout is shown, never a layout's contents", () => {
    const store = fresh();
    const before = json(store.layouts);
    const study = switchMode(store, "study");
    expect(activeLayoutOf(study).mode).toBe("study");
    expect(study.layouts).toEqual(before);
    expect(activeLayoutOf(switchMode(study, "normal")).id).toBe(activeLayoutOf(store).id);
  });
  it("duplicates deeply (new ids) and the original stays unchanged when the copy is edited", () => {
    const store = fresh();
    const original = activeLayoutOf(store);
    const snapshotOfOriginal = json(original);
    const withCopy = duplicateLayout(store, original.id, "My week", NOW, ids);
    const copy = activeLayoutOf(withCopy);
    expect(copy.id).not.toBe(original.id);
    expect(copy.name).toBe("My week");
    expect(copy.widgets.map(item => item.type)).toEqual(original.widgets.map(item => item.type));
    expect(copy.widgets.some(item => original.widgets.some(other => other.id === item.id))).toBe(false);
    const edited = replaceLayout(withCopy, removeWidget(copy, copy.widgets[0].id, NOW));
    expect(edited.layouts.find(item => item.id === original.id)).toEqual(snapshotOfOriginal);
  });
  it("creates, renames, switches and deletes layouts; the last layout of a mode cannot be deleted", () => {
    let store = createLayout(fresh(), "study", "Blank study", "blank", NOW, ids);
    const created = activeLayoutOf(store);
    expect(created).toMatchObject({ mode: "study", name: "Blank study", widgets: [] });
    store = renameLayout(store, created.id, "  Finals week  ", NOW);
    expect(store.layouts.find(item => item.id === created.id)!.name).toBe("Finals week");
    expect(renameLayout(store, created.id, "   ", NOW)).toBe(store);
    const normal = store.layouts.find(item => item.mode === "normal")!;
    expect(deleteLayout(store, normal.id, NOW, ids)).toBe(store);
    const deleted = deleteLayout(store, created.id, NOW, ids);
    expect(deleted.layouts.some(item => item.id === created.id)).toBe(false);
    expect(activeLayoutOf(switchMode(deleted, "study")).mode).toBe("study");
    // A deleted layout can be restored from its snapshot.
    const snapshot = deleted.snapshots.find(item => item.layoutId === created.id && item.reason === "before-delete")!;
    expect(restoreSnapshot(deleted, snapshot.id, NOW, ids).layouts.some(item => item.id === created.id)).toBe(true);
    expect(switchLayout(store, created.id).activeMode).toBe("study");
  });
  it("reset returns to the mode's starting arrangement and keeps the previous arrangement restorable", () => {
    let store = fresh();
    const layout = activeLayoutOf(store);
    store = replaceLayout(store, { ...layout, widgets: layout.widgets.slice(0, 1) });
    const reset = resetLayout(store, layout.id, NOW, ids);
    expect(activeLayoutOf(reset).widgets.map(item => item.type)).toEqual(layout.widgets.map(item => item.type));
    const snapshot = reset.snapshots.find(item => item.reason === "before-reset")!;
    expect(snapshot.widgets).toHaveLength(1);
    const restored = restoreSnapshot(reset, snapshot.id, NOW, ids);
    expect(activeLayoutOf(restored).widgets).toHaveLength(1);
    expect(restored.snapshots.some(item => item.reason === "before-restore")).toBe(true);
  });
  it("keeps at most 10 snapshots per layout", () => {
    let store = fresh();
    for (let index = 0; index < 15; index += 1) store = saveSnapshot(store, store.layouts[0].id, "manual", NOW, ids);
    expect(store.snapshots.filter(item => item.layoutId === store.layouts[0].id)).toHaveLength(LIMITS.snapshotsPerLayout);
  });
});

describe("responsive grid", () => {
  it("chooses columns from the available width and never exceeds the preference", () => {
    expect(columnsFor(1100, "auto")).toBe(4);
    expect(columnsFor(760, "auto")).toBe(3);
    expect(columnsFor(560, "auto")).toBe(2);
    expect(columnsFor(320, "auto")).toBe(1);
    expect(columnsFor(1100, 2)).toBe(2);
    expect(columnsFor(560, 4)).toBe(2);
  });
  it("maps size classes to spans clamped to the available columns", () => {
    expect(spanFor("small", 4)).toEqual({ columns: 1, rows: 1 });
    expect(spanFor("medium", 4)).toEqual({ columns: 1, rows: 2 });
    expect(spanFor("wide", 4)).toEqual({ columns: 2, rows: 1 });
    expect(spanFor("large", 4)).toEqual({ columns: 2, rows: 2 });
    expect(spanFor("large", 1)).toEqual({ columns: 1, rows: 2 });
  });
});

describe("validation of stored, imported and restored data (untrusted)", () => {
  it("round-trips a store exactly", () => {
    const store = fresh();
    expect(parseDashboardStore(json(store), NOW, ids)).toEqual({ store, problems: [] });
  });
  it("keeps an unknown widget (and its settings) as unavailable instead of dropping it", () => {
    const store = json(fresh());
    store.layouts[0].widgets.push({ id: "future", type: "future-widget", size: "wide", config: { option: 1 } });
    const parsed = parseDashboardStore(store, NOW, ids)!;
    expect(parsed.store.layouts[0].widgets.find((item: { id: string }) => item.id === "future")).toEqual({ id: "future", type: "future-widget", size: "wide", config: { option: 1 } });
    expect(parsed.problems.join(" ")).toMatch(/not available in this version; it is kept/);
  });
  it("repairs what it can: bad sizes, duplicate ids, missing modes and active layouts; drops unreadable entries", () => {
    const store = json(fresh());
    store.layouts = store.layouts.filter((item: { mode: string }) => item.mode !== "exam");
    store.layouts[0].widgets[0].size = "gigantic";
    store.layouts[0].widgets[1].id = store.layouts[0].widgets[0].id;
    store.layouts[0].widgets.push("not an object", { type: "<script>" });
    store.activeLayout = { normal: "missing" };
    const parsed = parseDashboardStore(store, NOW, ids)!;
    const normal = parsed.store.layouts[0];
    expect(normal.widgets).toHaveLength(store.layouts[0].widgets.length - 2);
    expect(new Set(normal.widgets.map((item: { id: string }) => item.id)).size).toBe(normal.widgets.length);
    expect(parsed.store.layouts.some((item: { mode: string }) => item.mode === "exam")).toBe(true);
    expect(parsed.store.activeLayout.normal).toBe(normal.id);
    expect(parsed.problems.length).toBeGreaterThanOrEqual(3);
  });
  it("is not a dashboard: null (the caller keeps the text aside)", () => {
    for (const bad of [null, "text", [], { format: "other" }, { format: "northstar-dashboard", schemaVersion: 2, layouts: [] }]) expect(parseDashboardStore(bad, NOW, ids)).toBeNull();
  });
  it("exports layouts only (no academic records) and imports them as new layouts", () => {
    const store = fresh();
    const text = exportLayouts(store, [store.layouts[0].id], NOW);
    expect(text).not.toMatch(/assignments|gradeItems|snapshot/);
    const result = importLayouts(store, text, NOW, ids);
    if ("error" in result) throw new Error(result.error);
    expect(result.imported).toBe(1);
    const imported = result.store.layouts.at(-1)!;
    expect(imported.id).not.toBe(store.layouts[0].id);
    expect(imported.name).toBe("Everyday (imported)");
    expect(result.store.layouts.slice(0, 3)).toEqual(store.layouts);
    expect(importLayouts(store, "{", NOW, ids)).toEqual({ error: "The file is not valid JSON." });
    expect(importLayouts(store, JSON.stringify({ format: "other" }), NOW, ids)).toMatchObject({ error: expect.stringMatching(/not a NORTHSTAR dashboard layout file/) });
  });
});

describe("persistence and recovery (localStorage)", () => {
  const memory = new Map<string, string>();
  let failWrites = false;
  (globalThis as { window?: unknown }).window = { localStorage: {
    getItem: (key: string) => memory.get(key) ?? null,
    setItem: (key: string, value: string) => { if (failWrites) throw new Error("QuotaExceededError"); memory.set(key, value); },
    removeItem: (key: string) => { memory.delete(key); },
  } };
  afterEach(() => { memory.clear(); failWrites = false; });

  it("starts from the templates, saves with read-back, and loads exactly what was saved", () => {
    const first = loadDashboardStore(NOW);
    expect(first.status).toBe("new");
    const saved = saveDashboardStore(first.store, first.store.revision, NOW);
    expect(saved.ok).toBe(true);
    const loaded = loadDashboardStore(NOW);
    expect(loaded.status).toBe("loaded");
    if (saved.ok) expect(loaded.store).toEqual(saved.store);
  });
  it("keeps the previous copy as a backup and recovers from it when the saved copy is unreadable", () => {
    const start = loadDashboardStore(NOW).store;
    const one = saveDashboardStore(start, 0, NOW);
    if (!one.ok) throw new Error("save");
    const changed = { ...one.store, activeMode: "exam" as const };
    const two = saveDashboardStore(changed, one.store.revision, NOW);
    if (!two.ok) throw new Error("save");
    expect(JSON.parse(memory.get(DASHBOARD_BACKUP_KEY)!).revision).toBe(one.store.revision);
    memory.set(DASHBOARD_KEY, "{corrupted");
    const recovered = loadDashboardStore(NOW);
    expect(recovered.status).toBe("recovered");
    expect(recovered.store.revision).toBe(one.store.revision);
    expect(memory.get(DASHBOARD_UNREADABLE_KEY)).toBe("{corrupted"); // kept aside, not deleted
  });
  it("never reports success for a failed write, and leaves the previous text in place", () => {
    const start = loadDashboardStore(NOW).store;
    const one = saveDashboardStore(start, 0, NOW);
    if (!one.ok) throw new Error("save");
    const before = memory.get(DASHBOARD_KEY);
    failWrites = true;
    expect(saveDashboardStore({ ...one.store, activeMode: "study" }, one.store.revision, NOW)).toEqual({ ok: false, reason: "write-failed" });
    expect(memory.get(DASHBOARD_KEY)).toBe(before);
  });
  it("refuses to overwrite a newer revision saved by another tab and returns it instead", () => {
    const start = loadDashboardStore(NOW).store;
    const tabA = saveDashboardStore(start, 0, NOW);
    if (!tabA.ok) throw new Error("save");
    const tabB = saveDashboardStore({ ...tabA.store, activeMode: "study" }, tabA.store.revision, NOW);
    if (!tabB.ok) throw new Error("save");
    const late = saveDashboardStore({ ...tabA.store, activeMode: "exam" }, tabA.store.revision, NOW);
    expect(late).toMatchObject({ ok: false, reason: "newer-elsewhere" });
    if (!late.ok && late.reason === "newer-elsewhere") expect(late.newer.activeMode).toBe("study");
  });
});
