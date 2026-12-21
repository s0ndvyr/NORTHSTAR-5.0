import { Count } from "../../motion/Count";
import { summarizeCoursework } from "../../domain/coursework";
import { memo, useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type FormEvent, type KeyboardEvent as ReactKeyboardEvent, type PointerEvent as ReactPointerEvent, type RefObject } from "react";
import { NavLink } from "react-router-dom";
import { GripVertical, LayoutGrid, Library, MoreHorizontal, Plus, Redo2, Repeat2, Save, Settings2, SlidersHorizontal, Undo2 } from "lucide-react";
import type { AcademicSnapshot } from "../../domain/academic";
import { useDataSource, useProjectionIndex } from "../../provider/useProviderStore";
import { localTimeZone } from "../../domain/timezone";
import { usePrefersReducedMotion, Sheet } from "../shared";
import { glideBack, useFlip } from "../../motion/motion-hooks";
import { canvasFreshness, type WidgetContext } from "../../domain/dashboard-data";
import { useAcademicPeriod } from "../../features/academic-period";
import { SIZE_LABELS, widgetDefinition, type WidgetSize } from "../../domain/dashboard-widgets";
import {
  DASHBOARD_MODES, LIMITS, activeLayoutOf, addWidget, columnsFor, configureWidget, discardLayoutChanges, duplicateWidget, editDraft, hasUnsavedChanges, moveWidget, newId,
  removeWidget, replaceLayout, replaceWidget, resizeWidget, saveLayoutAs, saveLayoutChanges, spanFor, switchLayout, switchMode, updateCardContent, workingLayout,
  type DashboardLayout, type DashboardMode, type WidgetInstance,
} from "../../domain/dashboard-model";
import { useDashboardStudio, type SaveStatus } from "./useDashboardStudio";
import { WidgetBody, WidgetBoundary, hasRenderer } from "./widgets";
import { DisplaySheet, WidgetSettingsSheet } from "./CustomizePanel";
import { CardPicker, cardName } from "./CardPicker";
import { LayoutLibrary } from "./LayoutLibrary";
import { MenuButton, type MenuEntry } from "./MenuButton";
import { DiagnosticsShortcut } from "../../diagnostics/DiagnosticsShortcut";

/**
 * Dashboard Studio (Phase 5.0.4; layout management 5.0.4.2). The dashboard is a library of saved layouts (three modes,
 * each remembering its own layout); a layout is an ordered list of configurable cards on a responsive grid. Cards read
 * the live projected workspace (never copies), say where their data comes from, and fail on their own.
 *
 * Customizing is explicit (Customize / Done). Changes are the layout's UNSAVED CHANGES until Save (or Save as new, or
 * Discard); they are kept on the device in the meantime, so nothing is lost on reload. While customizing, card
 * contents are inert so a tap cannot trigger them, and every drag or resize has a button or menu alternative.
 */
const nowIso = () => new Date().toISOString();

export function titleOf(instance: WidgetInstance): string {
  const definition = widgetDefinition(instance.type);
  const configured = typeof instance.config.title === "string" && instance.config.title.trim() ? instance.config.title.trim() : "";
  return instance.title || configured || definition?.name || "Unavailable card";
}

