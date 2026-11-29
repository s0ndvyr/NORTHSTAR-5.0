import { describe, expect, it } from "vitest";
import { MOVING_PROPERTIES, routeTransition } from "./route-transition";

const keysOf = (value: object) => Object.keys(value);

describe("route transition (NS-UX-003; A-1 on e17c252)", () => {
  it("contains no transform at all when the user asks for reduced motion: not initial, not animate, not exit", () => {
    const reduced = routeTransition(true);
    for (const phase of [reduced.initial, reduced.animate, reduced.exit]) {
      expect(keysOf(phase).filter(key => (MOVING_PROPERTIES as readonly string[]).includes(key))).toEqual([]);
    }
    // The A-1 failure: y 7 on entry and y -5 on exit were applied (not animated) under reduced motion.
    expect(["initial", "animate", "exit"].map(phase => "y" in reduced[phase as "initial"])).toEqual([false, false, false]);
  });

  it("keeps an opacity-only fade under reduced motion, ending fully visible", () => {
    const reduced = routeTransition(true);
    expect([reduced.initial.opacity, reduced.animate.opacity, reduced.exit.opacity]).toEqual([0, 1, 0]);
    expect(reduced.transition.duration <= 0.2).toBe(true);
  });

  it("without reduced motion keeps the small vertical slide, settling at y 0", () => {
    const full = routeTransition(false);
    expect(full.initial).toEqual({ opacity: 0, y: 7 });
    expect(full.animate).toEqual({ opacity: 1, y: 0 });
    expect(full.exit).toEqual({ opacity: 0, y: -5 });
  });
});
