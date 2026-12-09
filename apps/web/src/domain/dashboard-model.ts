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
 * - 5.0.4.2 (docs/5.0.4/LAYOUT-MANAGEMENT-5.0.4.2.md): a layout has a SAVED arrangement and, while it is being changed,
 *   an optional DRAFT (its unsaved changes). Customizing edits the draft; Save writes it to the layout, Save as new makes
 *   a new layout from it, Discard drops it. Drafts are kept on the device (autosaved), so nothing is lost on reload.
 *   Starter presets (LAYOUT_PRESETS) are definitions in code; Reset to Default shows the default preset and never
 *   changes or deletes another saved layout.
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
  /** The SAVED arrangement. */
  columns: ColumnPreference;
  widgets: WidgetInstance[];
  createdAt: string;
  updatedAt: string;
  /** 5.0.4.2: the starter preset this layout was made from (informational; used by "Reset to starter"). */
  preset?: string;
  /** 5.0.4.2: unsaved changes (what the dashboard shows while present). Absent when the layout has none. */
  draft?: LayoutDraft;
}
export interface LayoutArrangement { columns: ColumnPreference; widgets: WidgetInstance[] }
export interface LayoutDraft extends LayoutArrangement { updatedAt: string }
export interface DashboardPreferences { density: Density; showSourceLabels: boolean; greeting: boolean; confirmRemove: boolean }
export type SnapshotReason = "manual" | "before-reset" | "before-restore" | "before-import" | "before-delete" | "before-save" | "unsaved-changes";
export const SNAPSHOT_REASONS: readonly SnapshotReason[] = ["manual", "before-reset", "before-restore", "before-import", "before-delete", "before-save", "unsaved-changes"];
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

// layouts: 24 is the 5.0.4.1 limit, kept on purpose. 5.0.4.1 reads only the first 24 layouts, without a warning, and its
// next save drops the rest, so a larger limit would lose saved layouts if the owner rolled back
// (docs/5.0.4/evidence/old-build-compat-result-5.0.4.2.txt).
export const LIMITS = { layouts: 24, widgetsPerLayout: 40, snapshotsPerLayout: 10, snapshotsTotal: 80, nameLength: 60, unknownConfigChars: 4000 } as const;
export const DEFAULT_PREFERENCES: DashboardPreferences = { density: "comfortable", showSourceLabels: true, greeting: true, confirmRemove: true };

export type IdSource = () => string;
export const newId: IdSource = () => (typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2, 10)).replace(/[^A-Za-z0-9_-]/g, "").slice(0, 36);

// ---------------------------------------------------------------------------------------------------------------------
// Templates (starting arrangements, not rigid layouts)
// ---------------------------------------------------------------------------------------------------------------------
type Seed = [type: string, size: WidgetSize, config?: Record<string, unknown>];
export const MODE_TEMPLATES: Record<DashboardMode, readonly Seed[]> = {
  // 5.0.4.2: the same ten cards at the same sizes as 5.0.4, reordered so the grid has no gaps at 2, 3 or 4 columns
  // (the 5.0.4 order left a gap beside Quick Links on an 11-inch iPad in landscape).
  normal: [
    ["schedule", "medium"], ["course-progress", "medium"], ["priorities", "medium"], ["month", "medium"],
    ["coursework-status", "wide"], ["deadline-chart", "wide"], ["course-overview", "large"], ["today", "small"], ["quick-links", "small"], ["reminders", "small"],
  ],
  // 5.0.4.2: reordered (same cards) so the grid has no gaps at 2, 3 or 4 columns.
  study: [
    ["message", "wide", { text: "Study session: one focused block at a time.", tone: "accent" }], ["countdown", "small", { target: "next-deadline" }],
    ["upcoming-work", "medium"], ["priorities", "medium"], ["schedule", "medium", { range: "today" }], ["study-queue", "small"],
    ["workload", "wide"], ["resources", "medium"], ["checklist", "medium", { title: "Study plan" }],
  ],
  exam: [
    ["exam-prep", "large"], ["countdown", "small", { target: "next-exam" }], ["study-queue", "small"],
    ["checklist", "medium", { title: "Revision tasks" }], ["milestones", "medium"], ["deadlines", "medium"],
    ["schedule", "medium", { range: "week" }], ["course-overview", "medium"], ["note", "medium", { title: "Exam notes" }],
  ],
};
export const DEFAULT_LAYOUT_NAMES: Record<DashboardMode, string> = { normal: "Everyday", study: "Study session", exam: "Exam preparation" };

