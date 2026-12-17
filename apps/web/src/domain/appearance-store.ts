/**
 * Personal appearance preferences (5.0.6, mini-phase 5.0.6.1; owner decision D-6; docs/5.0.6/APPEARANCE-STORE-5.0.6.1.md).
 *
 *   localStorage `northstar-5-appearance-v1`            theme, per-course colour / icon / pin, and the custom course order
 *   localStorage `northstar-5-appearance-unreadable-v1` stored text this build could not read (or had to drop parts of),
 *                                                       kept aside before the first write, never deleted automatically
 *   localStorage `northstar-theme`                      the 5.0.0–5.0.5.7 theme key: read once when no appearance store
 *                                                       exists, and still written on every theme change so an older
 *                                                       build keeps the owner's theme
 *
 * These are NORTHSTAR presentation preferences, keyed by the stable course id. They are never written into a course
 * record, an overlay or Canvas, and they are not academic data. Entries for courses that are missing right now (lost
 * Canvas access, archived, concluded) are KEPT, so the preference returns with the course. Unknown fields (from a later
 * build) are kept on read and written back unchanged. A store from a newer schema version is read but never overwritten.
 */
export const APPEARANCE_KEY = "northstar-5-appearance-v1";
export const APPEARANCE_UNREADABLE_KEY = "northstar-5-appearance-unreadable-v1";
import { WORLD_IDS, isWorldId, type WorldId } from "./worlds";
export const LEGACY_THEME_KEY = "northstar-theme";

/** A Theme World id (src/domain/worlds.ts); "midnight" and "light" are the 5.0.0–5.0.6.1 themes. */
export type ThemeId = WorldId;
export const THEMES: readonly ThemeId[] = WORLD_IDS;
export const COURSE_COLOURS = ["blue", "violet", "teal", "amber", "rose", "slate"] as const;
export type CourseColour = (typeof COURSE_COLOURS)[number];
/** Icon ids; the UI maps each to an icon NORTHSTAR already ships (no new icon assets). */
export const COURSE_ICONS = ["cap", "book", "library", "target", "calendar", "clipboard", "document", "spark"] as const;
export type CourseIcon = (typeof COURSE_ICONS)[number];

export interface CourseAppearance {
  color?: CourseColour;
  icon?: CourseIcon;
  pinned?: boolean;
  /** Fields this build does not know (kept as they were). */
  [unknown: string]: unknown;
}
export interface AppearanceStore {
  format: "northstar-appearance";
  schemaVersion: 1;
  revision: number;
  updatedAt: string;
  theme: ThemeId;
  courses: Record<string, CourseAppearance>;
  /** Course ids in the student's chosen order; ids not listed follow in their natural order. */
  courseOrder: string[];
  /** Top-level fields this build does not know (kept as they were). */
  extra: Record<string, unknown>;
}

export const LIMITS = { courses: 1000, idLength: 200, unknownChars: 4000 } as const;
const KNOWN_TOP = new Set(["format", "schemaVersion", "revision", "updatedAt", "theme", "courses", "courseOrder"]);
const ID = /^[A-Za-z0-9:._~-]{1,200}$/;

export function defaultAppearance(now: string, theme: ThemeId = "midnight"): AppearanceStore {
  return { format: "northstar-appearance", schemaVersion: 1, revision: 0, updatedAt: now, theme, courses: {}, courseOrder: [], extra: {} };
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);
const small = (value: unknown) => { try { return JSON.stringify(value).length <= LIMITS.unknownChars; } catch { return false; } };

export interface ParsedAppearance { store: AppearanceStore; problems: string[]; future: boolean }

