import { afterEach, describe, expect, it } from "vitest";
import {
  DEFAULT_PRESET, LAYOUT_PRESETS, LIMITS, activeLayoutOf, addWidget, arrangementOf, canReplaceWith, configureWidget, createDefaultStore, createLayoutFrom,
  discardLayoutChanges, duplicateLayout, editDraft, exportLayouts, gridGaps, hasUnsavedChanges, importLayouts, moveWidget, openPreset, parseDashboardStore,
  planResetToDefault, presetWidgets, removeWidget, replaceLayout, replaceWidget, replacementSize, resetLayoutToStarter, resetToDefault, resizeWidget,
  restoreVersion, saveLayoutAs, saveLayoutChanges, setLayoutMode, suggestSize, switchLayout, updateCardContent, workingLayout,
  type DashboardLayout, type DashboardStore,
} from "./dashboard-model";
import { DASHBOARD_KEY, loadDashboardStore, saveDashboardStore } from "./dashboard-storage";

// Phase 5.0.4.2 layout management (docs/5.0.4/LAYOUT-MANAGEMENT-5.0.4.2.md).
const NOW = "2026-12-05T10:00:00.000Z";
const LATER = "2026-12-05T11:00:00.000Z";
let counter = 0;
const ids = () => "id" + (++counter).toString(36);
const fresh = (): DashboardStore => createDefaultStore(NOW, ids);
const json = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;
const types = (layout: { widgets: { type: string }[] }) => layout.widgets.map(item => item.type);
const editActive = (store: DashboardStore, update: (layout: DashboardLayout) => DashboardLayout) => replaceLayout(store, editDraft(activeLayoutOf(store), update, LATER));
// Browser storage stand-in (the domain tests run without a browser), as in dashboard-model.test.ts.
const memory = new Map<string, string>();
(globalThis as { window?: unknown }).window = { localStorage: {
  getItem: (key: string) => memory.get(key) ?? null,
  setItem: (key: string, value: string) => { memory.set(key, value); },
  removeItem: (key: string) => { memory.delete(key); },
} };
afterEach(() => memory.clear());

