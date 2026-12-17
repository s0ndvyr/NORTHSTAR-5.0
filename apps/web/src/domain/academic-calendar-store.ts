/**
 * NORTHSTAR 5.0.6.3: persistence of the student's academic calendar (marking periods). Persistence owner:
 *
 *   localStorage `northstar-5-academic-calendar-v1`             the calendar (marking-periods.ts, schemaVersion 1)
 *   localStorage `northstar-5-academic-calendar-unreadable-v1`  an unreadable saved calendar, kept aside once
 *
 * Same guarantees as the appearance store: saved as revision+1 and read back; another tab's newer save is adopted, never
 * overwritten; a calendar from a newer NORTHSTAR is shown but never overwritten; unreadable text is kept aside. It is
 * NORTHSTAR-owned and never sent to Canvas.
 */
import { emptyCalendar, parseAcademicCalendar, type AcademicCalendar } from "./marking-periods";

export const ACADEMIC_CALENDAR_KEY = "northstar-5-academic-calendar-v1";
export const ACADEMIC_CALENDAR_UNREADABLE_KEY = "northstar-5-academic-calendar-unreadable-v1";

export type CalendarLoad = { status: "loaded" | "new" | "future" | "recovered" | "storage-unavailable"; calendar: AcademicCalendar; problems: string[] };
export type CalendarSave = { ok: true; calendar: AcademicCalendar } | { ok: false; reason: "newer-elsewhere"; newer: AcademicCalendar } | { ok: false; reason: "unavailable" | "future" | "write-failed" };

function storage(): Storage | null {
  try { return typeof window !== "undefined" && window.localStorage ? window.localStorage : null; } catch { return null; }
}
const safeGet = (store: Storage, key: string) => { try { return store.getItem(key); } catch { return null; } };
function keepAside(store: Storage, text: string) {
  try { if (store.getItem(ACADEMIC_CALENDAR_UNREADABLE_KEY) === null) store.setItem(ACADEMIC_CALENDAR_UNREADABLE_KEY, text); } catch { /* reported by the caller */ }
}
function parse(text: string) { try { return parseAcademicCalendar(JSON.parse(text)); } catch { return null; } }

export function loadAcademicCalendar(now = new Date().toISOString()): CalendarLoad {
  const store = storage();
  if (!store) return { status: "storage-unavailable", calendar: emptyCalendar(now), problems: ["Browser storage is not available: marking-period changes last only for this visit."] };
  const text = safeGet(store, ACADEMIC_CALENDAR_KEY);
  if (text === null) return { status: "new", calendar: emptyCalendar(now), problems: [] };
  const parsed = parse(text);
  if (!parsed) { keepAside(store, text); return { status: "recovered", calendar: emptyCalendar(now), problems: ["Your marking periods could not be read; please enter them again. The unreadable text is kept."] }; }
  if (parsed.future) return { status: "future", calendar: parsed.calendar, problems: ["These marking periods were saved by a newer NORTHSTAR. They are shown, and changes here last only for this visit."] };
  if (parsed.problems.length) keepAside(store, text);
  return { status: "loaded", calendar: parsed.calendar, problems: parsed.problems };
}

export function saveAcademicCalendar(next: AcademicCalendar, baseRevision: number, now = new Date().toISOString()): CalendarSave {
  const store = storage();
  if (!store) return { ok: false, reason: "unavailable" };
  const previous = safeGet(store, ACADEMIC_CALENDAR_KEY);
  const current = previous === null ? null : parse(previous);
  if (current?.future) return { ok: false, reason: "future" };
  if (current && current.calendar.revision > baseRevision) return { ok: false, reason: "newer-elsewhere", newer: current.calendar };
  if (previous !== null && !current) keepAside(store, previous);
  const saved: AcademicCalendar = { ...next, revision: Math.max(baseRevision, current?.calendar.revision ?? 0) + 1, updatedAt: now };
  const { extra, ...known } = saved;
  const text = JSON.stringify({ ...extra, ...known });
  try {
    store.setItem(ACADEMIC_CALENDAR_KEY, text);
    if (store.getItem(ACADEMIC_CALENDAR_KEY) !== text) throw new Error("read-back mismatch");
    return { ok: true, calendar: saved };
  } catch {
    try { if (previous !== null) store.setItem(ACADEMIC_CALENDAR_KEY, previous); else store.removeItem(ACADEMIC_CALENDAR_KEY); } catch { /* nothing more to do */ }
    return { ok: false, reason: "write-failed" };
  }
}
