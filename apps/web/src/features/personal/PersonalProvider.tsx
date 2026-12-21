import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { plannerStore, scheduleStore, PLANNER_KEY, SCHOOL_SCHEDULE_KEY } from "../../domain/personal-stores";
import type { OwnedDocument, OwnedLoad, OwnedSave } from "../../domain/owned-store";
import type { SchoolSchedule } from "../../domain/school-schedule";
import type { Planner } from "../../domain/planner";

/**
 * 5.0.7: the school schedule and the planner for every screen (dashboard widgets, calendar, planner, course pages): one
 * source each, never re-derived per component. Saves go through owned-store.ts; another tab's newer save is adopted and
 * reported, never overwritten; a change in another tab arrives live (storage event).
 */
interface Store<T extends OwnedDocument> { key: string; load: () => OwnedLoad<T>; save: (next: T, base: number) => OwnedSave<T> }

export interface PersonalDocument<T> {
  document: T;
  /** The load status ("future": read-only for this visit). */
  status: OwnedLoad<T>["status"];
  /** The latest problem or result, in plain words (empty when there is nothing to say). */
  message: string;
  /** Applies a change and saves it; false (with a message) when it could not be saved. */
  update: (change: (current: T) => T) => boolean;
}

function usePersonalDocument<T extends OwnedDocument>(store: Store<T>, noun: string): PersonalDocument<T> {
  const [state, setState] = useState(() => { const loaded = store.load(); return { document: loaded.document, status: loaded.status, message: loaded.problems.join(" ") }; });
  const latest = useRef(state.document);
  latest.current = state.document;
  const update = useCallback((change: (current: T) => T) => {
    const next = change(latest.current);
    if (next === latest.current) return true;
    if (state.status === "future") { setState(current => ({ ...current, document: next, message: `Changes to ${noun} last only for this visit (saved by a newer NORTHSTAR).` })); return false; }
    const result = store.save(next, latest.current.revision);
    if (result.ok) { latest.current = result.document; setState(current => ({ ...current, document: result.document, message: "" })); return true; }
    if (result.reason === "newer-elsewhere") { latest.current = result.newer; setState(current => ({ ...current, document: result.newer, message: `${noun[0].toUpperCase() + noun.slice(1)} was changed in another tab. That version is shown; make your change again.` })); return false; }
    setState(current => ({ ...current, message: result.reason === "unavailable" ? `Browser storage is not available: ${noun} could not be saved.` : `${noun[0].toUpperCase() + noun.slice(1)} could not be saved (storage refused it). Nothing was changed.` }));
    return false;
  }, [store, noun, state.status]);
  useEffect(() => {
    const onStorage = (event: StorageEvent) => { if (event.key === store.key) { const loaded = store.load(); setState({ document: loaded.document, status: loaded.status, message: loaded.problems.join(" ") }); } };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, [store]);
  return useMemo(() => ({ ...state, update }), [state, update]);
}

const ScheduleContext = createContext<PersonalDocument<SchoolSchedule> | null>(null);
const PlannerContext = createContext<PersonalDocument<Planner> | null>(null);

export function PersonalProvider({ children }: { children: ReactNode }) {
  const schedule = usePersonalDocument<SchoolSchedule>(scheduleStore, "your school schedule");
  const planner = usePersonalDocument<Planner>(plannerStore, "your planner");
  return <ScheduleContext.Provider value={schedule}><PlannerContext.Provider value={planner}>{children}</PlannerContext.Provider></ScheduleContext.Provider>;
}

export function useSchedule(): PersonalDocument<SchoolSchedule> {
  const value = useContext(ScheduleContext);
  if (!value) throw new Error("useSchedule outside PersonalProvider");
  return value;
}
export function usePlanner(): PersonalDocument<Planner> {
  const value = useContext(PlannerContext);
  if (!value) throw new Error("usePlanner outside PersonalProvider");
  return value;
}
export { SCHOOL_SCHEDULE_KEY, PLANNER_KEY };
