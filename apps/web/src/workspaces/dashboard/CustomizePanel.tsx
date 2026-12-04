import { useMemo, useRef, useState, type ChangeEvent, type FormEvent } from "react";
import { ArrowDown, ArrowUp, Copy, Download, History, Plus, RotateCcw, Search, Trash2, Upload, X } from "lucide-react";
import type { AcademicCourse } from "../../domain/academic";
import {
  MAX_ITEM_TEXT, SIZE_LABELS, WIDGET_CATEGORIES, searchWidgets, widgetDefinition, type ConfigField, type ListItem, type WidgetCategory, type WidgetSize,
} from "../../domain/dashboard-widgets";
import {
  DASHBOARD_MODES, LIMITS, addWidget, createLayout, deleteLayout, duplicateLayout, exportLayouts, importLayouts, newId, renameLayout, resetLayout,
  restoreSnapshot, saveSnapshot, setColumns, setPreferences, type ColumnPreference, type DashboardLayout, type DashboardStore, type SnapshotReason, type WidgetInstance,
} from "../../domain/dashboard-model";
import { downloadText } from "../../DataUpgradePanel";
import { discardUnreadableDashboardText, readUnreadableDashboardText } from "../../domain/dashboard-storage";
import { Sheet } from "../shared";

const nowIso = () => new Date().toISOString();
type Change = (update: (store: DashboardStore) => DashboardStore, options?: { undoable?: boolean }) => boolean;
type EditLayout = (update: (layout: DashboardLayout) => DashboardLayout, options?: { undoable?: boolean }) => boolean;
const REASONS: Record<SnapshotReason, string> = { manual: "Saved by you", "before-reset": "Before reset", "before-restore": "Before restoring", "before-import": "Before import", "before-delete": "Deleted layout" };
const when = (iso: string) => new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }).format(Date.parse(iso));

/** The customize panel: widget library, layouts (save, duplicate, rename, reset, restore, import/export) and display. */
export function CustomizePanel({ store, layout, change, editLayout, say, onDone }: { store: DashboardStore; layout: DashboardLayout; change: Change; editLayout: EditLayout; say: (message: string) => void; onDone: () => void }) {
  const [tab, setTab] = useState<"widgets" | "layouts" | "display">("widgets");
  return <section className="dash-studio panel" aria-labelledby="dash-studio-title">
    <div className="dash-studio-head">
      <div><span className="eyebrow">DASHBOARD STUDIO</span><h2 id="dash-studio-title">Customize your dashboard</h2><small>Changes save automatically on this device. A saved layout is also kept as a restore point.</small></div>
      <div className="dash-studio-actions">
        <button type="button" className="quiet-action" onClick={() => { if (change(current => saveSnapshot(current, layout.id, "manual", nowIso()))) say("Layout saved. A restore point was added under Layouts."); }}><History size={14}/> Save layout</button>
        <button type="button" className="quiet-action" disabled={store.layouts.length >= LIMITS.layouts} onClick={() => { if (change(current => duplicateLayout(current, layout.id, undefined, nowIso()))) say("Duplicated. You are now editing the copy; the original is unchanged."); }}><Copy size={14}/> Duplicate</button>
        <button type="button" className="primary-action" onClick={onDone}>Done</button>
      </div>
    </div>
    <div className="segmented" role="tablist" aria-label="Customize">
      {([["widgets", "Add widgets"], ["layouts", "Layouts"], ["display", "Display"]] as const).map(([id, label]) =>
        <button key={id} type="button" role="tab" id={"dash-tab-" + id} aria-selected={tab === id} aria-controls={"dash-panel-" + id} className={tab === id ? "active" : ""} onClick={() => setTab(id)}>{label}</button>)}
    </div>
    <div role="tabpanel" id={"dash-panel-" + tab} aria-labelledby={"dash-tab-" + tab}>
      {tab === "widgets" && <WidgetLibrary layout={layout} editLayout={editLayout} say={say}/>}
      {tab === "layouts" && <LayoutManager store={store} layout={layout} change={change} editLayout={editLayout} say={say}/>}
      {tab === "display" && <DisplayPreferences store={store} change={change}/>}
    </div>
  </section>;
}

