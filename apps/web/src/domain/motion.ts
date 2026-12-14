/**
 * NORTHSTAR 5.0.6.2 motion foundation: shared timing, a damped-spring easing generator and FLIP geometry.
 * In-house, no animation library (docs/5.0.6/MOTION-FOUNDATION-5.0.6.2.md). Pure functions; the DOM side is
 * src/motion/motion-hooks.ts and the CSS side is the --ns-motion-* / --ns-ease-* tokens in src/tokens.css.
 *
 * Reduced motion (prefers-reduced-motion: reduce) never moves anything: positions, sizes and scales change at once,
 * and the feedback is carried by a short opacity or colour change instead (MOTION.reduced).
 */

/** Durations in milliseconds. The CSS tokens --ns-motion-fast/base/slow carry the same values. */
export const MOTION = { fast: 140, base: 200, slow: 320, reduced: 120 } as const;

/** Fallback for browsers without CSS linear() (and the reduced-motion curve): a fast ease-out. */
export const EASE_OUT = "cubic-bezier(.2,.8,.25,1)";
/** Fallback spring-like curve when linear() is unavailable (one small overshoot). */
export const EASE_SPRING_FALLBACK = "cubic-bezier(.2,.9,.3,1.12)";

export interface Spring { stiffness: number; damping: number; mass?: number }

/** "snappy": card and indicator movement (about 6% overshoot); "gentle": larger surfaces. */
export const SPRINGS = {
  snappy: { stiffness: 420, damping: 30 },
  gentle: { stiffness: 260, damping: 28 },
} as const satisfies Record<string, Spring>;

/**
 * Simulates a unit damped spring from 0 to 1 (semi-implicit Euler, 1 ms steps) and returns the time it takes to settle
 * and a CSS `linear()` easing sampled evenly over that time. The curve may overshoot 1; it always ends exactly at 1.
 */
export function springEasing(spring: Spring, samples = 32): { easing: string; duration: number } {
  if (!(spring.stiffness > 0) || !(spring.damping > 0) || (spring.mass !== undefined && !(spring.mass > 0))) throw new RangeError("spring needs positive stiffness, damping and mass");
  const mass = spring.mass ?? 1;
  const trace: number[] = [0];
  let position = 0, velocity = 0;
  for (let step = 1; step <= 3000; step++) {
    const force = -spring.stiffness * (position - 1) - spring.damping * velocity;
    velocity += (force / mass) / 1000;
    position += velocity / 1000;
    trace.push(position);
    if (Math.abs(1 - position) < 0.001 && Math.abs(velocity) < 0.01) break;
  }
  const last = trace.length - 1;
  const points: string[] = [];
  for (let i = 0; i <= samples; i++) points.push(i === samples ? "1" : String(Math.round(trace[Math.round((i / samples) * last)] * 1000) / 1000));
  return { easing: "linear(" + points.join(", ") + ")", duration: last };
}

export interface Box { left: number; top: number; width: number; height: number }

/**
 * How far an element must be pushed back (in px) so that it appears where it was before a layout change; null when it
 * did not visibly move. Sub-pixel jitter (under half a pixel) is not movement.
 */
export function flipOffset(previous: Box, next: Box): { x: number; y: number } | null {
  const x = previous.left - next.left, y = previous.top - next.top;
  return Math.abs(x) < 0.5 && Math.abs(y) < 0.5 ? null : { x, y };
}

/** True when the element changed size by at least one pixel in either direction (a resize, not a move). */
export function resized(previous: Box, next: Box): boolean {
  return Math.abs(previous.width - next.width) >= 1 || Math.abs(previous.height - next.height) >= 1;
}
