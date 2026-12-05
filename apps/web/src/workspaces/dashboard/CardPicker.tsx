import { useMemo, useState } from "react";
import { Plus, Repeat2, Search } from "lucide-react";
import { SIZE_LABELS, WIDGET_CATEGORIES, searchWidgets, widgetDefinition, type WidgetCategory, type WidgetSize } from "../../domain/dashboard-widgets";
import { LIMITS, canReplaceWith, replacementSize, suggestSize, type DashboardLayout, type WidgetInstance } from "../../domain/dashboard-model";
import { Sheet } from "../shared";

/**
 * The card library (Phase 5.0.4.2), in a sheet over the dashboard: search, categories, a preview, what each card shows
 * and where its data comes from. Adding keeps the sheet open (several cards can be added in a row); the size offered
 * first is the one that fills the space at the end of the dashboard. Replacing shows, for each card, the size it will
 * take in the replaced card's place, and closes when done.
 */
export type PickerTarget = { kind: "add" } | { kind: "replace"; instance: WidgetInstance; title: string };

export function CardPicker({ target, layout, columns, onAdd, onReplace, onClose }: {
  target: PickerTarget; layout: DashboardLayout; columns: number;
  onAdd: (type: string, size: WidgetSize) => void; onReplace: (type: string) => void; onClose: () => void;
}) {
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<WidgetCategory | "all">("all");
  const [sizes, setSizes] = useState<Record<string, WidgetSize>>({});
  const [added, setAdded] = useState<string[]>([]);
  const results = useMemo(() => searchWidgets(query, category), [query, category]);
  const full = layout.widgets.length >= LIMITS.widgetsPerLayout;
  const replacing = target.kind === "replace" ? target : null;
  const index = replacing ? layout.widgets.findIndex(item => item.id === replacing.instance.id) : -1;

  return <Sheet title={replacing ? "Replace “" + replacing.title + "”" : "Add a card"} eyebrow="CARD LIBRARY" onClose={onClose} wide>
    <div className="dash-library">
      <p className="dash-fine">{replacing
        ? "Choose the card to put in its place. It keeps the position, and the size when the new card supports it. No other card changes."
        : "Cards are added at the end of your dashboard; move or resize them afterwards. They show live data from your workspace."}</p>
      <div className="dash-library-filter">
        <label className="dash-search"><Search size={14} aria-hidden="true"/><input type="search" value={query} onChange={event => setQuery(event.target.value)} placeholder="Search cards" aria-label="Search cards"/></label>
        <div className="dash-cats" role="group" aria-label="Card categories">
          {[{ id: "all" as const, label: "All" }, ...WIDGET_CATEGORIES].map(item => <button key={item.id} type="button" aria-pressed={category === item.id} onClick={() => setCategory(item.id)}>{item.label}</button>)}
        </div>
      </div>
      {!replacing && full && <p className="dash-fine" role="note">This layout has the maximum of {LIMITS.widgetsPerLayout} cards. Remove one to add another.</p>}
      {!replacing && added.length > 0 && <p className="dash-added" role="status">Added: {added.join(", ")}. They are at the end of your dashboard.</p>}
      {!results.length ? <p className="dash-empty">No cards match “{query}”.</p> : <ul className="dash-lib-grid">
        {results.map(definition => {
          const present = layout.widgets.some(item => item.type === definition.type);
          const category = WIDGET_CATEGORIES.find(item => item.id === definition.category)?.label;
          if (replacing) {
            const check = canReplaceWith(layout, replacing.instance.id, definition.type);
            const size = replacementSize(layout, index, replacing.instance.size, definition.type, columns) ?? definition.defaultSize;
            const note = !check.ok ? (check.reason === "same" ? "This is the current card" : "Already on this layout (one per layout)")
              : size === replacing.instance.size ? "Keeps the " + SIZE_LABELS[size].toLowerCase() + " size" : "Becomes " + SIZE_LABELS[size].toLowerCase() + " (" + SIZE_LABELS[replacing.instance.size].toLowerCase() + " is not available)";
            return <li key={definition.type} className={"dash-lib-card" + (check.ok ? "" : " is-unavailable")}>
              <div className={"dash-preview pv-" + definition.category} aria-hidden="true"><i/><i/><i/><i/></div>
              <div><b>{definition.name}</b><small className="dash-cat-label">{category}</small></div>
              <p>{definition.description}</p>
              <small className="dash-fine">Data: {definition.sources.join("; ")}</small>
              <small className="dash-fine dash-size-note">{note}</small>
              <button type="button" className="primary-action" disabled={!check.ok} aria-label={"Replace with " + definition.name} onClick={() => onReplace(definition.type)}><Repeat2 size={13}/> Use this card</button>
            </li>;
          }
          const blocked = full || (!definition.multiple && present);
          const size = sizes[definition.type] ?? suggestSize(layout, definition.type, columns) ?? definition.defaultSize;
          return <li key={definition.type} className={"dash-lib-card" + (blocked ? " is-unavailable" : "")}>
            <div className={"dash-preview pv-" + definition.category} aria-hidden="true"><i/><i/><i/><i/></div>
            <div><b>{definition.name}</b><small className="dash-cat-label">{category}{definition.multiple ? " · can add several" : ""}</small></div>
            <p>{definition.description}</p>
            <small className="dash-fine">Data: {definition.sources.join("; ")}</small>
            <div className="dash-lib-add">
              <select aria-label={"Size for " + definition.name} value={size} onChange={event => setSizes(current => ({ ...current, [definition.type]: event.target.value as WidgetSize }))}>
                {definition.sizes.map(option => <option key={option} value={option}>{SIZE_LABELS[option]}</option>)}</select>
              <button type="button" className="primary-action" disabled={blocked} aria-label={"Add " + definition.name}
                onClick={() => { onAdd(definition.type, size); setAdded(current => [...current, definition.name]); }}>
                <Plus size={13}/>{!definition.multiple && present ? "On this layout" : "Add"}</button>
            </div>
          </li>;
        })}
      </ul>}
      <div className="dash-sheet-foot"><button type="button" className="primary-action" onClick={onClose}>Done</button></div>
    </div>
  </Sheet>;
}

/** Name of a card type for messages. */
export const cardName = (type: string) => widgetDefinition(type)?.name ?? "Card";