// ---- Library ------------------------------------------------------------------------------------------------------------
function WidgetLibrary({ layout, editLayout, say }: { layout: DashboardLayout; editLayout: EditLayout; say: (message: string) => void }) {
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<WidgetCategory | "all">("all");
  const [sizes, setSizes] = useState<Record<string, WidgetSize>>({});
  const results = useMemo(() => searchWidgets(query, category), [query, category]);
  const full = layout.widgets.length >= LIMITS.widgetsPerLayout;
  return <div className="dash-library">
    <div className="dash-library-filter">
      <label className="dash-search"><Search size={14} aria-hidden="true"/><input type="search" value={query} onChange={event => setQuery(event.target.value)} placeholder="Search widgets" aria-label="Search widgets"/></label>
      <div className="dash-cats" role="group" aria-label="Widget categories">
        {[{ id: "all" as const, label: "All" }, ...WIDGET_CATEGORIES].map(item => <button key={item.id} type="button" aria-pressed={category === item.id} onClick={() => setCategory(item.id)}>{item.label}</button>)}
      </div>
    </div>
    {full && <p className="dash-fine" role="note">This layout has the maximum of {LIMITS.widgetsPerLayout} widgets. Remove one to add another.</p>}
    {!results.length ? <p className="dash-empty">No widgets match “{query}”.</p> : <ul className="dash-lib-grid">
      {results.map(definition => {
        const present = layout.widgets.some(item => item.type === definition.type);
        const blocked = full || (!definition.multiple && present);
        const size = sizes[definition.type] ?? definition.defaultSize;
        return <li key={definition.type} className="dash-lib-card">
          <div className={"dash-preview pv-" + definition.category} aria-hidden="true"><i/><i/><i/><i/></div>
          <div><b>{definition.name}</b><small className="dash-cat-label">{WIDGET_CATEGORIES.find(item => item.id === definition.category)?.label}{definition.multiple ? " · can add several" : ""}</small></div>
          <p>{definition.description}</p>
          <small className="dash-fine">Data: {definition.sources.join("; ")}</small>
          <div className="dash-lib-add">
            <select aria-label={"Size for " + definition.name} value={size} onChange={event => setSizes(current => ({ ...current, [definition.type]: event.target.value as WidgetSize }))}>
              {definition.sizes.map(option => <option key={option} value={option}>{SIZE_LABELS[option]}</option>)}</select>
            <button type="button" className="primary-action" disabled={blocked} aria-label={"Add " + definition.name}
              onClick={() => { if (editLayout(current => addWidget(current, definition.type, nowIso(), newId, size))) say(definition.name + " added at the end of your dashboard."); }}>
              <Plus size={13}/>{!definition.multiple && present ? "On this layout" : "Add"}</button>
          </div>
        </li>;
      })}
    </ul>}
  </div>;
}

