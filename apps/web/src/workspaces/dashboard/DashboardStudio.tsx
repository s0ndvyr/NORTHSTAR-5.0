import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent as ReactKeyboardEvent, type PointerEvent as ReactPointerEvent } from "react";
import { NavLink } from "react-router-dom";
import { ChevronLeft, ChevronRight, Copy, GripVertical, Plus, Redo2, Settings2, SlidersHorizontal, Trash2, Undo2 } from "lucide-react";
import type { AcademicSnapshot } from "../../domain/academic";
import { useProjectionIndex } from "../../provider/useProviderStore";
import { localTimeZone } from "../../domain/timezone";
import { usePrefersReducedMotion } from "../shared";
import { canvasFreshness, type WidgetContext } from "../../domain/dashboard-data";
import { SIZE_LABELS, widgetDefinition, type WidgetSize } from "../../domain/dashboard-widgets";
import {
  DASHBOARD_MODES, activeLayoutOf, columnsFor, configureWidget, duplicateWidget, moveWidget, removeWidget, replaceLayout, resizeWidget, spanFor,
  switchLayout, switchMode, type DashboardLayout, type WidgetInstance,
} from "../../domain/dashboard-model";
import { useDashboardStudio } from "./useDashboardStudio";
import { WidgetBody, WidgetBoundary, hasRenderer } from "./widgets";
import { CustomizePanel, WidgetSettingsSheet } from "./CustomizePanel";

/**
 * Dashboard Studio (Phase 5.0.4). The dashboard is a set of saved layouts per mode; each layout is an ordered list of
 * configurable widget instances on a responsive grid. Widgets read the live projected workspace (never copies), say
 * where their data comes from, and fail on their own. Customizing is explicit (Customize / Done): while editing, widget
 * contents are inert so a tap cannot trigger them, and every drag or resize has a button or menu alternative.
 */
const nowIso = () => new Date().toISOString();

export function titleOf(instance: WidgetInstance): string {
  const definition = widgetDefinition(instance.type);
  const configured = typeof instance.config.title === "string" && instance.config.title.trim() ? instance.config.title.trim() : "";
  return instance.title || configured || definition?.name || "Unavailable widget";
}

function useNow(): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const timer = window.setInterval(() => setNow(Date.now()), 60_000); return () => window.clearInterval(timer); }, []);
  return now;
}
function useWidth<T extends HTMLElement>(): [React.RefObject<T | null>, number] {
  const ref = useRef<T>(null);
  const [width, setWidth] = useState(1000);
  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    setWidth(element.clientWidth || 1000);
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(entries => setWidth(Math.round(entries[0].contentRect.width)));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  return [ref, width];
}

function greetingFor(now: number, timeZone: string): string {
  const hour = Number(new Intl.DateTimeFormat("en-US", { timeZone, hour: "numeric", hourCycle: "h23" }).format(now));
  return hour < 5 ? "Good evening" : hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";
}
function ago(iso: string, now: number): string {
  const minutes = Math.max(0, Math.round((now - Date.parse(iso)) / 60_000));
  return minutes < 1 ? "just now" : minutes < 60 ? minutes + " min ago" : minutes < 1440 ? Math.round(minutes / 60) + " h ago" : Math.round(minutes / 1440) + " days ago";
}

