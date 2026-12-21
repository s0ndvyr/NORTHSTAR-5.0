import type { AcademicEvent, AcademicSnapshot, RecordSource } from "./academic";
import { assignmentStateText, isFinishedForPlanning, needsAttention, selectAssignmentLifecycle } from "./academic";
import { MAX_OCCURRENCES } from "./academic-extensions";
import { activeCourseIds } from "./course-lifecycle";
import { addDays, addMonths, dateKeyOf, daysBetween, startOfDay, wallTime, wallTimeToInstant, weekdayOf } from "./timezone";

/**
 * Calendar model (Phase 5.0.3; CALENDAR-DATA-AND-INTERACTION-SPECIFICATION.md). Pure functions over the unified
 * workspace view: no copies of assignments or events are stored.
 * - Assignment deadlines and personal targets are PROJECTED from the assignment record (never stored as events).
 * - Recurring personal events are one series record; occurrences are computed (with exceptions and per-occurrence
 *   overrides) in the series' own time zone, so a 9:00 class stays at 9:00 across daylight-saving changes.
 * - All-day events use calendar dates only (never shifted by a time zone).
 * - Nothing here moves, deletes or rewrites an event: conflict suggestions are proposals the user applies.
 */
export type CalendarItemKind = "deadline" | "target" | "class" | "study" | "office-hours" | "exam" | "reminder" | "personal" | "institution"
  /** 5.0.7 school layers (calendar-school.ts): a non-class school period, a fixed school event, a school-day banner, a marking-period boundary. */
  | "period" | "school" | "day" | "boundary";

export interface CalendarItem {
  /** Unique per occurrence. */
  key: string;
  /** The canonical record (event id or assignment id). */
  sourceId: string;
  /** Series occurrence key (YYYY-MM-DD of its original start); absent for single items. */
  occurrenceKey?: string;
  series: boolean;
  overridden: boolean;
  kind: CalendarItemKind;
  title: string;
  courseId?: string;
  assignmentId?: string;
  start: number;
  end: number;
  allDay: boolean;
  /** All-day items: inclusive date range. */
  startDate?: string;
  endDate?: string;
  /** Deadlines and targets are instants, not intervals. */
  point: boolean;
  source: RecordSource;
  readOnly: boolean;
  /**
   * 5.0.4 universal event editing — every item has an editing pathway:
   * "direct" (a NORTHSTAR or demo event: edited in place), "adjust" (a Canvas event: a personal adjustment, Canvas
   * unchanged), "assignment" (a deadline or target: the assignment's own editor and your target date).
   */
  editPath: "direct" | "adjust" | "assignment" | "schedule" | "periods";
  /** A Canvas event shown with your adjustment (and whether Canvas changed an adjusted field since). */
  adjusted: boolean;
  adjustmentOutdated: boolean;
  /** Lower is more important (stacking order). */
  priority: number;
  stateText: string;
  finished: boolean;
  attention: boolean;
  notes: string;
  /** Provider data with an end before its start (shown as an instant and flagged; never "corrected"). */
  invalidRange: boolean;
}

export const KIND_LABELS: Record<CalendarItemKind, string> = {
  deadline: "Assignment deadline", target: "Your target", class: "Class", study: "Study session", "office-hours": "Office hours",
  exam: "Exam", reminder: "Reminder", personal: "Personal", institution: "Canvas event",
  period: "School period", school: "School event", day: "School day", boundary: "Marking period",
};

/** Stacking priority (lower first): what must not be missed comes first; nothing is ever dropped. */
export function itemPriority(kind: CalendarItemKind, attention: boolean, finished: boolean): number {
  if (finished) return 10;
  if (kind === "deadline") return attention ? 0 : 2;
  return ({ exam: 1, class: 3, institution: 4, school: 4, "office-hours": 5, boundary: 5, study: 6, personal: 7, reminder: 8, period: 8, day: 4, target: 9 } as Partial<Record<CalendarItemKind, number>>)[kind] ?? 9;
}

function eventKind(event: AcademicEvent): CalendarItemKind {
  if (event.kind === "institution") return "institution";
  return event.activity ?? event.kind;
}

export interface Occurrence { key: string; start: number; end: number; title: string; notes: string; overridden: boolean; startDate?: string; endDate?: string }

/**
 * All occurrences of a personal event (a single event has one). Bounded: a series is limited by `until` or `count`
 * (validated) and never yields more than MAX_OCCURRENCES. Weekly series step by whole weeks from the start week;
 * monthly series skip months without that day (e.g. the 31st), which is stated in the editor.
 */
