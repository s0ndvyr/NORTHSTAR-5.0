import { useCallback, useEffect, useLayoutEffect, useRef, type RefObject } from "react";
import { EASE_OUT, MOTION, SPRINGS, flipOffset, resized, springEasing, type Box } from "../domain/motion";

/**
 * NORTHSTAR 5.0.6.2 motion foundation, DOM side (docs/5.0.6/MOTION-FOUNDATION-5.0.6.2.md). Web Animations and CSS only;
 * no animation library. Everything here is presentational: it never changes layout state, focus or input handling.
 */

const SNAPPY = springEasing(SPRINGS.snappy);

function supportsLinearEasing(): boolean {
  return typeof CSS !== "undefined" && typeof CSS.supports === "function" && CSS.supports("transition-timing-function", "linear(0, 1)");
}

/** The easing used for spring movement: a sampled damped spring where linear() exists (Safari 17.2+), else a bezier. */
export function springCurve(): string {
  return supportsLinearEasing() ? SNAPPY.easing : "var(--ns-ease-spring)";
}

/**
 * Called once at start-up (main.tsx): where the browser supports CSS linear(), --ns-ease-spring becomes the sampled
 * damped spring, so every CSS transition that uses the token springs the same way as the Web Animations below.
 */
export function installMotion(root: HTMLElement = document.documentElement): void {
  if (supportsLinearEasing()) root.style.setProperty("--ns-ease-spring", SNAPPY.easing);
}

/**
 * 5.0.6.8: the active Theme World's timing (--ns-motion-fast/base/slow; a world may change them, only when motion is not
 * reduced), so script-driven glides move with the same character as the world's CSS transitions. Falls back to MOTION.
 */
export function motionMs(kind: "fast" | "base" | "slow"): number {
  if (typeof document === "undefined" || typeof getComputedStyle !== "function") return MOTION[kind];
  const value = getComputedStyle(document.documentElement).getPropertyValue("--ns-motion-" + kind).trim();
  const ms = value.endsWith("ms") ? parseFloat(value) : value.endsWith("s") ? parseFloat(value) * 1000 : Number.NaN;
  return Number.isFinite(ms) && ms > 0 && ms <= 1000 ? ms : MOTION[kind];
}