describe("starter presets", () => {
  it("are three distinct, ready-to-use compositions; exactly one is the NORTHSTAR default, with the 5.0.4 default's cards and sizes", () => {
    expect(LAYOUT_PRESETS).toHaveLength(3);
    expect(LAYOUT_PRESETS.filter(preset => preset.isDefault)).toEqual([DEFAULT_PRESET]);
    const compositions = LAYOUT_PRESETS.map(preset => presetWidgets(preset, ids).map(item => item.type + ":" + item.size).join(","));
    expect(new Set(compositions).size).toBe(3);
    // The default's cards and sizes are those of the 5.0.4 / 5.0.4.1 default dashboard; 5.0.4.2 changed only their order.
    const original = ["schedule:medium", "course-progress:medium", "priorities:medium", "today:small", "coursework-status:wide", "deadline-chart:wide", "month:medium", "quick-links:small", "course-overview:large", "reminders:small"];
    const now = presetWidgets(DEFAULT_PRESET, ids).map(item => item.type + ":" + item.size);
    expect([...now].sort()).toEqual([...original].sort());
    expect(now.slice(0, 3)).toEqual(original.slice(0, 3));
    expect(new Set(LAYOUT_PRESETS.map(preset => preset.mode)).size).toBe(3);
    for (const preset of LAYOUT_PRESETS) expect(preset.summary.length).toBeGreaterThan(20);
  });
  it("are available as soon as the layout system starts: one saved layout per preset, marked with its origin", () => {
    const store = fresh();
    expect(store.layouts.map(layout => [layout.name, layout.preset])).toEqual(LAYOUT_PRESETS.map(preset => [preset.name, preset.id]));
    expect(store.layouts.every(layout => !hasUnsavedChanges(layout))).toBe(true);
  });
  it("every starter leaves no gaps on an 11-inch iPad (2 and 3 columns) or at 4 columns", () => {
    for (const preset of LAYOUT_PRESETS) for (const columns of [2, 3, 4]) expect(gridGaps(presetWidgets(preset, ids), columns), preset.id + " " + columns).toBe(0);
  });
  it("a layout saved from the 5.0.4 default order is kept as it is: Reset to Default adds the 5.0.4.2 default beside it", () => {
    const legacyOrder = ["schedule", "course-progress", "priorities", "today", "coursework-status", "deadline-chart", "month", "quick-links", "course-overview", "reminders"];
    let store = fresh();
    const everyday = store.layouts[0];
    const legacy = legacyOrder.map(type => everyday.widgets.find(item => item.type === type)!);
    store = replaceLayout(store, { ...everyday, widgets: legacy });
    expect(planResetToDefault(store)).toEqual({ kind: "create", name: "Everyday 2" });
    const reset = resetToDefault(store, LATER, ids);
    expect(reset.layouts[0].widgets.map(item => item.type)).toEqual(legacyOrder);
  });
  it("using a starter switches to a layout that is still that starter, otherwise adds a new one; no existing layout changes", () => {
    let store = fresh();
    const study = store.layouts.find(layout => layout.preset === "study-session")!;
    const opened = openPreset(store, "study-session", NOW, ids);
    expect(opened.layouts).toHaveLength(3);
    expect(activeLayoutOf(opened).id).toBe(study.id);
    expect(opened.activeMode).toBe("study");
    // Customize and save the Study layout: the starter now opens as a NEW layout, and the customized one is untouched.
    store = switchLayout(store, study.id);
    store = editActive(store, layout => removeWidget(layout, layout.widgets[0].id, LATER));
    store = saveLayoutChanges(store, study.id, LATER, ids);
    const before = json(store.layouts);
    const again = openPreset(store, "study-session", LATER, ids);
    expect(again.layouts).toHaveLength(4);
    expect(json(again.layouts.slice(0, 3))).toEqual(before);
    expect(activeLayoutOf(again)).toMatchObject({ name: "Study session 2", preset: "study-session", mode: "study" });
    expect(types(activeLayoutOf(again))).toEqual(types({ widgets: presetWidgets(LAYOUT_PRESETS[1], ids) }));
    // A pristine starter with unsaved changes is not taken over: a fresh one is added instead.
    let drafted = switchLayout(fresh(), fresh().layouts[2].id);
    drafted = editActive(switchLayout(drafted, drafted.layouts[2].id), layout => removeWidget(layout, layout.widgets[0].id, LATER));
    const viaPreset = openPreset(drafted, "exam-preparation", LATER, ids);
    expect(viaPreset.layouts).toHaveLength(4);
    expect(viaPreset.layouts[2].draft).toBeDefined();
    expect(openPreset(fresh(), "no-such-preset", NOW, ids).layouts).toHaveLength(3);
  });
});