export function eventOccurrences(event: AcademicEvent, viewerTimeZone: string): Occurrence[] {
  const timeZone = event.timeZone ?? viewerTimeZone;
  const start = Date.parse(event.startsAt);
  const end = Date.parse(event.endsAt);
  const baseKey = event.allDay && event.startDate ? event.startDate : dateKeyOf(start, timeZone);
  const spanDays = event.allDay && event.startDate && event.endDate ? daysBetween(event.startDate, event.endDate) : 0;
  const { hour, minute } = wallTime(start, timeZone);
  const duration = Math.max(0, end - start);
  const make = (key: string): Occurrence => {
    if (event.allDay) {
      const endDate = addDays(key, spanDays);
      return { key, start: startOfDay(key, timeZone), end: startOfDay(addDays(endDate, 1), timeZone), title: event.title, notes: event.notes, overridden: false, startDate: key, endDate };
    }
    const occurrenceStart = key === baseKey ? start : wallTimeToInstant(key, hour, minute, timeZone);
    return { key, start: occurrenceStart, end: occurrenceStart + duration, title: event.title, notes: event.notes, overridden: false };
  };
  const recurrence = event.recurrence;
  if (!recurrence) return [make(baseKey)];
  const keys: string[] = [];
  const limit = Math.min(recurrence.count ?? MAX_OCCURRENCES, MAX_OCCURRENCES);
  const within = (key: string) => recurrence.until === undefined || key <= recurrence.until;
  if (recurrence.frequency === "daily") {
    for (let step = 0; keys.length < limit; step += 1) { const key = addDays(baseKey, step * recurrence.interval); if (!within(key)) break; keys.push(key); }
  } else if (recurrence.frequency === "weekly") {
    const days = [...(recurrence.byWeekday ?? [weekdayOf(baseKey)])].sort((a, b) => a - b);
    const weekStart = addDays(baseKey, -weekdayOf(baseKey));
    outer: for (let week = 0; keys.length < limit; week += recurrence.interval) {
      for (const day of days) {
        const key = addDays(weekStart, week * 7 + day);
        if (key < baseKey) continue;
        if (!within(key) || keys.length >= limit) break outer;
        keys.push(key);
      }
      if (week > 52 * 20) break;
    }
  } else {
    for (let step = 0, guard = 0; keys.length < limit && guard < 1200; step += recurrence.interval, guard += 1) {
      const key = addMonths(baseKey, step);
      if (key === null) continue;
      if (!within(key)) break;
      keys.push(key);
    }
  }
  const skipped = new Set(event.exceptions ?? []);
  return keys.filter(key => !skipped.has(key)).map(key => {
    const occurrence = make(key);
    const override = event.overrides?.[key];
    if (!override) return occurrence;
    return { ...occurrence, start: Date.parse(override.startsAt), end: Date.parse(override.endsAt), title: override.title ?? event.title, notes: override.notes ?? event.notes, overridden: true };
  });
}

export interface CalendarOptions {
  viewerTimeZone: string;
  now?: number;
  /** Include courses archived or hidden by you, and courses concluded in Canvas (history). */
  includeArchived?: boolean;
  courseIds?: Set<string>;
  sources?: Set<"personal" | "provider" | "deadline">;
}

