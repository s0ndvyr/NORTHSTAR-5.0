import { useEffect, useRef, useState, type ReactNode } from "react";
import { X } from "lucide-react";
import type { AcademicSnapshot, RecordSource } from "../domain/academic";

/** A local-workspace command (academic-repository): returns the same snapshot when the input is not valid. */
export type LocalCommand = (snapshot: AcademicSnapshot) => AcademicSnapshot;
export interface LocalWorkspace {
  /** The stored local workspace (commands are checked against it before they are applied). */
  local: AcademicSnapshot;
  /** Applies a command; returns false (and changes nothing) when the command rejected the input. */
  apply: (command: LocalCommand) => boolean;
}

export const originLabel = (source?: RecordSource) => source === "canvas" ? "CANVAS" : source === "northstar" ? "PERSONAL" : "DEMO";

/**
 * Sheet dialog (iPad-first: slides in from the side on wide screens, from the bottom on narrow ones). Focus moves into it
 * on open, Escape closes it, and focus returns to the control that opened it.
 */
export function Sheet({ title, eyebrow, onClose, children, label, wide }: { title: string; eyebrow?: string; onClose: () => void; children: ReactNode; label?: string; wide?: boolean }) {
  const ref = useRef<HTMLElement>(null);
  const opener = useRef<HTMLElement | null>(typeof document !== "undefined" ? document.activeElement as HTMLElement | null : null);
  // 5.0.4.2: the latest onClose is read through a ref, so a parent re-render (a new callback) does not re-run the
  // effect below, which would move focus back to the title and scroll the sheet to the top while it is in use.
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    const element = ref.current;
    element?.querySelector<HTMLElement>("h2")?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") { event.stopPropagation(); close.current(); }
      if (event.key !== "Tab" || !element) return;
      const focusable = Array.from(element.querySelectorAll<HTMLElement>('a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])'));
      if (!focusable.length) return;
      const first = focusable[0], last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    };
    element?.addEventListener("keydown", onKey);
    const previous = opener.current;
    return () => { element?.removeEventListener("keydown", onKey); if (previous && document.contains(previous)) previous.focus(); };
  }, []);
  return <div className="sheet-layer">
    <div className="sheet-backdrop" onClick={onClose} aria-hidden="true"/>
    <section ref={ref} className={"sheet panel" + (wide ? " sheet-wide" : "")} role="dialog" aria-modal="true" aria-label={label ?? title}>
      <div className="panel-head"><div>{eyebrow && <span className="eyebrow">{eyebrow}</span>}<h2 tabIndex={-1}>{title}</h2></div><button type="button" className="icon-action" aria-label="Close" onClick={onClose}><X size={17}/></button></div>
      {children}
    </section>
  </div>;
}

/** The user's reduced-motion preference, kept current when it changes (replaces framer-motion's useReducedMotion, 5.0.4). */
export function usePrefersReducedMotion(): boolean {
  const query = "(prefers-reduced-motion: reduce)";
  const [reduce, setReduce] = useState(() => typeof window !== "undefined" && typeof window.matchMedia === "function" && window.matchMedia(query).matches);
  useEffect(() => {
    if (typeof window.matchMedia !== "function") return;
    const media = window.matchMedia(query);
    const onChange = () => setReduce(media.matches);
    media.addEventListener("change", onChange);
    return () => media.removeEventListener("change", onChange);
  }, []);
  return reduce;
}

/** Horizontal swipe (touch or Apple Pencil) on a region: left = next, right = previous. Mouse drags are ignored. */
export function useSwipe(onSwipe: (direction: 1 | -1) => void) {
  const start = useRef<{ x: number; y: number; id: number } | null>(null);
  return {
    onPointerDown: (event: React.PointerEvent) => { if (event.pointerType !== "mouse") start.current = { x: event.clientX, y: event.clientY, id: event.pointerId }; },
    onPointerUp: (event: React.PointerEvent) => {
      const origin = start.current; start.current = null;
      if (!origin || origin.id !== event.pointerId) return;
      const dx = event.clientX - origin.x, dy = event.clientY - origin.y;
      if (Math.abs(dx) > 70 && Math.abs(dy) < 50) onSwipe(dx < 0 ? 1 : -1);
    },
    onPointerCancel: () => { start.current = null; },
  };
}
