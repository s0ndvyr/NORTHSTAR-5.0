import { useState } from "react";
import { ArrowDown, ArrowUp, Download, Plus, X } from "lucide-react";
import type { AcademicCourse } from "../../domain/academic";
import { MAX_ITEM_TEXT, SIZE_LABELS, widgetDefinition, type ConfigField, type ListItem, type WidgetSize } from "../../domain/dashboard-widgets";
import { LIMITS, newId, setColumns, setPreferences, type ColumnPreference, type DashboardLayout, type DashboardStore, type WidgetInstance } from "../../domain/dashboard-model";
import { downloadText } from "../../DataUpgradePanel";
import { discardUnreadableDashboardText, readUnreadableDashboardText } from "../../domain/dashboard-storage";
import { Sheet } from "../shared";

const nowIso = () => new Date().toISOString();
type Change = (update: (store: DashboardStore) => DashboardStore, options?: { undoable?: boolean }) => boolean;
type EditLayout = (update: (layout: DashboardLayout) => DashboardLayout, options?: { undoable?: boolean }) => boolean;

/**
 * Display settings (Phase 5.0.4.2 sheet): the column choice of the layout being edited (part of the layout, saved with
 * it) and the display preferences that apply to every layout.
 */
export function DisplaySheet({ store, layout, change, editLayout, onClose }: { store: DashboardStore; layout: DashboardLayout; change: Change; editLayout: EditLayout; onClose: () => void }) {
  return <Sheet title="Display" eyebrow="DASHBOARD" onClose={onClose}>
    <div className="dash-display">
      <fieldset className="dash-columns"><legend>Columns for “{layout.name}”</legend>
        {(["auto", 2, 3, 4] as ColumnPreference[]).map(option => <button key={String(option)} type="button" aria-pressed={layout.columns === option} onClick={() => editLayout(current => setColumns(current, option, nowIso()))}>{option === "auto" ? "Automatic" : option + " columns"}</button>)}
        <small className="dash-fine">Automatic fits the screen: three columns on an 11-inch iPad in landscape, two in portrait, four on a 13-inch iPad. A fixed choice is the most columns used; narrow screens use fewer. This is part of the layout (Save keeps it).</small>
      </fieldset>
      <DisplayPreferences store={store} change={change}/>
      <div className="dash-sheet-foot"><button type="button" className="primary-action" onClick={onClose}>Done</button></div>
    </div>
  </Sheet>;
}

/** Saved dashboard text that could not be read is kept until the student downloads or discards it (never silently). */
export function UnreadableData() {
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
    {toggle("confirmRemove", "Confirm before removing a card", "Undo is always available as well.")}
    <p className="dash-fine">These display settings apply to all layouts. Data refresh and freshness follow the Canvas connection settings (current up to 6 hours, aging up to 24 hours); the dashboard does not change them.</p>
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
  return <Sheet title={"Settings: " + definition.name} eyebrow="CARD" onClose={onClose}>
    <form className="dash-settings" onSubmit={event => { event.preventDefault(); onSave(config, title, size !== instance.size ? size : null); }}>
      <p className="dash-fine">{definition.description}</p>
      <p className="dash-fine">Data: {definition.sources.join("; ")}</p>
      {!definition.fields.some(item => item.key === "title") && <label htmlFor="dash-f-instance-title">Title on this card<input id="dash-f-instance-title" value={title} maxLength={LIMITS.nameLength} placeholder={definition.name} onChange={event => setTitle(event.target.value)}/></label>}
      <label htmlFor="dash-f-size">Size<select id="dash-f-size" value={size} onChange={event => setSize(event.target.value as WidgetSize)}>{definition.sizes.map(option => <option key={option} value={option}>{SIZE_LABELS[option]}</option>)}</select></label>
      {definition.fields.filter(showsWhen).map(field)}
      {!definition.fields.length && <p className="dash-fine">This card has no other settings.</p>}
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