describe("saved arrangement and unsaved changes", () => {
  it("customizing changes only the unsaved copy; returning to the saved arrangement clears it", () => {
    let store = fresh();
    const saved = json(activeLayoutOf(store));
    const todayAt = saved.widgets.findIndex(item => item.type === "today");
    store = editActive(store, layout => moveWidget(layout, layout.widgets[todayAt].id, 0, LATER));
    const layout = activeLayoutOf(store);
    expect(hasUnsavedChanges(layout)).toBe(true);
    expect(layout.widgets).toEqual(saved.widgets);
    expect(layout.updatedAt).toBe(saved.updatedAt);
    expect(arrangementOf(layout).widgets[0].type).toBe("today");
    expect(workingLayout(layout).widgets[0].type).toBe("today");
    store = editActive(store, current => moveWidget(current, current.widgets[0].id, todayAt, LATER));
    expect(hasUnsavedChanges(activeLayoutOf(store))).toBe(false);
    expect(json(activeLayoutOf(store))).toEqual(saved);
  });
  it("Save writes the changes to the layout and keeps the previous version as a restore point", () => {
    let store = fresh();
    const id = activeLayoutOf(store).id;
    const before = types(activeLayoutOf(store));
    store = editActive(store, layout => addWidget(removeWidget(layout, layout.widgets[0].id, LATER), "note", LATER, ids, "wide"));
    const untouched = fresh();
    expect(saveLayoutChanges(untouched, untouched.layouts[0].id, LATER, ids)).toBe(untouched); // nothing to save
    store = saveLayoutChanges(store, id, LATER, ids);
    const layout = activeLayoutOf(store);
    expect(hasUnsavedChanges(layout)).toBe(false);
    expect(types(layout)).toEqual([...before.slice(1), "note"]);
    expect(layout.widgets.at(-1)!.size).toBe("wide");
    expect(layout.updatedAt).toBe(LATER);
    const point = store.snapshots.find(item => item.layoutId === id && item.reason === "before-save")!;
    expect(types(point)).toEqual(before);
    // Restoring that version shows it as unsaved changes; the saved layout changes only when saved again.
    const restored = restoreVersion(store, point.id, LATER, ids);
    expect(types(activeLayoutOf(restored))).toEqual([...before.slice(1), "note"]);
    expect(types(arrangementOf(activeLayoutOf(restored)))).toEqual(before);
  });
  it("Save as new makes an independent layout with a custom name; the original returns to its saved arrangement", () => {
    let store = fresh();
    const original = json(activeLayoutOf(store));
    store = editActive(store, layout => resizeWidget(layout, layout.widgets[0].id, "large", LATER));
    store = saveLayoutAs(store, original.id, "  My exam week  ", LATER, ids);
    const copy = activeLayoutOf(store);
    expect(copy).toMatchObject({ name: "My exam week", mode: "normal", preset: "everyday" });
    expect(copy.draft).toBeUndefined();
    expect(copy.widgets[0].size).toBe("large");
    expect(copy.widgets.some(item => original.widgets.some(other => other.id === item.id))).toBe(false);
    expect(json(store.layouts.find(item => item.id === original.id))).toEqual(original);
    // Names stay distinct, the name is required to be meaningful, and the limit is respected.
    const second = saveLayoutAs(store, copy.id, "My exam week", LATER, ids);
    expect(activeLayoutOf(second).name).toBe("My exam week 2");
    expect(activeLayoutOf(saveLayoutAs(store, copy.id, "   ", LATER, ids)).name).toBe("My exam week copy");
    let full = store;
    while (full.layouts.length < LIMITS.layouts) full = saveLayoutAs(full, copy.id, "x", LATER, ids);
    expect(saveLayoutAs(full, copy.id, "one more", LATER, ids)).toBe(full);
    expect(LIMITS.layouts).toBe(24); // unchanged from 5.0.4.1, so a rollback can never drop a saved layout
  });
  it("Discard returns to the saved layout; the discarded changes are kept as a restore point", () => {
    let store = fresh();
    const saved = json(activeLayoutOf(store));
    store = editActive(store, layout => removeWidget(layout, layout.widgets[0].id, LATER));
    store = discardLayoutChanges(store, saved.id, LATER, ids);
    expect(json(activeLayoutOf(store))).toEqual(saved);
    expect(store.snapshots.find(item => item.reason === "unsaved-changes")!.widgets).toHaveLength(saved.widgets.length - 1);
    expect(discardLayoutChanges(store, saved.id, LATER, ids)).toBe(store);
  });
  it("personal content ticked inside a card never creates unsaved changes and reaches both copies", () => {
    let store = fresh();
    store = replaceLayout(store, addWidget(activeLayoutOf(store), "checklist", NOW, ids));
    const checklist = activeLayoutOf(store).widgets.at(-1)!;
    store = replaceLayout(store, configureWidget(activeLayoutOf(store), checklist.id, { config: { items: [{ id: "i1", text: "Read" }] } }, NOW));
    const ticked = updateCardContent(activeLayoutOf(store), checklist.id, { items: [{ id: "i1", text: "Read", done: true }] }, LATER);
    expect(ticked.draft).toBeUndefined();
    expect(ticked.widgets.at(-1)!.config.items).toEqual([{ id: "i1", text: "Read", done: true }]);
    // With unsaved changes present, the tick reaches the saved card and its unsaved copy alike.
    store = replaceLayout(store, ticked);
    store = editActive(store, layout => moveWidget(layout, checklist.id, 0, LATER));
    const both = updateCardContent(activeLayoutOf(store), checklist.id, { items: [{ id: "i1", text: "Read", done: false }] }, LATER);
    expect(both.widgets.find(item => item.id === checklist.id)!.config.items).toEqual([{ id: "i1", text: "Read", done: false }]);
    expect(both.draft!.widgets[0].config.items).toEqual([{ id: "i1", text: "Read", done: false }]);
  });
  it("unsaved changes survive a reload (autosaved on the device) and are validated as untrusted input", () => {
    let store = fresh();
    store = editActive(store, layout => removeWidget(layout, layout.widgets[0].id, LATER));
    expect(saveDashboardStore(store, 0).ok).toBe(true);
    const loaded = loadDashboardStore();
    expect(loaded.status).toBe("loaded");
    expect(types(arrangementOf(activeLayoutOf(loaded.store)))).toEqual(types(arrangementOf(activeLayoutOf(store))));
    expect(json(activeLayoutOf(loaded.store).widgets)).toEqual(json(activeLayoutOf(store).widgets));
    // Tampered stored data: unknown settings dropped, unsupported sizes corrected, an unreadable draft reported and left out.
    const raw = json(loaded.store) as unknown as { layouts: Record<string, unknown>[] };
    raw.layouts[0].draft = { columns: 9, widgets: [{ id: "d1", type: "note", size: "gigantic", config: { text: "hi", evil: "<script>" } }], updatedAt: "nope" };
    raw.layouts[0].preset = "Bad Preset!";
    raw.layouts[1].draft = "garbage";
    const parsed = parseDashboardStore(raw, NOW, ids)!;
    expect(parsed.store.layouts[0].draft).toMatchObject({ columns: "auto", updatedAt: NOW, widgets: [{ id: "d1", type: "note", size: "medium", config: { text: "hi" } }] });
    expect(parsed.store.layouts[0].draft!.widgets[0].config).not.toHaveProperty("evil");
    expect(parsed.store.layouts[0].preset).toBeUndefined();
    expect(parsed.store.layouts[1].draft).toBeUndefined();
    expect(parsed.problems.join(" ")).toMatch(/Unsaved changes to “Study session” were not readable/);
    // A stored draft equal to the saved arrangement is not shown as a change.
    raw.layouts[0].draft = { columns: raw.layouts[0].columns, widgets: raw.layouts[0].widgets, updatedAt: NOW };
    expect(parseDashboardStore(raw, NOW, ids)!.store.layouts[0].draft).toBeUndefined();
    expect(memory.get(DASHBOARD_KEY)).toContain('"draft"');
  });
  it("export contains saved layouts only; import never brings unsaved changes; duplicate copies the saved layout", () => {
    let store = fresh();
    store = editActive(store, layout => removeWidget(layout, layout.widgets[0].id, LATER));
    const exported = JSON.parse(exportLayouts(store, "all", LATER)) as { layouts: Record<string, unknown>[] };
    expect(exported.layouts.every(layout => !("draft" in layout))).toBe(true);
    exported.layouts[0].draft = { columns: "auto", widgets: [], updatedAt: NOW };
    const result = importLayouts(store, JSON.stringify(exported), LATER, ids);
    if ("error" in result) throw new Error(result.error);
    expect(result.store.layouts.slice(3).every(layout => !layout.draft)).toBe(true);
    const duplicated = duplicateLayout(store, activeLayoutOf(store).id, "Copy", LATER, ids);
    expect(activeLayoutOf(duplicated).draft).toBeUndefined();
    expect(types(activeLayoutOf(duplicated))).toEqual(types(store.layouts[0]));
  });
  it("reset to starter puts the starter on screen as unsaved changes", () => {
    let store = fresh();
    const id = activeLayoutOf(store).id;
    store = saveLayoutChanges(editActive(store, layout => ({ ...layout, widgets: layout.widgets.slice(0, 2) })), id, LATER, ids);
    store = resetLayoutToStarter(store, id, LATER, ids);
    expect(activeLayoutOf(store).widgets).toHaveLength(2);
    expect(types(arrangementOf(activeLayoutOf(store)))).toEqual(types({ widgets: presetWidgets(DEFAULT_PRESET, ids) }));
  });
});

