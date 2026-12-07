import { useMemo, useRef, useState, type ChangeEvent, type FormEvent } from "react";
import { Copy, Download, LayoutTemplate, Pencil, Plus, RotateCcw, Search, Trash2, Upload } from "lucide-react";
import {
  DASHBOARD_MODES, DEFAULT_PRESET, LAYOUT_PRESETS, LIMITS, activeLayoutOf, arrangementOf, createLayoutFrom, deleteLayout, duplicateLayout, exportLayouts,
  importLayouts, openPreset, planResetToDefault, presetById, presetWidgets, renameLayout, resetLayoutToStarter, resetToDefault, restoreVersion, setLayoutMode,
  starterFor, switchLayout, type DashboardLayout, type DashboardMode, type DashboardStore, type NewLayoutSource, type SnapshotReason, type WidgetInstance,
} from "../../domain/dashboard-model";
import { SIZE_SPANS } from "../../domain/dashboard-model";
import { downloadText } from "../../DataUpgradePanel";
import { Sheet } from "../shared";
import { UnreadableData } from "./CustomizePanel";

/**
 * The layout library (Phase 5.0.4.2): every saved layout in one place, searchable and filterable by mode so a growing
 * collection stays easy to navigate; the starter layouts; a new layout (empty, from a starter, or a copy); Reset to
 * Default; earlier versions and deleted layouts; export and import. Opening a layout never changes another one.
 */
type Change = (update: (store: DashboardStore) => DashboardStore, options?: { undoable?: boolean }) => boolean;
const nowIso = () => new Date().toISOString();
const when = (iso: string) => new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }).format(Date.parse(iso));
const modeLabel = (mode: DashboardMode) => DASHBOARD_MODES.find(item => item.id === mode)!.label;
const fold = (text: string) => text.normalize("NFD").replace(/[̀-ͯ]/g, "").toLocaleLowerCase();
export const VERSION_REASONS: Record<SnapshotReason, string> = {
  manual: "Saved by you", "before-reset": "Before reset", "before-restore": "Before restoring", "before-import": "Before import", "before-delete": "Deleted layout",
  "before-save": "Previous saved version", "unsaved-changes": "Discarded unsaved changes",
};

/** A miniature of a layout's arrangement (card sizes in order), so layouts can be told apart at a glance. */
export function LayoutThumb({ widgets }: { widgets: readonly WidgetInstance[] }) {
  return <span className="dash-thumb" aria-hidden="true">{widgets.length
    ? widgets.slice(0, 14).map((widget, index) => <i key={index} style={{ gridColumn: "span " + SIZE_SPANS[widget.size].columns, gridRow: "span " + SIZE_SPANS[widget.size].rows }}/>)
    : <em>Empty</em>}</span>;
}

