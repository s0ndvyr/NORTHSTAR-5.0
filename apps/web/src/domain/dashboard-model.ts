/**
 * Dashboard Studio model (Phase 5.0.4; docs/5.0.4/DASHBOARD-STUDIO-SPECIFICATION.md). Pure functions only.
 *
 * - A LAYOUT is an ordered list of widget INSTANCES plus a column preference. Order + size class drive a responsive CSS
 *   grid (no fixed pixel positions): moving a widget changes its place in the order, resizing changes its size class.
 * - Instances hold only presentation settings (and, for personal widgets, the user's own text and checklist items).
 *   Academic records are never copied into a layout; widgets read the live projected workspace.
 * - Modes (Normal, Study, Exam Prep) are starting arrangements: each mode remembers its own active layout, so switching
 *   modes never replaces or edits a layout.
 * - Layouts read from storage, imports and restores are untrusted: `parseDashboardStore` / `importLayouts` validate every
 *   field. An instance of a widget type this build does not know is KEPT (with its settings) and shown as unavailable,
 *   so a layout never loses configuration because a widget is temporarily unavailable.
 */
import { WIDGET_SIZES, defaultConfig, sanitizeWidgetConfig, widgetDefinition, type WidgetSize } from "./dashboard-widgets";

export type DashboardMode = "normal" | "study" | "exam";
export const DASHBOARD_MODES: ReadonlyArray<{ id: DashboardMode; label: string; description: string }> = [
  { id: "normal", label: "Normal", description: "A balanced everyday dashboard: courses, schedule, tasks and reminders." },
  { id: "study", label: "Study", description: "Study tasks, relevant courses, upcoming work and priorities." },
  { id: "exam", label: "Exam Prep", description: "Exam dates, revision tasks, course information and preparation progress." },
];
export type ColumnPreference = "auto" | 2 | 3 | 4;
export type Density = "comfortable" | "compact";

export interface WidgetInstance {
  id: string;
  type: string;
  size: WidgetSize;
  /** Optional title replacing the widget's default name on this instance. */
  title?: string;
  config: Record<string, unknown>;
}
export interface DashboardLayout {
  id: string;
  name: string;
  mode: DashboardMode;
  columns: ColumnPreference;
  widgets: WidgetInstance[];
  createdAt: string;
  updatedAt: string;
}
export interface DashboardPreferences { density: Density; showSourceLabels: boolean; greeting: boolean; confirmRemove: boolean }
export type SnapshotReason = "manual" | "before-reset" | "before-restore" | "before-import" | "before-delete";
export interface LayoutSnapshot { id: string; layoutId: string; name: string; mode: DashboardMode; columns: ColumnPreference; widgets: WidgetInstance[]; savedAt: string; reason: SnapshotReason }
export interface DashboardStore {
  format: "northstar-dashboard";
  schemaVersion: 1;
  revision: number;
  updatedAt: string;
  activeMode: DashboardMode;
  activeLayout: Record<DashboardMode, string>;
  layouts: DashboardLayout[];
  preferences: DashboardPreferences;
  snapshots: LayoutSnapshot[];
}

export const LIMITS = { layouts: 24, widgetsPerLayout: 40, snapshotsPerLayout: 10, snapshotsTotal: 80, nameLength: 60, unknownConfigChars: 4000 } as const;
export const DEFAULT_PREFERENCES: DashboardPreferences = { density: "comfortable", showSourceLabels: true, greeting: true, confirmRemove: true };

export type IdSource = () => string;
export const newId: IdSource = () => (typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2, 10)).replace(/[^A-Za-z0-9_-]/g, "").slice(0, 36);

