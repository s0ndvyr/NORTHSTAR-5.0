import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import type { AcademicSnapshot } from "../domain/academic";
import type { ProviderViewIndex } from "../domain/academic-projection";
import { ACADEMIC_CALENDAR_KEY, loadAcademicCalendar, saveAcademicCalendar, type CalendarLoad, type CalendarSave } from "../domain/academic-calendar-store";
import { classifyCoursework, currentWindow, factsFromIndex, type CourseworkContext, type CourseworkItem } from "../domain/coursework";
import { localDateOf, resolveCalendar, type AcademicCalendar, type ResolvedCalendar } from "../domain/marking-periods";

/**
 * 5.0.6.3 shared academic-period context (docs/5.0.6/ACADEMIC-ORGANIZATION-5.0.6.3.md §2).
 *
 * The app shell computes this once and every screen reads it: the student's marking periods (owner-entered, never
 * invented), "today" in the student's own time zone, and one classification of every assignment in the projected view.
 * Dashboard cards, Assignments, course workspaces and the detail page all count from the same items, so they agree.
 * Changing or clearing the periods only changes how work is grouped; no academic or Canvas record is changed.
 */
export interface CanvasTermOption { id: string; name: string; startsAt: string | null; endsAt: string | null }

export interface AcademicPeriodValue {
  calendar: AcademicCalendar;
  loadStatus: CalendarLoad["status"];
  problems: string[];
  resolved: ResolvedCalendar;
  now: number;
  timeZone: string;
  window: ReturnType<typeof currentWindow>;
  /** Every assignment of the projected view, classified. */
  coursework: CourseworkItem[];
  byId: ReadonlyMap<string, CourseworkItem>;
  /** Canvas terms the student can import as periods (dates from Canvas, confirmed by the student before saving). */
  canvasTerms: CanvasTermOption[];
  save(next: AcademicCalendar): CalendarSave;
}

export const AcademicPeriodContext = createContext<AcademicPeriodValue | null>(null);

export function useAcademicPeriod(): AcademicPeriodValue {
  const value = useContext(AcademicPeriodContext);
  if (!value) throw new Error("useAcademicPeriod outside AcademicPeriodContext");
  return value;
}

const studentTimeZone = () => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC"; } catch { return "UTC"; } };

/** The current time, refreshed every minute and whenever the app comes back to the foreground (iPad multitasking). */
function useNow(intervalMs = 60_000): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    // 5.0.6.5: state changes only when the minute changes. A focus or visibility event within the same minute no longer
    // re-renders the whole app (that replaced open menus under a click: journeys J90/J110 under load).
    const tick = () => setNow(previous => { const next = Date.now(); return Math.floor(next / 60_000) === Math.floor(previous / 60_000) ? previous : next; });
    const timer = window.setInterval(tick, intervalMs);
    const onVisible = () => { if (document.visibilityState === "visible") tick(); };
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("focus", tick);
    return () => { window.clearInterval(timer); document.removeEventListener("visibilitychange", onVisible); window.removeEventListener("focus", tick); };
  }, [intervalMs]);
  return now;
}

/** Used once, by the app shell. */
export function useAcademicPeriodState(view: AcademicSnapshot, index: Pick<ProviderViewIndex, "assignments" | "courses">): AcademicPeriodValue {
  const [load, setLoad] = useState<CalendarLoad>(() => loadAcademicCalendar());
  useEffect(() => {
    const onStorage = (event: StorageEvent) => { if (event.key === ACADEMIC_CALENDAR_KEY) setLoad(loadAcademicCalendar()); };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);
  const save = useCallback((next: AcademicCalendar): CalendarSave => {
    const result = saveAcademicCalendar(next, load.calendar.revision);
    if (result.ok) setLoad({ status: "loaded", calendar: result.calendar, problems: [] });
    else if (result.reason === "newer-elsewhere") setLoad({ status: "loaded", calendar: result.newer, problems: [] });
    return result;
  }, [load.calendar.revision]);

  const now = useNow();
  const timeZone = useMemo(studentTimeZone, []);
  const today = localDateOf(new Date(now).toISOString(), timeZone);
  const resolved = useMemo(() => resolveCalendar(load.calendar, today), [load.calendar, today]);
  // Classification uses minute-level time (due-today vs overdue); recomputed when the minute changes.
  const minute = Math.floor(now / 60_000);
  const classified = useMemo(() => {
    const ctx: CourseworkContext = {
      now: minute * 60_000, timeZone, calendar: resolved,
      courses: new Map(view.courses.map(course => [course.id, course])),
      facts: factsFromIndex(index, view.assignments),
      // A span of several provider terms (or a zero-length placeholder) is not a current term.
      term: view.term.id === "provider-term-span" || view.term.id === "provider-term-none" ? null : view.term,
    };
    const items = classifyCoursework(view.assignments, ctx);
    return { items, byId: new Map(items.map(item => [item.assignment.id, item])), window: currentWindow(ctx) };
  }, [view, index, resolved, timeZone, minute]);

  const canvasTerms = useMemo(() => {
    const terms = new Map<string, CanvasTermOption>();
    for (const course of index.courses.values()) {
      const term = course.term;
      if (term && term.lifecycle !== "tombstoned") terms.set(term.externalRef.externalId, { id: term.externalRef.externalId, name: term.fields.name, startsAt: term.fields.startAt, endsAt: term.fields.endAt });
    }
    return [...terms.values()].sort((a, b) => (a.startsAt ?? "").localeCompare(b.startsAt ?? ""));
  }, [index]);

  // One stable value per real change, so consumers re-render only when the calendar, the minute or the data change.
  return useMemo(() => ({
    calendar: load.calendar, loadStatus: load.status, problems: load.problems, resolved, now, timeZone,
    window: classified.window, coursework: classified.items, byId: classified.byId, canvasTerms, save,
  }), [load, resolved, now, timeZone, classified, canvasTerms, save]);
}