describe("Reset to Default", () => {
  it("shows the original default and never changes or deletes another saved layout", () => {
    let store = fresh();
    store = createLayoutFrom(store, { name: "Mine", mode: "study", source: { kind: "empty" } }, NOW, ids);
    store = replaceLayout(store, addWidget(activeLayoutOf(store), "note", NOW, ids));
    const others = json(store.layouts.filter(layout => layout.preset !== "everyday"));
    // Unsaved changes on the default layout are discarded (kept as a restore point) after confirmation.
    store = switchLayout(store, store.layouts[0].id);
    store = editActive(store, layout => removeWidget(layout, layout.widgets[0].id, LATER));
    expect(planResetToDefault(store)).toEqual({ kind: "switch", layoutId: store.layouts[0].id, discardsChanges: true });
    store = switchLayout(store, store.layouts[3].id);
    const reset = resetToDefault(store, LATER, ids);
    expect(reset.activeMode).toBe("normal");
    expect(activeLayoutOf(reset).draft).toBeUndefined();
    expect(types(activeLayoutOf(reset))).toEqual(types({ widgets: presetWidgets(DEFAULT_PRESET, ids) }));
    expect(reset.snapshots.some(item => item.reason === "unsaved-changes")).toBe(true);
    expect(json(reset.layouts.filter(layout => layout.preset !== "everyday"))).toEqual(others);
  });
  it("when the default layout was customized and saved, a fresh default layout is added and the customized one is kept", () => {
    let store = fresh();
    const everyday = store.layouts[0].id;
    store = saveLayoutChanges(editActive(store, layout => removeWidget(layout, layout.widgets[0].id, LATER)), everyday, LATER, ids);
    const before = json(store.layouts);
    expect(planResetToDefault(store)).toEqual({ kind: "create", name: "Everyday 2" });
    const reset = resetToDefault(store, LATER, ids);
    expect(json(reset.layouts.slice(0, 3))).toEqual(before);
    expect(activeLayoutOf(reset)).toMatchObject({ name: "Everyday 2", mode: "normal", preset: "everyday" });
    // A second reset reuses that pristine default instead of adding another.
    expect(resetToDefault(reset, LATER, ids).layouts).toHaveLength(4);
    // At the layout limit nothing changes and the plan says why.
    let full = store;
    while (full.layouts.length < LIMITS.layouts) full = createLayoutFrom(full, { name: "L", mode: "study", source: { kind: "empty" } }, NOW, ids);
    expect(planResetToDefault(full)).toEqual({ kind: "full" });
    expect(resetToDefault(full, LATER, ids)).toBe(full);
  });
});

