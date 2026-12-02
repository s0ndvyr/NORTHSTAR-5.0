/**
 * Time-zone arithmetic for the calendar (Phase 5.0.3). Uses only the platform's Intl time-zone database: no library.
 *
 * Concepts:
 * - an instant is milliseconds since the epoch (what ISO-8601 strings with an offset denote);
 * - a date key is a calendar date "YYYY-MM-DD" with no time zone (all-day events and recurrence dates use them, so they
 *   never shift when converted);
 * - a wall time is a date key plus hours/minutes in a named IANA time zone.
 * Daylight-saving rules: a wall time that does not exist (spring-forward gap) moves forward by the gap; a wall time that
 * occurs twice (fall-back overlap) resolves to the earlier instant.
 */
export interface ZonedParts { year: number; month: number; day: number; hour: number; minute: number; second: number; weekday: number }

const formatters = new Map<string, Intl.DateTimeFormat>();
function formatter(timeZone: string): Intl.DateTimeFormat {
  let value = formatters.get(timeZone);
  if (!value) {
    value = new Intl.DateTimeFormat("en-US", { timeZone, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit", weekday: "short" });
    formatters.set(timeZone, value);
  }
  return value;
}
const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

export function zonedParts(instant: number, timeZone: string): ZonedParts {
  const parts: Record<string, string> = {};
  for (const part of formatter(timeZone).formatToParts(new Date(instant))) parts[part.type] = part.value;
  return {
    year: Number(parts.year), month: Number(parts.month), day: Number(parts.day),
    hour: Number(parts.hour) % 24, minute: Number(parts.minute), second: Number(parts.second), weekday: WEEKDAYS.indexOf(parts.weekday),
  };
}

/** Offset of the zone from UTC at that instant, in minutes (e.g. -300 for EST, -240 for EDT). */
export function offsetMinutes(instant: number, timeZone: string): number {
  const parts = zonedParts(instant, timeZone);
  const asUtc = Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute, parts.second);
  return Math.round((asUtc - Math.floor(instant / 1000) * 1000) / 60000);
}

const pad = (value: number, size = 2) => String(value).padStart(size, "0");
export function toDateKey(year: number, month: number, day: number): string {
  return pad(year, 4) + "-" + pad(month) + "-" + pad(day);
}
export function parseDateKey(key: string): { year: number; month: number; day: number } {
  const [year, month, day] = key.split("-").map(Number);
  return { year, month, day };
}

/** The calendar date of an instant in a time zone. */
export function dateKeyOf(instant: number, timeZone: string): string {
  const parts = zonedParts(instant, timeZone);
  return toDateKey(parts.year, parts.month, parts.day);
}

export function addDays(key: string, days: number): string {
  const { year, month, day } = parseDateKey(key);
  const date = new Date(Date.UTC(year, month - 1, day + days));
  return toDateKey(date.getUTCFullYear(), date.getUTCMonth() + 1, date.getUTCDate());
}

/** Adds calendar months; returns null when the day does not exist in the target month (e.g. the 31st in April). */
export function addMonths(key: string, months: number): string | null {
  const { year, month, day } = parseDateKey(key);
  const date = new Date(Date.UTC(year, month - 1 + months, day));
  return date.getUTCDate() === day ? toDateKey(date.getUTCFullYear(), date.getUTCMonth() + 1, day) : null;
}

/** 0 = Sunday .. 6 = Saturday, for a calendar date (independent of any time zone). */
export function weekdayOf(key: string): number {
  const { year, month, day } = parseDateKey(key);
  return new Date(Date.UTC(year, month - 1, day)).getUTCDay();
}

export function daysBetween(from: string, to: string): number {
  const a = parseDateKey(from); const b = parseDateKey(to);
  return Math.round((Date.UTC(b.year, b.month - 1, b.day) - Date.UTC(a.year, a.month - 1, a.day)) / 86_400_000);
}

/** The instant of a wall time in a time zone (DST rules in the module comment). */
export function wallTimeToInstant(key: string, hour: number, minute: number, timeZone: string): number {
  const { year, month, day } = parseDateKey(key);
  const naive = Date.UTC(year, month - 1, day, hour, minute);
  const offsets = [offsetMinutes(naive - 86_400_000, timeZone), offsetMinutes(naive + 86_400_000, timeZone), offsetMinutes(naive, timeZone)];
  const matches = [...new Set(offsets)].map(offset => naive - offset * 60_000).filter(candidate => {
    const parts = zonedParts(candidate, timeZone);
    return parts.year === year && parts.month === month && parts.day === day && parts.hour === hour && parts.minute === minute;
  });
  if (matches.length) return Math.min(...matches);
  // Spring-forward gap: interpret with the offset in force before the transition (moves the time forward by the gap).
  return naive - offsets[0] * 60_000;
}

/** Start of a calendar day in a time zone (not always 00:00 wall time on DST days, but the first instant of that date). */
export function startOfDay(key: string, timeZone: string): number {
  return wallTimeToInstant(key, 0, 0, timeZone);
}

/** The viewer's time zone, falling back to UTC when the platform does not report one. */
export function localTimeZone(): string {
  try { return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC"; } catch { return "UTC"; }
}

/** "HH:MM" wall time of an instant in a time zone. */
export function wallTime(instant: number, timeZone: string): { hour: number; minute: number } {
  const parts = zonedParts(instant, timeZone);
  return { hour: parts.hour, minute: parts.minute };
}
