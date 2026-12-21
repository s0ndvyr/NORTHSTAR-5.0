import type { CalendarItem, CalendarItemKind } from "./calendar-model";
import { itemPriority } from "./calendar-model";
import type { MarkingPeriod } from "./marking-periods";
import { EXCEPTION_KIND_LABELS, PERIOD_KIND_LABELS, periodInstant, resolveDay, type PeriodKind, type SchoolSchedule } from "./school-schedule";

/**
 * 5.0.7 unified calendar, school layers (docs/5.0.7/SCHEDULE-ENGINE-5.0.7.md §Calendar). Pure projections. Nothing is
 * stored as an event, so editing the schedule or the marking periods changes the calendar at once and never leaves
 * stale copies behind:
 * - "schedule": the periods of each school day from the A/B rotation and its exceptions (passing time is left out).
 * - "days": one all-day banner per school date: its rotation day ("A day"), special schedules, and days without school.
 * - "periods": marking-period start and end dates.
 * Every school item is read-only here (edited in Schedule or in Settings), so the conflict panel never proposes moving one.
 */
export type SchoolLayer = "schedule" | "days" | "periods";

/** The calendar kind of a school period: classes and tests keep their kinds; assemblies and activities are fixed school events; the rest are open or light periods. */
export function periodCalendarKind(kind: PeriodKind): CalendarItemKind {
  if (kind === "class") return "class";
  if (kind === "test") return "exam";
  if (kind === "assembly" || kind === "activity") return "school";
  return "period";
}

const base = { series: false, overridden: false, readOnly: true, adjusted: false, adjustmentOutdated: false, finished: false, attention: false, invalidRange: false, source: "northstar" as const };

export interface SchoolLayerInput {
  schedule: SchoolSchedule;
  markingPeriods: readonly MarkingPeriod[];
  /** The dates to project (the visible range). */
  days: readonly string[];
  viewerTimeZone: string;
  layers: ReadonlySet<SchoolLayer>;
  /** Only these courses' periods (the course filter or a course's own calendar). Non-course periods are then left out. */
  courseIds?: ReadonlySet<string>;
  courseName?: (courseId: string) => string | undefined;
}

export function schoolCalendarItems(input: SchoolLayerInput): CalendarItem[] {
  const { schedule, days, viewerTimeZone, layers, courseIds } = input;
  const items: CalendarItem[] = [];
  const dateSet = new Set(days);
  for (const date of days) {
    const day = resolveDay(schedule, date);
    if (layers.has("days") && !courseIds) {
      const notes = day.exceptions.filter(exception => exception.kind !== "set-day").map(exception => exception.label || EXCEPTION_KIND_LABELS[exception.kind]);
      let title: string | null = null;
      if (day.reason === "closure" || day.reason === "holiday") title = "No school" + (notes.length ? " · " + notes.join(" · ") : "");
      else if (day.schoolDay) {
        const parts = [day.label ? day.label + " day" : null, ...notes].filter(Boolean);
        title = parts.length ? parts.join(" · ") : null;
      }
      if (title) {
        const kind: CalendarItemKind = "day";
        items.push({ ...base, key: "school-day:" + date, sourceId: "school-day:" + date, kind, title, start: Date.parse(date + "T00:00:00Z"), end: Date.parse(date + "T00:00:00Z"),
          allDay: true, startDate: date, endDate: date, point: false, editPath: "schedule", priority: day.schoolDay ? itemPriority(kind, false, false) : 2,
          stateText: day.schoolDay ? "School day" : "No school", notes: day.exceptions.map(exception => exception.notes).filter(Boolean).join(" ") });
      }
    }
    if (layers.has("schedule") && day.schoolDay) for (const period of day.periods) {
      if (period.kind === "passing") continue;
      if (courseIds && !(period.courseId && courseIds.has(period.courseId))) continue;
      const kind = periodCalendarKind(period.kind);
      const start = periodInstant(schedule, date, period.start, viewerTimeZone);
      const end = periodInstant(schedule, date, period.end, viewerTimeZone);
      const courseTitle = period.courseId ? input.courseName?.(period.courseId) : undefined;
      items.push({ ...base, key: "school-period:" + date + ":" + period.id, sourceId: period.id, occurrenceKey: date, kind, title: period.name || courseTitle || PERIOD_KIND_LABELS[period.kind],
        courseId: period.courseId, start, end: Math.max(end, start), allDay: false, point: false, editPath: "schedule", priority: itemPriority(kind, false, false),
        stateText: PERIOD_KIND_LABELS[period.kind] + (day.label ? " · " + day.label + " day" : ""),
        notes: [period.teacher, period.room ? "Room " + period.room : "", period.notes].filter(Boolean).join(" · ") });
    }
  }
  if (layers.has("periods") && !courseIds) for (const period of input.markingPeriods) {
    for (const [date, verb] of [[period.startsOn, "begins"], [period.endsOn, "ends"]] as const) {
      if (!dateSet.has(date)) continue;
      items.push({ ...base, key: "marking-period:" + period.id + ":" + verb, sourceId: period.id, kind: "boundary", title: period.name + " " + verb,
        start: Date.parse(date + "T00:00:00Z"), end: Date.parse(date + "T00:00:00Z"), allDay: true, startDate: date, endDate: date, point: false, editPath: "periods",
        priority: itemPriority("boundary", false, false), stateText: "Marking period", notes: "" });
    }
  }
  return items;
}

/**
 * Merge the school layer into the calendar's own items. A class period is left out where the student already keeps a
 * class event for the same course starting within 15 minutes of it, so one class never shows twice (their own event wins).
 */
export function mergeSchoolItems(items: readonly CalendarItem[], school: readonly CalendarItem[]): CalendarItem[] {
  const classes = items.filter(item => item.kind === "class" && item.courseId && !item.allDay);
  const kept = school.filter(item => !(item.kind === "class" && item.courseId && classes.some(other => other.courseId === item.courseId && Math.abs(other.start - item.start) <= 15 * 60_000)));
  return [...items, ...kept];
}

/** Calendar categories (the filter chips). Every item kind belongs to exactly one. */
export const CALENDAR_CATEGORIES = [
  { id: "assignments", label: "Assignments", kinds: ["deadline", "target"] },
  { id: "classes", label: "Classes", kinds: ["class", "office-hours"] },
  { id: "tests", label: "Tests", kinds: ["exam"] },
  { id: "canvas", label: "Canvas events", kinds: ["institution"] },
  { id: "study", label: "Study", kinds: ["study"] },
  { id: "reminders", label: "Reminders", kinds: ["reminder"] },
  { id: "personal", label: "Personal", kinds: ["personal"] },
  { id: "school", label: "School day", kinds: ["day", "period", "school"] },
  { id: "periods", label: "Marking periods", kinds: ["boundary"] },
] as const satisfies ReadonlyArray<{ id: string; label: string; kinds: readonly CalendarItemKind[] }>;
export type CalendarCategory = (typeof CALENDAR_CATEGORIES)[number]["id"];

export function categoryOf(kind: CalendarItemKind): CalendarCategory {
  return CALENDAR_CATEGORIES.find(category => (category.kinds as readonly CalendarItemKind[]).includes(kind))?.id ?? "personal";
}

/** Case-insensitive match on the title, notes, state and course code. */
export function matchesSearch(item: CalendarItem, query: string, courseCode: (id?: string) => string): boolean {
  const needle = query.trim().toLowerCase();
  if (!needle) return true;
  return [item.title, item.notes, item.stateText, item.courseId ? courseCode(item.courseId) : ""].some(text => text.toLowerCase().includes(needle));
}