describe("empty layouts and new layouts", () => {
  it("an empty layout is a real, saved layout that survives storage and can be built up", () => {
    let store = createLayoutFrom(fresh(), { name: "From scratch", mode: "normal", source: { kind: "empty" } }, NOW, ids);
    const empty = activeLayoutOf(store);
    expect(empty).toMatchObject({ name: "From scratch", widgets: [], columns: "auto" });
    expect(empty.draft).toBeUndefined();
    const parsed = parseDashboardStore(json(store), NOW, ids)!;
    expect(parsed.problems).toEqual([]);
    expect(activeLayoutOf(parsed.store).widgets).toEqual([]);
    store = editActive(store, layout => addWidget(layout, "schedule", LATER, ids));
    store = editActive(store, layout => addWidget(layout, "note", LATER, ids, "small"));
    store = saveLayoutChanges(store, empty.id, LATER, ids);
    expect(types(activeLayoutOf(store))).toEqual(["schedule", "note"]);
    expect(createLayoutFrom(fresh(), { name: "", mode: "exam", source: { kind: "empty" } }, NOW, ids).layouts.at(-1)!.name).toBe("Empty layout");
  });
  it("creates from a starter or as a copy of what is shown; unknown sources change nothing", () => {
    let store = fresh();
    store = editActive(store, layout => removeWidget(layout, layout.widgets[0].id, LATER));
    const shown = types(arrangementOf(activeLayoutOf(store)));
    const copy = createLayoutFrom(store, { name: "Copy", mode: "exam", source: { kind: "copy", layoutId: activeLayoutOf(store).id } }, NOW, ids);
    expect(types(activeLayoutOf(copy))).toEqual(shown);
    expect(activeLayoutOf(copy).mode).toBe("exam");
    const fromStarter = createLayoutFrom(store, { name: "Revision", mode: "normal", source: { kind: "preset", presetId: "exam-preparation" } }, NOW, ids);
    expect(activeLayoutOf(fromStarter)).toMatchObject({ name: "Revision", mode: "normal", preset: "exam-preparation" });
    expect(createLayoutFrom(store, { name: "x", mode: "normal", source: { kind: "preset", presetId: "nope" } }, NOW, ids)).toBe(store);
    expect(createLayoutFrom(store, { name: "x", mode: "normal", source: { kind: "copy", layoutId: "nope" } }, NOW, ids)).toBe(store);
  });
  it("moves a layout to another mode but keeps at least one layout in every mode", () => {
    let store = createLayoutFrom(fresh(), { name: "Second", mode: "normal", source: { kind: "empty" } }, NOW, ids);
    const second = activeLayoutOf(store).id;
    store = setLayoutMode(store, second, "exam", LATER);
    expect(store.activeMode).toBe("exam");
    expect(activeLayoutOf(store).id).toBe(second);
    expect(store.activeLayout.normal).toBe(store.layouts[0].id);
    expect(setLayoutMode(store, store.layouts[1].id, "normal", LATER)).toBe(store);
  });
});

