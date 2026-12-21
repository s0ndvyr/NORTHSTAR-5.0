/**
 * NORTHSTAR 5.0.7 school schedule engine (docs/5.0.7/SCHEDULE-ENGINE-5.0.7.md; owner decisions D-507-01, D-507-03).
 *
 * A rotating school schedule (A/B by default) set up by the student and owned by NORTHSTAR. It is never sent to Canvas
 * and never inferred from Canvas data. Everything here is pure and deterministic:
 *   - Dates are local school dates (YYYY-MM-DD). Times are wall-clock times ("HH:MM") in the school's time zone, so a
 *     period at 8:05 stays at 8:05 across daylight-saving changes. Instants are computed only at the edge (timezone.ts).
 *   - The rotation day of a date is counted from the latest anchor on or before it (or back from the first anchor),
 *     over school days that count in the rotation. A closure pauses the rotation by default (D-507-03).
 *   - The weekday never decides the rotation day unless the student configures a weekday rule.
 *   - An exception changes only its own dates. It never edits the rotation, the anchors or the ordinary timetable.
 */
import { addDays, daysBetween, isLocalDate } from "./marking-periods";
import { wallTimeToInstant, zonedParts } from "./timezone";

export const PERIOD_KINDS = ["class", "lunch", "win", "passing", "study-hall", "free", "assembly", "activity", "test", "other"] as const;
export type PeriodKind = (typeof PERIOD_KINDS)[number];
export const PERIOD_KIND_LABELS: Record<PeriodKind, string> = {
  class: "Class", lunch: "Lunch", win: "WIN / intervention", passing: "Passing", "study-hall": "Study hall", free: "Free period",
  assembly: "Assembly", activity: "Activity", test: "Test", other: "Other",
};

export interface SchedulePeriod {
  id: string;
  kind: PeriodKind;
  name: string;
  /** Wall-clock start and end in the school's time zone, "HH:MM" (24-hour). */
  start: string;
  end: string;
  /** NORTHSTAR course id (Canvas or personal) this period belongs to. */
  courseId?: string;
  teacher?: string;
  room?: string;
  /** A course colour name (CourseColour) or empty to use the course's own. */
  color?: string;
  notes?: string;
}

/** A bell schedule: the ordered periods of one kind of day ("A day", "Delayed opening"…). */
export interface BellTemplate { id: string; name: string; periods: SchedulePeriod[] }

export interface RotationAnchor {
  /** From this date on, the rotation counts from here. */
  date: string;
  /** Index into dayLabels that this date is. */
  day: number;
}

export interface RotationConfig {
  /** The rotation's day names in order, e.g. ["A", "B"]. */
  dayLabels: string[];
  /** One or more anchors. A later anchor re-starts the count from its date (a "schedule change"); earlier dates are unchanged. */
  anchors: RotationAnchor[];
  /** Weekdays school meets (0 = Sunday … 6 = Saturday). */
  schoolWeekdays: number[];
  /** Optional, only when the school works this way: a fixed rotation day per weekday (index into dayLabels). */
  weekdayRule: Partial<Record<number, number>> | null;
}

export const EXCEPTION_KINDS = ["closure", "holiday", "special", "delayed-opening", "early-dismissal", "assembly", "set-day"] as const;
export type ExceptionKind = (typeof EXCEPTION_KINDS)[number];
export const EXCEPTION_KIND_LABELS: Record<ExceptionKind, string> = {
  closure: "School closed", holiday: "Holiday", special: "Special schedule", "delayed-opening": "Delayed opening",
  "early-dismissal": "Early dismissal", assembly: "Assembly schedule", "set-day": "Set the rotation day",
};

export interface ScheduleException {
  id: string;
  kind: ExceptionKind;
  label: string;
  startsOn: string;
  /** Inclusive; the same as startsOn for one day. */
  endsOn: string;
  /** The bell schedule to use instead of the rotation day's own (special, delayed opening, early dismissal, assembly). */
  templateId?: string;
  /** set-day: which rotation day these dates are (index into dayLabels). It changes only these dates. */
  day?: number;
  /** Whether these dates use up a rotation day. Default: closures and holidays do not (D-507-03); everything else does. */
  countsInRotation?: boolean;
  notes?: string;
}