/** Validates stored or imported text. Returns null when it is not an appearance store at all. */
export function parseAppearanceStore(raw: unknown, now: string): ParsedAppearance | null {
  if (!isRecord(raw) || raw.format !== "northstar-appearance" || typeof raw.schemaVersion !== "number" || !Number.isInteger(raw.schemaVersion) || raw.schemaVersion < 1) return null;
  const problems: string[] = [];
  const future = raw.schemaVersion > 1;
  const theme: ThemeId = THEMES.includes(raw.theme as ThemeId) ? raw.theme as ThemeId : (problems.push("Unknown theme; Midnight is used."), "midnight");
  const courses: Record<string, CourseAppearance> = {};
  const rawCourses = isRecord(raw.courses) ? raw.courses : (raw.courses !== undefined && problems.push("Course preferences were not a list of courses."), {});
  for (const [id, value] of Object.entries(rawCourses)) {
    if (Object.keys(courses).length >= LIMITS.courses) { problems.push("More than " + LIMITS.courses + " course preferences; the rest were not read."); break; }
    if (!ID.test(id) || !isRecord(value)) { problems.push("A course preference with an invalid id or shape was dropped."); continue; }
    const entry: CourseAppearance = {};
    for (const [key, field] of Object.entries(value)) {
      if (key === "color") { if (COURSE_COLOURS.includes(field as CourseColour)) entry.color = field as CourseColour; else problems.push("An unknown course colour was dropped."); }
      else if (key === "icon") { if (COURSE_ICONS.includes(field as CourseIcon)) entry.icon = field as CourseIcon; else problems.push("An unknown course icon was dropped."); }
      else if (key === "pinned") { if (typeof field === "boolean") { if (field) entry.pinned = true; } else problems.push("An invalid pin value was dropped."); }
      else if (small(field)) entry[key] = field;
      else problems.push("An oversized unknown course field was dropped.");
    }
    if (Object.keys(entry).length) courses[id] = entry;
  }
  const order: string[] = [];
  if (Array.isArray(raw.courseOrder)) {
    for (const id of raw.courseOrder) {
      if (order.length >= LIMITS.courses) break;
      if (typeof id === "string" && ID.test(id) && !order.includes(id)) order.push(id); else problems.push("An invalid or repeated course in the order was dropped.");
    }
  } else if (raw.courseOrder !== undefined) problems.push("The course order was not a list.");
  const extra: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(raw)) if (!KNOWN_TOP.has(key)) { if (small(value)) extra[key] = value; else problems.push("An oversized unknown setting was dropped."); }
  const revision = typeof raw.revision === "number" && Number.isInteger(raw.revision) && raw.revision >= 0 ? raw.revision : 0;
  const updatedAt = typeof raw.updatedAt === "string" && Number.isFinite(Date.parse(raw.updatedAt)) ? raw.updatedAt : now;
  return { store: { format: "northstar-appearance", schemaVersion: 1, revision, updatedAt, theme, courses, courseOrder: order, extra }, problems, future };
}

/** The stored form: known fields plus every unknown field that was kept. */
export function serializeAppearance(store: AppearanceStore): string {
  const { extra, ...known } = store;
  return JSON.stringify({ ...extra, ...known });
}

// ---- Pure edits -----------------------------------------------------------------------------------------------------

function withCourse(store: AppearanceStore, id: string, change: (entry: CourseAppearance) => CourseAppearance): AppearanceStore {
  if (!ID.test(id)) return store;
  const next = change({ ...(store.courses[id] ?? {}) });
  const courses = { ...store.courses };
  for (const key of Object.keys(next)) if (next[key] === undefined) delete next[key];
  if (Object.keys(next).length) courses[id] = next; else delete courses[id];
  return { ...store, courses };
}
export const setTheme = (store: AppearanceStore, theme: ThemeId): AppearanceStore => THEMES.includes(theme) ? { ...store, theme } : store;
export const setCoursePinned = (store: AppearanceStore, id: string, pinned: boolean) => withCourse(store, id, entry => ({ ...entry, pinned: pinned || undefined }));
export const setCourseColour = (store: AppearanceStore, id: string, color: CourseColour | null) => color !== null && !COURSE_COLOURS.includes(color) ? store : withCourse(store, id, entry => ({ ...entry, color: color ?? undefined }));
export const setCourseIcon = (store: AppearanceStore, id: string, icon: CourseIcon | null) => icon !== null && !COURSE_ICONS.includes(icon) ? store : withCourse(store, id, entry => ({ ...entry, icon: icon ?? undefined }));

/**
 * Display order: pinned courses first, then the student's order, then the given (natural) order. Pure; ids of courses
 * not present in `items` are ignored here but stay in the store.
 */
export function orderCourses<T extends { id: string }>(items: readonly T[], store: AppearanceStore): T[] {
  const rank = new Map(store.courseOrder.map((id, index) => [id, index]));
  const natural = new Map(items.map((item, index) => [item.id, index]));
  const key = (item: T) => [store.courses[item.id]?.pinned ? 0 : 1, rank.get(item.id) ?? store.courseOrder.length + natural.get(item.id)!] as const;
  return [...items].sort((a, b) => { const x = key(a), y = key(b); return x[0] - y[0] || x[1] - y[1]; });
}

/**
 * Moves `id` one place earlier (-1) or later (+1) among `visible` (the ids shown together, in display order) and among
 * courses with the same pin state. Ids not visible keep their relative place; nothing is removed from the order.
 */
export function moveCourse(store: AppearanceStore, visible: readonly string[], id: string, delta: -1 | 1): AppearanceStore {
  const pinned = (courseId: string) => Boolean(store.courses[courseId]?.pinned);
  const peers = visible.filter(courseId => pinned(courseId) === pinned(id));
  const at = peers.indexOf(id);
  const to = at + delta;
  if (at < 0 || to < 0 || to >= peers.length) return store;
  const swapped = [...peers]; [swapped[at], swapped[to]] = [swapped[to], swapped[at]];
  // The new order: the visible ids in their new arrangement, then every other id already in the order (kept).
  const arranged = visible.map(courseId => (pinned(courseId) === pinned(id) ? swapped.shift()! : courseId));
  const rest = store.courseOrder.filter(courseId => !arranged.includes(courseId));
  return { ...store, courseOrder: [...arranged, ...rest].slice(0, LIMITS.courses) };
}

