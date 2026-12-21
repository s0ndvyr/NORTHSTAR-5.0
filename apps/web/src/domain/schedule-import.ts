/**
 * NORTHSTAR 5.0.7 schedule import (docs/5.0.7/SCHEDULE-ENGINE-5.0.7.md §Import). Pure parsing and proposal building:
 * nothing here changes the schedule. The workflow is file → parse → preview → validate → map and correct → review
 * duplicates and conflicts → confirm → apply as NEW bell schedules or exceptions (an existing bell schedule is replaced
 * only when the student explicitly chooses that). Unsupported or unreadable content is reported, never guessed.
 */
import { isLocalDate } from "./marking-periods";
import { isWallTime, minutesOf, type BellTemplate, type PeriodKind, type ScheduleException, type SchedulePeriod, PERIOD_KINDS } from "./school-schedule";
import { zonedParts } from "./timezone";

export const IMPORT_LIMITS = Object.freeze({ bytes: 2_000_000, events: 5000, rows: 2000 });

export interface ImportedEvent {
  uid: string;
  summary: string;
  location: string;
  description: string;
  /** Local school date and wall time (null for all-day). */
  date: string;
  start: string | null;
  endDate: string;
  end: string | null;
  allDay: boolean;
  /** The source repeats this event (RRULE); only the dated instance in the file is used. */
  recurring: boolean;
}

