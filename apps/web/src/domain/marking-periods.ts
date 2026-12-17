/**
 * NORTHSTAR 5.0.6.3 marking periods (docs/5.0.6/ACADEMIC-ORGANIZATION-5.0.6.3.md).
 *
 * The student's academic calendar: an academic year divided into marking periods (quarters, semesters, trimesters or
 * any custom periods). It is NORTHSTAR-owned: entered or confirmed by the student, optionally starting from Canvas term
 * dates, and never written to Canvas. Dates are local calendar dates (YYYY-MM-DD, inclusive), not instants, so a
 * period boundary can never move with a time-zone conversion. Every screen reads periods through these functions so the
 * current period is never guessed independently.
 */
export interface MarkingPeriod {
  id: string;
  name: string;
  /** First day of the period (local date, inclusive). */
  startsOn: string;
  /** Last day of the period (local date, inclusive). */
  endsOn: string;
}

export interface AcademicCalendar {
  format: "northstar-academic-calendar";
  schemaVersion: 1;
  revision: number;
  updatedAt: string;
  /** e.g. "2026–2027". */
  yearName: string;
  periods: MarkingPeriod[];
  /** Where the dates came from: typed or confirmed by the student, or copied from Canvas terms and then confirmed. */
  source: "owner" | "canvas-terms";
  /** Unknown fields from a newer NORTHSTAR, kept on save. */
  extra: Record<string, unknown>;
}

export type PeriodStatus = "upcoming" | "current" | "completed";

export const LIMITS = Object.freeze({ periods: 12, name: 40 });
const DATE = /^\d{4}-\d{2}-\d{2}$/;

export function isLocalDate(value: unknown): value is string {
  if (typeof value !== "string" || !DATE.test(value)) return false;
  const [y, m, d] = value.split("-").map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d;
}

/** The local calendar date (YYYY-MM-DD) of an instant in a time zone. */
const dayFormatters = new Map<string, Intl.DateTimeFormat>();
/**
 * The calendar date of an instant in the student's time zone. One formatter per time zone is reused (classification
 * calls this for every assignment). If the platform's date formatting fails, the UTC date is used instead of failing the
 * whole app: a screen that cannot format dates is contained by its own error boundary, the shell keeps working.
 */
export function localDateOf(instant: string | number | Date, timeZone: string): string {
  const date = new Date(instant);
  try {
    let format = dayFormatters.get(timeZone);
    if (!format) { format = new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }); dayFormatters.set(timeZone, format); }
    const parts = format.formatToParts(date);
    const get = (type: string) => parts.find(part => part.type === type)?.value ?? "";
    const value = `${get("year")}-${get("month")}-${get("day")}`;
    if (isLocalDate(value)) return value;
  } catch { /* fall through */ }
  return Number.isFinite(date.getTime()) ? date.toISOString().slice(0, 10) : "1970-01-01";
}

/** Whole days from date a to date b (b − a), both local dates. */
export function daysBetween(a: string, b: string): number {
  const toUtc = (value: string) => { const [y, m, d] = value.split("-").map(Number); return Date.UTC(y, m - 1, d); };
  return Math.round((toUtc(b) - toUtc(a)) / 86_400_000);
}