/** Every calendar item of the view (all occurrences), filtered by course state, course and source. */
export function buildCalendarItems(view: AcademicSnapshot, options: CalendarOptions): CalendarItem[] {
  const now = options.now ?? Date.now();
  const active = activeCourseIds(view);
  const knownCourses = new Set(view.courses.map(course => course.id));
  const courseAllowed = (courseId: string | undefined) => {
    if (courseId && options.courseIds && !options.courseIds.has(courseId)) return false;
    return options.includeArchived || courseId === undefined || !knownCourses.has(courseId) || active.has(courseId);
  };
  const sourceAllowed = (kind: "personal" | "provider" | "deadline") => !options.sources || options.sources.has(kind);
  const items: CalendarItem[] = [];
  if (sourceAllowed("deadline")) for (const assignment of view.assignments) {
    if (!courseAllowed(assignment.courseId)) continue;
    const finished = isFinishedForPlanning(assignment);
    const attention = needsAttention(assignment, now);
    const base = { sourceId: assignment.id, series: false, overridden: false, courseId: assignment.courseId, assignmentId: assignment.id, allDay: false, point: true, source: assignment.source, readOnly: true, editPath: "assignment" as const, adjusted: false, adjustmentOutdated: false, notes: assignment.personalNotes, invalidRange: false };
    if (assignment.dueAt !== null) {
      const at = Date.parse(assignment.dueAt);
      items.push({ ...base, key: "deadline:" + assignment.id, kind: "deadline", title: assignment.title, start: at, end: at, priority: itemPriority("deadline", attention, finished), stateText: assignmentStateText(assignment), finished, attention });
    }
    // Personal target: separate from (never replacing) the official deadline; hidden once the work is finished.
    if (assignment.personalTargetAt && !finished) {
      const at = Date.parse(assignment.personalTargetAt);
      items.push({ ...base, key: "target:" + assignment.id, kind: "target", title: assignment.title, start: at, end: at, priority: itemPriority("target", false, false), stateText: "Your target", finished: false, attention: false });
    }
  }
  for (const event of view.events ?? []) {
    const provider = event.source === "canvas";
    if (!sourceAllowed(provider ? "provider" : "personal") || !courseAllowed(event.courseId)) continue;
    const kind = eventKind(event);
    const occurrences = eventOccurrences(event, options.viewerTimeZone);
    for (const occurrence of occurrences) {
      const invalidRange = occurrence.end < occurrence.start;
      items.push({
        key: event.id + (event.recurrence ? "@" + occurrence.key : ""), sourceId: event.id, ...(event.recurrence ? { occurrenceKey: occurrence.key } : {}),
        series: Boolean(event.recurrence), overridden: occurrence.overridden, kind, title: occurrence.title, courseId: event.courseId, assignmentId: event.assignmentId,
        start: occurrence.start, end: invalidRange ? occurrence.start : occurrence.end, allDay: Boolean(event.allDay), startDate: occurrence.startDate, endDate: occurrence.endDate,
        point: invalidRange, source: event.source, readOnly: event.source === "canvas", editPath: event.source === "canvas" ? "adjust" : "direct",
        adjusted: Boolean(event.adjustment), adjustmentOutdated: event.adjustment?.canvasChangedSince === true, priority: itemPriority(kind, false, false),
        stateText: KIND_LABELS[kind], finished: false, attention: false, notes: occurrence.notes, invalidRange,
      });
    }
  }
  return items.sort(compareItems);
}

export function compareItems(a: CalendarItem, b: CalendarItem): number {
  return a.start - b.start || a.priority - b.priority || a.title.localeCompare(b.title) || a.key.localeCompare(b.key);
}

/** Items on a calendar date in the viewer's zone. Cross-midnight items appear on every date they touch. */
export function itemsOnDate(items: CalendarItem[], key: string, timeZone: string): CalendarItem[] {
  const dayStart = startOfDay(key, timeZone);
  const dayEnd = startOfDay(addDays(key, 1), timeZone);
  return items.filter(item => {
    if (item.allDay && item.startDate && item.endDate) return item.startDate <= key && key <= item.endDate;
    if (item.point) return item.start >= dayStart && item.start < dayEnd;
    return item.start < dayEnd && item.end > dayStart;
  });
}

/** Compact day (month/semester cells): the most important items first, and an exact count of the rest. Never drops one. */
export function compactDay(items: CalendarItem[], maxVisible: number): { visible: CalendarItem[]; more: CalendarItem[]; total: number } {
  const ordered = [...items].sort((a, b) => a.priority - b.priority || a.start - b.start || a.key.localeCompare(b.key));
  const visible = ordered.slice(0, Math.max(0, maxVisible));
  return { visible, more: ordered.slice(visible.length), total: ordered.length };
}

export interface TimedPlacement { item: CalendarItem; column: number; columns: number; top: number; height: number }
export interface OverflowChip { start: number; end: number; top: number; height: number; items: CalendarItem[] }

/**
 * Day/week time grid layout. Overlapping timed items form clusters; inside a cluster the most important items get
 * side-by-side columns (up to maxColumns, the last column kept for overflow when needed), and any further items become a
 * "+N" chip over the cluster's time span that opens the full list. Every item is either placed or counted in a chip.
 * top/height are fractions of the visible window [windowStart, windowEnd).
 */
