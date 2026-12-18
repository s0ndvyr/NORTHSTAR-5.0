import { useCallback, useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Check } from "lucide-react";

/**
 * A button that opens a small menu next to it (Phase 5.0.4.2: card actions, layout actions). The menu is rendered in
 * the app's root element (so a card's clipping cannot cut it off and the theme still applies) and follows the WAI-ARIA
 * menu button pattern: Enter, Space or ArrowDown open it on the first item; ArrowUp / ArrowDown / Home / End move;
 * Escape or Tab close it and focus returns to the button. A tap outside closes it. Finger, Apple Pencil and mouse use
 * the same pointer path.
 */
export type MenuEntry =
  | { kind: "item"; label: string; onSelect: () => void; disabled?: boolean; danger?: boolean; icon?: ReactNode; hint?: string }
  | { kind: "radio"; label: string; checked: boolean; onSelect: () => void }
  | { kind: "group"; label: string }
  | { kind: "separator" };

export function MenuButton({ label, menuLabel, className, children, entries, title }: { label: string; menuLabel: string; className?: string; children: ReactNode; entries: readonly MenuEntry[]; title?: string }) {
  const [open, setOpen] = useState(false);
  const [position, setPosition] = useState<{ top: number; left: number } | null>(null);
  const button = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const focusFirst = useRef<"first" | "last">("first");
  const close = useCallback((returnFocus: boolean) => { setOpen(false); setPosition(null); if (returnFocus) button.current?.focus(); }, []);
  const items = () => Array.from(menu.current?.querySelectorAll<HTMLElement>('[role^="menuitem"]:not([aria-disabled="true"])') ?? []);

  // Place the menu below the button (above when there is no room), inside the viewport with an 8 px margin.
  useLayoutEffect(() => {
    if (!open || !button.current || !menu.current) return;
    const anchor = button.current.getBoundingClientRect();
    const box = menu.current.getBoundingClientRect();
    const margin = 8;
    const below = anchor.bottom + 6;
    const top = below + box.height <= window.innerHeight - margin ? below : Math.max(margin, anchor.top - 6 - box.height);
    const left = Math.min(Math.max(margin, anchor.right - box.width), window.innerWidth - margin - box.width);
    setPosition({ top, left });
  }, [open]);
  useEffect(() => {
    if (!open || !position) return;
    const list = items();
    (focusFirst.current === "last" ? list.at(-1) : list[0])?.focus();
  }, [open, position]);
  useEffect(() => {
    if (!open) return;
    const outside = (event: PointerEvent) => { const target = event.target as Node; if (!menu.current?.contains(target) && !button.current?.contains(target)) close(false); };
    const away = () => close(false);
    // Close on scroll only when the page has really scrolled. A scroll event just after opening (the end of a momentum
    // scroll on iPad, or bringing the button into view) must not shut the menu, and neither may the button's own small
    // movement while its card is still finishing its entrance animation after a layout switch (5.0.6.5: measuring the
    // button's position closed the menu under a slow device or a busy test machine; J90).
    const main = document.querySelector("main");
    const start = main ? { top: main.scrollTop, left: main.scrollLeft } : null;
    const scrolled = () => { if (!main || !start || Math.abs(main.scrollTop - start.top) > 2 || Math.abs(main.scrollLeft - start.left) > 2) close(false); };
    window.addEventListener("pointerdown", outside, true);
    window.addEventListener("resize", away);
    main?.addEventListener("scroll", scrolled, { passive: true });
    return () => { window.removeEventListener("pointerdown", outside, true); window.removeEventListener("resize", away); main?.removeEventListener("scroll", scrolled); };
  }, [open, close]);

  const onButtonKey = (event: ReactKeyboardEvent) => {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") { event.preventDefault(); focusFirst.current = event.key === "ArrowUp" ? "last" : "first"; setOpen(true); }
  };
  const onMenuKey = (event: ReactKeyboardEvent) => {
    const list = items();
    const index = list.indexOf(document.activeElement as HTMLElement);
    const go = (next: number) => { event.preventDefault(); list[(next + list.length) % list.length]?.focus(); };
    if (event.key === "ArrowDown") go(index + 1);
    else if (event.key === "ArrowUp") go(index - 1);
    else if (event.key === "Home") go(0);
    else if (event.key === "End") go(list.length - 1);
    else if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); close(true); }
    else if (event.key === "Tab") close(false);
  };
  const choose = (entry: Extract<MenuEntry, { onSelect: () => void }>) => { if (entry.kind === "item" && entry.disabled) return; close(true); entry.onSelect(); };
  const root = typeof document !== "undefined" ? document.querySelector(".app") ?? document.body : null;
  const menuId = useRef("menu-" + Math.random().toString(36).slice(2, 10)).current;

  return <>
    <button ref={button} type="button" className={className ?? "icon-action"} aria-label={label} title={title ?? label} aria-haspopup="menu" aria-expanded={open} aria-controls={open ? menuId : undefined}
      onClick={() => { focusFirst.current = "first"; if (open) close(false); else setOpen(true); }} onKeyDown={onButtonKey}>{children}</button>
    {open && root && createPortal(<div ref={menu} id={menuId} className="ns-menu" role="menu" aria-label={menuLabel} tabIndex={-1} onKeyDown={onMenuKey}
      style={position ? { top: position.top, left: position.left } : { top: 0, left: 0, visibility: "hidden" }}>
      {entries.map((entry, index) => {
        if (entry.kind === "separator") return <div key={index} className="ns-menu-sep" role="separator"/>;
        if (entry.kind === "group") return <div key={index} className="ns-menu-group" role="presentation">{entry.label}</div>;
        if (entry.kind === "radio") return <button key={index} type="button" role="menuitemradio" aria-checked={entry.checked} tabIndex={-1} className="ns-menu-item" onClick={() => choose(entry)}>
          <span className="ns-menu-check" aria-hidden="true">{entry.checked && <Check size={13}/>}</span>{entry.label}</button>;
        return <button key={index} type="button" role="menuitem" tabIndex={-1} aria-disabled={entry.disabled || undefined} className={"ns-menu-item" + (entry.danger ? " is-danger" : "")} onClick={() => choose(entry)}>
          <span className="ns-menu-check" aria-hidden="true">{entry.icon}</span><span>{entry.label}{entry.hint && <small>{entry.hint}</small>}</span></button>;
      })}
    </div>, root)}
  </>;
}