export function DashboardStudio({ view, fullView }: { view: AcademicSnapshot; fullView: AcademicSnapshot }) {
  const index = useProjectionIndex();
  const now = useNow();
  const timeZone = useMemo(() => localTimeZone(), []);
  const studio = useDashboardStudio();
  const reduceMotion = usePrefersReducedMotion();
  const { store, change, status } = studio;
  const layout = activeLayoutOf(store);
  const [editing, setEditing] = useState(false);
  const [settingsFor, setSettingsFor] = useState<string | null>(null);
  const [announcement, setAnnouncement] = useState("");
  const ctx: WidgetContext = useMemo(() => ({ view, fullView, index, now, timeZone }), [view, fullView, index, now, timeZone]);
  const freshness = canvasFreshness(index, now);
  const prefs = store.preferences;
  const say = useCallback((message: string) => { setAnnouncement(""); window.setTimeout(() => setAnnouncement(message), 30); }, []);
  const editLayout = useCallback((update: (layout: DashboardLayout) => DashboardLayout, options?: { undoable?: boolean }) =>
    change(current => { const active = activeLayoutOf(current); const next = update(active); return next === active ? current : replaceLayout(current, next); }, options), [change]);

  // Undo / redo from the keyboard while customizing (not inside text fields, where the browser's own undo applies).
  useEffect(() => {
    if (!editing) return;
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (!(event.metaKey || event.ctrlKey) || event.key.toLowerCase() !== "z" || target?.closest("input,textarea,select,[role=dialog]")) return;
      event.preventDefault();
      if (event.shiftKey) studio.redo(); else studio.undo();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [editing, studio]);

  const modeLayouts = store.layouts.filter(item => item.mode === store.activeMode);
  const date = new Intl.DateTimeFormat("en-US", { timeZone, weekday: "long", month: "long", day: "numeric" }).format(now);
  const freshnessText = index.mode === "simulated" && index.lastSuccessfulSync ? "Simulated provider (not Canvas) · synced " + ago(index.lastSuccessfulSync, now)
    : freshness === "not-connected" ? "Canvas not connected" : freshness === "never-synced" ? "Canvas not synced yet"
    : (freshness === "current" ? "Canvas current" : freshness === "aging" ? "Canvas aging" : "Canvas stale") + " · synced " + ago(index.lastSuccessfulSync!, now);
  const settingsInstance = settingsFor ? layout.widgets.find(item => item.id === settingsFor) : undefined;

  return <div className={"content dash density-" + prefs.density + (editing ? " is-editing" : "")}>
    <header className="dash-head">
      <div className="dash-hello">
        <span className="eyebrow">{date.toUpperCase()}</span>
        <h1>{prefs.greeting ? greetingFor(now, timeZone) + "!" : "Dashboard"}</h1>
        <p><NavLink className={"dash-fresh fresh-" + freshness} to="/integrations/canvas"><i aria-hidden="true"/>{freshnessText}</NavLink></p>
      </div>
      <div className="dash-controls">
        <div className="dash-modes" role="group" aria-label="Dashboard mode">
          {DASHBOARD_MODES.map(mode => <button key={mode.id} type="button" aria-pressed={store.activeMode === mode.id} title={mode.description}
            onClick={() => { if (change(current => switchMode(current, mode.id), { undoable: false })) say(mode.label + " mode. Your layouts are unchanged."); }}>{mode.label}</button>)}
        </div>
        <span className="dash-layout-pick"><label htmlFor="dash-layout-select">Layout</label>
          <select id="dash-layout-select" value={layout.id} onChange={event => change(current => switchLayout(current, event.target.value), { undoable: false })}>
            {modeLayouts.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
          </select>
        </span>
        {editing
          ? <button type="button" className="primary-action" onClick={() => { setEditing(false); say("Finished customizing. Changes are saved automatically."); }}>Done</button>
          : <button type="button" className="quiet-action" onClick={() => setEditing(true)}><SlidersHorizontal size={14}/> Customize</button>}
      </div>
    </header>

    {editing && <div className="dash-editbar" role="toolbar" aria-label="Customizing">
      <b>Customizing “{layout.name}”</b>
      <button type="button" className="icon-action" aria-label="Undo" title="Undo (⌘Z)" disabled={!studio.canUndo} onClick={studio.undo}><Undo2 size={15}/></button>
      <button type="button" className="icon-action" aria-label="Redo" title="Redo (⇧⌘Z)" disabled={!studio.canRedo} onClick={studio.redo}><Redo2 size={15}/></button>
      <SaveIndicator status={status} onRetry={studio.retry}/>
      <button type="button" className="quiet-action" onClick={() => document.getElementById("dash-studio-title")?.closest("section")?.scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth", block: "start" })}><Plus size={14}/> Add widgets</button>
    </div>}
    {!editing && status.state === "failed" && <div className="storage-warning" role="alert"><span>Dashboard changes are not saved: {status.message.replace(/^Not saved: /, "")}. They stay on screen for this visit.</span><button type="button" className="quiet-action" onClick={studio.retry}>Try again</button></div>}
    {studio.notices.map((notice, position) => <div key={position} className="storage-warning" role="status"><span>{notice}</span><button type="button" className="quiet-action" onClick={() => studio.dismissNotice(position)}>Dismiss</button></div>)}
    <p className="visually-hidden" role="status" aria-live="polite">{announcement}</p>

    <DashboardGrid layout={layout} ctx={ctx} editing={editing} showSources={prefs.showSourceLabels} confirmRemove={prefs.confirmRemove}
      editLayout={editLayout} onSettings={setSettingsFor} say={say}/>

    <p className="footnote dash-footnote">{index.connected ? (index.mode === "simulated" ? "Simulated provider connected (not Canvas)" : "Canvas connected · read-only") + " · last sync " + (index.lastSuccessfulSync ? new Date(index.lastSuccessfulSync).toLocaleString() : "not yet") + (index.openConflicts.length ? " · " + index.openConflicts.length + " item(s) to review" : "") : "Local demo workspace · no Canvas connection"} · Widgets show live workspace data; layouts and personal changes save in this browser only.</p>

    {editing && <CustomizePanel store={store} layout={layout} change={change} editLayout={editLayout} say={say} onDone={() => setEditing(false)}/>}
    {settingsInstance && <WidgetSettingsSheet instance={settingsInstance} courses={fullView.courses} onClose={() => setSettingsFor(null)}
      onSave={(config, title, size) => { editLayout(current => { const configured = configureWidget(current, settingsInstance.id, { config, title }, nowIso()); return size ? resizeWidget(configured, settingsInstance.id, size, nowIso()) : configured; }); setSettingsFor(null); say("Widget settings saved."); }}/>}
  </div>;
}

function SaveIndicator({ status, onRetry }: { status: { state: string; message: string }; onRetry: () => void }) {
  return <span className={"dash-save is-" + status.state}><i aria-hidden="true"/>{status.message}{status.state === "failed" && <button type="button" className="quiet-action" onClick={onRetry}>Retry</button>}</span>;
}

// ---- Grid -------------------------------------------------------------------------------------------------------------
type DragState = { id: string; pointerId: number; startX: number; startY: number; active: boolean; target: number | null; kind: "move" | "resize"; rect: DOMRect; size: WidgetSize };
const GAP = 14;

function DashboardGrid({ layout, ctx, editing, showSources, confirmRemove, editLayout, onSettings, say }: {
  layout: DashboardLayout; ctx: WidgetContext; editing: boolean; showSources: boolean; confirmRemove: boolean;
  editLayout: (update: (layout: DashboardLayout) => DashboardLayout, options?: { undoable?: boolean }) => boolean; onSettings: (id: string) => void; say: (message: string) => void;
}) {
  const [gridRef, width] = useWidth<HTMLDivElement>();
  const columns = columnsFor(width, layout.columns);
  const drag = useRef<DragState | null>(null);
  const [preview, setPreview] = useState<{ id: string; dx: number; dy: number; target: number | null; size: WidgetSize | null; kind: "move" | "resize" } | null>(null);
  const [confirming, setConfirming] = useState<string | null>(null);
  useEffect(() => { if (!editing) { setConfirming(null); setPreview(null); drag.current = null; } }, [editing]);

  const move = (instance: WidgetInstance, to: number) => {
    if (editLayout(current => moveWidget(current, instance.id, to, nowIso()))) {
      say(titleOf(instance) + " moved to position " + (to + 1) + " of " + layout.widgets.length + ".");
      // Keep keyboard focus on the moved widget's handle.
      window.setTimeout(() => document.querySelector<HTMLElement>('[data-widget-id="' + instance.id + '"] .dash-grip')?.focus(), 0);
    }
  };
  const remove = (instance: WidgetInstance) => {
    if (editLayout(current => removeWidget(current, instance.id, nowIso()))) say(titleOf(instance) + " removed. Use Undo to bring it back.");
    setConfirming(null);
  };

  const begin = (event: ReactPointerEvent, instance: WidgetInstance, kind: "move" | "resize") => {
    if (!editing || (event.pointerType === "mouse" && event.button !== 0)) return;
    const card = (event.currentTarget as HTMLElement).closest<HTMLElement>("[data-widget-id]");
    if (!card) return;
    event.preventDefault();
    drag.current = { id: instance.id, pointerId: event.pointerId, startX: event.clientX, startY: event.clientY, active: false, target: null, kind, rect: card.getBoundingClientRect(), size: instance.size };
  };
  const track = (event: PointerEvent) => {
    const state = drag.current;
    if (!state || state.pointerId !== event.pointerId) return;
    const dx = event.clientX - state.startX, dy = event.clientY - state.startY;
    // A small threshold keeps an ordinary tap (finger or Pencil) from starting a drag by accident.
    if (!state.active && Math.hypot(dx, dy) < 8) return;
    state.active = true;
    event.preventDefault();
    if (state.kind === "move") {
      // Hit-test the other cards' boxes (the dragged card follows the pointer, so it is skipped).
      const under = Array.from(gridRef.current?.querySelectorAll<HTMLElement>("[data-widget-index]") ?? []).find(element => {
        if (element.dataset.widgetId === state.id) return false;
        const box = element.getBoundingClientRect();
        return event.clientX >= box.left && event.clientX <= box.right && event.clientY >= box.top && event.clientY <= box.bottom;
      });
      if (under) state.target = Number(under.dataset.widgetIndex);
      setPreview({ id: state.id, dx, dy, target: state.target, size: null, kind: "move" });
    } else {
      const definition = widgetDefinition(layout.widgets.find(item => item.id === state.id)?.type ?? "");
      if (!definition) return;
      const cell = (width - GAP * (columns - 1)) / columns;
      const rowHeight = (gridRef.current && parseFloat(getComputedStyle(gridRef.current).gridAutoRows)) || 150;
      const wantColumns = Math.max(1, Math.round((state.rect.width + dx + GAP) / (cell + GAP)));
      const wantRows = Math.max(1, Math.round((state.rect.height + dy + GAP) / (rowHeight + GAP)));
      const best = [...definition.sizes].sort((a, b) => {
        const score = (size: WidgetSize) => { const span = spanFor(size, columns); return Math.abs(span.columns - wantColumns) * 2 + Math.abs(span.rows - wantRows); };
        return score(a) - score(b);
      })[0];
      state.size = best;
      setPreview({ id: state.id, dx: 0, dy: 0, target: null, size: best, kind: "resize" });
    }
  };
  const end = (event: PointerEvent, cancelled = false) => {
    const state = drag.current;
    if (!state || state.pointerId !== event.pointerId) return;
    drag.current = null;
    setPreview(null);
    if (cancelled || !state.active) return;
    const instance = layout.widgets.find(item => item.id === state.id);
    if (!instance) return;
    if (state.kind === "move" && state.target !== null) move(instance, state.target);
    if (state.kind === "resize" && state.size !== instance.size && editLayout(current => resizeWidget(current, instance.id, state.size, nowIso()))) say(titleOf(instance) + " is now " + SIZE_LABELS[state.size].toLowerCase() + ".");
  };
  // Pointer tracking on the window (mouse, finger or Pencil), so a drag keeps working wherever the pointer goes.
  const handlers = useRef({ track, end });
  handlers.current = { track, end };
  useEffect(() => {
    const onMove = (event: PointerEvent) => handlers.current.track(event);
    const onUp = (event: PointerEvent) => handlers.current.end(event);
    const onCancel = (event: PointerEvent) => handlers.current.end(event, true);
    window.addEventListener("pointermove", onMove, { passive: false });
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onCancel);
    return () => { window.removeEventListener("pointermove", onMove); window.removeEventListener("pointerup", onUp); window.removeEventListener("pointercancel", onCancel); };
  }, []);
  const onGripKey = (event: ReactKeyboardEvent, instance: WidgetInstance, position: number) => {
    const delta = event.key === "ArrowLeft" || event.key === "ArrowUp" ? -1 : event.key === "ArrowRight" || event.key === "ArrowDown" ? 1 : 0;
    if (!delta) return;
    event.preventDefault();
    const to = position + delta;
    if (to >= 0 && to < layout.widgets.length) move(instance, to);
  };

  if (!layout.widgets.length) return <div ref={gridRef} className="dash-grid dash-blank"><p>This layout has no widgets yet.</p><p>{editing ? "Add widgets from the library below." : "Choose Customize to add widgets."}</p></div>;

  return <div ref={gridRef} className="dash-grid" style={{ "--dash-cols": columns } as CSSProperties} >
    {layout.widgets.map((instance, position) => {
      const definition = widgetDefinition(instance.type);
      const available = Boolean(definition && hasRenderer(instance.type));
      const size = preview?.kind === "resize" && preview.id === instance.id && preview.size ? preview.size : instance.size;
      const span = spanFor(size, columns);
      const title = titleOf(instance);
      const dragging = preview?.kind === "move" && preview.id === instance.id;
      const style: CSSProperties = { gridColumn: "span " + span.columns, gridRow: "span " + span.rows, ...(dragging ? { transform: "translate(" + preview.dx + "px," + preview.dy + "px)" } : {}) };
      const headingId = "dash-w-" + instance.id;
      return <section key={instance.id} data-widget-id={instance.id} data-widget-index={position} aria-labelledby={headingId} style={style}
        className={"dash-card size-" + size + " cat-" + (definition?.category ?? "none") + (dragging ? " is-dragging" : "") + (preview?.kind === "move" && preview.target === position && !dragging ? " is-drop" : "") + (preview?.kind === "resize" && preview.id === instance.id ? " is-resizing" : "")}>
        <div className="dash-card-head">
          {editing && <button type="button" className="dash-grip" aria-label={"Move " + title + ", position " + (position + 1) + " of " + layout.widgets.length + ". Arrow keys move it."}
            onPointerDown={event => begin(event, instance, "move")} onKeyDown={event => onGripKey(event, instance, position)}><GripVertical size={15}/></button>}
          <h2 id={headingId}>{title}</h2>
          {editing && <>
            {definition && <button type="button" className="icon-action" aria-label={"Settings for " + title} onClick={() => onSettings(instance.id)}><Settings2 size={14}/></button>}
            <button type="button" className="icon-action dash-remove" aria-label={"Remove " + title} onClick={() => confirmRemove ? setConfirming(instance.id) : remove(instance)}><Trash2 size={14}/></button>
          </>}
          {editing && <div className="dash-tools">
            <button type="button" className="icon-action" aria-label={"Move " + title + " earlier"} disabled={position === 0} onClick={() => move(instance, position - 1)}><ChevronLeft size={14}/></button>
            <button type="button" className="icon-action" aria-label={"Move " + title + " later"} disabled={position === layout.widgets.length - 1} onClick={() => move(instance, position + 1)}><ChevronRight size={14}/></button>
            {definition && <select aria-label={"Size of " + title} value={instance.size} onChange={event => { const next = event.target.value as WidgetSize; if (editLayout(current => resizeWidget(current, instance.id, next, nowIso()))) say(title + " is now " + SIZE_LABELS[next].toLowerCase() + "."); }}>
              {definition.sizes.map(option => <option key={option} value={option}>{SIZE_LABELS[option]}</option>)}</select>}
            {definition?.multiple && <button type="button" className="icon-action" aria-label={"Duplicate " + title} onClick={() => { if (editLayout(current => duplicateWidget(current, instance.id, nowIso()))) say(title + " duplicated; the copy has its own settings."); }}><Copy size={14}/></button>}
          </div>}
        </div>
        {confirming === instance.id && <div className="dash-confirm" role="alertdialog" aria-label={"Remove " + title + "?"}><span>Remove {title}? Its settings go with it (Undo can bring it back).</span>
          <button type="button" className="primary-action" onClick={() => remove(instance)}>Remove</button><button type="button" className="quiet-action" autoFocus onClick={() => setConfirming(null)}>Keep</button></div>}
        <div className="dash-body" inert={editing}>
          {available
            ? <WidgetBoundary name={title} resetKey={instance.type + JSON.stringify(instance.config)}><WidgetBody type={instance.type} ctx={ctx} config={instance.config} showSources={showSources}
                update={config => { editLayout(current => configureWidget(current, instance.id, { config }, nowIso())); }}/></WidgetBoundary>
            : <div className="dash-error" role="status"><b>This widget is not available in this version.</b><small>Its settings are kept with your layout{editing ? "; you can remove it" : ""}. Nothing else is affected.</small></div>}
        </div>
        {editing && definition && definition.sizes.length > 1 && <span className="dash-resize" aria-hidden="true" onPointerDown={event => begin(event, instance, "resize")}/>}
      </section>;
    })}
  </div>;
}