export interface SchoolSchedule {
  format: "northstar-school-schedule";
  schemaVersion: 1;
  revision: number;
  updatedAt: string;
  /** The school's time zone (IANA). Empty = the device's. */
  timeZone: string;
  rotation: RotationConfig | null;
  templates: BellTemplate[];
  /** The bell schedule of each rotation day, parallel to rotation.dayLabels (a template id, or "" for none yet). */
  dayTemplates: string[];
  exceptions: ScheduleException[];
  /** Unknown fields from a newer NORTHSTAR, kept on save. */
  extra: Record<string, unknown>;
}

export const SCHEDULE_LIMITS = Object.freeze({ templates: 24, periodsPerTemplate: 24, exceptions: 400, anchors: 24, dayLabels: 10, text: 80, notes: 500 });
const TIME = /^([01]\d|2[0-3]):([0-5]\d)$/;
export const isWallTime = (value: unknown): value is string => typeof value === "string" && TIME.test(value);
export const minutesOf = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));
export const timeOf = (minutes: number) => `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
const weekdayOf = (date: string) => { const [y, m, d] = date.split("-").map(Number); return new Date(Date.UTC(y, m - 1, d)).getUTCDay(); };

export function emptySchedule(now: string): SchoolSchedule {
  return { format: "northstar-school-schedule", schemaVersion: 1, revision: 0, updatedAt: now, timeZone: "", rotation: null, templates: [], dayTemplates: [], exceptions: [], extra: {} };
}

/** A starting point the student then edits: an A/B rotation with two empty bell schedules (nothing about the school is assumed). */
export function starterRotation(schedule: SchoolSchedule, anchorDate: string, anchorDay = 0, id: (prefix: string) => string): SchoolSchedule {
  const a = { id: id("tpl"), name: "A day", periods: [] }, b = { id: id("tpl"), name: "B day", periods: [] };
  return { ...schedule, rotation: { dayLabels: ["A", "B"], anchors: [{ date: anchorDate, day: anchorDay }], schoolWeekdays: [1, 2, 3, 4, 5], weekdayRule: null }, templates: [...schedule.templates, a, b], dayTemplates: [a.id, b.id] };
}

const exceptionCounts = (exception: ScheduleException) => exception.countsInRotation ?? !(exception.kind === "closure" || exception.kind === "holiday");
const closes = (exception: ScheduleException) => exception.kind === "closure" || exception.kind === "holiday";

/** Exceptions covering a date, in the order they were added (a later one wins where they conflict). */
export function exceptionsOn(schedule: Pick<SchoolSchedule, "exceptions">, date: string): ScheduleException[] {
  return schedule.exceptions.filter(exception => date >= exception.startsOn && date <= exception.endsOn);
}

/** Whether school meets on a date: a configured school weekday with no closure or holiday covering it. */
export function isSchoolDay(schedule: Pick<SchoolSchedule, "rotation" | "exceptions">, date: string): boolean {
  if (!schedule.rotation || !schedule.rotation.schoolWeekdays.includes(weekdayOf(date))) return false;
  return !exceptionsOn(schedule, date).some(closes);
}

/** Whether a date uses up a rotation day: a school weekday whose covering exceptions all count (closures pause, D-507-03). */
function countsInRotation(schedule: Pick<SchoolSchedule, "rotation" | "exceptions">, date: string): boolean {
  if (!schedule.rotation || !schedule.rotation.schoolWeekdays.includes(weekdayOf(date))) return false;
  return exceptionsOn(schedule, date).every(exceptionCounts);
}

/** The anchor in force on a date: the latest anchor on or before it, or the first anchor for dates before all anchors. */
function anchorFor(rotation: RotationConfig, date: string): RotationAnchor | null {
  const anchors = [...rotation.anchors].filter(anchor => isLocalDate(anchor.date)).sort((a, b) => a.date.localeCompare(b.date));
  if (!anchors.length) return null;
  return [...anchors].reverse().find(anchor => anchor.date <= date) ?? anchors[0];
}

const modulo = (value: number, n: number) => ((value % n) + n) % n;

/**
 * The rotation day (index into dayLabels) of a date, or null when the date has none (not a school day, or no rotation).
 * The count runs over dates that use up a rotation day, from the anchor in force. A set-day exception decides only its
 * own dates. Cost: one step per day between the date and its anchor (a school year is a few hundred).
 */
export function rotationDayOf(schedule: Pick<SchoolSchedule, "rotation" | "exceptions">, date: string): number | null {
  const rotation = schedule.rotation;
  if (!rotation || !rotation.dayLabels.length || !isSchoolDay(schedule, date)) return null;
  const forced = [...exceptionsOn(schedule, date)].reverse().find(exception => exception.kind === "set-day" && Number.isInteger(exception.day));
  if (forced && forced.day! >= 0 && forced.day! < rotation.dayLabels.length) return forced.day!;
  if (rotation.weekdayRule) {
    const day = rotation.weekdayRule[weekdayOf(date)];
    return Number.isInteger(day) && day! >= 0 && day! < rotation.dayLabels.length ? day! : null;
  }
  const anchor = anchorFor(rotation, date);
  if (!anchor) return null;
  const n = rotation.dayLabels.length;
  const span = daysBetween(anchor.date, date);
  let steps = 0;
  if (span > 0) { for (let i = 0; i < span; i++) if (countsInRotation(schedule, addDays(anchor.date, i))) steps++; }
  else if (span < 0) { for (let i = 0; i > span; i--) if (countsInRotation(schedule, addDays(anchor.date, i - 1))) steps--; }
  // A non-counting anchor date (for example a closure) is skipped by the count, so it hands its day to the next counting date.
  return modulo(anchor.day + steps, n);
}

export interface ResolvedPeriod extends SchedulePeriod { startMinutes: number; endMinutes: number }
export interface ResolvedDay {
  date: string;
  schoolDay: boolean;
  /** Why there is no school, or "not-configured" when the schedule has no rotation yet. */
  reason: "weekend" | "closure" | "holiday" | "not-configured" | null;
  day: number | null;
  label: string | null;
  template: BellTemplate | null;
  /** The exceptions that apply to this date (shown to the student, so a special day is never silent). */
  exceptions: ScheduleException[];
  periods: ResolvedPeriod[];
}

/** Everything about one school date: whether school meets, its rotation day, its bell schedule and its exceptions. */
export function resolveDay(schedule: SchoolSchedule, date: string): ResolvedDay {
  const exceptions = exceptionsOn(schedule, date);
  const base = { date, exceptions, periods: [] as ResolvedPeriod[], template: null, day: null, label: null };
  if (!schedule.rotation) return { ...base, schoolDay: false, reason: "not-configured" };
  if (!schedule.rotation.schoolWeekdays.includes(weekdayOf(date))) return { ...base, schoolDay: false, reason: "weekend" };
  const closure = [...exceptions].reverse().find(closes);
  if (closure) return { ...base, schoolDay: false, reason: closure.kind === "holiday" ? "holiday" : "closure" };
  const day = rotationDayOf(schedule, date);
  const special = [...exceptions].reverse().find(exception => exception.templateId && schedule.templates.some(template => template.id === exception.templateId));
  const templateId = special?.templateId ?? (day === null ? "" : schedule.dayTemplates[day] ?? "");
  const template = schedule.templates.find(item => item.id === templateId) ?? null;
  const periods = (template?.periods ?? []).filter(period => isWallTime(period.start) && isWallTime(period.end))
    .map(period => ({ ...period, startMinutes: minutesOf(period.start), endMinutes: minutesOf(period.end) }))
    .sort((a, b) => a.startMinutes - b.startMinutes || a.endMinutes - b.endMinutes);
  return { ...base, schoolDay: true, reason: null, day, label: day === null ? null : schedule.rotation.dayLabels[day] ?? null, template, periods };
}

export interface ScheduleMoment {
  day: ResolvedDay;
  /** Seconds since local midnight (wall clock) in the school's time zone. */
  secondOfDay: number;
  current: ResolvedPeriod | null;
  next: ResolvedPeriod | null;
  /** Seconds until the current period ends / the next starts / the next lunch / dismissal (last period's end). */
  untilCurrentEnds: number | null;
  untilNext: number | null;
  untilLunch: number | null;
  untilDismissal: number | null;
  /** 0–1 through the school day (first period's start to last period's end); null outside school hours or days. */
  dayProgress: number | null;
}

/** The schedule at an instant: today's resolved day, the current and next period and the countdowns, in whole seconds. */
export function momentAt(schedule: SchoolSchedule, instant: number, deviceTimeZone: string): ScheduleMoment {
  const timeZone = schedule.timeZone || deviceTimeZone;
  const parts = zonedParts(instant, timeZone);
  const date = `${parts.year}-${String(parts.month).padStart(2, "0")}-${String(parts.day).padStart(2, "0")}`;
  const day = resolveDay(schedule, date);
  const secondOfDay = parts.hour * 3600 + parts.minute * 60 + parts.second;
  const visible = day.periods.filter(period => period.kind !== "passing");
  const current = visible.find(period => secondOfDay >= period.startMinutes * 60 && secondOfDay < period.endMinutes * 60) ?? null;
  const next = visible.find(period => period.startMinutes * 60 > secondOfDay) ?? null;
  const lunch = visible.find(period => period.kind === "lunch" && period.startMinutes * 60 > secondOfDay) ?? null;
  const first = day.periods[0], last = day.periods[day.periods.length - 1];
  const dismissal = last ? last.endMinutes * 60 : null;
  return {
    day, secondOfDay, current, next,
    untilCurrentEnds: current ? current.endMinutes * 60 - secondOfDay : null,
    untilNext: next ? next.startMinutes * 60 - secondOfDay : null,
    untilLunch: lunch ? lunch.startMinutes * 60 - secondOfDay : null,
    untilDismissal: dismissal !== null && secondOfDay < dismissal ? dismissal - secondOfDay : null,
    dayProgress: first && last && secondOfDay >= first.startMinutes * 60 && secondOfDay < last.endMinutes * 60
      ? (secondOfDay - first.startMinutes * 60) / ((last.endMinutes - first.startMinutes) * 60) : null,
  };
}

/** The instant a period starts or ends on its date (DST-correct, for calendar placement and reminders). */
export function periodInstant(schedule: SchoolSchedule, date: string, time: string, deviceTimeZone: string): number {
  return wallTimeToInstant(date, Number(time.slice(0, 2)), Number(time.slice(3, 5)), schedule.timeZone || deviceTimeZone);
}

/** Problems with one bell schedule (shown before saving; nothing is corrected silently). Passing periods may touch others. */
export function templateProblems(template: BellTemplate): string[] {
  const problems: string[] = [];
  if (!template.name.trim()) problems.push("Every bell schedule needs a name.");
  if (template.periods.length > SCHEDULE_LIMITS.periodsPerTemplate) problems.push(`${template.name}: at most ${SCHEDULE_LIMITS.periodsPerTemplate} periods.`);
  const valid = [];
  for (const period of template.periods) {
    const label = `${template.name || "Schedule"} › ${period.name.trim() || PERIOD_KIND_LABELS[period.kind] || "A period"}`;
    if (!period.name.trim() && period.kind === "class") problems.push(`${label}: a class needs a name or a course.`);
    if (!isWallTime(period.start) || !isWallTime(period.end)) { problems.push(`${label}: enter a start and an end time.`); continue; }
    if (minutesOf(period.end) <= minutesOf(period.start)) { problems.push(`${label}: it ends before it starts.`); continue; }
    valid.push(period);
  }
  const blocking = valid.filter(period => period.kind !== "passing").sort((a, b) => minutesOf(a.start) - minutesOf(b.start));
  for (let i = 1; i < blocking.length; i++) {
    if (minutesOf(blocking[i].start) < minutesOf(blocking[i - 1].end)) problems.push(`${template.name}: “${blocking[i - 1].name || PERIOD_KIND_LABELS[blocking[i - 1].kind]}” and “${blocking[i].name || PERIOD_KIND_LABELS[blocking[i].kind]}” overlap.`);
  }
  return [...new Set(problems)];
}

/** Problems with the whole schedule (rotation, anchors, day templates, exceptions). */
export function scheduleProblems(schedule: SchoolSchedule): string[] {
  const problems: string[] = [];
  const rotation = schedule.rotation;
  if (rotation) {
    if (!rotation.dayLabels.length || rotation.dayLabels.length > SCHEDULE_LIMITS.dayLabels) problems.push(`A rotation has 1 to ${SCHEDULE_LIMITS.dayLabels} days.`);
    if (rotation.dayLabels.some(label => !label.trim())) problems.push("Every rotation day needs a name.");
    if (new Set(rotation.dayLabels.map(label => label.trim().toLowerCase())).size !== rotation.dayLabels.length) problems.push("Rotation day names must be different.");
    if (!rotation.anchors.length) problems.push("Choose a date and the rotation day it is (the anchor).");
    for (const anchor of rotation.anchors) {
      if (!isLocalDate(anchor.date)) problems.push("An anchor needs a valid date.");
      else if (!Number.isInteger(anchor.day) || anchor.day < 0 || anchor.day >= rotation.dayLabels.length) problems.push(`The anchor on ${anchor.date} needs a rotation day.`);
      else if (!rotation.schoolWeekdays.includes(weekdayOf(anchor.date))) problems.push(`The anchor ${anchor.date} is not a school weekday.`);
    }
    if (new Set(rotation.anchors.map(anchor => anchor.date)).size !== rotation.anchors.length) problems.push("Two anchors share a date.");
    if (!rotation.schoolWeekdays.length) problems.push("Choose the weekdays school meets.");
    if (schedule.dayTemplates.length !== rotation.dayLabels.length) problems.push("Every rotation day needs its bell schedule.");
  }
  for (const template of schedule.templates) problems.push(...templateProblems(template));
  if (new Set(schedule.templates.map(template => template.id)).size !== schedule.templates.length) problems.push("Two bell schedules share an id.");
  for (const exception of schedule.exceptions) {
    const label = exception.label.trim() || EXCEPTION_KIND_LABELS[exception.kind];
    if (!isLocalDate(exception.startsOn) || !isLocalDate(exception.endsOn)) problems.push(`${label}: enter its dates.`);
    else if (exception.endsOn < exception.startsOn) problems.push(`${label}: it ends before it starts.`);
    if ((exception.kind === "special" || exception.kind === "delayed-opening" || exception.kind === "early-dismissal" || exception.kind === "assembly") && !schedule.templates.some(template => template.id === exception.templateId)) problems.push(`${label}: choose the bell schedule for these dates.`);
    if (exception.kind === "set-day" && (!rotation || !Number.isInteger(exception.day) || exception.day! < 0 || exception.day! >= rotation.dayLabels.length)) problems.push(`${label}: choose which rotation day it is.`);
  }
  if (schedule.exceptions.length > SCHEDULE_LIMITS.exceptions) problems.push(`At most ${SCHEDULE_LIMITS.exceptions} exceptions.`);
  return [...new Set(problems)];
}

// ---- Validation of stored data (never trusts the stored shape) ----
const text = (value: unknown, max: number = SCHEDULE_LIMITS.text) => (typeof value === "string" ? value.slice(0, max) : "");
const optionalText = (value: unknown, max?: number) => (typeof value === "string" && value.trim() ? value.slice(0, max ?? SCHEDULE_LIMITS.text) : undefined);
const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);
const KNOWN = new Set(["format", "schemaVersion", "revision", "updatedAt", "timeZone", "rotation", "templates", "dayTemplates", "exceptions", "extra"]);

function parsePeriod(raw: unknown): SchedulePeriod | null {
  if (!isRecord(raw) || typeof raw.id !== "string" || !raw.id) return null;
  const kind = (PERIOD_KINDS as readonly string[]).includes(raw.kind as string) ? raw.kind as PeriodKind : "other";
  if (!isWallTime(raw.start) || !isWallTime(raw.end)) return null;
  return { id: raw.id, kind, name: text(raw.name), start: raw.start, end: raw.end, courseId: optionalText(raw.courseId, 200), teacher: optionalText(raw.teacher), room: optionalText(raw.room), color: optionalText(raw.color, 20), notes: optionalText(raw.notes, SCHEDULE_LIMITS.notes) };
}

/** Reads a stored schedule. Unreadable parts are dropped and reported; a newer schema is reported as future (kept, not overwritten). */
export function parseSchoolSchedule(raw: unknown): { schedule: SchoolSchedule; problems: string[]; future: boolean } | null {
  if (!isRecord(raw) || raw.format !== "northstar-school-schedule" || typeof raw.schemaVersion !== "number") return null;
  const future = raw.schemaVersion > 1;
  const problems: string[] = [];
  const templates = (Array.isArray(raw.templates) ? raw.templates : []).flatMap(item => {
    if (!isRecord(item) || typeof item.id !== "string" || !item.id) { problems.push("An unreadable bell schedule was left out."); return []; }
    const periods = (Array.isArray(item.periods) ? item.periods : []).map(parsePeriod);
    if (periods.some(period => !period)) problems.push(`Some periods of ${text(item.name) || "a bell schedule"} could not be read and were left out.`);
    return [{ id: item.id, name: text(item.name), periods: periods.filter((period): period is SchedulePeriod => Boolean(period)).slice(0, SCHEDULE_LIMITS.periodsPerTemplate) }];
  }).slice(0, SCHEDULE_LIMITS.templates);
  let rotation: RotationConfig | null = null;
  if (isRecord(raw.rotation)) {
    const r = raw.rotation;
    const dayLabels = (Array.isArray(r.dayLabels) ? r.dayLabels : []).map(label => text(label, 12)).slice(0, SCHEDULE_LIMITS.dayLabels);
    const anchors = (Array.isArray(r.anchors) ? r.anchors : []).flatMap(anchor => isRecord(anchor) && isLocalDate(anchor.date) && Number.isInteger(anchor.day) ? [{ date: anchor.date as string, day: anchor.day as number }] : []).slice(0, SCHEDULE_LIMITS.anchors);
    const schoolWeekdays = [...new Set((Array.isArray(r.schoolWeekdays) ? r.schoolWeekdays : []).filter((day): day is number => Number.isInteger(day) && (day as number) >= 0 && (day as number) <= 6))].sort();
    const weekdayRule = isRecord(r.weekdayRule) ? Object.fromEntries(Object.entries(r.weekdayRule).filter(([key, value]) => /^[0-6]$/.test(key) && Number.isInteger(value)).map(([key, value]) => [Number(key), value as number])) : null;
    rotation = { dayLabels, anchors, schoolWeekdays, weekdayRule: weekdayRule && Object.keys(weekdayRule).length ? weekdayRule : null };
  }
  const exceptions = (Array.isArray(raw.exceptions) ? raw.exceptions : []).flatMap(item => {
    if (!isRecord(item) || typeof item.id !== "string" || !(EXCEPTION_KINDS as readonly string[]).includes(item.kind as string) || !isLocalDate(item.startsOn) || !isLocalDate(item.endsOn)) { problems.push("An unreadable schedule exception was left out."); return []; }
    return [{ id: item.id, kind: item.kind as ExceptionKind, label: text(item.label), startsOn: item.startsOn as string, endsOn: item.endsOn as string, templateId: optionalText(item.templateId, 200), day: Number.isInteger(item.day) ? item.day as number : undefined, countsInRotation: typeof item.countsInRotation === "boolean" ? item.countsInRotation : undefined, notes: optionalText(item.notes, SCHEDULE_LIMITS.notes) }];
  }).slice(0, SCHEDULE_LIMITS.exceptions);
  const dayTemplates = (Array.isArray(raw.dayTemplates) ? raw.dayTemplates : []).map(id => (typeof id === "string" ? id : ""));
  const extra = Object.fromEntries(Object.entries(raw).filter(([key]) => !KNOWN.has(key)));
  return {
    schedule: {
      format: "northstar-school-schedule", schemaVersion: 1, revision: Number.isInteger(raw.revision) ? raw.revision as number : 0, updatedAt: text(raw.updatedAt, 40),
      timeZone: text(raw.timeZone, 64), rotation, templates, dayTemplates, exceptions, extra,
    },
    problems: [...new Set(problems)], future,
  };
}

/** 5.0.7 course homepage: each rotation day's meetings of a course (its ordinary bell schedules) and the next meeting from now. */
export function courseMeetings(schedule: SchoolSchedule, courseId: string, today: string, now: number, zone: string) {
  const byDay = (schedule.rotation?.dayLabels ?? []).map((label, day) => ({ label, periods: (schedule.templates.find(t => t.id === schedule.dayTemplates[day])?.periods ?? []).filter(p => p.courseId === courseId) }))
    .filter(entry => entry.periods.length > 0);
  let next: { date: string; start: number; name: string; room?: string; label: string | null } | null = null;
  if (schedule.rotation) for (let i = 0; i < 28 && !next; i++) {
    const date = addDays(today, i);
    const day = resolveDay(schedule, date);
    const hit = day.periods.find(p => p.courseId === courseId && periodInstant(schedule, date, p.start, zone) > now);
    if (hit) next = { date, start: periodInstant(schedule, date, hit.start, zone), name: hit.name, room: hit.room, label: day.label };
  }
  return { byDay, next };
}