export function addDays(date: string, days: number): string {
  const [y, m, d] = date.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

export function periodStatus(period: Pick<MarkingPeriod, "startsOn" | "endsOn">, today: string): PeriodStatus {
  return today < period.startsOn ? "upcoming" : today > period.endsOn ? "completed" : "current";
}

export interface ResolvedCalendar {
  configured: boolean;
  periods: (MarkingPeriod & { status: PeriodStatus })[];
  current: MarkingPeriod | null;
  next: MarkingPeriod | null;
  previous: MarkingPeriod | null;
  /** First and last day of the academic year (the first period's start, the last period's end). */
  year: { name: string; startsOn: string; endsOn: string } | null;
  /** Today (local date) used for every value below. */
  today: string;
  /** Progress through the current period, 0–1 (null without a current period). */
  progress: number | null;
  /** Days left in the current period including today (null without a current period). */
  daysRemaining: number | null;
  /** Days until the next period starts (null without a next period). */
  daysUntilNext: number | null;
}

/** Everything a screen needs about the calendar on a given day. Periods are sorted; gaps between periods are allowed. */
export function resolveCalendar(calendar: Pick<AcademicCalendar, "periods" | "yearName"> | null, today: string): ResolvedCalendar {
  const periods = [...(calendar?.periods ?? [])].sort((a, b) => a.startsOn.localeCompare(b.startsOn)).map(period => ({ ...period, status: periodStatus(period, today) }));
  const current = periods.find(period => period.status === "current") ?? null;
  const next = periods.find(period => period.status === "upcoming") ?? null;
  const previous = [...periods].reverse().find(period => period.status === "completed") ?? null;
  const year = periods.length ? { name: calendar?.yearName ?? "", startsOn: periods[0].startsOn, endsOn: periods[periods.length - 1].endsOn } : null;
  const length = current ? daysBetween(current.startsOn, current.endsOn) + 1 : 0;
  return {
    configured: periods.length > 0, periods, current, next, previous, year, today,
    progress: current ? Math.min(1, Math.max(0, (daysBetween(current.startsOn, today) + 1) / length)) : null,
    daysRemaining: current ? daysBetween(today, current.endsOn) + 1 : null,
    daysUntilNext: next ? daysBetween(today, next.startsOn) : null,
  };
}

/** The period a local date falls in, or null (before, after or between periods). */
export function periodOfDate(periods: readonly MarkingPeriod[], date: string): MarkingPeriod | null {
  return periods.find(period => date >= period.startsOn && date <= period.endsOn) ?? null;
}

/** Problems that stop a calendar from being saved (shown to the student; nothing is guessed or corrected silently). */
export function calendarProblems(periods: readonly MarkingPeriod[]): string[] {
  const problems: string[] = [];
  if (periods.length > LIMITS.periods) problems.push(`At most ${LIMITS.periods} marking periods.`);
  const sorted = [...periods].sort((a, b) => a.startsOn.localeCompare(b.startsOn));
  for (const period of sorted) {
    const label = period.name.trim() || "A period";
    if (!period.name.trim()) problems.push("Every marking period needs a name.");
    else if (period.name.length > LIMITS.name) problems.push(`${label}: the name is longer than ${LIMITS.name} characters.`);
    if (!isLocalDate(period.startsOn) || !isLocalDate(period.endsOn)) problems.push(`${label}: enter both dates.`);
    else if (period.endsOn < period.startsOn) problems.push(`${label}: it ends before it starts.`);
  }
  for (let i = 1; i < sorted.length; i++) if (isLocalDate(sorted[i].startsOn) && isLocalDate(sorted[i - 1].endsOn) && sorted[i].startsOn <= sorted[i - 1].endsOn) problems.push(`${sorted[i - 1].name || "A period"} and ${sorted[i].name || "the next period"} overlap.`);
  return [...new Set(problems)];
}

export type PeriodPattern = "quarters" | "trimesters" | "semesters";
const PATTERN_COUNT: Record<PeriodPattern, number> = { quarters: 4, trimesters: 3, semesters: 2 };
const PATTERN_NAME: Record<PeriodPattern, string> = { quarters: "Marking Period", trimesters: "Trimester", semesters: "Semester" };

/**
 * A starting point the student then corrects: the academic year they entered, split into equal periods. Labelled as a
 * suggestion in the editor; schools rarely split exactly evenly, so the student is asked to check every date.
 */
export function suggestPeriods(pattern: PeriodPattern, yearStart: string, yearEnd: string): MarkingPeriod[] {
  if (!isLocalDate(yearStart) || !isLocalDate(yearEnd) || yearEnd <= yearStart) return [];
  const count = PATTERN_COUNT[pattern];
  const total = daysBetween(yearStart, yearEnd) + 1;
  return Array.from({ length: count }, (_, index) => {
    const startsOn = addDays(yearStart, Math.round((total * index) / count));
    const endsOn = index === count - 1 ? yearEnd : addDays(yearStart, Math.round((total * (index + 1)) / count) - 1);
    return { id: "mp-" + (index + 1), name: `${PATTERN_NAME[pattern]} ${index + 1}`, startsOn, endsOn };
  });
}

/** Canvas terms (name, start, end instants) as periods for the student to review; terms without both dates are skipped. */
export function periodsFromTerms(terms: readonly { id: string; name: string; startsAt: string | null; endsAt: string | null }[], timeZone: string): MarkingPeriod[] {
  return terms.filter(term => term.startsAt && term.endsAt)
    .map(term => ({ id: "term-" + term.id, name: term.name.slice(0, LIMITS.name), startsOn: localDateOf(term.startsAt!, timeZone), endsOn: localDateOf(term.endsAt!, timeZone) }))
    .sort((a, b) => a.startsOn.localeCompare(b.startsOn));
}

export function emptyCalendar(now: string): AcademicCalendar {
  return { format: "northstar-academic-calendar", schemaVersion: 1, revision: 0, updatedAt: now, yearName: "", periods: [], source: "owner", extra: {} };
}

const KNOWN = new Set(["format", "schemaVersion", "revision", "updatedAt", "yearName", "periods", "source"]);
const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);

/** Validates stored text. Null when it is not an academic calendar at all; invalid periods are dropped and reported. */
export function parseAcademicCalendar(raw: unknown): { calendar: AcademicCalendar; problems: string[]; future: boolean } | null {
  if (!isRecord(raw) || raw.format !== "northstar-academic-calendar" || typeof raw.schemaVersion !== "number" || !Number.isInteger(raw.schemaVersion) || raw.schemaVersion < 1) return null;
  const problems: string[] = [];
  const periods: MarkingPeriod[] = [];
  for (const item of Array.isArray(raw.periods) ? raw.periods.slice(0, LIMITS.periods) : []) {
    if (isRecord(item) && typeof item.id === "string" && typeof item.name === "string" && isLocalDate(item.startsOn) && isLocalDate(item.endsOn) && item.endsOn >= item.startsOn) {
      periods.push({ id: item.id.slice(0, 40), name: item.name.slice(0, LIMITS.name), startsOn: item.startsOn, endsOn: item.endsOn });
    } else problems.push("A saved marking period could not be read and is not shown.");
  }
  const extra: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(raw)) if (!KNOWN.has(key)) extra[key] = value;
  return {
    calendar: {
      format: "northstar-academic-calendar", schemaVersion: 1,
      revision: typeof raw.revision === "number" && Number.isInteger(raw.revision) && raw.revision >= 0 ? raw.revision : 0,
      updatedAt: typeof raw.updatedAt === "string" ? raw.updatedAt : new Date(0).toISOString(),
      yearName: typeof raw.yearName === "string" ? raw.yearName.slice(0, LIMITS.name) : "",
      periods, source: raw.source === "canvas-terms" ? "canvas-terms" : "owner", extra,
    },
    problems: [...new Set(problems)],
    future: raw.schemaVersion > 1,
  };
}
