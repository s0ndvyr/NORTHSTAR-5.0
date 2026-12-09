import { useCallback, useEffect, useRef, useState } from "react";
import type { DashboardStore } from "../../domain/dashboard-model";
import { DASHBOARD_KEY, loadDashboardStore, saveDashboardStore } from "../../domain/dashboard-storage";

/**
 * Dashboard Studio state (Phase 5.0.4). Every change is autosaved (debounced) with an honest status: "saving" until the
 * write was read back, "saved" only after that, "failed" when storage refused it (the change stays on screen and can be
 * retried). Undo and redo cover layout, widget and preference changes in this visit. Another tab's newer save is
 * adopted instead of overwritten.
 */
export type SaveStatus = { state: "saved" | "saving" | "unsaved" | "failed"; message: string };
const UNDO_LIMIT = 50;

export function useDashboardStudio() {
  const [initial] = useState(() => loadDashboardStore());
  const [store, setStore] = useState<DashboardStore>(initial.store);
  const [notices, setNotices] = useState<string[]>(initial.problems);
  const [status, setStatus] = useState<SaveStatus>(initial.status === "storage-unavailable"
    ? { state: "failed", message: "Not saved: browser storage is unavailable" }
    : initial.status === "new" ? { state: "unsaved", message: "Starting layout · saved on your first change" } : { state: "saved", message: "Saved" });
  const base = useRef(initial.status === "new" ? 0 : initial.store.revision);
  const dirty = useRef(false);
  const latest = useRef(store);
  latest.current = store;
  const undoStack = useRef<DashboardStore[]>([]);
  const redoStack = useRef<DashboardStore[]>([]);
  const [, setHistoryTick] = useState(0);

  const flush = useCallback(() => {
    if (!dirty.current) return;
    const result = saveDashboardStore(latest.current, base.current);
    if (result.ok) { dirty.current = false; base.current = result.store.revision; setStatus({ state: "saved", message: "Saved" }); return; }
    if (result.reason === "newer-elsewhere") {
      dirty.current = false; base.current = result.newer.revision;
      setStore(result.newer);
      setNotices(current => [...current, "Your dashboard was changed in another tab; the latest version is shown. Your last change in this tab was not applied."]);
      setStatus({ state: "saved", message: "Updated from another tab" });
      return;
    }
    setStatus({ state: "failed", message: result.reason === "too-large" ? "Not saved: the dashboard is too large" : result.reason === "unavailable" ? "Not saved: browser storage is unavailable" : "Not saved: this device could not store the change" });
  }, []);

  useEffect(() => {
    if (!dirty.current) return;
    setStatus({ state: "saving", message: "Saving…" });
    const timer = window.setTimeout(flush, 350);
    return () => window.clearTimeout(timer);
  }, [store, flush]);

  // Save before the page goes away (interrupted changes), and follow other tabs' saves.
  useEffect(() => {
    const onHide = () => flush();
    const onStorage = (event: StorageEvent) => {
      if (event.key !== DASHBOARD_KEY || dirty.current) return;
      const next = loadDashboardStore();
      if (next.status === "loaded" && next.store.revision > base.current) { base.current = next.store.revision; setStore(next.store); }
    };
    window.addEventListener("pagehide", onHide);
    window.addEventListener("storage", onStorage);
    return () => { window.removeEventListener("pagehide", onHide); window.removeEventListener("storage", onStorage); };
  }, [flush]);

  /** Applies a change (pure function of the current store); unchanged results are ignored. */
  const change = useCallback((update: (current: DashboardStore) => DashboardStore, options: { undoable?: boolean } = {}) => {
    const current = latest.current;
    const next = update(current);
    if (next === current) return false;
    if (options.undoable !== false) {
      undoStack.current = [...undoStack.current, current].slice(-UNDO_LIMIT);
      redoStack.current = [];
      setHistoryTick(tick => tick + 1);
    }
    dirty.current = true;
    latest.current = next;
    setStore(next);
    return true;
  }, []);
  const undo = useCallback(() => {
    const previous = undoStack.current.at(-1);
    if (!previous) return;
    undoStack.current = undoStack.current.slice(0, -1);
    redoStack.current = [...redoStack.current, latest.current];
    dirty.current = true; latest.current = previous; setStore(previous); setHistoryTick(tick => tick + 1);
  }, []);
  const redo = useCallback(() => {
    const next = redoStack.current.at(-1);
    if (!next) return;
    redoStack.current = redoStack.current.slice(0, -1);
    undoStack.current = [...undoStack.current, latest.current];
    dirty.current = true; latest.current = next; setStore(next); setHistoryTick(tick => tick + 1);
  }, []);
  const retry = useCallback(() => { dirty.current = true; flush(); }, [flush]);
  const dismissNotice = useCallback((index: number) => setNotices(current => current.filter((_, position) => position !== index)), []);

  return { store, status, notices, dismissNotice, change, undo, redo, canUndo: undoStack.current.length > 0, canRedo: redoStack.current.length > 0, retry };
}
