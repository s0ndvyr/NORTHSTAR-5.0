import { useMemo, useState } from "react";
import { Eye, Plus, Repeat2, Search, Star } from "lucide-react";
import { SIZE_LABELS, WIDGET_CATEGORIES, defaultConfig, searchWidgets, widgetDefinition, type WidgetCategory, type WidgetSize } from "../../domain/dashboard-widgets";
import { loadCardLibrary, saveCardLibrary, toggleFavorite, withRecent, type CardLibraryPrefs } from "../../domain/dashboard-storage";
import type { WidgetContext } from "../../domain/dashboard-data";
import { WidgetArt } from "./WidgetArt";
import { WidgetBody, WidgetBoundary } from "./widgets";
import { LIMITS, canReplaceWith, replacementSize, suggestSize, type DashboardLayout, type WidgetInstance } from "../../domain/dashboard-model";
import { Sheet } from "../shared";

/**
 * The card library (Phase 5.0.4.2), in a sheet over the dashboard: search, categories, a preview, what each card shows
 * and where its data comes from. Adding keeps the sheet open (several cards can be added in a row); the size offered
 * first is the one that fills the space at the end of the dashboard. Replacing shows, for each card, the size it will
 * take in the replaced card's place, and closes when done.
 */
export type PickerTarget = { kind: "add" } | { kind: "replace"; instance: WidgetInstance; title: string };

export function CardPicker({ target, layout, columns, ctx, onAdd, onReplace, onClose }: {
  target: PickerTarget; layout: DashboardLayout; columns: number; ctx: WidgetContext;
  onAdd: (type: string, size: WidgetSize) => void; onReplace: (type: string) => void; onClose: () => void;
}) {
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<WidgetCategory | "all" | "favorites" | "recent">("all");
  // 5.0.6.5: favorites and recently added cards (dashboard-storage.ts, inventory §19), and a live preview of a card.
  const [prefs, setPrefs] = useState<CardLibraryPrefs>(() => loadCardLibrary(type => widgetDefinition(type) !== undefined));
  const [preview, setPreview] = useState<string | null>(null);
  const update = (next: CardLibraryPrefs) => { setPrefs(next); saveCardLibrary(next); };
  const [sizes, setSizes] = useState<Record<string, WidgetSize>>({});
  const [added, setAdded] = useState<string[]>([]);
  const results = useMemo(() => {
    if (category !== "favorites" && category !== "recent") return searchWidgets(query, category);
    const order = category === "favorites" ? prefs.favorites : prefs.recent;
    const found = searchWidgets(query, "all");
    return order.map(type => found.find(item => item.type === type)).filter((item): item is NonNullable<typeof item> => Boolean(item));
  }, [query, category, prefs]);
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
          {[{ id: "all" as const, label: "All" }, ...(prefs.favorites.length ? [{ id: "favorites" as const, label: "★ Favorites" }] : []), ...(prefs.recent.length ? [{ id: "recent" as const, label: "Recent" }] : []), ...WIDGET_CATEGORIES].map(item => <button key={item.id} type="button" aria-pressed={category === item.id} onClick={() => setCategory(item.id)}>{item.label}</button>)}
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
              <WidgetArt type={definition.type} name={definition.name}/>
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
            <WidgetArt type={definition.type} name={definition.name}/>
            <div className="dash-lib-head"><div><b>{definition.name}</b><small className="dash-cat-label">{category}{definition.multiple ? " · can add several" : ""}</small></div>
              <button type="button" className="icon-action" aria-pressed={prefs.favorites.includes(definition.type)} aria-label={"Favorite: " + definition.name} onClick={() => update(toggleFavorite(prefs, definition.type))}><Star size={14} fill={prefs.favorites.includes(definition.type) ? "currentColor" : "none"}/></button></div>
            <p>{definition.description}</p>
            <small className="dash-fine">Data: {definition.sources.join("; ")}</small>
            <button type="button" className="quiet-action dash-lib-preview" aria-expanded={preview === definition.type} aria-label={"Preview " + definition.name} onClick={() => setPreview(current => current === definition.type ? null : definition.type)}><Eye size={13}/>{preview === definition.type ? "Hide preview" : "Preview"}</button>
            {preview === definition.type && <div className="dash-lib-live" aria-label={definition.name + " preview with your data"}><WidgetBoundary name={definition.name} resetKey={definition.type}><WidgetBody type={definition.type} ctx={ctx} config={defaultConfig(definition)} showSources update={() => undefined}/></WidgetBoundary></div>}
            <div className="dash-lib-add">
              <select aria-label={"Size for " + definition.name} value={size} onChange={event => setSizes(current => ({ ...current, [definition.type]: event.target.value as WidgetSize }))}>
                {definition.sizes.map(option => <option key={option} value={option}>{SIZE_LABELS[option]}</option>)}</select>
              <button type="button" className="primary-action" disabled={blocked} aria-label={"Add " + definition.name}
                onClick={() => { onAdd(definition.type, size); setAdded(current => [...current, definition.name]); update(withRecent(prefs, definition.type)); }}>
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