function useNow(): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const timer = window.setInterval(() => setNow(Date.now()), 60_000); return () => window.clearInterval(timer); }, []);
  return now;
}
function useWidth<T extends HTMLElement>(): [RefObject<T | null>, number] {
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

type SheetState = { kind: "add" } | { kind: "replace"; id: string } | { kind: "layouts" } | { kind: "display" } | { kind: "save-as" } | { kind: "settings"; id: string };

export function DashboardStudio({ view, fullView }: { view: AcademicSnapshot; fullView: AcademicSnapshot }) {
  const index = useProjectionIndex();
  const source = useDataSource();
  const now = useNow();
  const timeZone = useMemo(() => localTimeZone(), []);
  const studio = useDashboardStudio();
  const reduceMotion = usePrefersReducedMotion();
  const { store, change, status } = studio;
  const active = activeLayoutOf(store);
  const layout = useMemo(() => workingLayout(active), [active]);
  const unsaved = hasUnsavedChanges(active);
  const [editing, setEditing] = useState(false);
  const [sheet, setSheet] = useState<SheetState | null>(null);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const [announcement, setAnnouncement] = useState("");
  const [gridBox, width] = useWidth<HTMLDivElement>();
  const columns = columnsFor(width, layout.columns);
  const recentlyAdded = useRef<string | null>(null);
  const academicPeriod = useAcademicPeriod();
  const ctx: WidgetContext = useMemo(() => ({ view, fullView, index, now, timeZone, coursework: academicPeriod.coursework, period: academicPeriod.resolved }), [view, fullView, index, now, timeZone, academicPeriod.coursework, academicPeriod.resolved]);
  const freshness = canvasFreshness(index, now);
  const prefs = store.preferences;
  const say = useCallback((message: string) => { setAnnouncement(""); window.setTimeout(() => setAnnouncement(message), 30); }, []);
  /** An arrangement edit: recorded as the active layout's unsaved changes. */
  const editLayout = useCallback((update: (layout: DashboardLayout) => DashboardLayout, options?: { undoable?: boolean }) =>
    change(current => { const target = activeLayoutOf(current); const next = editDraft(target, update, nowIso()); return next === target ? current : replaceLayout(current, next); }, options), [change]);
  /** Personal content changed inside a card (a checklist tick): applied to the card, never an unsaved layout change. */
  const updateContent = useCallback((id: string, config: Record<string, unknown>) =>
    change(current => { const target = activeLayoutOf(current); return replaceLayout(current, updateCardContent(target, id, config, nowIso())); }), [change]);
  const save = useCallback(() => { const name = activeLayoutOf(studio.store).name; if (change(current => saveLayoutChanges(current, activeLayoutOf(current).id, nowIso()))) say("“" + name + "” saved. The previous version is kept under Layouts › versions."); }, [change, say, studio.store]);
  const discard = () => { if (change(current => discardLayoutChanges(current, activeLayoutOf(current).id, nowIso()))) say("Unsaved changes discarded. The saved layout is shown; the discarded changes are kept under Layouts › versions."); setConfirmDiscard(false); };
  const closeSheet = useCallback(() => setSheet(null), []);
  useEffect(() => { if (!unsaved) setConfirmDiscard(false); }, [unsaved]);

  // Keyboard while customizing (not inside text fields or dialogs): ⌘Z / ⇧⌘Z undo and redo, ⌘S saves the layout.
  useEffect(() => {
    if (!editing) return;
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (!(event.metaKey || event.ctrlKey) || target?.closest("input,textarea,select,[role=dialog]")) return;
      const key = event.key.toLowerCase();
      if (key === "s") { event.preventDefault(); save(); return; }
      if (key !== "z") return;
      event.preventDefault();
      if (event.shiftKey) studio.redo(); else studio.undo();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [editing, studio, save]);

  const finishPicker = () => {
    setSheet(null);
    const id = recentlyAdded.current;
    recentlyAdded.current = null;
    if (id) window.setTimeout(() => {
      const element = document.querySelector<HTMLElement>('[data-widget-id="' + id + '"]');
      element?.scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth", block: "nearest" });
      element?.querySelector<HTMLElement>(".dash-grip")?.focus({ preventScroll: true });
    }, 60);
  };

  const modeLayouts = store.layouts.filter(item => item.mode === store.activeMode);
  const date = new Intl.DateTimeFormat("en-US", { timeZone, weekday: "long", month: "long", day: "numeric" }).format(now);
  const freshnessText = index.mode === "simulated" && index.lastSuccessfulSync ? "Simulated provider (not Canvas) · synced " + ago(index.lastSuccessfulSync, now)
    : freshness === "not-connected" ? "Canvas not connected" : freshness === "never-synced" ? "Canvas not synced yet"
    : (freshness === "current" ? "Canvas current" : freshness === "aging" ? "Canvas aging" : "Canvas stale") + " · synced " + ago(index.lastSuccessfulSync!, now);
  const shownStatus: SaveStatus = status.state === "saved" && unsaved ? { state: "saved", message: "Unsaved changes · kept on this device" } : status;
  const sheetInstance = sheet && (sheet.kind === "settings" || sheet.kind === "replace") ? layout.widgets.find(item => item.id === sheet.id) : undefined;

  const discardConfirm = confirmDiscard && <div className="dash-confirm dash-confirm-block" role="alertdialog" aria-label="Discard unsaved changes?">
    <span>Discard the unsaved changes to “{active.name}”? The saved layout comes back; the discarded changes are kept under Layouts › versions.</span>
    <span className="dash-row-actions"><button type="button" className="primary-action" onClick={discard}>Discard changes</button><button type="button" className="quiet-action" autoFocus onClick={() => setConfirmDiscard(false)}>Keep them</button></span>
  </div>;

  return <div className={"content dash density-" + prefs.density + (editing ? " is-editing" : "")}>
    <header className="dash-head">
      <div className="dash-hello">
        <span className="eyebrow">{date.toUpperCase()}</span>
        <h1>{prefs.greeting ? greetingFor(now, timeZone) + "!" : "Dashboard"}</h1>
        <p className="dash-status-row"><NavLink className={"dash-fresh fresh-" + freshness} to="/integrations/canvas"><i aria-hidden="true"/>{freshnessText}</NavLink><DiagnosticsShortcut/></p>
        <GlanceRow/>
      </div>
      <div className="dash-controls">
        <div className="dash-modes" role="group" aria-label="Dashboard mode">
          {DASHBOARD_MODES.map(mode => <button key={mode.id} type="button" aria-pressed={store.activeMode === mode.id} title={mode.description}
            onClick={() => { if (change(current => switchMode(current, mode.id), { undoable: false })) say(mode.label + " mode. Your layouts are unchanged."); }}>{mode.label}</button>)}
        </div>
        <span className="dash-layout-pick"><label htmlFor="dash-layout-select">Layout</label>
          <select id="dash-layout-select" value={active.id} onChange={event => change(current => switchLayout(current, event.target.value), { undoable: false })}>
            {modeLayouts.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
          </select>
          {unsaved && <em className="badge-unsaved" title="This layout has unsaved changes">Unsaved</em>}
        </span>
        <button type="button" className="quiet-action" onClick={() => setSheet({ kind: "layouts" })}><Library size={14}/> Layouts</button>
        {editing
          ? <button type="button" className="quiet-action" onClick={() => { setEditing(false); say(unsaved ? "Finished customizing. Your changes are not saved to the layout yet." : "Finished customizing."); }}>Done</button>
          : <button type="button" className="quiet-action" onClick={() => setEditing(true)}><SlidersHorizontal size={14}/> Customize</button>}
      </div>
    </header>

    {editing && <div className="dash-editbar" role="toolbar" aria-label="Customizing">
      <span className="dash-editbar-title"><b>Editing “{active.name}”</b><SaveIndicator status={shownStatus} onRetry={studio.retry}/></span>
      <span className="dash-editbar-group">
        <button type="button" className="icon-action" aria-label="Undo" title="Undo (⌘Z)" disabled={!studio.canUndo} onClick={studio.undo}><Undo2 size={15}/></button>
        <button type="button" className="icon-action" aria-label="Redo" title="Redo (⇧⌘Z)" disabled={!studio.canRedo} onClick={studio.redo}><Redo2 size={15}/></button>
      </span>
      <span className="dash-editbar-group">
        <button type="button" className="quiet-action" disabled={layout.widgets.length >= LIMITS.widgetsPerLayout} onClick={() => setSheet({ kind: "add" })}><Plus size={14}/> Add card</button>
        <button type="button" className="quiet-action" onClick={() => setSheet({ kind: "display" })}><Settings2 size={14}/> Display</button>
      </span>
      <span className="dash-editbar-group dash-editbar-save">
        <button type="button" className="primary-action" disabled={!unsaved} title="Save (⌘S)" onClick={save}><Save size={14}/> Save</button>
        <button type="button" className="quiet-action" disabled={store.layouts.length >= LIMITS.layouts} onClick={() => setSheet({ kind: "save-as" })}>Save as new…</button>
        {unsaved && <button type="button" className="quiet-action" onClick={() => setConfirmDiscard(true)}>Discard…</button>}
      </span>
    </div>}
    {editing && discardConfirm}
    {!editing && unsaved && <div className="dash-unsaved" role="region" aria-label="Unsaved layout changes">
      <span><b>Unsaved changes to “{active.name}”.</b> They are kept on this device until you save or discard them.</span>
      <span className="dash-row-actions">
        <button type="button" className="primary-action" onClick={save}><Save size={13}/> Save</button>
        <button type="button" className="quiet-action" disabled={store.layouts.length >= LIMITS.layouts} onClick={() => setSheet({ kind: "save-as" })}>Save as new…</button>
        <button type="button" className="quiet-action" onClick={() => setConfirmDiscard(true)}>Discard…</button>
      </span>
      {discardConfirm}
    </div>}
    {!editing && status.state === "failed" && <div className="storage-warning" role="alert"><span>Dashboard changes are not kept: {status.message.replace(/^Not saved: /, "")}. They stay on screen for this visit.</span><button type="button" className="quiet-action" onClick={studio.retry}>Try again</button></div>}
    {studio.notices.map((notice, position) => <div key={position} className="storage-warning" role="status"><span>{notice}</span><button type="button" className="quiet-action" onClick={() => studio.dismissNotice(position)}>Dismiss</button></div>)}
    <p className="visually-hidden" role="status" aria-live="polite">{announcement}</p>

    <div ref={gridBox} className="dash-grid-box">
      {layout.widgets.length
        ? <DashboardGrid layout={layout} columns={columns} width={width} ctx={ctx} editing={editing} showSources={prefs.showSourceLabels} confirmRemove={prefs.confirmRemove}
            editLayout={editLayout} updateContent={updateContent} onSettings={id => setSheet({ kind: "settings", id })} onReplace={id => setSheet({ kind: "replace", id })} say={say}/>
        : <EmptyLayout editing={editing} name={active.name} onAdd={() => { setEditing(true); setSheet({ kind: "add" }); }} onLayouts={() => setSheet({ kind: "layouts" })}/>}
    </div>

    <p className="footnote dash-footnote">{index.connected ? (index.mode === "simulated" ? "Simulated provider connected (not Canvas)" : "Canvas connected · read-only") + " · last sync " + (index.lastSuccessfulSync ? new Date(index.lastSuccessfulSync).toLocaleString() : "not yet") + (index.openConflicts.length ? " · " + index.openConflicts.length + " item(s) to review" : "") : source ? source.label.charAt(0) + source.label.slice(1).toLowerCase() + (source.hidesLocalDemo ? "" : " · no Canvas connection") : "No Canvas connection"} · Cards show live workspace data; layouts and personal changes save in this browser only.</p>

    {sheet?.kind === "add" && <CardPicker target={{ kind: "add" }} layout={layout} columns={columns} ctx={ctx} onClose={finishPicker}
      onAdd={(type, size) => {
        let added: string | null = null;
        if (editLayout(current => { const next = addWidget(current, type, nowIso(), newId, size); added = next === current ? null : next.widgets.at(-1)!.id; return next; })) { recentlyAdded.current = added; say(cardName(type) + " added at the end of your dashboard."); }
      }} onReplace={() => undefined}/>}
    {sheet?.kind === "replace" && sheetInstance && <CardPicker target={{ kind: "replace", instance: sheetInstance, title: titleOf(sheetInstance) }} layout={layout} columns={columns} ctx={ctx} onClose={closeSheet}
      onAdd={() => undefined} onReplace={type => {
        const position = layout.widgets.findIndex(item => item.id === sheetInstance.id);
        if (editLayout(current => replaceWidget(current, sheetInstance.id, type, nowIso(), newId, columns))) {
          say(titleOf(sheetInstance) + " replaced by " + cardName(type) + ". Other cards are unchanged.");
          window.setTimeout(() => document.querySelector<HTMLElement>('[data-widget-index="' + position + '"] .dash-replace')?.focus(), 60);
        }
        setSheet(null);
      }}/>}
    {sheet?.kind === "settings" && sheetInstance && <WidgetSettingsSheet instance={sheetInstance} courses={fullView.courses} onClose={closeSheet}
      onSave={(config, title, size) => { editLayout(current => { const configured = configureWidget(current, sheetInstance.id, { config, title }, nowIso()); return size ? resizeWidget(configured, sheetInstance.id, size, nowIso()) : configured; }); setSheet(null); say("Card settings changed."); }}/>}
    {sheet?.kind === "layouts" && <LayoutLibrary store={store} change={change} say={say} onClose={closeSheet} onOpenedEmpty={() => { setSheet(null); setEditing(true); }}/>}
    {sheet?.kind === "display" && <DisplaySheet store={store} layout={layout} change={change} editLayout={editLayout} onClose={closeSheet}/>}
    {sheet?.kind === "save-as" && <SaveAsSheet layout={active} mode={store.activeMode} onClose={closeSheet} onSave={(name, mode) => {
      if (change(current => saveLayoutAs(current, activeLayoutOf(current).id, name, nowIso(), newId, mode))) say("Saved as a new layout. “" + active.name + "” keeps its saved version.");
      setSheet(null);
    }}/>}
  </div>;
}

function SaveIndicator({ status, onRetry }: { status: SaveStatus; onRetry: () => void }) {
  return <span className={"dash-save is-" + status.state} data-state={status.state}><i aria-hidden="true"/>{status.message}{status.state === "failed" && <button type="button" className="quiet-action" onClick={onRetry}>Retry</button>}</span>;
}

function SaveAsSheet({ layout, mode, onClose, onSave }: { layout: DashboardLayout; mode: DashboardMode; onClose: () => void; onSave: (name: string, mode: DashboardMode) => void }) {
  const [name, setName] = useState(layout.name + " copy");
  const [target, setTarget] = useState<DashboardMode>(mode);
  const submit = (event: FormEvent) => { event.preventDefault(); if (name.trim()) onSave(name, target); };
  return <Sheet title="Save as a new layout" eyebrow="LAYOUT" onClose={onClose}>
    <form className="dash-settings" onSubmit={submit}>
      <p className="dash-fine">Saves what your dashboard shows now as a new layout and switches to it. “{layout.name}” keeps its saved version{layout.draft ? " (its unsaved changes move to the new layout)" : ""}.</p>
      <label htmlFor="dash-save-as-name">Name<input id="dash-save-as-name" value={name} maxLength={LIMITS.nameLength} onChange={event => setName(event.target.value)} onFocus={event => event.target.select()}/></label>
      <label htmlFor="dash-save-as-mode">Show in<select id="dash-save-as-mode" value={target} onChange={event => setTarget(event.target.value as DashboardMode)}>{DASHBOARD_MODES.map(item => <option key={item.id} value={item.id}>{item.label} mode</option>)}</select></label>
      <div className="dash-row-actions"><button type="submit" className="primary-action" disabled={!name.trim()}>Save new layout</button><button type="button" className="quiet-action" onClick={onClose}>Cancel</button></div>
    </form>
  </Sheet>;
}

function EmptyLayout({ editing, name, onAdd, onLayouts }: { editing: boolean; name: string; onAdd: () => void; onLayouts: () => void }) {
  return <section className="dash-blank" aria-labelledby="dash-empty-title">
    <span className="dash-blank-icon" aria-hidden="true"><LayoutGrid size={26}/></span>
    <h2 id="dash-empty-title">“{name}” is empty</h2>
    <p>Build your own dashboard: add cards from the library, then move, resize or replace them. {editing ? "Save when you are happy with it." : "Adding a card starts customizing."}</p>
    <div className="dash-row-actions">
      <button type="button" className="primary-action" onClick={onAdd}><Plus size={14}/> Add your first card</button>
      <button type="button" className="quiet-action" onClick={onLayouts}><Library size={14}/> Choose another layout</button>
    </div>
  </section>;
}

// ---- Grid -------------------------------------------------------------------------------------------------------------
type DragState = { id: string; pointerId: number; startX: number; startY: number; active: boolean; target: number | null; kind: "move" | "resize"; rect: DOMRect; size: WidgetSize; element: HTMLElement };
type DragView = { id: string; kind: "move" | "resize"; target: number | null; size: WidgetSize | null };
interface CardActions {
  begin: (event: ReactPointerEvent, instance: WidgetInstance, kind: "move" | "resize") => void;
  move: (instance: WidgetInstance, to: number, focus?: "grip" | "menu") => void;
  gripKey: (event: ReactKeyboardEvent, instance: WidgetInstance, position: number) => void;
  resize: (instance: WidgetInstance, size: WidgetSize) => void;
  duplicate: (instance: WidgetInstance) => void;
  askRemove: (instance: WidgetInstance) => void;
  remove: (instance: WidgetInstance) => void;
  keep: () => void;
  settings: (id: string) => void;
  replace: (id: string) => void;
  content: (id: string, config: Record<string, unknown>) => void;
}

function DashboardGrid({ layout, columns, width, ctx, editing, showSources, confirmRemove, editLayout, updateContent, onSettings, onReplace, say }: {
  layout: DashboardLayout; columns: number; width: number; ctx: WidgetContext; editing: boolean; showSources: boolean; confirmRemove: boolean;
  editLayout: (update: (layout: DashboardLayout) => DashboardLayout, options?: { undoable?: boolean }) => boolean;
  updateContent: (id: string, config: Record<string, unknown>) => boolean;
  onSettings: (id: string) => void; onReplace: (id: string) => void; say: (message: string) => void;
}) {
  const gridRef = useRef<HTMLDivElement>(null);
  const drag = useRef<DragState | null>(null);
  const frame = useRef<number | null>(null);
  const pending = useRef<PointerEvent | null>(null);
  const [dragView, setDragView] = useState<DragView | null>(null);
  const [confirming, setConfirming] = useState<string | null>(null);
  useEffect(() => { if (!editing) { setConfirming(null); setDragView(null); drag.current = null; } }, [editing]);
  // 5.0.6.2 motion: cards glide to their new places after any layout change (drop, menu move, undo/redo, add, remove,
  // resize, column change); the card under the finger is never animated. Reduced motion: a short fade, no movement.
  const flipSignal = layout.widgets.map(item => item.id + ":" + (dragView?.kind === "resize" && dragView.id === item.id && dragView.size ? dragView.size : item.size)).join("|") + "#" + columns;
  const flip = useFlip(gridRef, "[data-widget-id]", "data-widget-id", flipSignal, dragView?.id ?? null);

  const move = (instance: WidgetInstance, to: number, focus: "grip" | "menu" = "grip") => {
    if (editLayout(current => moveWidget(current, instance.id, to, nowIso()))) {
      say(titleOf(instance) + " moved to position " + (to + 1) + " of " + layout.widgets.length + ".");
      // Keep keyboard focus with the moved card: on its handle (arrow keys, drag) or on its menu button (menu choice).
      window.setTimeout(() => document.querySelector<HTMLElement>('[data-widget-id="' + instance.id + '"] ' + (focus === "menu" ? '[aria-haspopup="menu"]' : ".dash-grip"))?.focus(), 0);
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
    flip.settle();
    drag.current = { id: instance.id, pointerId: event.pointerId, startX: event.clientX, startY: event.clientY, active: false, target: null, kind, rect: card.getBoundingClientRect(), size: instance.size, element: card };
  };
  /** One pointer position per animation frame: the dragged card follows the pointer through its style (no re-render);
   *  React state changes only when the drop target or the resize size changes. */
  const process = (event: PointerEvent) => {
    const state = drag.current;
    if (!state || state.pointerId !== event.pointerId) return;
    const dx = event.clientX - state.startX, dy = event.clientY - state.startY;
    // A small threshold keeps an ordinary tap (finger or Pencil) from starting a drag by accident.
    if (!state.active && Math.hypot(dx, dy) < 8) return;
    const starting = !state.active;
    state.active = true;
    if (state.kind === "move") {
      state.element.style.transform = "translate(" + dx + "px," + dy + "px)";
      const under = Array.from(gridRef.current?.querySelectorAll<HTMLElement>("[data-widget-index]") ?? []).find(element => {
        if (element.dataset.widgetId === state.id) return false;
        const box = element.getBoundingClientRect();
        return event.clientX >= box.left && event.clientX <= box.right && event.clientY >= box.top && event.clientY <= box.bottom;
      });
      const target = under ? Number(under.dataset.widgetIndex) : state.target;
      if (starting || target !== state.target) { state.target = target; setDragView({ id: state.id, kind: "move", target, size: null }); }
    } else {
      const definition = widgetDefinition(layout.widgets.find(item => item.id === state.id)?.type ?? "");
      if (!definition) return;
      const gap = (gridRef.current && parseFloat(getComputedStyle(gridRef.current).columnGap)) || 16;
      const cell = (width - gap * (columns - 1)) / columns;
      const rowHeight = (gridRef.current && parseFloat(getComputedStyle(gridRef.current).gridAutoRows)) || 160;
      const wantColumns = Math.max(1, Math.round((state.rect.width + dx + gap) / (cell + gap)));
      const wantRows = Math.max(1, Math.round((state.rect.height + dy + gap) / (rowHeight + gap)));
      const best = [...definition.sizes].sort((a, b) => {
        const score = (size: WidgetSize) => { const span = spanFor(size, columns); return Math.abs(span.columns - wantColumns) * 2 + Math.abs(span.rows - wantRows); };
        return score(a) - score(b);
      })[0];
      if (starting || best !== state.size) { state.size = best; setDragView({ id: state.id, kind: "resize", target: null, size: best }); }
    }
  };
  const track = (event: PointerEvent) => {
    const state = drag.current;
    if (!state || state.pointerId !== event.pointerId) return;
    if (state.active) event.preventDefault();
    pending.current = event;
    if (frame.current === null) frame.current = window.requestAnimationFrame(() => { frame.current = null; const next = pending.current; pending.current = null; if (next) process(next); });
  };
  const end = (event: PointerEvent, cancelled = false) => {
    const state = drag.current;
    if (!state || state.pointerId !== event.pointerId) return;
    if (pending.current) { process(pending.current); pending.current = null; }
    if (frame.current !== null) { window.cancelAnimationFrame(frame.current); frame.current = null; }
    drag.current = null;
    const instance = layout.widgets.find(item => item.id === state.id);
    const moves = !cancelled && state.active && state.kind === "move" && state.target !== null && instance !== undefined && layout.widgets.indexOf(instance) !== state.target;
    const drawn = state.element.getBoundingClientRect();
    if (moves) flip.captureVisual(state.id, state.element);
    state.element.style.transform = "";
    setDragView(null);
    if (state.active && state.kind === "move" && !moves) glideBack(state.element, drawn);
    if (cancelled || !state.active) return;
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

  // Stable action object for the memoized cards (reads the latest handlers), so a drag or a status change re-renders
  // only the cards whose own props changed.
  const latest = {
    begin, move, remove,
    gripKey: (event: ReactKeyboardEvent, instance: WidgetInstance, position: number) => {
      const delta = event.key === "ArrowLeft" || event.key === "ArrowUp" ? -1 : event.key === "ArrowRight" || event.key === "ArrowDown" ? 1 : 0;
      if (!delta) return;
      event.preventDefault();
      const to = position + delta;
      if (to >= 0 && to < layout.widgets.length) move(instance, to);
    },
    resize: (instance: WidgetInstance, size: WidgetSize) => { if (editLayout(current => resizeWidget(current, instance.id, size, nowIso()))) say(titleOf(instance) + " is now " + SIZE_LABELS[size].toLowerCase() + "."); },
    duplicate: (instance: WidgetInstance) => { if (editLayout(current => duplicateWidget(current, instance.id, nowIso()))) say(titleOf(instance) + " duplicated; the copy has its own settings."); },
    askRemove: (instance: WidgetInstance) => { if (confirmRemove) setConfirming(instance.id); else remove(instance); },
    keep: () => setConfirming(null),
    settings: onSettings, replace: onReplace, content: (id: string, config: Record<string, unknown>) => { updateContent(id, config); },
  } satisfies CardActions;
  const actionsRef = useRef<CardActions>(latest);
  actionsRef.current = latest;
  const actions = useMemo<CardActions>(() => ({
    begin: (...args) => actionsRef.current.begin(...args), move: (...args) => actionsRef.current.move(...args), gripKey: (...args) => actionsRef.current.gripKey(...args),
    resize: (...args) => actionsRef.current.resize(...args), duplicate: (...args) => actionsRef.current.duplicate(...args), askRemove: (...args) => actionsRef.current.askRemove(...args),
    remove: (...args) => actionsRef.current.remove(...args), keep: () => actionsRef.current.keep(), settings: id => actionsRef.current.settings(id),
    replace: id => actionsRef.current.replace(id), content: (id, config) => actionsRef.current.content(id, config),
  }), []);
  const full = layout.widgets.length >= LIMITS.widgetsPerLayout;

  return <div ref={gridRef} className="dash-grid" style={{ "--dash-cols": columns } as CSSProperties}>
    {layout.widgets.map((instance, position) => {
      const size = dragView?.kind === "resize" && dragView.id === instance.id && dragView.size ? dragView.size : instance.size;
      return <DashCard key={instance.id} instance={instance} position={position} count={layout.widgets.length} size={size} columns={columns} ctx={ctx} editing={editing} showSources={showSources}
        dragging={dragView?.kind === "move" && dragView.id === instance.id} dropTarget={dragView?.kind === "move" && dragView.target === position && dragView.id !== instance.id}
        resizing={dragView?.kind === "resize" && dragView.id === instance.id} confirming={confirming === instance.id} full={full} actions={actions}/>;
    })}
  </div>;
}

const DashCard = memo(function DashCard({ instance, position, count, size, columns, ctx, editing, showSources, dragging, dropTarget, resizing, confirming, full, actions }: {
  instance: WidgetInstance; position: number; count: number; size: WidgetSize; columns: number; ctx: WidgetContext; editing: boolean; showSources: boolean;
  dragging: boolean; dropTarget: boolean; resizing: boolean; confirming: boolean; full: boolean; actions: CardActions;
}) {
  const definition = widgetDefinition(instance.type);
  const available = Boolean(definition && hasRenderer(instance.type));
  const span = spanFor(size, columns);
  const title = titleOf(instance);
  const headingId = "dash-w-" + instance.id;
  const style: CSSProperties = { gridColumn: "span " + span.columns, gridRow: "span " + span.rows };
  const entries: MenuEntry[] = [
    ...(definition ? [{ kind: "item", label: "Settings…", onSelect: () => actions.settings(instance.id), icon: <Settings2 size={13}/> } as MenuEntry] : []),
    { kind: "item", label: "Replace…", onSelect: () => actions.replace(instance.id), icon: <Repeat2 size={13}/> },
    ...(definition && definition.sizes.length > 1 ? [{ kind: "group", label: "Size" } as MenuEntry, ...definition.sizes.map(option => ({ kind: "radio", label: SIZE_LABELS[option], checked: instance.size === option, onSelect: () => actions.resize(instance, option) } as MenuEntry))] : []),
    { kind: "separator" },
    { kind: "item", label: "Move earlier", disabled: position === 0, onSelect: () => actions.move(instance, position - 1, "menu") },
    { kind: "item", label: "Move later", disabled: position === count - 1, onSelect: () => actions.move(instance, position + 1, "menu") },
    ...(definition?.multiple ? [{ kind: "item", label: "Duplicate", disabled: full, onSelect: () => actions.duplicate(instance) } as MenuEntry] : []),
    { kind: "separator" },
    { kind: "item", label: "Remove…", danger: true, onSelect: () => actions.askRemove(instance) },
  ];
  return <section data-widget-id={instance.id} data-widget-index={position} aria-labelledby={headingId} style={style}
    className={"dash-card size-" + size + " cat-" + (definition?.category ?? "none") + (dragging ? " is-dragging" : "") + (dropTarget ? " is-drop" : "") + (resizing ? " is-resizing" : "")}>
    <div className="dash-card-head">
      {editing && <button type="button" className="dash-grip" aria-label={"Move " + title + ", position " + (position + 1) + " of " + count + ". Arrow keys move it."}
        onPointerDown={event => actions.begin(event, instance, "move")} onKeyDown={event => actions.gripKey(event, instance, position)}><GripVertical size={15}/></button>}
      <h2 id={headingId}>{title}</h2>
      {editing && <>
        <button type="button" className="icon-action dash-replace" aria-label={"Replace " + title} title="Replace this card" onClick={() => actions.replace(instance.id)}><Repeat2 size={14}/></button>
        <MenuButton label={"More actions for " + title} menuLabel={"Actions for " + title} entries={entries}><MoreHorizontal size={15}/></MenuButton>
      </>}
    </div>
    {confirming && <div className="dash-confirm" role="alertdialog" aria-label={"Remove " + title + "?"}><span>Remove {title}? Its settings go with it (Undo can bring it back).</span>
      <button type="button" className="primary-action" onClick={() => actions.remove(instance)}>Remove</button><button type="button" className="quiet-action" autoFocus onClick={actions.keep}>Keep</button></div>}
    <div className="dash-body" inert={editing}>
      {available
        ? <WidgetBoundary name={title} resetKey={instance.type + JSON.stringify(instance.config)}><WidgetBody type={instance.type} ctx={ctx} config={instance.config} showSources={showSources}
            update={config => actions.content(instance.id, config)}/></WidgetBoundary>
        : <div className="dash-error" role="status"><b>This card is not available in this version.</b><small>Its settings are kept with your layout{editing ? "; you can remove or replace it" : ""}. Nothing else is affected.</small></div>}
    </div>
    {editing && definition && definition.sizes.length > 1 && <span className="dash-resize" aria-hidden="true" onPointerDown={event => actions.begin(event, instance, "resize")}/>}
  </section>;
});

/**
 * 5.0.6.6: the work that needs you, always under the greeting whatever the layout (missing work and deadlines are never
 * buried below the fold). The counts come from the shared classification (current work only), the same numbers the
 * Assignments page shows; each opens that Assignments view.
 */
function GlanceRow() {
  const period = useAcademicPeriod();
  const summary = useMemo(() => summarizeCoursework(period.coursework.filter(item => item.scope === "current"), period.resolved.today), [period.coursework, period.resolved.today]);
  const chips = [["missing", summary.missing, "missing", "danger"], ["overdue", summary.overdue, "overdue", "warning"], ["today", summary.dueToday, "due today", "info"], ["week", summary.dueThisWeek, "due this week", "info"]] as const;
  return <nav className="dash-glance" aria-label="Your work at a glance">
    {chips.map(([view, value, label, tone]) => <NavLink key={view} to={"/assignments?view=" + view} className={"glance-chip" + (value ? " tone-" + tone : "")}><b><Count value={value}/></b>{label}</NavLink>)}
  </nav>;
}