export function LayoutLibrary({ store, change, say, onClose, onOpenedEmpty }: { store: DashboardStore; change: Change; say: (message: string) => void; onClose: () => void; onOpenedEmpty: () => void }) {
  const active = activeLayoutOf(store);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<DashboardMode | "all">("all");
  const [creating, setCreating] = useState(false);
  const [details, setDetails] = useState<{ id: string; name: string; mode: DashboardMode } | null>(null);
  const [confirm, setConfirm] = useState<{ kind: "delete" | "reset-default" | "reset-starter"; id: string } | null>(null);
  const [importMessage, setImportMessage] = useState<string[]>([]);
  const fileRef = useRef<HTMLInputElement>(null);
  const atLimit = store.layouts.length >= LIMITS.layouts;
  const countIn = (mode: DashboardMode) => store.layouts.filter(item => item.mode === mode).length;

  const shown = useMemo(() => {
    const words = fold(query).split(/\s+/).filter(Boolean);
    return store.layouts
      .filter(layout => (filter === "all" || layout.mode === filter) && words.every(word => fold(layout.name + " " + modeLabel(layout.mode)).includes(word)))
      .sort((a, b) => Number(b.id === active.id) - Number(a.id === active.id) || Date.parse(b.draft?.updatedAt ?? b.updatedAt) - Date.parse(a.draft?.updatedAt ?? a.updatedAt));
  }, [store.layouts, filter, query, active.id]);

  const open = (layout: DashboardLayout) => {
    change(current => switchLayout(current, layout.id), { undoable: false });
    say("“" + layout.name + "” is on your dashboard (" + modeLabel(layout.mode) + " mode)." + (layout.draft ? " It has unsaved changes." : ""));
    onClose();
  };
  const saveDetails = (event: FormEvent) => {
    event.preventDefault();
    if (!details) return;
    const ok = change(current => setLayoutMode(renameLayout(current, details.id, details.name, nowIso()), details.id, details.mode, nowIso()));
    if (ok) say("Layout details saved.");
    setDetails(null);
  };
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
  const plan = planResetToDefault(store);
  const starter = starterFor(active);
  const versions = store.snapshots.filter(item => item.layoutId === active.id).slice().reverse();
  const deleted = store.snapshots.filter(item => item.reason === "before-delete" && !store.layouts.some(entry => entry.id === item.layoutId)).slice().reverse();

  return <Sheet title="Layouts" eyebrow="DASHBOARD" onClose={onClose} wide>
    <div className="dash-layouts">
      <div className="dash-lib-top">
        <button type="button" className="primary-action" aria-expanded={creating} onClick={() => setCreating(value => !value)} disabled={atLimit}><Plus size={14}/> New layout</button>
        <button type="button" className="quiet-action" onClick={() => setConfirm({ kind: "reset-default", id: "default" })}><RotateCcw size={14}/> Reset to Default…</button>
      </div>
      {atLimit && <p className="dash-fine" role="note">You have the maximum of {LIMITS.layouts} layouts. Delete one to add another.</p>}
      {confirm?.kind === "reset-default" && <div className="dash-confirm dash-confirm-block" role="alertdialog" aria-label="Reset to Default?">
        <span>{plan.kind === "full" ? "You have the maximum of " + LIMITS.layouts + " layouts, so the default cannot be added. Delete a layout first."
          : plan.kind === "create" ? "Your default layout has been customized and saved, so a new layout “" + plan.name + "” with the original NORTHSTAR default will be added and shown. Your saved layouts are not changed or deleted."
          : "Show the original NORTHSTAR default (“" + store.layouts.find(item => item.id === plan.layoutId)!.name + "”, Normal mode)?" + (plan.discardsChanges ? " Its unsaved changes are discarded and kept as a restore point." : "") + " Your saved layouts are not changed or deleted."}</span>
        <span className="dash-row-actions">
          <button type="button" className="primary-action" disabled={plan.kind === "full"} onClick={() => { if (change(current => resetToDefault(current, nowIso()))) say("The NORTHSTAR default layout is on your dashboard. Your saved layouts are unchanged."); setConfirm(null); onClose(); }}>Reset to Default</button>
          <button type="button" className="quiet-action" autoFocus onClick={() => setConfirm(null)}>Cancel</button></span>
      </div>}
      {creating && <NewLayoutForm store={store} active={active} onCancel={() => setCreating(false)} onCreate={(name, mode, source) => {
        if (!change(current => createLayoutFrom(current, { name, mode, source }, nowIso()))) return;
        setCreating(false);
        say(source.kind === "empty" ? "Empty layout created. Add your first card." : "New layout created and shown.");
        if (source.kind === "empty") onOpenedEmpty(); else onClose();
      }}/>}

      <h3>Your layouts <small>({store.layouts.length} of {LIMITS.layouts})</small></h3>
      <div className="dash-library-filter">
        <label className="dash-search"><Search size={14} aria-hidden="true"/><input type="search" value={query} onChange={event => setQuery(event.target.value)} placeholder="Search layouts" aria-label="Search layouts"/></label>
        <div className="dash-cats" role="group" aria-label="Show layouts for">
          {[{ id: "all" as const, label: "All modes" }, ...DASHBOARD_MODES].map(item => <button key={item.id} type="button" aria-pressed={filter === item.id} onClick={() => setFilter(item.id)}>{item.label}</button>)}
        </div>
      </div>
      {!shown.length ? <p className="dash-empty">No layouts match.</p> : <ul className="dash-layout-list">
        {shown.map(layout => {
          const isActive = layout.id === active.id;
          const lastOfMode = countIn(layout.mode) <= 1;
          const origin = presetById(layout.preset);
          return <li key={layout.id} className={isActive ? "is-active" : ""}>
            <LayoutThumb widgets={arrangementOf(layout).widgets}/>
            {details?.id === layout.id
              ? <form className="dash-inline dash-details" onSubmit={saveDetails}>
                  <input value={details.name} maxLength={LIMITS.nameLength} onChange={event => setDetails({ ...details, name: event.target.value })} aria-label="Layout name" autoFocus/>
                  <select value={details.mode} aria-label="Mode" onChange={event => setDetails({ ...details, mode: event.target.value as DashboardMode })} disabled={lastOfMode}>
                    {DASHBOARD_MODES.map(mode => <option key={mode.id} value={mode.id}>{mode.label} mode</option>)}</select>
                  <button className="primary-action" type="submit" disabled={!details.name.trim()}>Save</button><button type="button" className="quiet-action" onClick={() => setDetails(null)}>Cancel</button>
                  {lastOfMode && <small className="dash-fine">The only {modeLabel(layout.mode)} layout stays in that mode.</small>}
                </form>
              : <span className="dash-layout-info"><b>{layout.name}</b>
                  <span className="dash-badges">{isActive && <em className="badge-current">In use</em>}{layout.draft && <em className="badge-unsaved">Unsaved changes</em>}<em>{modeLabel(layout.mode)}</em>{origin && <em>Starter: {origin.name}</em>}</span>
                  <small>{arrangementOf(layout).widgets.length} cards · {arrangementOf(layout).columns === "auto" ? "automatic columns" : arrangementOf(layout).columns + " columns"} · saved {when(layout.updatedAt)}</small></span>}
            {details?.id !== layout.id && <div className="dash-row-actions">
              {!isActive && <button type="button" className="primary-action" aria-label={"Open " + layout.name} onClick={() => open(layout)}>Open</button>}
              <button type="button" className="icon-action" aria-label={"Rename " + layout.name} title="Rename or change mode" onClick={() => setDetails({ id: layout.id, name: layout.name, mode: layout.mode })}><Pencil size={14}/></button>
              <button type="button" className="icon-action" aria-label={"Duplicate " + layout.name} disabled={atLimit} onClick={() => { if (change(current => duplicateLayout(current, layout.id, undefined, nowIso()))) say("Duplicated “" + layout.name + "”; the copy is shown and the original is unchanged."); }}><Copy size={14}/></button>
              <button type="button" className="icon-action" aria-label={"Export " + layout.name} onClick={() => downloadText(exportLayouts(store, [layout.id], nowIso()), "northstar-layout-" + layout.name.replace(/[^A-Za-z0-9]+/g, "-").toLowerCase() + ".json")}><Download size={14}/></button>
              <button type="button" className="icon-action" aria-label={"Delete " + layout.name} disabled={lastOfMode} title={lastOfMode ? "Each mode keeps at least one layout" : undefined} onClick={() => setConfirm({ kind: "delete", id: layout.id })}><Trash2 size={14}/></button>
            </div>}
            {confirm?.kind === "delete" && confirm.id === layout.id && <div className="dash-confirm" role="alertdialog" aria-label="Delete layout?">
              <span>Delete “{layout.name}”? It can be restored under Deleted layouts below{layout.draft ? "; its unsaved changes are not kept" : ""}.</span>
              <button type="button" className="primary-action" onClick={() => { if (change(current => deleteLayout(current, layout.id, nowIso()))) say("Layout deleted. It can be restored from Deleted layouts."); setConfirm(null); }}>Delete</button>
              <button type="button" className="quiet-action" autoFocus onClick={() => setConfirm(null)}>Cancel</button></div>}
          </li>;
        })}
      </ul>}

      <h3>Starter layouts</h3>
      <p className="dash-fine">Ready-to-use dashboards. Using one shows it; if you have already changed that layout, a fresh copy is added and your version is kept.</p>
      <ul className="dash-starters">
        {LAYOUT_PRESETS.map(preset => <li key={preset.id}>
          <LayoutThumb widgets={presetWidgets(preset, () => preset.id)}/>
          <span><b>{preset.name}{preset.isDefault && <em className="badge-current"> Default</em>}</b><small>{preset.summary}</small><small>{modeLabel(preset.mode)} mode · {preset.seeds.length} cards</small></span>
          <button type="button" className="quiet-action" aria-label={"Use the " + preset.name + " starter"} onClick={() => {
            const before = store.layouts.length;
            let created = false;
            if (change(current => { const next = openPreset(current, preset.id, nowIso()); created = next.layouts.length > before; return next; }, { undoable: true })) say(created ? "A new “" + preset.name + "” layout was added and shown. Your other layouts are unchanged." : "“" + preset.name + "” is on your dashboard.");
            onClose();
          }}><LayoutTemplate size={14}/> Use</button>
        </li>)}
      </ul>

      <h3>“{active.name}”: versions</h3>
      <div className="dash-row-actions">
        <button type="button" className="quiet-action" onClick={() => setConfirm({ kind: "reset-starter", id: active.id })}><RotateCcw size={13}/> Reset to the {starter.name} starter…</button>
      </div>
      {confirm?.kind === "reset-starter" && <div className="dash-confirm dash-confirm-block" role="alertdialog" aria-label="Reset to starter?">
        <span>Show the {starter.name} starter in “{active.name}”? It appears as unsaved changes: Save keeps it, Discard returns to your saved layout.</span>
        <span className="dash-row-actions"><button type="button" className="primary-action" onClick={() => { if (change(current => resetLayoutToStarter(current, active.id, nowIso()))) say("The starter is shown as unsaved changes."); setConfirm(null); onClose(); }}>Reset</button>
          <button type="button" className="quiet-action" autoFocus onClick={() => setConfirm(null)}>Cancel</button></span></div>}
      {versions.length ? <ul className="dash-snapshots">{versions.map(snapshot => <li key={snapshot.id}><span><b>{VERSION_REASONS[snapshot.reason]}</b><small>{when(snapshot.savedAt)} · {snapshot.widgets.length} cards</small></span>
        <button type="button" className="quiet-action" aria-label={"Show " + VERSION_REASONS[snapshot.reason].toLowerCase() + " from " + when(snapshot.savedAt)} onClick={() => { if (change(current => restoreVersion(current, snapshot.id, nowIso()))) say("That version is shown as unsaved changes. Save to keep it."); onClose(); }}>Show</button></li>)}</ul>
        : <p className="dash-fine">No earlier versions yet. Each Save keeps the previous version here (up to {LIMITS.snapshotsPerLayout} per layout).</p>}
      {deleted.length > 0 && <><h3>Deleted layouts</h3><ul className="dash-snapshots">{deleted.map(snapshot => <li key={snapshot.id}><span><b>{snapshot.name}</b><small>Deleted {when(snapshot.savedAt)} · {modeLabel(snapshot.mode)}</small></span>
        <button type="button" className="quiet-action" disabled={atLimit} aria-label={"Restore " + snapshot.name} onClick={() => { if (change(current => restoreVersion(current, snapshot.id, nowIso()))) say(snapshot.name + " restored."); }}>Restore</button></li>)}</ul></>}

      <UnreadableData/>
      <h3>Export and import</h3>
      <div className="dash-row-actions">
        <button type="button" className="quiet-action" onClick={() => downloadText(exportLayouts(store, "all", nowIso()), "northstar-dashboard-layouts.json")}><Download size={13}/> Export all layouts</button>
        <button type="button" className="quiet-action" onClick={() => fileRef.current?.click()}><Upload size={13}/> Import layouts…</button>
        <input ref={fileRef} type="file" accept="application/json,.json" hidden onChange={event => void onImport(event)}/>
      </div>
      <small className="dash-fine">Exports contain saved layouts and card settings (including your notes and lists), never course or Canvas records; unsaved changes are not exported. Imported files are checked; unknown or invalid settings are dropped.</small>
      {importMessage.length > 0 && <div className="dash-import-result" role="status">{importMessage.map((line, position) => <p key={position}>{line}</p>)}</div>}
    </div>
  </Sheet>;
}

