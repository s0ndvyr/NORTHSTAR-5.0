import { loadWorldStyles, loadWorldStylesWithin } from "./world-styles";
import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { flushSync } from "react-dom";
import {
  APPEARANCE_KEY, LEGACY_THEME_KEY, loadAppearance, moveCourse, orderCourses, saveAppearance, setCourseColour, setCourseIcon, setCoursePinned, setTheme,
  type AppearanceLoad, type AppearanceStore, type CourseAppearance, type CourseColour, type CourseIcon, type ThemeId,
} from "../../domain/appearance-store";
import { recordDiagnosticEvent } from "../../domain/diagnostic-hub";

/**
 * Personal appearance preferences for the whole app (5.0.6.1, owner decision D-6): theme, and per course its colour,
 * icon, pin and place in the custom order. Read once at start-up, saved on each change (read back and verified), and
 * re-read when another tab saves. A store this build cannot save (a newer schema, no storage) still works for the visit.
 */
export interface AppearanceApi {
  store: AppearanceStore;
  status: AppearanceLoad["status"];
  /** The latest problem or save failure, in plain words ("" when none). */
  message: string;
  theme: ThemeId;
  /** `from`: a viewport point (the control that was used) where the new world is revealed from; otherwise a cross-fade. */
  setTheme(theme: ThemeId, from?: { x: number; y: number }): void;
  course(id: string): CourseAppearance;
  setPinned(id: string, pinned: boolean): void;
  setColour(id: string, colour: CourseColour | null): void;
  setIcon(id: string, icon: CourseIcon | null): void;
  /** Moves a course one place among `visible` (ids shown together, in display order). */
  move(visible: readonly string[], id: string, delta: -1 | 1): void;
  order<T extends { id: string }>(items: readonly T[]): T[];
}

const AppearanceContext = createContext<AppearanceApi | null>(null);

export function useAppearance(): AppearanceApi {
  const value = useContext(AppearanceContext);
  if (!value) throw new Error("useAppearance outside AppearanceProvider");
  return value;
}

export function AppearanceProvider({ children }: { children: ReactNode }) {
  const [initial] = useState(() => loadAppearance());
  const [store, setStore] = useState(initial.store);
  const [status, setStatus] = useState(initial.status);
  const [message, setMessage] = useState(initial.problems.join(" "));
  const storeRef = useRef(store); storeRef.current = store;
  useEffect(() => { if (initial.problems.length) recordDiagnosticEvent({ severity: initial.status === "recovered" ? "warning" : "info", subsystem: "storage", code: "appearance.load", outcome: "partial", message: "Appearance preferences: " + initial.status + " (" + initial.problems.length + " problem(s))", context: { status: initial.status, problems: initial.problems.length } }); }, [initial]);

  const apply = useCallback((edit: (current: AppearanceStore) => AppearanceStore) => {
    const current = storeRef.current;
    const next = edit(current);
    if (next === current) return;
    storeRef.current = next; setStore(next);
    if (status === "future" || status === "storage-unavailable") return;
    let result = saveAppearance(next, current.revision);
    // Another tab saved first: take its preferences and apply this change on top (never overwrite theirs).
    if (!result.ok && result.reason === "newer-elsewhere") { const merged = edit(result.newer); result = saveAppearance(merged, result.newer.revision); if (!result.ok) { storeRef.current = merged; setStore(merged); } }
    if (result.ok) { storeRef.current = result.store; setStore(result.store); setMessage(""); }
    else setMessage(result.reason === "future" ? "These preferences were saved by a newer NORTHSTAR; this change lasts for this visit." : "Your appearance change could not be saved in this browser; it lasts for this visit.");
  }, [status]);

  // Another tab saved: adopt it.
  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (event.key !== APPEARANCE_KEY && event.key !== LEGACY_THEME_KEY) return;
      const loaded = loadAppearance();
      if (loaded.store.revision >= storeRef.current.revision) { storeRef.current = loaded.store; setStore(loaded.store); setStatus(loaded.status); }
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  // Layout effect: <html> (the page behind the app) changes world in the same frame as .app.
  // A world chosen in another tab arrives here without going through setTheme: fetch its stylesheet too.
  useLayoutEffect(() => { document.documentElement.dataset.theme = store.theme; void loadWorldStyles(store.theme); }, [store.theme]);

  const api = useMemo<AppearanceApi>(() => ({
    store, status, message, theme: store.theme,
    // Changing world uses a View Transition where supported (Safari 18, Chromium), never with reduced motion: given a
    // point, the new world is revealed in a circle growing from it (5.0.6.6); otherwise the two worlds cross-fade.
    setTheme: (theme, from) => { void loadWorldStylesWithin(theme, 2500).then(() => {
      const run = () => apply(current => setTheme(current, theme));
      const doc = document as Document & { startViewTransition?: (update: () => void) => { finished: Promise<unknown> } };
      if (typeof doc.startViewTransition !== "function" || window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) { run(); return; }
      const root = document.documentElement;
      if (from) {
        root.style.setProperty("--vt-x", from.x + "px");
        root.style.setProperty("--vt-y", from.y + "px");
        root.style.setProperty("--vt-r", Math.hypot(Math.max(from.x, innerWidth - from.x), Math.max(from.y, innerHeight - from.y)) + "px");
        root.classList.add("world-reveal");
      }
      doc.startViewTransition(() => flushSync(run)).finished.finally(() => root.classList.remove("world-reveal"));
    }); },
    course: id => store.courses[id] ?? {},
    setPinned: (id, pinned) => apply(current => setCoursePinned(current, id, pinned)),
    setColour: (id, colour) => apply(current => setCourseColour(current, id, colour)),
    setIcon: (id, icon) => apply(current => setCourseIcon(current, id, icon)),
    move: (visible, id, delta) => apply(current => moveCourse(current, visible, id, delta)),
    order: items => orderCourses(items, store),
  }), [store, status, message, apply]);
  return <AppearanceContext.Provider value={api}>{children}</AppearanceContext.Provider>;
}