/** "8:05", "08:05", "8:05 AM", "1:30pm", "13:30" → "HH:MM"; anything else → null (shown as a problem, never guessed). */
export function normaliseTime(value: string): string | null {
  const match = value.trim().toLowerCase().match(/^(\d{1,2})(?::(\d{2}))?\s*(am|pm|a\.m\.|p\.m\.)?$/);
  if (!match) return null;
  let hour = Number(match[1]); const minute = Number(match[2] ?? "0"); const meridiem = match[3]?.[0];
  if (minute > 59) return null;
  if (meridiem) { if (hour < 1 || hour > 12) return null; hour = (hour % 12) + (meridiem === "p" ? 12 : 0); }
  else if (match[2] === undefined || hour > 23) return null;
  return `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
}

// ---------------- ICS (RFC 5545 subset: VEVENT with DTSTART/DTEND, SUMMARY, LOCATION, DESCRIPTION, RRULE) ----------------
const unescape = (value: string) => value.replace(/\\n/gi, "\n").replace(/\\([,;\\])/g, "$1");

function icsDateTime(value: string, params: string, schoolTimeZone: string): { date: string; time: string | null } | null {
  const dateOnly = /VALUE=DATE(?!-)/i.test(params) || /^\d{8}$/.test(value);
  const m = value.match(/^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})?(Z)?)?$/);
  if (!m) return null;
  const date = `${m[1]}-${m[2]}-${m[3]}`;
  if (!isLocalDate(date)) return null;
  if (dateOnly || m[4] === undefined) return { date, time: null };
  if (m[7] === "Z") {
    // A UTC instant: shown at the school's wall time.
    const parts = zonedParts(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]), Number(m[4]), Number(m[5]), Number(m[6] ?? "0")), schoolTimeZone);
    return { date: `${parts.year}-${String(parts.month).padStart(2, "0")}-${String(parts.day).padStart(2, "0")}`, time: `${String(parts.hour).padStart(2, "0")}:${String(parts.minute).padStart(2, "0")}` };
  }
  // Floating or TZID times are read as the wall time written (a school file is written in the school's own zone).
  return { date, time: `${m[4]}:${m[5]}` };
}

export function parseIcs(text: string, schoolTimeZone: string): { events: ImportedEvent[]; problems: string[] } {
  const problems: string[] = [];
  if (text.length > IMPORT_LIMITS.bytes) return { events: [], problems: ["The file is larger than 2 MB."] };
  if (!/BEGIN:VCALENDAR/i.test(text)) return { events: [], problems: ["This is not an iCalendar (.ics) file."] };
  const lines = text.replace(/\r\n[ \t]/g, "").replace(/\n[ \t]/g, "").split(/\r?\n/);
  const events: ImportedEvent[] = [];
  let current: Record<string, { value: string; params: string }> | null = null;
  let skipped = 0;
  for (const line of lines) {
    if (/^BEGIN:VEVENT$/i.test(line)) { current = {}; continue; }
    if (/^END:VEVENT$/i.test(line)) {
      if (current) {
        const start = current.DTSTART && icsDateTime(current.DTSTART.value, current.DTSTART.params, schoolTimeZone);
        const end = current.DTEND ? icsDateTime(current.DTEND.value, current.DTEND.params, schoolTimeZone) : null;
        if (!start) skipped++;
        else {
          const allDay = start.time === null;
          // DTEND of an all-day event is exclusive (RFC 5545): the last day is the day before.
          let endDate = end?.date ?? start.date;
          if (allDay && end && end.date > start.date) { const [y, mo, d] = end.date.split("-").map(Number); endDate = new Date(Date.UTC(y, mo - 1, d - 1)).toISOString().slice(0, 10); }
          events.push({ uid: current.UID?.value ?? `event-${events.length + 1}`, summary: unescape(current.SUMMARY?.value ?? "").trim(), location: unescape(current.LOCATION?.value ?? "").trim(), description: unescape(current.DESCRIPTION?.value ?? "").trim(), date: start.date, start: start.time, endDate, end: allDay ? null : end?.time ?? null, allDay, recurring: Boolean(current.RRULE) });
        }
      }
      current = null;
      if (events.length >= IMPORT_LIMITS.events) { problems.push(`Only the first ${IMPORT_LIMITS.events} events were read.`); break; }
      continue;
    }
    if (!current) continue;
    const colon = line.indexOf(":");
    if (colon < 0) continue;
    const [name, ...params] = line.slice(0, colon).split(";");
    current[name.toUpperCase()] = { value: line.slice(colon + 1), params: params.join(";") };
  }
  if (skipped) problems.push(`${skipped} event${skipped === 1 ? "" : "s"} without a readable start date ${skipped === 1 ? "was" : "were"} left out.`);
  if (events.some(event => event.recurring)) problems.push("Some events repeat in the file. Only the dates written in the file are shown; choose a date to copy its periods.");
  return { events, problems };
}

/** Timed events of one date, as proposed periods (kind "class"; the student changes the kind in the preview). */
export function periodsFromDate(events: readonly ImportedEvent[], date: string, id: (prefix: string) => string): SchedulePeriod[] {
  return events.filter(event => !event.allDay && event.date === date && event.start && event.end && event.end > event.start)
    .sort((a, b) => a.start!.localeCompare(b.start!))
    .map(event => ({ id: id("p"), kind: guessKind(event.summary), name: event.summary || "Period", start: event.start!, end: event.end!, room: event.location || undefined }));
}

/** A label-based suggestion only ("Lunch", "WIN", "Study hall"…), shown in the preview where the student confirms it. */
export function guessKind(name: string): PeriodKind {
  const value = name.toLowerCase();
  if (/\blunch\b/.test(value)) return "lunch";
  if (/\bwin\b|intervention|advisory/.test(value)) return "win";
  if (/study hall/.test(value)) return "study-hall";
  if (/\bpassing\b/.test(value)) return "passing";
  if (/assembly/.test(value)) return "assembly";
  if (/\bfree\b/.test(value)) return "free";
  return "class";
}

/** All-day events as candidate closures (holiday kind; nothing is added unless the student ticks it). */
export function closuresFrom(events: readonly ImportedEvent[], id: (prefix: string) => string): ScheduleException[] {
  return events.filter(event => event.allDay).map(event => ({ id: id("exc"), kind: "holiday" as const, label: event.summary || "Day off", startsOn: event.date, endsOn: event.endDate < event.date ? event.date : event.endDate }));
}

/** Dates with timed events, with how many (the student picks a date to use as each rotation day's bell schedule). */
export function datesWithPeriods(events: readonly ImportedEvent[]): { date: string; count: number }[] {
  const counts = new Map<string, number>();
  for (const event of events) if (!event.allDay && event.start) counts.set(event.date, (counts.get(event.date) ?? 0) + 1);
  return [...counts].map(([date, count]) => ({ date, count })).sort((a, b) => a.date.localeCompare(b.date));
}

// ---------------- CSV (header row; the student maps columns to fields) ----------------
export function parseCsv(text: string): { header: string[]; rows: string[][]; problems: string[] } {
  if (text.length > IMPORT_LIMITS.bytes) return { header: [], rows: [], problems: ["The file is larger than 2 MB."] };
  const rows: string[][] = []; let field = "", row: string[] = [], quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) { if (c === '"' && text[i + 1] === '"') { field += '"'; i++; } else if (c === '"') quoted = false; else field += c; continue; }
    if (c === '"') quoted = true;
    else if (c === ",") { row.push(field); field = ""; }
    else if (c === "\n" || c === "\r") { if (c === "\r" && text[i + 1] === "\n") i++; row.push(field); field = ""; if (row.some(cell => cell.trim())) rows.push(row); row = []; }
    else field += c;
  }
  row.push(field); if (row.some(cell => cell.trim())) rows.push(row);
  if (!rows.length) return { header: [], rows: [], problems: ["The file is empty."] };
  const [header, ...data] = rows;
  return { header: header.map(cell => cell.trim()), rows: data.slice(0, IMPORT_LIMITS.rows), problems: data.length > IMPORT_LIMITS.rows ? [`Only the first ${IMPORT_LIMITS.rows} rows were read.`] : [] };
}

export const CSV_FIELDS = ["day", "name", "start", "end", "kind", "room", "teacher"] as const;
export type CsvField = (typeof CSV_FIELDS)[number];
export type CsvMapping = Partial<Record<CsvField, number>>;

/** A first mapping from the header names; always shown and editable. */
export function suggestMapping(header: readonly string[]): CsvMapping {
  const find = (...names: string[]) => { const index = header.findIndex(cell => names.some(name => cell.toLowerCase().replace(/[^a-z]/g, "") === name)); return index >= 0 ? index : undefined; };
  return { day: find("day", "dayname", "rotation", "rotationday", "abday", "cycleday"), name: find("name", "period", "class", "course", "subject", "title"), start: find("start", "starttime", "begin", "from"), end: find("end", "endtime", "finish", "to"), kind: find("kind", "type"), room: find("room", "location"), teacher: find("teacher", "instructor") };
}

export interface CsvRowResult { row: number; day: string; period: SchedulePeriod | null; problems: string[] }

/** Each row as a proposed period for its rotation day, with its own problems (rows with problems are never applied). */
export function rowsToPeriods(rows: readonly string[][], mapping: CsvMapping, id: (prefix: string) => string): CsvRowResult[] {
  const cell = (row: readonly string[], field: CsvField) => (mapping[field] === undefined ? "" : (row[mapping[field]!] ?? "").trim());
  return rows.map((row, index) => {
    const problems: string[] = [];
    const day = cell(row, "day"); const name = cell(row, "name");
    const start = normaliseTime(cell(row, "start")); const end = normaliseTime(cell(row, "end"));
    if (mapping.day !== undefined && !day) problems.push("No rotation day.");
    if (!name) problems.push("No name.");
    if (!start) problems.push(`Start time “${cell(row, "start")}” is not a time.`);
    if (!end) problems.push(`End time “${cell(row, "end")}” is not a time.`);
    if (start && end && minutesOf(end) <= minutesOf(start)) problems.push("It ends before it starts.");
    const kindText = cell(row, "kind").toLowerCase().replace(/\s+/g, "-");
    const kind = (PERIOD_KINDS as readonly string[]).includes(kindText) ? kindText as PeriodKind : guessKind(name);
    return { row: index + 2, day: day || "A", problems, period: problems.length ? null : { id: id("p"), kind, name, start: start!, end: end!, room: cell(row, "room") || undefined, teacher: cell(row, "teacher") || undefined } };
  });
}

// ---------------- Review: duplicates and conflicts against what already exists ----------------
export interface PeriodReview { period: SchedulePeriod; status: "new" | "duplicate" | "conflict"; with?: SchedulePeriod }

/** Compares proposed periods with an existing bell schedule: same name and times = duplicate; overlapping = conflict. */
export function reviewAgainst(proposed: readonly SchedulePeriod[], existing: BellTemplate | null): PeriodReview[] {
  return proposed.map(period => {
    if (!existing || !isWallTime(period.start) || !isWallTime(period.end)) return { period, status: "new" as const };
    const same = existing.periods.find(item => item.name.trim().toLowerCase() === period.name.trim().toLowerCase() && item.start === period.start && item.end === period.end);
    if (same) return { period, status: "duplicate" as const, with: same };
    const overlap = existing.periods.find(item => item.kind !== "passing" && period.kind !== "passing" && minutesOf(item.start) < minutesOf(period.end) && minutesOf(period.start) < minutesOf(item.end));
    return overlap ? { period, status: "conflict" as const, with: overlap } : { period, status: "new" as const };
  });
}

/** Candidate closures that duplicate an existing exception (same dates) are flagged so they are not added twice. */
export function reviewExceptions(proposed: readonly ScheduleException[], existing: readonly ScheduleException[]): { exception: ScheduleException; duplicate: boolean }[] {
  return proposed.map(exception => ({ exception, duplicate: existing.some(item => item.startsOn === exception.startsOn && item.endsOn === exception.endsOn) }));
}