// ---------------------------------------------------------------------------------------------------------------------
// Templates (starting arrangements, not rigid layouts)
// ---------------------------------------------------------------------------------------------------------------------
type Seed = [type: string, size: WidgetSize, config?: Record<string, unknown>];
export const MODE_TEMPLATES: Record<DashboardMode, readonly Seed[]> = {
  normal: [
    ["schedule", "medium"], ["course-progress", "medium"], ["priorities", "medium"], ["today", "small"],
    ["coursework-status", "wide"], ["deadline-chart", "wide"], ["month", "medium"], ["quick-links", "small"], ["course-overview", "large"], ["reminders", "small"],
  ],
  study: [
    ["message", "wide", { text: "Study session: one focused block at a time.", tone: "accent" }], ["study-queue", "small"], ["countdown", "small", { target: "next-deadline" }],
    ["upcoming-work", "medium"], ["priorities", "medium"], ["schedule", "medium", { range: "today" }],
    ["checklist", "medium", { title: "Study plan" }], ["resources", "medium"], ["workload", "wide"],
  ],
  exam: [
    ["exam-prep", "large"], ["countdown", "small", { target: "next-exam" }], ["study-queue", "small"],
    ["checklist", "medium", { title: "Revision tasks" }], ["milestones", "medium"], ["deadlines", "medium"],
    ["schedule", "medium", { range: "week" }], ["course-overview", "medium"], ["note", "medium", { title: "Exam notes" }],
  ],
};
export const DEFAULT_LAYOUT_NAMES: Record<DashboardMode, string> = { normal: "Everyday", study: "Study session", exam: "Exam preparation" };

export function instanceFrom(type: string, size: WidgetSize | undefined, ids: IdSource, config?: Record<string, unknown>): WidgetInstance | null {
  const definition = widgetDefinition(type);
  if (!definition) return null;
  const chosen = size && definition.sizes.includes(size) ? size : definition.defaultSize;
  return { id: ids(), type, size: chosen, config: sanitizeWidgetConfig(definition, { ...defaultConfig(definition), ...(config ?? {}) }) };
}
export function templateWidgets(mode: DashboardMode, ids: IdSource): WidgetInstance[] {
  return MODE_TEMPLATES[mode].flatMap(([type, size, config]) => { const instance = instanceFrom(type, size, ids, config); return instance ? [instance] : []; });
}
function layoutFor(mode: DashboardMode, name: string, now: string, ids: IdSource): DashboardLayout {
  return { id: ids(), name, mode, columns: "auto", widgets: templateWidgets(mode, ids), createdAt: now, updatedAt: now };
}
export function createDefaultStore(now: string, ids: IdSource = newId): DashboardStore {
  const layouts = DASHBOARD_MODES.map(mode => layoutFor(mode.id, DEFAULT_LAYOUT_NAMES[mode.id], now, ids));
  return {
    format: "northstar-dashboard", schemaVersion: 1, revision: 0, updatedAt: now, activeMode: "normal",
    activeLayout: { normal: layouts[0].id, study: layouts[1].id, exam: layouts[2].id }, layouts, preferences: { ...DEFAULT_PREFERENCES }, snapshots: [],
  };
}

// ---------------------------------------------------------------------------------------------------------------------
// Layout operations (each returns a new layout; the input is never mutated)
// ---------------------------------------------------------------------------------------------------------------------
const touch = (layout: DashboardLayout, widgets: WidgetInstance[], now: string): DashboardLayout => ({ ...layout, widgets, updatedAt: now });