describe("card replacement", () => {
  it("keeps the position and size when the new card supports them; nothing else changes", () => {
    const layout = activeLayoutOf(fresh());
    const target = layout.widgets[2]; // Priority Queue, medium
    const next = replaceWidget(layout, target.id, "upcoming-work", LATER, ids, 3);
    expect(next.widgets[2]).toMatchObject({ type: "upcoming-work", size: "medium" });
    expect(next.widgets[2].id).not.toBe(target.id);
    expect(json(next.widgets.filter((_, index) => index !== 2))).toEqual(json(layout.widgets.filter((_, index) => index !== 2)));
    // The kept size is the replaced card's, not the new card's default (negative control NC-5042-2): a large Course
    // Overview replaced by Recorded Scores (default medium, supports large) stays large; a wide Coursework Status
    // replaced by a Note (default medium, supports wide) stays wide.
    const large = layout.widgets.findIndex(item => item.type === "course-overview" && item.size === "large");
    expect(replaceWidget(layout, layout.widgets[large].id, "grades", LATER, ids, 3).widgets[large]).toMatchObject({ type: "grades", size: "large" });
    const wide = layout.widgets.findIndex(item => item.type === "coursework-status" && item.size === "wide");
    expect(replaceWidget(layout, layout.widgets[wide].id, "note", LATER, ids, 3).widgets[wide]).toMatchObject({ type: "note", size: "wide" });
  });
  it("adapts the size when the new card does not support it, preferring the same width and no new gaps", () => {
    const layout = activeLayoutOf(fresh());
    const today = layout.widgets.findIndex(item => item.type === "today"); // small
    const replaced = replaceWidget(layout, layout.widgets[today].id, "course-info", LATER, ids, 3); // medium | wide | large
    expect(replaced.widgets[today]).toMatchObject({ type: "course-info", size: "medium" });
    const wide = layout.widgets.findIndex(item => item.type === "coursework-status"); // wide
    expect(replacementSize(layout, wide, "wide", "today", 3)).toBe("small");
    expect(replacementSize(layout, 0, "medium", "upcoming-work", 3)).toBe("medium");
    expect(replacementSize(layout, 0, "large", "study-queue", 3)).toBe("medium");
  });
  it("carries over settings both cards share and starts the rest from defaults", () => {
    let layout = addWidget({ ...activeLayoutOf(fresh()), widgets: [] }, "deadlines", NOW, ids);
    layout = configureWidget(layout, layout.widgets[0].id, { config: { course: "c-bio", limit: 9 }, title: "Bio due" }, NOW);
    const next = replaceWidget(layout, layout.widgets[0].id, "upcoming-work", LATER, ids);
    expect(next.widgets[0].config).toMatchObject({ course: "c-bio", limit: 9, showSources: true });
    expect(next.widgets[0].title).toBeUndefined();
  });
  it("refuses a replacement with the same card or a single-use card already on the layout", () => {
    const layout = activeLayoutOf(fresh());
    const schedule = layout.widgets[0];
    expect(canReplaceWith(layout, schedule.id, "schedule")).toEqual({ ok: false, reason: "same" });
    expect(canReplaceWith(layout, schedule.id, "month")).toEqual({ ok: false, reason: "single-instance" });
    expect(canReplaceWith(layout, schedule.id, "future-thing")).toEqual({ ok: false, reason: "unknown" });
    expect(replaceWidget(layout, schedule.id, "month", LATER, ids)).toBe(layout);
    // Replacing a single-use card with itself elsewhere is the only conflict: the card being replaced does not count.
    const month = layout.widgets.find(item => item.type === "month")!;
    expect(canReplaceWith(layout, month.id, "milestones")).toEqual({ ok: true });
  });
  it("as an edit it is an unsaved change that Undo-like discard reverts exactly", () => {
    let store = fresh();
    const saved = json(activeLayoutOf(store));
    store = editActive(store, layout => replaceWidget(layout, layout.widgets[1].id, "grades", LATER, ids));
    expect(activeLayoutOf(store).widgets).toEqual(saved.widgets);
    expect(arrangementOf(activeLayoutOf(store)).widgets[1].type).toBe("grades");
    expect(json(activeLayoutOf(discardLayoutChanges(store, saved.id, LATER, ids)))).toEqual(saved);
  });
});