/**
 * 5.0.4.2 starter presets: built-in, ready-to-use compositions. They are definitions (never stored, never deleted);
 * a new store starts with one layout made from each. More presets can be added here later (a preset id is stable and
 * is recorded on layouts made from it). Exactly one preset is the NORTHSTAR default (Reset to Default). The default's
 * cards and sizes are those of the 5.0.4 default dashboard (order adjusted in 5.0.4.2 so it has no gaps).
 */
export interface LayoutPreset { id: string; name: string; mode: DashboardMode; summary: string; isDefault: boolean; seeds: readonly Seed[] }
export const LAYOUT_PRESETS: readonly LayoutPreset[] = [
  { id: "everyday", name: DEFAULT_LAYOUT_NAMES.normal, mode: "normal", isDefault: true, seeds: MODE_TEMPLATES.normal,
    summary: "The NORTHSTAR default: schedule, course progress, priorities, coursework status, deadlines chart and calendar." },
  { id: "study-session", name: DEFAULT_LAYOUT_NAMES.study, mode: "study", isDefault: false, seeds: MODE_TEMPLATES.study,
    summary: "Focused study: a session message, next-deadline countdown, upcoming work, today's schedule, study queue and a study plan." },
  { id: "exam-preparation", name: DEFAULT_LAYOUT_NAMES.exam, mode: "exam", isDefault: false, seeds: MODE_TEMPLATES.exam,
    summary: "Exam preparation: exam readiness, exam countdown, revision tasks, milestones, deadlines and exam notes." },
];
export const DEFAULT_PRESET: LayoutPreset = LAYOUT_PRESETS.find(item => item.isDefault)!;
export function presetById(id: string | undefined): LayoutPreset | undefined { return id ? LAYOUT_PRESETS.find(item => item.id === id) : undefined; }
const modePreset = (mode: DashboardMode) => LAYOUT_PRESETS.find(item => item.mode === mode)!;
export function presetWidgets(preset: LayoutPreset, ids: IdSource): WidgetInstance[] {
  return preset.seeds.flatMap(([type, size, config]) => { const instance = instanceFrom(type, size, ids, config); return instance ? [instance] : []; });
}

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
  return { id: ids(), name, mode, columns: "auto", widgets: templateWidgets(mode, ids), createdAt: now, updatedAt: now, preset: modePreset(mode).id };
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
  // The copy is of the SAVED layout; unsaved changes stay with the original (5.0.4.2).
  const { draft: _draft, ...saved } = source;
  const copy: DashboardLayout = { ...structuredCloneJson(saved), id: ids(), name: cleanName(name ?? "") || uniqueName(store, source.name + " copy"), createdAt: now, updatedAt: now };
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
  const layout: DashboardLayout = {
    id, name: typeof raw.name === "string" && cleanName(raw.name) ? cleanName(raw.name) : DEFAULT_LAYOUT_NAMES[raw.mode as DashboardMode], mode: raw.mode as DashboardMode,
    columns: parseColumns(raw.columns), widgets, createdAt: isIso(raw.createdAt) ? raw.createdAt : now, updatedAt: isIso(raw.updatedAt) ? raw.updatedAt : now,
  };
  // 5.0.4.2 optional fields. An unknown (future) preset id is kept as an origin label; a draft is validated like the
  // saved arrangement (its instances may share ids with saved ones: they are the same cards) and dropped when it
  // equals the saved arrangement.
  if (typeof raw.preset === "string" && /^[a-z0-9-]{1,40}$/.test(raw.preset)) layout.preset = raw.preset;
  if (isRecord(raw.draft) && Array.isArray(raw.draft.widgets)) {
    const draftUsed = new Set<string>();
    const draftWidgets = raw.draft.widgets.slice(0, LIMITS.widgetsPerLayout).flatMap(item => { const widget = parseWidget(item, ids, draftUsed, problems); return widget ? [widget] : []; });
    const draft: LayoutDraft = { columns: parseColumns(raw.draft.columns), widgets: draftWidgets, updatedAt: isIso(raw.draft.updatedAt) ? raw.draft.updatedAt : now };
    if (!sameArrangement(draft, layout)) layout.draft = draft;
  } else if (raw.draft !== undefined) problems.push("Unsaved changes to “" + layout.name + "” were not readable and were left out; the saved layout is unchanged.");
  return layout;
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
    const reason = SNAPSHOT_REASONS.find(value => value === item.reason) ?? "manual";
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
/** Exports the SAVED layouts (unsaved changes are not exported; the UI says so). */
export function exportLayouts(store: DashboardStore, layoutIds: readonly string[] | "all", now: string): string {
  const layouts = store.layouts.filter(layout => layoutIds === "all" || layoutIds.includes(layout.id)).map(({ draft: _draft, ...saved }) => saved);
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
    const layout = parseLayout(isRecord(item) ? { ...item, id: undefined, draft: undefined } : item, ids, used, problems, now);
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

// ---------------------------------------------------------------------------------------------------------------------
// 5.0.4.2 Layout management: saved arrangement and unsaved changes (draft), save / save as / discard, starter presets,
// Reset to Default, card replacement and gap-aware sizing. All pure; the saved arrangement changes only through Save.
// ---------------------------------------------------------------------------------------------------------------------
function canonical(value: unknown): string {
  if (Array.isArray(value)) return "[" + value.map(canonical).join(",") + "]";
  if (isRecord(value)) return "{" + Object.keys(value).sort().map(key => JSON.stringify(key) + ":" + canonical(value[key])).join(",") + "}";
  return JSON.stringify(value) ?? "null";
}
const cardKey = (widget: WidgetInstance) => canonical({ type: widget.type, size: widget.size, title: widget.title ?? null, config: widget.config });
/** Same columns and the same cards in the same order with the same sizes, titles and settings (instance ids ignored). */
export function sameArrangement(a: LayoutArrangement, b: LayoutArrangement): boolean {
  return a.columns === b.columns && a.widgets.length === b.widgets.length && a.widgets.every((widget, index) => cardKey(widget) === cardKey(b.widgets[index]));
}
/** What the dashboard shows for a layout: its unsaved changes when present, otherwise the saved arrangement. */
export function arrangementOf(layout: DashboardLayout): LayoutArrangement { return layout.draft ?? { columns: layout.columns, widgets: layout.widgets }; }
export function hasUnsavedChanges(layout: DashboardLayout): boolean { return Boolean(layout.draft); }
/** A layout as it is shown (draft applied), for rendering and for the existing per-layout operations. */
export function workingLayout(layout: DashboardLayout): DashboardLayout {
  return layout.draft ? { ...layout, columns: layout.draft.columns, widgets: layout.draft.widgets } : layout;
}

/**
 * Applies an arrangement edit (any of the layout operations above) to what is shown and records the result as the
 * layout's unsaved changes. The saved arrangement is not touched; an edit that returns to it clears the draft.
 */
export function editDraft(layout: DashboardLayout, update: (working: DashboardLayout) => DashboardLayout, now: string): DashboardLayout {
  const working = workingLayout(layout);
  const next = update(working);
  if (next === working) return layout;
  const arrangement: LayoutArrangement = { columns: next.columns, widgets: next.widgets };
  const { draft: _previous, ...saved } = layout;
  return sameArrangement(arrangement, layout) ? saved : { ...saved, draft: { ...arrangement, updatedAt: now } };
}

/**
 * Personal content changed from inside a card outside customizing (ticking a checklist item) belongs to the card, not
 * to the arrangement: it is applied to the saved card and to its unsaved copy alike, so it never creates unsaved changes.
 */
export function updateCardContent(layout: DashboardLayout, id: string, config: Record<string, unknown>, now: string): DashboardLayout {
  const savedHas = layout.widgets.some(item => item.id === id);
  const saved = savedHas ? configureWidget(layout, id, { config }, now) : layout;
  if (!layout.draft) return saved;
  const draftLayout = configureWidget({ ...layout, columns: layout.draft.columns, widgets: layout.draft.widgets }, id, { config }, now);
  const result: DashboardLayout = { ...saved, draft: { columns: layout.draft.columns, widgets: draftLayout.widgets, updatedAt: layout.draft.updatedAt } };
  if (sameArrangement(result.draft!, result)) delete result.draft;
  return result;
}

const findLayout = (store: DashboardStore, id: string) => store.layouts.find(item => item.id === id);

/** Save: the unsaved changes become the layout; the previous saved version is kept as a restore point. */
export function saveLayoutChanges(store: DashboardStore, layoutId: string, now: string, ids: IdSource = newId): DashboardStore {
  const layout = findLayout(store, layoutId);
  if (!layout?.draft) return store;
  const kept = saveSnapshot(store, layoutId, "before-save", now, ids);
  const { draft, ...rest } = layout;
  return replaceLayout(kept, { ...rest, columns: draft.columns, widgets: structuredCloneJson(draft.widgets), updatedAt: now });
}

/** Save as new: a new layout (new ids) with what is shown now; the original goes back to its saved arrangement. */
export function saveLayoutAs(store: DashboardStore, layoutId: string, name: string, now: string, ids: IdSource = newId, mode?: DashboardMode): DashboardStore {
  const source = findLayout(store, layoutId);
  if (!source || store.layouts.length >= LIMITS.layouts) return store;
  const shown = arrangementOf(source);
  const { draft: _draft, ...original } = source;
  const copy: DashboardLayout = {
    id: ids(), name: uniqueName(store, cleanName(name) || source.name + " copy"), mode: mode ?? source.mode, columns: shown.columns,
    widgets: structuredCloneJson(shown.widgets).map(widget => ({ ...widget, id: ids() })), createdAt: now, updatedAt: now, ...(source.preset ? { preset: source.preset } : {}),
  };
  const reverted = replaceLayout(store, original);
  return switchLayout({ ...reverted, layouts: [...reverted.layouts, copy] }, copy.id);
}

/** Discard: back to the saved arrangement. The discarded changes are kept as a restore point. */
export function discardLayoutChanges(store: DashboardStore, layoutId: string, now: string, ids: IdSource = newId): DashboardStore {
  const layout = findLayout(store, layoutId);
  if (!layout?.draft) return store;
  const { draft, ...saved } = layout;
  const snapshot: LayoutSnapshot = { id: ids(), layoutId, name: layout.name, mode: layout.mode, columns: draft.columns, widgets: structuredCloneJson(draft.widgets), savedAt: now, reason: "unsaved-changes" };
  return replaceLayout({ ...store, snapshots: trimSnapshots([...store.snapshots, snapshot]) }, saved);
}

/** The starter a layout returns to with "Reset to starter": its own preset, else its mode's starter. */
export function starterFor(layout: DashboardLayout): LayoutPreset { return presetById(layout.preset) ?? modePreset(layout.mode); }
/** Reset to starter: the starter's cards become the layout's unsaved changes (Save keeps them, Discard undoes them). */
export function resetLayoutToStarter(store: DashboardStore, layoutId: string, now: string, ids: IdSource = newId): DashboardStore {
  const layout = findLayout(store, layoutId);
  if (!layout) return store;
  const starter = starterFor(layout);
  return replaceLayout(store, editDraft(layout, working => ({ ...working, columns: "auto", widgets: presetWidgets(starter, ids) }), now));
}
/** Restoring a restore point of an existing layout puts it on screen as unsaved changes; a deleted layout comes back saved. */
export function restoreVersion(store: DashboardStore, snapshotId: string, now: string, ids: IdSource = newId): DashboardStore {
  const snapshot = store.snapshots.find(item => item.id === snapshotId);
  if (!snapshot) return store;
  const existing = findLayout(store, snapshot.layoutId);
  if (!existing) return restoreSnapshot(store, snapshotId, now, ids);
  const next = editDraft(existing, working => ({ ...working, columns: snapshot.columns, widgets: structuredCloneJson(snapshot.widgets) }), now);
  return switchLayout(next === existing ? store : replaceLayout(store, next), existing.id);
}

export type NewLayoutSource = { kind: "empty" } | { kind: "preset"; presetId: string } | { kind: "copy"; layoutId: string };
/** Creates and selects a new, saved layout: genuinely empty, from a starter preset, or a copy of a layout as shown. */
export function createLayoutFrom(store: DashboardStore, options: { name: string; mode: DashboardMode; source: NewLayoutSource }, now: string, ids: IdSource = newId): DashboardStore {
  if (store.layouts.length >= LIMITS.layouts) return store;
  const { source } = options;
  let arrangement: LayoutArrangement = { columns: "auto", widgets: [] };
  let preset: string | undefined;
  let fallback = "Empty layout";
  if (source.kind === "preset") {
    const found = presetById(source.presetId);
    if (!found) return store;
    arrangement = { columns: "auto", widgets: presetWidgets(found, ids) }; preset = found.id; fallback = found.name;
  } else if (source.kind === "copy") {
    const original = findLayout(store, source.layoutId);
    if (!original) return store;
    const shown = arrangementOf(original);
    arrangement = { columns: shown.columns, widgets: structuredCloneJson(shown.widgets).map(widget => ({ ...widget, id: ids() })) }; preset = original.preset; fallback = original.name + " copy";
  }
  const layout: DashboardLayout = { id: ids(), name: uniqueName(store, cleanName(options.name) || fallback), mode: options.mode, ...arrangement, createdAt: now, updatedAt: now, ...(preset ? { preset } : {}) };
  return switchLayout({ ...store, layouts: [...store.layouts, layout] }, layout.id);
}

/** A layout whose SAVED arrangement is exactly the preset's (preferring one made from it and the one in use). */
function pristineLayoutFor(store: DashboardStore, preset: LayoutPreset): DashboardLayout | undefined {
  const reference: LayoutArrangement = { columns: "auto", widgets: presetWidgets(preset, () => "x") };
  const matches = store.layouts.filter(layout => layout.mode === preset.mode && sameArrangement(layout, reference));
  const active = store.activeLayout[preset.mode];
  return matches.sort((a, b) => Number(b.id === active) - Number(a.id === active) || Number(b.preset === preset.id) - Number(a.preset === preset.id))[0];
}

/**
 * Use a starter preset: switches to a layout that is still exactly that starter (with no unsaved changes); otherwise
 * adds a new layout made from it. Existing layouts are never changed.
 */
export function openPreset(store: DashboardStore, presetId: string, now: string, ids: IdSource = newId): DashboardStore {
  const preset = presetById(presetId);
  if (!preset) return store;
  const pristine = pristineLayoutFor(store, preset);
  if (pristine && !pristine.draft) return switchLayout(store, pristine.id);
  return createLayoutFrom(store, { name: preset.name, mode: preset.mode, source: { kind: "preset", presetId } }, now, ids);
}

export type ResetToDefaultPlan = { kind: "switch"; layoutId: string; discardsChanges: boolean } | { kind: "create"; name: string } | { kind: "full" };
/** What Reset to Default will do (the confirmation says it before anything changes). */
export function planResetToDefault(store: DashboardStore): ResetToDefaultPlan {
  const pristine = pristineLayoutFor(store, DEFAULT_PRESET);
  if (pristine) return { kind: "switch", layoutId: pristine.id, discardsChanges: Boolean(pristine.draft) };
  return store.layouts.length >= LIMITS.layouts ? { kind: "full" } : { kind: "create", name: uniqueName(store, DEFAULT_PRESET.name) };
}
/**
 * Reset to Default: the dashboard shows the original NORTHSTAR default (Normal mode). It uses a layout that is still
 * the default (its unsaved changes, if any, are kept as a restore point) or adds one. No other saved layout is changed
 * or deleted.
 */
export function resetToDefault(store: DashboardStore, now: string, ids: IdSource = newId): DashboardStore {
  const plan = planResetToDefault(store);
  if (plan.kind === "full") return store;
  if (plan.kind === "create") return createLayoutFrom(store, { name: plan.name, mode: DEFAULT_PRESET.mode, source: { kind: "preset", presetId: DEFAULT_PRESET.id } }, now, ids);
  const cleared = plan.discardsChanges ? discardLayoutChanges(store, plan.layoutId, now, ids) : store;
  return switchLayout(cleared, plan.layoutId);
}

/** Moves a layout to another mode (each mode keeps at least one layout). */
export function setLayoutMode(store: DashboardStore, layoutId: string, mode: DashboardMode, now: string): DashboardStore {
  const layout = findLayout(store, layoutId);
  if (!layout || layout.mode === mode || store.layouts.filter(item => item.mode === layout.mode).length <= 1) return store;
  const layouts = store.layouts.map(item => item.id === layoutId ? { ...item, mode, updatedAt: now } : item);
  const activeLayout = { ...store.activeLayout };
  const wasActive = activeLayout[layout.mode] === layoutId;
  if (wasActive) activeLayout[layout.mode] = layouts.find(item => item.mode === layout.mode)!.id;
  const moved = { ...store, layouts, activeLayout };
  return wasActive && store.activeMode === layout.mode ? switchLayout(moved, layoutId) : moved;
}

// ---- Grid flow (mirrors CSS grid auto-placement without dense packing) ---------------------------------------------
/** Empty cells the grid leaves BEFORE the last card (gaps a reader sees). Trailing space after the last card is not a gap. */
export function gridGaps(widgets: readonly Pick<WidgetInstance, "size">[], columns: number): number { return gridFlow(widgets, columns).gaps; }
/** Gaps (as above) and where the next card would start (row, column). */
export function gridFlow(widgets: readonly Pick<WidgetInstance, "size">[], columns: number): { gaps: number; row: number; column: number } {
  const occupied: boolean[][] = [];
  let row = 0, column = 0;
  const fits = (r: number, c: number, w: number, h: number) => { if (c + w > columns) return false; for (let y = r; y < r + h; y += 1) for (let x = c; x < c + w; x += 1) if (occupied[y]?.[x]) return false; return true; };
  for (const widget of widgets) {
    const span = spanFor(widget.size, columns);
    while (!fits(row, column, span.columns, span.rows)) { column += 1; if (column >= columns) { column = 0; row += 1; } }
    for (let y = row; y < row + span.rows; y += 1) { occupied[y] ??= []; for (let x = column; x < column + span.columns; x += 1) occupied[y][x] = true; }
    column += span.columns;
    if (column >= columns) { column = 0; row += 1; }
  }
  let gaps = 0;
  for (let y = 0; y <= row && y < occupied.length; y += 1) for (let x = 0; x < columns; x += 1) if ((y < row || x < column) && !occupied[y]?.[x]) gaps += 1;
  return { gaps, row, column };
}
/**
 * The size to offer first when adding a card at the end: the supported size that leaves no gap and, when the last row
 * is partly filled, completes it; otherwise the card's default size.
 */
export function suggestSize(layout: DashboardLayout, type: string, columns: number): WidgetSize | undefined {
  const definition = widgetDefinition(type);
  if (!definition) return undefined;
  const start = gridFlow(layout.widgets, columns);
  const cost = (size: WidgetSize) => {
    const after = gridFlow([...layout.widgets, { size }], columns);
    const unfilled = start.column > 0 && after.row === start.row ? columns - after.column : 0;
    return after.gaps * 10 + unfilled * 2 + (size === definition.defaultSize ? 0 : 1);
  };
  return [...definition.sizes].sort((a, b) => cost(a) - cost(b))[0];
}
/** Size for a replacement card: the same size when it supports it, otherwise the nearest supported footprint. */
export function replacementSize(layout: DashboardLayout, index: number, size: WidgetSize, type: string, columns: number): WidgetSize | undefined {
  const definition = widgetDefinition(type);
  if (!definition) return undefined;
  if (definition.sizes.includes(size)) return size;
  const from = SIZE_SPANS[size];
  const cost = (candidate: WidgetSize) => {
    const to = SIZE_SPANS[candidate];
    const widgets = layout.widgets.map((widget, position) => position === index ? { size: candidate } : widget);
    return (Math.abs(to.columns - from.columns) * 3 + Math.abs(to.rows - from.rows)) * 10 + gridGaps(widgets, columns);
  };
  return [...definition.sizes].sort((a, b) => cost(a) - cost(b))[0];
}
export type ReplaceCheck = { ok: true } | { ok: false; reason: "same" | "single-instance" | "unknown" };
export function canReplaceWith(layout: DashboardLayout, id: string, type: string): ReplaceCheck {
  const item = layout.widgets.find(entry => entry.id === id);
  const definition = widgetDefinition(type);
  if (!item || !definition) return { ok: false, reason: "unknown" };
  if (item.type === type) return { ok: false, reason: "same" };
  if (!definition.multiple && layout.widgets.some(entry => entry.type === type)) return { ok: false, reason: "single-instance" };
  return { ok: true };
}
/**
 * Replaces one card with another type in the same position. The size is kept when the new card supports it,
 * otherwise the nearest supported size is used. Settings the two cards have in common (for example the course) carry
 * over; everything else starts from the new card's defaults. No other card changes.
 */
export function replaceWidget(layout: DashboardLayout, id: string, type: string, now: string, ids: IdSource = newId, columns = 3): DashboardLayout {
  if (!canReplaceWith(layout, id, type).ok) return layout;
  const index = layout.widgets.findIndex(entry => entry.id === id);
  const item = layout.widgets[index];
  const before = widgetDefinition(item.type);
  const after = widgetDefinition(type)!;
  const shared: Record<string, unknown> = {};
  for (const field of after.fields) {
    const old = before?.fields.find(entry => entry.key === field.key && entry.kind === field.kind);
    if (old && field.kind !== "items" && field.kind !== "text" && field.kind !== "textarea" && field.key in item.config) shared[field.key] = item.config[field.key];
  }
  const size = replacementSize(layout, index, item.size, type, columns)!;
  const replacement: WidgetInstance = { id: ids(), type, size, config: sanitizeWidgetConfig(after, { ...defaultConfig(after), ...shared }) };
  return touch(layout, layout.widgets.map((entry, position) => position === index ? replacement : entry), now);
}