// ---- Layouts ------------------------------------------------------------------------------------------------------------
function LayoutManager({ store, layout, change, editLayout, say }: { store: DashboardStore; layout: DashboardLayout; change: Change; editLayout: EditLayout; say: (message: string) => void }) {
  const mode = DASHBOARD_MODES.find(item => item.id === store.activeMode)!;
  const layouts = store.layouts.filter(item => item.mode === store.activeMode);
  const [renaming, setRenaming] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [confirm, setConfirm] = useState<{ kind: "delete" | "reset" | "restore"; id: string } | null>(null);
  const [newName, setNewName] = useState("");
  const [from, setFrom] = useState<"template" | "blank">("template");
  const [importMessage, setImportMessage] = useState<string[]>([]);
  const fileRef = useRef<HTMLInputElement>(null);
  const snapshots = store.snapshots.filter(item => item.layoutId === layout.id).slice().reverse();
  const deleted = store.snapshots.filter(item => item.reason === "before-delete" && !store.layouts.some(entry => entry.id === item.layoutId) && item.mode === store.activeMode).slice().reverse();
  const atLimit = store.layouts.length >= LIMITS.layouts;

  const rename = (event: FormEvent, id: string) => { event.preventDefault(); if (change(current => renameLayout(current, id, name, nowIso()))) say("Layout renamed."); setRenaming(null); };
  const create = (event: FormEvent) => { event.preventDefault(); if (change(current => createLayout(current, store.activeMode, newName, from, nowIso()))) { say("New layout created and selected."); setNewName(""); } };
  const onImport = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    if (file.size > 1_000_000) { setImportMessage(["That file is too large to be a NORTHSTAR layout export (over 1 MB). Nothing was imported."]); return; }
    const text = await file.text();
    let outcome: string[] = [];
    change(current => {
      const result = importLayouts(current, text, nowIso());
      if ("error" in result) { outcome = [result.error + " Nothing was imported."]; return current; }
      outcome = [result.imported + " layout" + (result.imported === 1 ? "" : "s") + " imported as new layouts (marked “imported”). Your existing layouts are unchanged.", ...result.problems];
      return result.store;
    });
    setImportMessage(outcome);
  };

  return <div className="dash-layouts">
    <p className="dash-fine">Layouts for <b>{mode.label}</b> mode. Each mode keeps its own layouts; switching modes never changes a layout.</p>
    <ul className="dash-layout-list">
      {layouts.map(item => <li key={item.id} className={item.id === layout.id ? "is-active" : ""}>
        {renaming === item.id
          ? <form className="dash-inline" onSubmit={event => rename(event, item.id)}><input value={name} maxLength={LIMITS.nameLength} onChange={event => setName(event.target.value)} aria-label="Layout name" autoFocus/><button className="primary-action" type="submit" disabled={!name.trim()}>Save</button><button type="button" className="quiet-action" onClick={() => setRenaming(null)}>Cancel</button></form>
          : <span><b>{item.name}</b><small>{item.widgets.length} widgets · {item.columns === "auto" ? "automatic columns" : item.columns + " columns"} · updated {when(item.updatedAt)}{item.id === layout.id ? " · in use" : ""}</small></span>}
        {renaming !== item.id && <div className="dash-row-actions">
          {item.id !== layout.id && <button type="button" className="quiet-action" onClick={() => change(current => ({ ...current, activeLayout: { ...current.activeLayout, [item.mode]: item.id } }), { undoable: false })}>Use</button>}
          <button type="button" className="quiet-action" onClick={() => { setRenaming(item.id); setName(item.name); }}>Rename</button>
          <button type="button" className="icon-action" aria-label={"Duplicate " + item.name} disabled={atLimit} onClick={() => { if (change(current => duplicateLayout(current, item.id, undefined, nowIso()))) say("Duplicated " + item.name + "; the copy is selected and the original is unchanged."); }}><Copy size={14}/></button>
          <button type="button" className="icon-action" aria-label={"Reset " + item.name + " to the " + mode.label + " starting layout"} onClick={() => setConfirm({ kind: "reset", id: item.id })}><RotateCcw size={14}/></button>
          <button type="button" className="icon-action" aria-label={"Delete " + item.name} disabled={layouts.length <= 1} title={layouts.length <= 1 ? "Each mode keeps at least one layout" : undefined} onClick={() => setConfirm({ kind: "delete", id: item.id })}><Trash2 size={14}/></button>
        </div>}
        {confirm?.id === item.id && <div className="dash-confirm" role="alertdialog" aria-label={confirm.kind === "delete" ? "Delete layout?" : "Reset layout?"}>
          <span>{confirm.kind === "delete" ? "Delete “" + item.name + "”? A restore point is kept, so you can bring it back below." : "Reset “" + item.name + "” to the " + mode.label + " starting arrangement? The current arrangement is kept as a restore point."}</span>
          <button type="button" className="primary-action" onClick={() => { const ok = change(current => confirm.kind === "delete" ? deleteLayout(current, item.id, nowIso()) : resetLayout(current, item.id, nowIso())); if (ok) say(confirm.kind === "delete" ? "Layout deleted. It can be restored from Deleted layouts." : "Layout reset. The previous arrangement is in Restore points."); setConfirm(null); }}>{confirm.kind === "delete" ? "Delete" : "Reset"}</button>
          <button type="button" className="quiet-action" autoFocus onClick={() => setConfirm(null)}>Cancel</button></div>}
      </li>)}
    </ul>
    <form className="dash-inline dash-new" onSubmit={create}>
      <input value={newName} maxLength={LIMITS.nameLength} onChange={event => setNewName(event.target.value)} placeholder="New layout name" aria-label="New layout name"/>
      <select value={from} onChange={event => setFrom(event.target.value as "template" | "blank")} aria-label="Start from"><option value="template">{mode.label} starting layout</option><option value="blank">Blank</option></select>
      <button type="submit" className="quiet-action" disabled={atLimit}><Plus size={13}/> Create</button>
    </form>
    {atLimit && <p className="dash-fine">You have the maximum of {LIMITS.layouts} layouts.</p>}

    <fieldset className="dash-columns"><legend>Columns for “{layout.name}”</legend>
      {(["auto", 2, 3, 4] as ColumnPreference[]).map(option => <button key={String(option)} type="button" aria-pressed={layout.columns === option} onClick={() => editLayout(current => setColumns(current, option, nowIso()))}>{option === "auto" ? "Automatic" : option + " columns"}</button>)}
      <small className="dash-fine">Automatic fits the screen (for example four columns on a landscape iPad and two in portrait). A fixed choice is the most columns used; narrow screens use fewer.</small>
    </fieldset>

    <h3>Restore points for “{layout.name}”</h3>
    {snapshots.length ? <ul className="dash-snapshots">{snapshots.map(snapshot => <li key={snapshot.id}><span><b>{REASONS[snapshot.reason]}</b><small>{when(snapshot.savedAt)} · {snapshot.widgets.length} widgets</small></span>
      {confirm?.kind === "restore" && confirm.id === snapshot.id
        ? <span className="dash-row-actions"><button type="button" className="primary-action" onClick={() => { if (change(current => restoreSnapshot(current, snapshot.id, nowIso()))) say("Restored. The arrangement you replaced is kept as a restore point."); setConfirm(null); }}>Restore</button><button type="button" className="quiet-action" onClick={() => setConfirm(null)}>Cancel</button></span>
        : <button type="button" className="quiet-action" onClick={() => setConfirm({ kind: "restore", id: snapshot.id })}>Restore…</button>}</li>)}</ul>
      : <p className="dash-fine">No restore points yet. “Save layout”, reset and restore each keep one (up to {LIMITS.snapshotsPerLayout} per layout).</p>}
    {deleted.length > 0 && <><h3>Deleted layouts</h3><ul className="dash-snapshots">{deleted.map(snapshot => <li key={snapshot.id}><span><b>{snapshot.name}</b><small>Deleted {when(snapshot.savedAt)}</small></span>
      <button type="button" className="quiet-action" disabled={atLimit} onClick={() => { if (change(current => restoreSnapshot(current, snapshot.id, nowIso()))) say(snapshot.name + " restored."); }}>Restore</button></li>)}</ul></>}

    <UnreadableData/>
    <h3>Export and import</h3>
    <div className="dash-row-actions">
      <button type="button" className="quiet-action" onClick={() => downloadText(exportLayouts(store, [layout.id], nowIso()), "northstar-layout-" + layout.name.replace(/[^A-Za-z0-9]+/g, "-").toLowerCase() + ".json")}><Download size={13}/> Export this layout</button>
      <button type="button" className="quiet-action" onClick={() => downloadText(exportLayouts(store, "all", nowIso()), "northstar-dashboard-layouts.json")}><Download size={13}/> Export all layouts</button>
      <button type="button" className="quiet-action" onClick={() => fileRef.current?.click()}><Upload size={13}/> Import layouts…</button>
      <input ref={fileRef} type="file" accept="application/json,.json" hidden onChange={event => void onImport(event)}/>
    </div>
    <small className="dash-fine">Exports contain only layout and widget settings (including your notes and lists), never course or Canvas records. Imported files are checked; unknown or invalid settings are dropped.</small>
    {importMessage.length > 0 && <div className="dash-import-result" role="status">{importMessage.map((line, position) => <p key={position}>{line}</p>)}</div>}
  </div>;
}

