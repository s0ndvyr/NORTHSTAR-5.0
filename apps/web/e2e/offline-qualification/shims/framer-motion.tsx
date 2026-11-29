// QUALIFICATION STAND-IN for framer-motion. It does not animate, but it models the one behaviour A-1 on e17c252 showed
// matters for NS-UX-003: framer-motion 12 under `reducedMotion="user"` does not animate transforms, yet still APPLIES
// them. A motion element is drawn with its `initial` x/y for one frame, then with its `animate` x/y. So J34 fails here
// exactly as it failed with the real library whenever a route transition carries a transform under reduced motion.
// Not modelled: opacity, exit animations (AnimatePresence renders children directly), layout, gestures. Only CI or A-1
// with the real library is evidence for those.
import { createElement, forwardRef, useEffect, useState, type ReactNode } from "react";
const DROP = new Set(["initial", "animate", "exit", "transition", "layout", "layoutId", "whileHover", "whileTap", "whileInView", "variants"]);
type Target = { x?: number; y?: number } | undefined;
const toTransform = (target: Target) => (target && (target.x || target.y) ? `translate(${target.x ?? 0}px, ${target.y ?? 0}px)` : undefined);
const cache: Record<string, unknown> = {};
function make(tag: string) {
  return forwardRef<unknown, Record<string, unknown>>((props, ref) => {
    const [entered, setEntered] = useState(false);
    useEffect(() => { const id = requestAnimationFrame(() => setEntered(true)); return () => cancelAnimationFrame(id); }, []);
    const transform = toTransform((entered ? props.animate : props.initial) as Target);
    const rest = Object.fromEntries(Object.entries(props).filter(([k]) => !DROP.has(k)));
    const style = transform ? { ...(props.style as object | undefined), transform } : props.style;
    return createElement(tag, { ...rest, style, ref });
  });
}
export const motion = new Proxy({}, { get: (_t, tag: string) => (cache[tag] ??= make(tag)) }) as Record<string, React.ComponentType<Record<string, unknown>>>;
export function AnimatePresence({ children }: { children?: ReactNode; mode?: string }) { return <>{children}</>; }
/** Pass-through. framer-motion's own reduced-motion handling is not modelled beyond the transform behaviour above. */
export function MotionConfig({ children }: { children?: ReactNode; reducedMotion?: "user" | "always" | "never" }) { return <>{children}</>; }
/** As framer-motion: the user's prefers-reduced-motion setting, kept current. */
export function useReducedMotion(): boolean | null {
  const query = typeof matchMedia === "function" ? matchMedia("(prefers-reduced-motion: reduce)") : null;
  const [reduce, setReduce] = useState(query ? query.matches : null);
  useEffect(() => { if (!query) return; const update = () => setReduce(query.matches); query.addEventListener("change", update); return () => query.removeEventListener("change", update); }, []);
  return reduce;
}