describe("gap-aware sizing", () => {
  it("counts gaps the grid leaves before the last card, like CSS grid without dense packing", () => {
    expect(gridGaps([], 3)).toBe(0);
    expect(gridGaps([{ size: "wide" }, { size: "wide" }], 3)).toBe(1);
    expect(gridGaps([{ size: "small" }, { size: "wide" }, { size: "wide" }], 3)).toBe(0);
    expect(gridGaps([{ size: "small" }, { size: "small" }, { size: "small" }, { size: "wide" }], 3)).toBe(0);
    expect(gridGaps([{ size: "large" }, { size: "large" }], 3)).toBe(2);
    expect(gridGaps([{ size: "wide" }, { size: "wide" }], 1)).toBe(0);
  });
  it("offers the size that fills the space at the end of the dashboard", () => {
    const base = { ...activeLayoutOf(fresh()), widgets: [] };
    const twoSmall = addWidget(addWidget(base, "today", NOW, ids), "quick-links", NOW, ids);
    expect(suggestSize(twoSmall, "checklist", 3)).toBe("medium"); // one free column: small or medium fits, medium is the default
    expect(suggestSize(twoSmall, "note", 4)).toBe("wide"); // two free columns: wide fills them
    expect(suggestSize(base, "coursework-status", 3)).toBe("wide");
    expect(suggestSize(base, "future-thing", 3)).toBeUndefined();
  });
  it("a layout of 40 cards (the limit) keeps every card; the 41st is refused", () => {
    let layout: DashboardLayout = { ...activeLayoutOf(fresh()), widgets: [] };
    for (let index = 0; index < 45; index += 1) layout = addWidget(layout, "note", NOW, ids, index % 2 ? "small" : "wide");
    expect(layout.widgets).toHaveLength(LIMITS.widgetsPerLayout);
    expect(gridGaps(layout.widgets, 3)).toBeGreaterThanOrEqual(0);
    const parsed = parseDashboardStore(json({ ...fresh(), layouts: [layout, ...fresh().layouts.slice(1)] }), NOW, ids)!;
    expect(parsed.store.layouts[0].widgets).toHaveLength(LIMITS.widgetsPerLayout);
  });
});