function NewLayoutForm({ store, active, onCancel, onCreate }: { store: DashboardStore; active: DashboardLayout; onCancel: () => void; onCreate: (name: string, mode: DashboardMode, source: NewLayoutSource) => void }) {
  const [name, setName] = useState("");
  const [from, setFrom] = useState<string>("empty");
  const [mode, setMode] = useState<DashboardMode>(store.activeMode);
  const source = (): NewLayoutSource => from === "empty" ? { kind: "empty" } : from === "copy" ? { kind: "copy", layoutId: active.id } : { kind: "preset", presetId: from };
  const choose = (value: string) => { setFrom(value); const preset = presetById(value); if (preset) setMode(preset.mode); };
  const options = [
    { value: "empty", label: "Empty layout", hint: "Start with no cards and build your own." },
    ...LAYOUT_PRESETS.map(preset => ({ value: preset.id, label: preset.name + " starter", hint: preset.summary })),
    { value: "copy", label: "Copy of “" + active.name + "”", hint: "Everything currently on your dashboard" + (active.draft ? ", including unsaved changes." : ".") },
  ];
  return <form className="dash-new-layout" onSubmit={event => { event.preventDefault(); onCreate(name, mode, source()); }}>
    <label>Name<input value={name} maxLength={LIMITS.nameLength} onChange={event => setName(event.target.value)} placeholder={from === "empty" ? "Empty layout" : presetById(from)?.name ?? active.name + " copy"} aria-label="New layout name"/></label>
    <fieldset className="dash-start-from"><legend>Start from</legend>
      {options.map(option => <label key={option.value} className={"dash-choice" + (from === option.value ? " is-chosen" : "")}>
        <input type="radio" name="dash-start-from" value={option.value} checked={from === option.value} onChange={() => choose(option.value)}/>
        <span><b>{option.label}</b><small>{option.hint}</small></span></label>)}
    </fieldset>
    <label>Show in<select value={mode} onChange={event => setMode(event.target.value as DashboardMode)} aria-label="Mode for the new layout">{DASHBOARD_MODES.map(item => <option key={item.id} value={item.id}>{item.label} mode</option>)}</select></label>
    <div className="dash-row-actions"><button type="submit" className="primary-action">Create layout</button><button type="button" className="quiet-action" onClick={onCancel}>Cancel</button></div>
    <small className="dash-fine">The new layout is saved straight away and shown. {DEFAULT_PRESET.name} is the NORTHSTAR default.</small>
  </form>;
}