/** Saved dashboard text that could not be read is kept until the student downloads or discards it (never silently). */
function UnreadableData() {
  const [text, setText] = useState(() => readUnreadableDashboardText());
  const [confirming, setConfirming] = useState(false);
  if (!text) return null;
  return <div className="dash-unreadable" role="note"><h3>Unreadable saved dashboard data</h3>
    <p className="dash-fine">An earlier saved dashboard could not be read, so it was set aside instead of being used or deleted ({text.length.toLocaleString()} characters).</p>
    <div className="dash-row-actions">
      <button type="button" className="quiet-action" onClick={() => downloadText(text, "northstar-dashboard-unreadable.txt", "text/plain")}><Download size={13}/> Download it</button>
      {confirming
        ? <><button type="button" className="primary-action" onClick={() => { if (discardUnreadableDashboardText()) setText(null); setConfirming(false); }}>Discard permanently</button><button type="button" className="quiet-action" onClick={() => setConfirming(false)}>Keep it</button></>
        : <button type="button" className="quiet-action" onClick={() => setConfirming(true)}>Discard…</button>}
    </div>
  </div>;
}

// ---- Display ------------------------------------------------------------------------------------------------------------
function DisplayPreferences({ store, change }: { store: DashboardStore; change: Change }) {
  const prefs = store.preferences;
  const toggle = (key: "showSourceLabels" | "greeting" | "confirmRemove", label: string, hint: string) =>
    <label className="dash-toggle"><input type="checkbox" checked={prefs[key]} onChange={event => change(current => setPreferences(current, { [key]: event.target.checked }))}/><span><b>{label}</b><small>{hint}</small></span></label>;
  return <div className="dash-display">
    <fieldset className="dash-columns"><legend>Density</legend>
      {(["comfortable", "compact"] as const).map(option => <button key={option} type="button" aria-pressed={prefs.density === option} onClick={() => change(current => setPreferences(current, { density: option }))}>{option === "comfortable" ? "Comfortable" : "Compact"}</button>)}
    </fieldset>
    {toggle("showSourceLabels", "Show source labels", "Mark each item as Canvas, Yours or Demo.")}
    {toggle("greeting", "Show greeting", "“Good morning!” above the dashboard.")}
    {toggle("confirmRemove", "Confirm before removing a widget", "Undo is always available as well.")}
    <p className="dash-fine">Display settings apply to all layouts. Data refresh and freshness follow the Canvas connection settings (current up to 6 hours, aging up to 24 hours); the dashboard does not change them.</p>
  </div>;
}