export function addWidget(layout: DashboardLayout, type: string, now: string, ids: IdSource = newId, size?: WidgetSize, index?: number): DashboardLayout {
  const definition = widgetDefinition(type);
  if (!definition || layout.widgets.length >= LIMITS.widgetsPerLayout) return layout;
  if (!definition.multiple && layout.widgets.some(item => item.type === type)) return layout;
  const instance = instanceFrom(type, size, ids)!;
  const widgets = [...layout.widgets];
  widgets.splice(index === undefined ? widgets.length : Math.max(0, Math.min(index, widgets.length)), 0, instance);
  return touch(layout, widgets, now);
}
export function removeWidget(layout: DashboardLayout, id: string, now: string): DashboardLayout {
  return layout.widgets.some(item => item.id === id) ? touch(layout, layout.widgets.filter(item => item.id !== id), now) : layout;
}
export function moveWidget(layout: DashboardLayout, id: string, toIndex: number, now: string): DashboardLayout {
  const from = layout.widgets.findIndex(item => item.id === id);
  const to = Math.max(0, Math.min(toIndex, layout.widgets.length - 1));
  if (from === -1 || from === to) return layout;
  const widgets = [...layout.widgets];
  const [item] = widgets.splice(from, 1);
  widgets.splice(to, 0, item);
  return touch(layout, widgets, now);
}
/** Unsupported sizes are refused (the widget keeps its size); the caller reports why. */
export function resizeWidget(layout: DashboardLayout, id: string, size: WidgetSize, now: string): DashboardLayout {
  const item = layout.widgets.find(entry => entry.id === id);
  const definition = item && widgetDefinition(item.type);
  if (!item || !definition || !definition.sizes.includes(size) || item.size === size) return layout;
  return touch(layout, layout.widgets.map(entry => entry.id === id ? { ...entry, size } : entry), now);
}
export function configureWidget(layout: DashboardLayout, id: string, change: { config?: Record<string, unknown>; title?: string | null }, now: string): DashboardLayout {
  const item = layout.widgets.find(entry => entry.id === id);
  const definition = item && widgetDefinition(item.type);
  if (!item || !definition) return layout;
  const next: WidgetInstance = { ...item, config: change.config ? sanitizeWidgetConfig(definition, { ...item.config, ...change.config }) : item.config };
  if (change.title !== undefined) { const title = (change.title ?? "").trim().slice(0, LIMITS.nameLength); if (title) next.title = title; else delete next.title; }
  return touch(layout, layout.widgets.map(entry => entry.id === id ? next : entry), now);
}
export function duplicateWidget(layout: DashboardLayout, id: string, now: string, ids: IdSource = newId): DashboardLayout {
  const index = layout.widgets.findIndex(entry => entry.id === id);
  const item = layout.widgets[index];
  const definition = item && widgetDefinition(item.type);
  if (!item || !definition?.multiple || layout.widgets.length >= LIMITS.widgetsPerLayout) return layout;
  const widgets = [...layout.widgets];
  widgets.splice(index + 1, 0, { ...structuredCloneJson(item), id: ids() });
  return touch(layout, widgets, now);
}
export function setColumns(layout: DashboardLayout, columns: ColumnPreference, now: string): DashboardLayout {
  return layout.columns === columns ? layout : { ...layout, columns, updatedAt: now };
}

