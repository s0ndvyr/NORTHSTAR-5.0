/**
 * Route-change animation for the workspace <main> element (NS-UX-003).
 *
 * A-1 on e17c252 (2026-11-29) found that with `MotionConfig reducedMotion="user"` the real framer-motion 12 does not
 * animate transforms, but it still APPLIES the transform values: the entering page was drawn 7px low for its first
 * frame and the leaving page jumped to -5px for the 0.18s exit fade. Those jumps are motion. When the user asks for
 * reduced motion the transition therefore contains no transform at all, only an opacity fade (not motion under
 * WCAG 2.3.3).
 *
 * 5.0.4: framer-motion was removed (126 KiB raw of the 800 KiB bundle budget, used only here). App.tsx applies the
 * `initial` → `animate` values as a CSS enter animation (`.route-enter` in dashboard-504.css) with the same duration;
 * the leaving page is removed at once (no exit fade), so the new route is never rendered twice (R-501-05).
 */
export interface RouteTransition {
  initial: { opacity: number; y?: number };
  animate: { opacity: number; y?: number };
  exit: { opacity: number; y?: number };
  transition: { duration: number };
}

export function routeTransition(reduceMotion: boolean): RouteTransition {
  if (reduceMotion) return { initial: { opacity: 0 }, animate: { opacity: 1 }, exit: { opacity: 0 }, transition: { duration: 0.12 } };
  return { initial: { opacity: 0, y: 7 }, animate: { opacity: 1, y: 0 }, exit: { opacity: 0, y: -5 }, transition: { duration: 0.18 } };
}

/** Property names that move an element; none may appear in the reduced-motion transition. */
export const MOVING_PROPERTIES = ["x", "y", "z", "scale", "scaleX", "scaleY", "rotate", "rotateX", "rotateY", "rotateZ", "skew", "skewX", "skewY", "translateX", "translateY", "transform"] as const;

/**
 * 5.0.6.2: the key of the routed <main> element. The six tabs of one course share a key, so switching tabs keeps the
 * course header in place and only the tab panel enters (CourseWorkspace); every other path change still re-enters the
 * whole page. Paths that are not course tabs are returned unchanged.
 */
export function routeKey(pathname: string): string {
  const match = pathname.match(/^\/courses\/([^/]+)\/[^/]+\/?$/);
  return match ? "/courses/" + match[1] : pathname;
}