export function layoutTimed(items: CalendarItem[], windowStart: number, windowEnd: number, maxColumns: number): { placed: TimedPlacement[]; overflow: OverflowChip[] } {
  const span = windowEnd - windowStart;
  const timed = items.filter(item => !item.allDay).map(item => ({ item, start: Math.max(item.start, windowStart), end: Math.min(Math.max(item.end, item.start + 15 * 60_000), windowEnd) }))
    .filter(entry => entry.end > windowStart && entry.start < windowEnd).sort((a, b) => a.start - b.start || a.item.priority - b.item.priority);
  const clusters: Array<typeof timed> = [];
  let clusterEnd = -Infinity;
  for (const entry of timed) {
    if (entry.start >= clusterEnd) { clusters.push([]); clusterEnd = entry.end; } else clusterEnd = Math.max(clusterEnd, entry.end);
    clusters[clusters.length - 1].push(entry);
  }
  const placed: TimedPlacement[] = [];
  const overflow: OverflowChip[] = [];
  for (const cluster of clusters) {
    const byPriority = [...cluster].sort((a, b) => a.item.priority - b.item.priority || a.start - b.start);
    const columns: Array<Array<{ start: number; end: number }>> = [];
    const assigned: Array<{ entry: typeof cluster[number]; column: number }> = [];
    const rest: typeof cluster = [];
    const needsOverflowColumn = byPriority.length > maxColumns;
    const usable = needsOverflowColumn ? Math.max(1, maxColumns - 1) : maxColumns;
    for (const entry of byPriority) {
      let column = columns.findIndex(slots => slots.every(slot => slot.end <= entry.start || slot.start >= entry.end));
      if (column === -1 && columns.length < usable) { columns.push([]); column = columns.length - 1; }
      if (column === -1) { rest.push(entry); continue; }
      columns[column].push({ start: entry.start, end: entry.end });
      assigned.push({ entry, column });
    }
    const total = columns.length + (rest.length ? 1 : 0);
    for (const { entry, column } of assigned) placed.push({ item: entry.item, column, columns: total, top: (entry.start - windowStart) / span, height: (entry.end - entry.start) / span });
    if (rest.length) {
      const start = Math.min(...rest.map(entry => entry.start));
      const end = Math.max(...rest.map(entry => entry.end));
      overflow.push({ start, end, top: (start - windowStart) / span, height: (end - start) / span, items: rest.map(entry => entry.item) });
    }
  }
  return { placed, overflow };
}

// ------------------------------------------------------------------------------------------------------------------
// Conflicts and scheduling suggestions
// ------------------------------------------------------------------------------------------------------------------

export type ConflictKind = "commitment-overlap" | "study-over-fixed" | "personal-vs-provider" | "invalid-range";
export interface CalendarConflict { kind: ConflictKind; items: CalendarItem[]; message: string }
const FIXED: CalendarItemKind[] = ["class", "exam", "office-hours", "institution", "personal", "school"];

/** Overlaps between timed commitments (reminders, deadlines and targets are instants and never "overlap"). */
export function detectConflicts(items: CalendarItem[]): CalendarConflict[] {
  const conflicts: CalendarConflict[] = items.filter(item => item.invalidRange).map(item => ({ kind: "invalid-range" as const, items: [item], message: "“" + item.title + "” ends before it starts in its source; it is shown at its start time." }));
  const timed = items.filter(item => !item.point && !item.allDay && item.kind !== "reminder" && item.kind !== "period" && item.end > item.start).sort(compareItems);
  for (let i = 0; i < timed.length; i += 1) {
    for (let j = i + 1; j < timed.length && timed[j].start < timed[i].end; j += 1) {
      const [a, b] = [timed[i], timed[j]];
      if (!(a.start < b.end && b.start < a.end)) continue;
      // Two periods of the school's own schedule never conflict with each other (the schedule is checked when it is saved).
      if (a.editPath === "schedule" && b.editPath === "schedule") continue;
      const study = a.kind === "study" ? a : b.kind === "study" ? b : null;
      const other = study === a ? b : a;
      const kind: ConflictKind = study && FIXED.includes(other.kind) ? "study-over-fixed"
        : (a.source === "canvas") !== (b.source === "canvas") ? "personal-vs-provider" : "commitment-overlap";
      const message = kind === "study-over-fixed" ? "Study session “" + study!.title + "” overlaps “" + other.title + "”."
        : kind === "personal-vs-provider" ? "“" + (a.source === "canvas" ? b : a).title + "” overlaps the Canvas event “" + (a.source === "canvas" ? a : b).title + "”."
          : "“" + a.title + "” and “" + b.title + "” overlap.";
      conflicts.push({ kind, items: [a, b], message });
    }
  }
  return conflicts;
}

export interface DeadlinePressure { kind: "heavy-day" | "target-after-due"; date: string; message: string; assignmentIds: string[] }