// ---------------------------------------------------------------------------------------------------------------------
// Store operations
// ---------------------------------------------------------------------------------------------------------------------
export function activeLayoutOf(store: DashboardStore): DashboardLayout {
  return store.layouts.find(layout => layout.id === store.activeLayout[store.activeMode]) ?? store.layouts.find(layout => layout.mode === store.activeMode) ?? store.layouts[0];
}
export function replaceLayout(store: DashboardStore, layout: DashboardLayout): DashboardStore {
  return store.layouts.some(item => item.id === layout.id) ? { ...store, layouts: store.layouts.map(item => item.id === layout.id ? layout : item) } : store;
}
export function switchMode(store: DashboardStore, mode: DashboardMode): DashboardStore {
  return store.activeMode === mode ? store : { ...store, activeMode: mode };
}
export function switchLayout(store: DashboardStore, layoutId: string): DashboardStore {
  const layout = store.layouts.find(item => item.id === layoutId);
  if (!layout) return store;
  return { ...store, activeMode: layout.mode, activeLayout: { ...store.activeLayout, [layout.mode]: layout.id } };
}
export function createLayout(store: DashboardStore, mode: DashboardMode, name: string, from: "template" | "blank", now: string, ids: IdSource = newId): DashboardStore {
  if (store.layouts.length >= LIMITS.layouts) return store;
  const layout: DashboardLayout = { id: ids(), name: cleanName(name) || DEFAULT_LAYOUT_NAMES[mode], mode, columns: "auto", widgets: from === "template" ? templateWidgets(mode, ids) : [], createdAt: now, updatedAt: now };
  return switchLayout({ ...store, layouts: [...store.layouts, layout] }, layout.id);
}
/** A deep, independent copy: new layout id and new instance ids; the original is not touched. */
export function duplicateLayout(store: DashboardStore, layoutId: string, name: string | undefined, now: string, ids: IdSource = newId): DashboardStore {
  const source = store.layouts.find(item => item.id === layoutId);
  if (!source || store.layouts.length >= LIMITS.layouts) return store;
  const copy: DashboardLayout = { ...structuredCloneJson(source), id: ids(), name: cleanName(name ?? "") || uniqueName(store, source.name + " copy"), createdAt: now, updatedAt: now };
  copy.widgets = copy.widgets.map(widget => ({ ...widget, id: ids() }));
  return switchLayout({ ...store, layouts: [...store.layouts, copy] }, copy.id);
}
export function renameLayout(store: DashboardStore, layoutId: string, name: string, now: string): DashboardStore {
  const clean = cleanName(name);
  if (!clean) return store;
  return { ...store, layouts: store.layouts.map(item => item.id === layoutId ? { ...item, name: clean, updatedAt: now } : item) };
}
/** Deleting keeps a snapshot (restorable) and is refused for the last layout of a mode. */
export function deleteLayout(store: DashboardStore, layoutId: string, now: string, ids: IdSource = newId): DashboardStore {
  const layout = store.layouts.find(item => item.id === layoutId);
  if (!layout || store.layouts.filter(item => item.mode === layout.mode).length <= 1) return store;
  const kept = saveSnapshot(store, layoutId, "before-delete", now, ids);
  const layouts = kept.layouts.filter(item => item.id !== layoutId);
  const activeLayout = { ...kept.activeLayout };
  if (activeLayout[layout.mode] === layoutId) activeLayout[layout.mode] = layouts.find(item => item.mode === layout.mode)!.id;
  return { ...kept, layouts, activeLayout };
}
/** Back to the mode's starting arrangement; the previous arrangement is kept as a snapshot first. */
export function resetLayout(store: DashboardStore, layoutId: string, now: string, ids: IdSource = newId): DashboardStore {
  const layout = store.layouts.find(item => item.id === layoutId);
  if (!layout) return store;
  const kept = saveSnapshot(store, layoutId, "before-reset", now, ids);
  return replaceLayout(kept, { ...layout, columns: "auto", widgets: templateWidgets(layout.mode, ids), updatedAt: now });
}
export function saveSnapshot(store: DashboardStore, layoutId: string, reason: SnapshotReason, now: string, ids: IdSource = newId): DashboardStore {
  const layout = store.layouts.find(item => item.id === layoutId);
  if (!layout) return store;
  const snapshot: LayoutSnapshot = { id: ids(), layoutId, name: layout.name, mode: layout.mode, columns: layout.columns, widgets: structuredCloneJson(layout.widgets), savedAt: now, reason };
  return { ...store, snapshots: trimSnapshots([...store.snapshots, snapshot]) };
}
/** Restores a snapshot into its layout (recreating a deleted layout); the current arrangement is kept as a snapshot. */
export function restoreSnapshot(store: DashboardStore, snapshotId: string, now: string, ids: IdSource = newId): DashboardStore {
  const snapshot = store.snapshots.find(item => item.id === snapshotId);
  if (!snapshot) return store;
  const existing = store.layouts.find(item => item.id === snapshot.layoutId);
  if (existing) {
    const kept = saveSnapshot(store, existing.id, "before-restore", now, ids);
    return switchLayout(replaceLayout(kept, { ...existing, name: snapshot.name, columns: snapshot.columns, widgets: structuredCloneJson(snapshot.widgets), updatedAt: now }), existing.id);
  }
  if (store.layouts.length >= LIMITS.layouts) return store;
  const layout: DashboardLayout = { id: snapshot.layoutId, name: uniqueName(store, snapshot.name), mode: snapshot.mode, columns: snapshot.columns, widgets: structuredCloneJson(snapshot.widgets), createdAt: now, updatedAt: now };
  return switchLayout({ ...store, layouts: [...store.layouts, layout] }, layout.id);
}
export function setPreferences(store: DashboardStore, change: Partial<DashboardPreferences>): DashboardStore {
  return { ...store, preferences: parsePreferences({ ...store.preferences, ...change }) };
}