// ---- Persistence ------------------------------------------------------------------------------------------------------

export type AppearanceLoad =
  | { status: "loaded" | "new"; store: AppearanceStore; problems: string[] }
  /** Read from a newer schema: shown, never overwritten by this build. */
  | { status: "future"; store: AppearanceStore; problems: string[] }
  /** The saved text could not be read: kept aside, defaults shown. */
  | { status: "recovered"; store: AppearanceStore; problems: string[] }
  | { status: "storage-unavailable"; store: AppearanceStore; problems: string[] };

function storage(): Storage | null {
  try { return typeof window !== "undefined" && window.localStorage ? window.localStorage : null; } catch { return null; }
}
const safeGet = (store: Storage, key: string) => { try { return store.getItem(key); } catch { return null; } };
const legacyTheme = (store: Storage | null): ThemeId => { const value = store ? safeGet(store, LEGACY_THEME_KEY) : null; return isWorldId(value) ? value : "midnight"; };

/** Keeps the original text aside once (never replaces an earlier kept copy). */
function keepAside(store: Storage, text: string) {
  try { if (store.getItem(APPEARANCE_UNREADABLE_KEY) === null) store.setItem(APPEARANCE_UNREADABLE_KEY, text); } catch { /* reported by the caller */ }
}

export function loadAppearance(now = new Date().toISOString()): AppearanceLoad {
  const store = storage();
  if (!store) return { status: "storage-unavailable", store: defaultAppearance(now), problems: ["Browser storage is not available: appearance changes last only for this visit."] };
  const text = safeGet(store, APPEARANCE_KEY);
  // No store yet: start from the 5.0.5.7 theme preference (migration; the old key is left in place).
  if (text === null) return { status: "new", store: defaultAppearance(now, legacyTheme(store)), problems: [] };
  let parsed: ParsedAppearance | null = null;
  try { parsed = parseAppearanceStore(JSON.parse(text), now); } catch { parsed = null; }
  if (!parsed) {
    keepAside(store, text);
    return { status: "recovered", store: defaultAppearance(now, legacyTheme(store)), problems: ["Your appearance preferences could not be read; defaults are shown. The unreadable text is kept."] };
  }
  if (parsed.future) return { status: "future", store: parsed.store, problems: ["These appearance preferences were saved by a newer NORTHSTAR. They are shown, and changes here last only for this visit."] };
  // Parts were dropped: keep the original text aside before any write replaces it.
  if (parsed.problems.length) keepAside(store, text);
  return { status: "loaded", store: parsed.store, problems: parsed.problems };
}

export type AppearanceSave =
  | { ok: true; store: AppearanceStore }
  | { ok: false; reason: "newer-elsewhere"; newer: AppearanceStore }
  | { ok: false; reason: "unavailable" | "future" | "write-failed" };

/** Saves as revision base+1, read back and verified; another tab's newer save is adopted, never overwritten. */
export function saveAppearance(next: AppearanceStore, baseRevision: number, now = new Date().toISOString()): AppearanceSave {
  const store = storage();
  if (!store) return { ok: false, reason: "unavailable" };
  const previous = safeGet(store, APPEARANCE_KEY);
  let current: ParsedAppearance | null = null;
  try { current = previous === null ? null : parseAppearanceStore(JSON.parse(previous), now); } catch { current = null; }
  if (current?.future) return { ok: false, reason: "future" };
  if (current && current.store.revision > baseRevision) return { ok: false, reason: "newer-elsewhere", newer: current.store };
  if (previous !== null && !current) keepAside(store, previous);
  const saved: AppearanceStore = { ...next, revision: Math.max(baseRevision, current?.store.revision ?? 0) + 1, updatedAt: now };
  const text = serializeAppearance(saved);
  try {
    store.setItem(APPEARANCE_KEY, text);
    if (store.getItem(APPEARANCE_KEY) !== text) throw new Error("read-back mismatch");
    // Older builds read the theme from the 5.0.0 key: keep it in step (it is never removed).
    store.setItem(LEGACY_THEME_KEY, saved.theme);
    return { ok: true, store: saved };
  } catch {
    try { if (previous !== null) store.setItem(APPEARANCE_KEY, previous); else store.removeItem(APPEARANCE_KEY); } catch { /* nothing more to do */ }
    return { ok: false, reason: "write-failed" };
  }
}
