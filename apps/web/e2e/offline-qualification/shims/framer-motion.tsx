// QUALIFICATION STAND-IN for framer-motion: renders the element without animation.
import { createElement, forwardRef, type ReactNode } from "react";
const DROP = new Set(["initial", "animate", "exit", "transition", "layout", "layoutId", "whileHover", "whileTap", "whileInView", "variants"]);
const cache: Record<string, unknown> = {};
export const motion = new Proxy({}, { get: (_t, tag: string) => cache[tag] ??= forwardRef<unknown, Record<string, unknown>>((props, ref) => createElement(tag, { ...Object.fromEntries(Object.entries(props).filter(([k]) => !DROP.has(k))), ref })) }) as Record<string, React.ComponentType<Record<string, unknown>>>;
export function AnimatePresence({ children }: { children?: ReactNode; mode?: string }) { return <>{children}</>; }
/** Pass-through only. It cannot show whether the real library honours reducedMotion; that needs CI with framer-motion. */
export function MotionConfig({ children }: { children?: ReactNode; reducedMotion?: "user" | "always" | "never" }) { return <>{children}</>; }