function trimSnapshots(snapshots: LayoutSnapshot[]): LayoutSnapshot[] {
  const perLayout = new Map<string, number>();
  const kept: LayoutSnapshot[] = [];
  for (const snapshot of [...snapshots].reverse()) {
    const count = perLayout.get(snapshot.layoutId) ?? 0;
    if (count >= LIMITS.snapshotsPerLayout || kept.length >= LIMITS.snapshotsTotal) continue;
    perLayout.set(snapshot.layoutId, count + 1);
    kept.push(snapshot);
  }
  return kept.reverse();
}
const cleanName = (name: string) => name.replace(/[\u0000-\u001f]/g, " ").trim().slice(0, LIMITS.nameLength);
function uniqueName(store: DashboardStore, base: string): string {
  const clean = cleanName(base) || "Layout";
  const names = new Set(store.layouts.map(item => item.name));
  if (!names.has(clean)) return clean;
  for (let index = 2; ; index += 1) { const candidate = cleanName(clean + " " + index); if (!names.has(candidate)) return candidate; }
}
function structuredCloneJson<T>(value: T): T { return JSON.parse(JSON.stringify(value)) as T; }

// ---------------------------------------------------------------------------------------------------------------------
// Responsive grid (no fixed positions): columns from the available width; spans from the size class
// ---------------------------------------------------------------------------------------------------------------------
export const SIZE_SPANS: Record<WidgetSize, { columns: number; rows: number }> = {
  small: { columns: 1, rows: 1 }, medium: { columns: 1, rows: 2 }, wide: { columns: 2, rows: 1 }, large: { columns: 2, rows: 2 },
};
/** Columns that fit the dashboard's width (px): 4 on a 13" iPad in landscape, 3 on an 11" iPad in landscape, 2 in portrait, 1 on a phone; never more than the preference. */
export function columnsFor(width: number, preference: ColumnPreference): number {
  const fit = width >= 920 ? 4 : width >= 680 ? 3 : width >= 400 ? 2 : 1;
  return preference === "auto" ? fit : Math.max(1, Math.min(preference, fit));
}
export function spanFor(size: WidgetSize, columns: number): { columns: number; rows: number } {
  const span = SIZE_SPANS[size];
  return { columns: Math.min(span.columns, columns), rows: span.rows };
}

// ---------------------------------------------------------------------------------------------------------------------
// Validation of stored, imported and restored data (untrusted)
// ---------------------------------------------------------------------------------------------------------------------
const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);
const MODES = new Set<DashboardMode>(["normal", "study", "exam"]);
const ID = /^[A-Za-z0-9_-]{1,64}$/;
const isIso = (value: unknown): value is string => typeof value === "string" && value.length <= 40 && Number.isFinite(Date.parse(value));

function parsePreferences(raw: unknown): DashboardPreferences {
  const value = isRecord(raw) ? raw : {};
  return {
    density: value.density === "compact" ? "compact" : "comfortable",
    showSourceLabels: typeof value.showSourceLabels === "boolean" ? value.showSourceLabels : DEFAULT_PREFERENCES.showSourceLabels,
    greeting: typeof value.greeting === "boolean" ? value.greeting : DEFAULT_PREFERENCES.greeting,
    confirmRemove: typeof value.confirmRemove === "boolean" ? value.confirmRemove : DEFAULT_PREFERENCES.confirmRemove,
  };
}
function parseColumns(raw: unknown): ColumnPreference { return raw === 2 || raw === 3 || raw === 4 ? raw : "auto"; }