/** Deadline pressure: three or more open deadlines on one date, or a personal target set after the official due date. */
export function deadlinePressure(view: AcademicSnapshot, timeZone: string, includeArchived = false): DeadlinePressure[] {
  const active = activeCourseIds(view);
  const open = view.assignments.filter(item => !isFinishedForPlanning(item) && (includeArchived || active.has(item.courseId) || !view.courses.some(course => course.id === item.courseId)));
  const byDate = new Map<string, string[]>();
  for (const item of open) if (item.dueAt) { const key = dateKeyOf(Date.parse(item.dueAt), timeZone); byDate.set(key, [...(byDate.get(key) ?? []), item.id]); }
  const result: DeadlinePressure[] = [...byDate.entries()].filter(([, ids]) => ids.length >= 3).map(([date, ids]) => ({ kind: "heavy-day" as const, date, assignmentIds: ids, message: ids.length + " deadlines on one day" }));
  for (const item of open) {
    if (item.dueAt && item.personalTargetAt && Date.parse(item.personalTargetAt) > Date.parse(item.dueAt)) {
      result.push({ kind: "target-after-due", date: dateKeyOf(Date.parse(item.personalTargetAt), timeZone), assignmentIds: [item.id], message: "Your target for “" + item.title + "” is after its official due date" });
    }
  }
  return result.sort((a, b) => a.date.localeCompare(b.date));
}

/**
 * A proposal, never an action: the earliest free slot of the same length on the same date (default 08:00–22:00 in the
 * viewer's zone, 15-minute steps), avoiding every other timed commitment. null when the day has no room.
 */
export function suggestSlot(item: CalendarItem, items: CalendarItem[], timeZone: string, workday = { startHour: 8, endHour: 22 }): number | null {
  if (item.point || item.allDay || item.readOnly) return null;
  const duration = item.end - item.start;
  const key = dateKeyOf(item.start, timeZone);
  const busy = itemsOnDate(items, key, timeZone).filter(other => other.key !== item.key && !other.point && !other.allDay && other.kind !== "reminder");
  const first = wallTimeToInstant(key, workday.startHour, 0, timeZone);
  const last = wallTimeToInstant(key, workday.endHour, 0, timeZone);
  for (let start = first; start + duration <= last; start += 15 * 60_000) {
    if (start === item.start) continue;
    if (busy.every(other => other.end <= start || other.start >= start + duration)) return start;
  }
  return null;
}

/** Whether an assignment's official state is shown on its card (never confused with the personal one). */
export function deadlineBadges(view: AcademicSnapshot, assignmentId: string): { personal: string | null; official: string | null } {
  const assignment = view.assignments.find(item => item.id === assignmentId);
  if (!assignment) return { personal: null, official: null };
  const lifecycle = selectAssignmentLifecycle(assignment);
  return { personal: lifecycle.personal, official: lifecycle.provider };
}

// ------------------------------------------------------------------------------------------------------------------
// Views and ranges
// ------------------------------------------------------------------------------------------------------------------

export type CalendarView = "day" | "week" | "month" | "semester" | "agenda";
export interface ViewRange { start: string; end: string; days: string[] }

/** Date range a view shows around an anchor date (weeks start on Sunday; month and semester show whole weeks). */
export function viewRange(view: CalendarView, anchor: string, term: { startsAt: string; endsAt: string }, timeZone: string): ViewRange {
  const list = (start: string, end: string) => { const days: string[] = []; for (let key = start; key <= end && days.length < 400; key = addDays(key, 1)) days.push(key); return { start, end, days }; };
  if (view === "day") return list(anchor, anchor);
  if (view === "week") { const start = addDays(anchor, -weekdayOf(anchor)); return list(start, addDays(start, 6)); }
  if (view === "month") {
    const first = anchor.slice(0, 8) + "01";
    const lastOfMonth = addDays(addMonths(first, 1) ?? first, -1);
    return list(addDays(first, -weekdayOf(first)), addDays(lastOfMonth, 6 - weekdayOf(lastOfMonth)));
  }
  const termStart = dateKeyOf(Date.parse(term.startsAt), timeZone);
  const termEnd = dateKeyOf(Date.parse(term.endsAt), timeZone);
  if (view === "semester") return list(addDays(termStart, -weekdayOf(termStart)), addDays(termEnd, 6 - weekdayOf(termEnd)));
  return { start: termStart, end: termEnd, days: [] };
}

/** Moves the anchor by one period of the view (or to the same weekday a week away for day view's week jumps). */
export function shiftAnchor(view: CalendarView, anchor: string, direction: 1 | -1): string {
  if (view === "day") return addDays(anchor, direction);
  if (view === "week") return addDays(anchor, 7 * direction);
  if (view === "month") { const first = anchor.slice(0, 8) + "01"; return addMonths(first, direction) ?? first; }
  return anchor;
}