function prefersReducedMotion(): boolean {
  return typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/** Offset of `element` from the offset root, ignoring transforms and running animations. */
function offsetOrigin(element: HTMLElement): { left: number; top: number } {
  let left = 0, top = 0;
  for (let node: HTMLElement | null = element; node; node = node.offsetParent as HTMLElement | null) { left += node.offsetLeft; top += node.offsetTop; }
  return { left, top };
}

/**
 * Layout box of `element` relative to `container`'s padding box, ignoring transforms and running animations. Both offset
 * chains are walked to the root and subtracted, because `container` need not be positioned (the dashboard grid is not):
 * until 5.0.6.2's qualification, the walk stopped only at `container` and so measured from the page instead.
 */
function layoutBox(element: HTMLElement, container: HTMLElement): Box {
  const item = offsetOrigin(element), origin = offsetOrigin(container);
  return { left: item.left - origin.left - container.clientLeft, top: item.top - origin.top - container.clientTop, width: element.offsetWidth, height: element.offsetHeight };
}

const FLIP_ID = "ns-flip";

/**
 * FLIP for a set of keyed items inside `container` (Dashboard Studio cards). After every commit where `signal`
 * changed, items that moved glide from their previous place to the new one with the spring easing; items that changed
 * size also settle with a short fade. With reduced motion nothing moves: moved or resized items get the fade only.
 *
 * `settle()` finishes running glides at once (call it when a drag starts, so the drag measures the final layout).
 * `exclude` names an item that is being dragged or resized right now: it is measured but never animated, so it stays
 * under the finger. `captureVisual(id, element)` records where an element is drawn right now (a dragged card at the moment it is
 * dropped), so its glide starts from under the finger instead of from its old slot.
 */
export function useFlip(container: RefObject<HTMLElement | null>, itemSelector: string, keyAttribute: string, signal: unknown, exclude: string | null = null) {
  const boxes = useRef(new Map<string, Box>());
  const measure = useCallback(() => {
    const root = container.current;
    const map = new Map<string, Box>();
    if (!root) return map;
    for (const element of root.querySelectorAll<HTMLElement>(itemSelector)) {
      const id = element.getAttribute(keyAttribute);
      if (id) map.set(id, layoutBox(element, root));
    }
    return map;
  }, [container, itemSelector, keyAttribute]);

  const settle = useCallback(() => {
    for (const element of container.current?.querySelectorAll<HTMLElement>(itemSelector) ?? []) {
      for (const animation of element.getAnimations()) if (animation.id === FLIP_ID) animation.finish();
    }
  }, [container, itemSelector]);

  const captureVisual = useCallback((id: string, element: HTMLElement) => {
    const root = container.current;
    if (!root) return;
    const outer = root.getBoundingClientRect(), inner = element.getBoundingClientRect();
    const previous = boxes.current.get(id);
    boxes.current.set(id, { left: inner.left - outer.left - root.clientLeft, top: inner.top - outer.top - root.clientTop, width: previous?.width ?? inner.width, height: previous?.height ?? inner.height });
  }, [container]);

  useLayoutEffect(() => {
    const root = container.current;
    if (!root) return;
    const previous = boxes.current;
    settle();
    const next = measure();
    const reduce = prefersReducedMotion();
    for (const element of root.querySelectorAll<HTMLElement>(itemSelector)) {
      const id = element.getAttribute(keyAttribute);
      const before = id ? previous.get(id) : undefined;
      const after = id ? next.get(id) : undefined;
      if (!before || !after || id === exclude || typeof element.animate !== "function") continue;
      const offset = flipOffset(before, after);
      const changedSize = resized(before, after);
      if (!offset && !changedSize) continue;
      const animation = reduce || !offset
        ? element.animate([{ opacity: 0.55 }, { opacity: 1 }], { duration: reduce ? MOTION.reduced : motionMs("base"), easing: EASE_OUT })
        : element.animate([{ translate: `${offset.x}px ${offset.y}px`, opacity: changedSize ? 0.7 : 1 }, { translate: "0px 0px", opacity: 1 }], { duration: motionMs("slow"), easing: springCurve() });
      animation.id = FLIP_ID;
    }
    boxes.current = next;
  }, [signal, exclude, container, itemSelector, keyAttribute, measure, settle]);

  // Window or container resizes move items without a commit; re-measure so the next glide starts from the right place.
  useEffect(() => {
    const root = container.current;
    if (!root || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => { boxes.current = measure(); });
    observer.observe(root);
    return () => observer.disconnect();
  }, [container, measure]);

  return { settle, captureVisual };
}

/**
 * A dragged element released where its layout will not change (dropped back on its own slot, or a cancelled drag)
 * glides from `from` (its drawn box before its drag transform was cleared) back into place; reduced motion: a fade.
 */
export function glideBack(element: HTMLElement, from: DOMRect): void {
  if (typeof element.animate !== "function") return;
  const to = element.getBoundingClientRect();
  const x = from.left - to.left, y = from.top - to.top;
  if (Math.abs(x) < 0.5 && Math.abs(y) < 0.5) return;
  const animation = prefersReducedMotion()
    ? element.animate([{ opacity: 0.55 }, { opacity: 1 }], { duration: MOTION.reduced, easing: EASE_OUT })
    : element.animate([{ translate: `${x}px ${y}px` }, { translate: "0px 0px" }], { duration: motionMs("slow"), easing: springCurve() });
  animation.id = FLIP_ID;
}

/**
 * Sliding selection indicator for a `.segmented` control: the active item (class "active" or aria-current="page") is
 * marked by one pill that glides between items (CSS: .segmented.has-indicator::before). The first placement and any
 * placement under reduced motion are instant; the item's own colour change remains the selection feedback.
 */
export function useSegmentIndicator(container: RefObject<HTMLElement | null>, activeKey: unknown) {
  const place = useCallback(() => {
    const root = container.current;
    if (!root) return;
    const active = root.querySelector<HTMLElement>(":scope > .active, :scope > [aria-current='page']");
    if (!active) { root.classList.remove("has-indicator"); return; }
    root.style.setProperty("--seg-x", active.offsetLeft + "px");
    root.style.setProperty("--seg-y", active.offsetTop + "px");
    root.style.setProperty("--seg-w", active.offsetWidth + "px");
    root.style.setProperty("--seg-h", active.offsetHeight + "px");
    if (!root.classList.contains("has-indicator")) {
      root.classList.add("has-indicator");
      requestAnimationFrame(() => root.classList.add("indicator-ready"));
    }
  }, [container]);
  useLayoutEffect(place, [place, activeKey]);
  useEffect(() => {
    const root = container.current;
    if (!root || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(place);
    observer.observe(root);
    for (const child of root.children) observer.observe(child);
    return () => observer.disconnect();
  }, [container, place]);
}