/** Validates one instance. Unknown types are kept (settings preserved, bounded) so they can return when available. */
export function parseWidget(raw: unknown, ids: IdSource, used: Set<string>, problems: string[]): WidgetInstance | null {
  if (!isRecord(raw) || typeof raw.type !== "string" || !/^[a-z0-9-]{1,40}$/.test(raw.type)) { problems.push("A widget entry was not readable and was left out."); return null; }
  const id = typeof raw.id === "string" && ID.test(raw.id) && !used.has(raw.id) ? raw.id : ids();
  used.add(id);
  const definition = widgetDefinition(raw.type);
  const title = typeof raw.title === "string" && raw.title.trim() ? raw.title.trim().slice(0, LIMITS.nameLength) : undefined;
  if (!definition) {
    let config: Record<string, unknown> = {};
    try { if (isRecord(raw.config) && JSON.stringify(raw.config).length <= LIMITS.unknownConfigChars) config = JSON.parse(JSON.stringify(raw.config)) as Record<string, unknown>; } catch { config = {}; }
    const size = WIDGET_SIZES.includes(raw.size as WidgetSize) ? raw.size as WidgetSize : "medium";
    problems.push("A " + raw.type + " widget is not available in this version; it is kept and shown as unavailable.");
    return { id, type: raw.type, size, config, ...(title ? { title } : {}) };
  }
  const size = definition.sizes.includes(raw.size as WidgetSize) ? raw.size as WidgetSize : definition.defaultSize;
  if (size !== raw.size) problems.push("A " + definition.name + " widget had an unsupported size and was set to " + size + ".");
  return { id, type: raw.type, size, config: sanitizeWidgetConfig(definition, raw.config), ...(title ? { title } : {}) };
}
function parseLayout(raw: unknown, ids: IdSource, usedLayoutIds: Set<string>, problems: string[], now: string): DashboardLayout | null {
  if (!isRecord(raw) || !MODES.has(raw.mode as DashboardMode)) { problems.push("A layout was not readable and was left out."); return null; }
  const id = typeof raw.id === "string" && ID.test(raw.id) && !usedLayoutIds.has(raw.id) ? raw.id : ids();
  usedLayoutIds.add(id);
  const used = new Set<string>();
  const widgets = (Array.isArray(raw.widgets) ? raw.widgets : []).slice(0, LIMITS.widgetsPerLayout).flatMap(item => { const widget = parseWidget(item, ids, used, problems); return widget ? [widget] : []; });
  return {
    id, name: typeof raw.name === "string" && cleanName(raw.name) ? cleanName(raw.name) : DEFAULT_LAYOUT_NAMES[raw.mode as DashboardMode], mode: raw.mode as DashboardMode,
    columns: parseColumns(raw.columns), widgets, createdAt: isIso(raw.createdAt) ? raw.createdAt : now, updatedAt: isIso(raw.updatedAt) ? raw.updatedAt : now,
  };
}

export interface ParsedStore { store: DashboardStore; problems: string[] }