// ---- Widget settings ----------------------------------------------------------------------------------------------------
function toLocalInput(iso: string): string {
  const at = Date.parse(iso);
  if (!Number.isFinite(at)) return "";
  const date = new Date(at);
  const pad = (value: number) => String(value).padStart(2, "0");
  return date.getFullYear() + "-" + pad(date.getMonth() + 1) + "-" + pad(date.getDate()) + "T" + pad(date.getHours()) + ":" + pad(date.getMinutes());
}

export function WidgetSettingsSheet({ instance, courses, onClose, onSave }: { instance: WidgetInstance; courses: readonly AcademicCourse[]; onClose: () => void; onSave: (config: Record<string, unknown>, title: string | null, size: WidgetSize | null) => void }) {
  const definition = widgetDefinition(instance.type)!;
  const [config, setConfig] = useState<Record<string, unknown>>(() => JSON.parse(JSON.stringify(instance.config)) as Record<string, unknown>);
  const [title, setTitle] = useState(instance.title ?? "");
  const [size, setSize] = useState<WidgetSize>(instance.size);
  const set = (key: string, value: unknown) => setConfig(current => ({ ...current, [key]: value }));
  const field = (item: ConfigField) => {
    const id = "dash-f-" + item.key;
    const value = config[item.key];
    switch (item.kind) {
      case "select": return <label key={item.key} htmlFor={id}>{item.label}<select id={id} value={String(value)} onChange={event => set(item.key, event.target.value)}>{item.options.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}</select></label>;
      case "course": {
        const missing = typeof value === "string" && value !== "all" && value !== "" && !courses.some(course => course.id === value);
        return <label key={item.key} htmlFor={id}>{item.label}<select id={id} value={String(value)} onChange={event => set(item.key, event.target.value)}>
          {item.allowAll ? <option value="all">All active courses</option> : <option value="">Choose a course</option>}
          {missing && <option value={String(value)}>Unavailable course (kept)</option>}
          {courses.map(course => <option key={course.id} value={course.id}>{course.code} · {course.name}</option>)}</select></label>;
      }
      case "number": return <label key={item.key} htmlFor={id}>{item.label}<input id={id} type="number" min={item.min} max={item.max} step={1} value={Number(value)} onChange={event => set(item.key, Math.max(item.min, Math.min(item.max, Math.round(Number(event.target.value) || item.min))))}/></label>;
      case "toggle": return <label key={item.key} className="dash-toggle"><input type="checkbox" checked={value === true} onChange={event => set(item.key, event.target.checked)}/><span><b>{item.label}</b></span></label>;
      case "text": return <label key={item.key} htmlFor={id}>{item.label}<input id={id} value={String(value ?? "")} maxLength={item.maxLength} onChange={event => set(item.key, event.target.value)}/></label>;
      case "textarea": return <div key={item.key} className="dash-field"><label htmlFor={id}>{item.label}</label><textarea id={id} rows={8} value={String(value ?? "")} maxLength={item.maxLength} aria-describedby={id + "-count"} onChange={event => set(item.key, event.target.value)}/><small id={id + "-count"} className="dash-fine">{String(value ?? "").length.toLocaleString()} / {item.maxLength.toLocaleString()} characters</small></div>;
      case "datetime": return <label key={item.key} htmlFor={id}>{item.label}<input id={id} type="datetime-local" value={toLocalInput(String(value ?? ""))} onChange={event => { const at = Date.parse(event.target.value); set(item.key, Number.isFinite(at) ? new Date(at).toISOString() : ""); }}/></label>;
      case "items": return <ItemsEditor key={item.key} label={item.label} items={(Array.isArray(value) ? value : []) as ListItem[]} checkable={item.checkable} links={item.links} onChange={items => set(item.key, items)}/>;
    }
  };
  const showsWhen = (item: ConfigField) => !(definition.type === "countdown" && (item.key === "date" || item.key === "label") && config.target !== "custom")
    && !(definition.type === "custom-metric" && item.key === "window" && config.source !== "deadlines" && config.source !== "events");
  return <Sheet title={"Settings: " + definition.name} eyebrow="WIDGET" onClose={onClose}>
    <form className="dash-settings" onSubmit={event => { event.preventDefault(); onSave(config, title, size !== instance.size ? size : null); }}>
      <p className="dash-fine">{definition.description}</p>
      <p className="dash-fine">Data: {definition.sources.join("; ")}</p>
      {!definition.fields.some(item => item.key === "title") && <label htmlFor="dash-f-instance-title">Title on this widget<input id="dash-f-instance-title" value={title} maxLength={LIMITS.nameLength} placeholder={definition.name} onChange={event => setTitle(event.target.value)}/></label>}
      <label htmlFor="dash-f-size">Size<select id="dash-f-size" value={size} onChange={event => setSize(event.target.value as WidgetSize)}>{definition.sizes.map(option => <option key={option} value={option}>{SIZE_LABELS[option]}</option>)}</select></label>
      {definition.fields.filter(showsWhen).map(field)}
      {!definition.fields.length && <p className="dash-fine">This widget has no other settings.</p>}
      <div className="dash-row-actions"><button type="submit" className="primary-action">Save settings</button><button type="button" className="quiet-action" onClick={onClose}>Cancel</button></div>
    </form>
  </Sheet>;
}