/** Reads a stored dashboard. null only when it is not a NORTHSTAR dashboard at all (then the caller keeps it aside). */
export function parseDashboardStore(raw: unknown, now: string, ids: IdSource = newId): ParsedStore | null {
  if (!isRecord(raw) || raw.format !== "northstar-dashboard" || raw.schemaVersion !== 1 || !Array.isArray(raw.layouts)) return null;
  const problems: string[] = [];
  const usedLayoutIds = new Set<string>();
  const layouts = raw.layouts.slice(0, LIMITS.layouts).flatMap(item => { const layout = parseLayout(item, ids, usedLayoutIds, problems, now); return layout ? [layout] : []; });
  // Every mode keeps at least one layout.
  for (const mode of DASHBOARD_MODES) if (!layouts.some(layout => layout.mode === mode.id)) { layouts.push(layoutFor(mode.id, DEFAULT_LAYOUT_NAMES[mode.id], now, ids)); problems.push("The " + mode.label + " mode had no layout; its starting layout was added."); }
  const storedActive = isRecord(raw.activeLayout) ? raw.activeLayout : {};
  const activeLayout = Object.fromEntries(DASHBOARD_MODES.map(mode => {
    const wanted = storedActive[mode.id];
    const ok = typeof wanted === "string" && layouts.some(layout => layout.id === wanted && layout.mode === mode.id);
    return [mode.id, ok ? wanted : layouts.find(layout => layout.mode === mode.id)!.id];
  })) as Record<DashboardMode, string>;
  const snapshots = (Array.isArray(raw.snapshots) ? raw.snapshots : []).flatMap(item => {
    if (!isRecord(item) || typeof item.id !== "string" || !ID.test(item.id) || typeof item.layoutId !== "string" || !ID.test(item.layoutId) || !MODES.has(item.mode as DashboardMode) || !isIso(item.savedAt)) return [];
    const used = new Set<string>();
    const ignored: string[] = [];
    const widgets = (Array.isArray(item.widgets) ? item.widgets : []).slice(0, LIMITS.widgetsPerLayout).flatMap(widget => { const parsed = parseWidget(widget, ids, used, ignored); return parsed ? [parsed] : []; });
    const reason = (["manual", "before-reset", "before-restore", "before-import", "before-delete"] as const).find(value => value === item.reason) ?? "manual";
    return [{ id: item.id, layoutId: item.layoutId, name: typeof item.name === "string" && cleanName(item.name) ? cleanName(item.name) : "Layout", mode: item.mode as DashboardMode, columns: parseColumns(item.columns), widgets, savedAt: item.savedAt, reason } satisfies LayoutSnapshot];
  });
  return {
    store: {
      format: "northstar-dashboard", schemaVersion: 1, revision: typeof raw.revision === "number" && Number.isInteger(raw.revision) && raw.revision >= 0 ? raw.revision : 0,
      updatedAt: isIso(raw.updatedAt) ? raw.updatedAt : now, activeMode: MODES.has(raw.activeMode as DashboardMode) ? raw.activeMode as DashboardMode : "normal",
      activeLayout, layouts, preferences: parsePreferences(raw.preferences), snapshots: trimSnapshots(snapshots),
    },
    problems,
  };
}

// ---------------------------------------------------------------------------------------------------------------------
// Export and import of layouts (a file the user keeps; imports are untrusted)
// ---------------------------------------------------------------------------------------------------------------------
export const LAYOUT_EXPORT_FORMAT = "northstar-dashboard-layouts";
export function exportLayouts(store: DashboardStore, layoutIds: readonly string[] | "all", now: string): string {
  const layouts = store.layouts.filter(layout => layoutIds === "all" || layoutIds.includes(layout.id));
  return JSON.stringify({ format: LAYOUT_EXPORT_FORMAT, version: 1, exportedAt: now, note: "Dashboard layouts only. No academic records are included.", layouts }, null, 2);
}
export interface ImportResult { store: DashboardStore; imported: number; problems: string[] }
/** Adds the file's layouts as NEW layouts (new ids); existing layouts are never replaced. */
export function importLayouts(store: DashboardStore, text: string, now: string, ids: IdSource = newId): ImportResult | { error: string } {
  if (text.length > 2_000_000) return { error: "The file is too large to be a NORTHSTAR layout file." };
  let raw: unknown;
  try { raw = JSON.parse(text); } catch { return { error: "The file is not valid JSON." }; }
  if (!isRecord(raw) || raw.format !== LAYOUT_EXPORT_FORMAT || raw.version !== 1 || !Array.isArray(raw.layouts)) return { error: "The file is not a NORTHSTAR dashboard layout file." };
  const problems: string[] = [];
  const room = LIMITS.layouts - store.layouts.length;
  if (room <= 0) return { error: "You already have the maximum of " + LIMITS.layouts + " layouts. Delete one first." };
  const used = new Set(store.layouts.map(layout => layout.id));
  let next = store;
  let imported = 0;
  for (const item of raw.layouts.slice(0, room)) {
    const layout = parseLayout(isRecord(item) ? { ...item, id: undefined } : item, ids, used, problems, now);
    if (!layout) continue;
    layout.widgets = layout.widgets.map(widget => ({ ...widget, id: ids() }));
    layout.name = uniqueName(next, layout.name + " (imported)");
    layout.createdAt = now; layout.updatedAt = now;
    next = { ...next, layouts: [...next.layouts, layout] };
    imported += 1;
  }
  if (raw.layouts.length > room) problems.push((raw.layouts.length - room) + " layout(s) were not imported (limit " + LIMITS.layouts + ").");
  return { store: next, imported, problems };
}