function ItemsEditor({ label, items, checkable, links, onChange }: { label: string; items: ListItem[]; checkable: boolean; links: boolean; onChange: (items: ListItem[]) => void }) {
  const update = (id: string, change: Partial<ListItem>) => onChange(items.map(item => item.id === id ? { ...item, ...change } : item));
  const shift = (index: number, delta: number) => { const next = [...items]; const [item] = next.splice(index, 1); next.splice(index + delta, 0, item); onChange(next); };
  return <fieldset className="dash-items"><legend>{label}</legend>
    {items.map((item, index) => <div key={item.id} className="dash-item-row">
      {checkable && <input type="checkbox" aria-label={"Done: " + (item.text || "item " + (index + 1))} checked={item.done === true} onChange={event => update(item.id, { done: event.target.checked })}/>}
      <input value={item.text} maxLength={MAX_ITEM_TEXT} aria-label={"Item " + (index + 1)} onChange={event => update(item.id, { text: event.target.value })}/>
      {links && <input value={item.url ?? ""} type="url" placeholder="https:// (optional)" aria-label={"Link for item " + (index + 1)} onChange={event => update(item.id, { url: event.target.value })}/>}
      <button type="button" className="icon-action" aria-label={"Move item " + (index + 1) + " up"} disabled={index === 0} onClick={() => shift(index, -1)}><ArrowUp size={13}/></button>
      <button type="button" className="icon-action" aria-label={"Move item " + (index + 1) + " down"} disabled={index === items.length - 1} onClick={() => shift(index, 1)}><ArrowDown size={13}/></button>
      <button type="button" className="icon-action" aria-label={"Remove item " + (index + 1)} onClick={() => onChange(items.filter(entry => entry.id !== item.id))}><X size={13}/></button>
    </div>)}
    <button type="button" className="quiet-action" disabled={items.length >= 50} onClick={() => onChange([...items, { id: newId(), text: "" }])}><Plus size={13}/> Add item</button>
    <small className="dash-fine">Empty items are dropped when you save. Links must start with https://.</small>
  </fieldset>;
}
