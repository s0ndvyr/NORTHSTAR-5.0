import { describe, expect, it } from "vitest";
import { MOTION, SPRINGS, flipOffset, resized, springEasing } from "./motion";
import { routeKey } from "./route-transition";

const points = (easing: string) => easing.slice("linear(".length, -1).split(", ").map(Number);

describe("5.0.6.2 motion foundation: spring easing", () => {
  it("starts at 0, ends exactly at 1, and settles within the slow duration budget", () => {
    for (const spring of Object.values(SPRINGS)) {
      const { easing, duration } = springEasing(spring);
      const values = points(easing);
      expect(values[0]).toBe(0);
      expect(values.at(-1)).toBe(1);
      expect(values).toHaveLength(33);
      expect(duration).toBeGreaterThan(MOTION.fast);
      expect(duration).toBeLessThan(1000);
    }
  });
  it("snappy overshoots a little (spring-like) but never more than 10%", () => {
    const values = points(springEasing(SPRINGS.snappy).easing);
    expect(Math.max(...values)).toBeGreaterThan(1);
    expect(Math.max(...values)).toBeLessThan(1.1);
  });
  it("a stiffer spring settles sooner; heavy damping does not overshoot", () => {
    expect(springEasing({ stiffness: 800, damping: 40 }).duration).toBeLessThan(springEasing({ stiffness: 200, damping: 20 }).duration);
    expect(Math.max(...points(springEasing({ stiffness: 200, damping: 60 }).easing))).toBeLessThanOrEqual(1);
  });
  it("is a valid CSS linear() function with monotonic sample times", () => {
    expect(springEasing(SPRINGS.gentle).easing).toMatch(/^linear\((-?\d+(\.\d+)?, )+1\)$/);
  });
  it("rejects impossible springs instead of looping or returning NaN", () => {
    expect(() => springEasing({ stiffness: 0, damping: 10 })).toThrow(RangeError);
    expect(() => springEasing({ stiffness: 100, damping: -1 })).toThrow(RangeError);
    expect(() => springEasing({ stiffness: 100, damping: 10, mass: 0 })).toThrow(RangeError);
  });
});

describe("5.0.6.2 motion foundation: FLIP geometry", () => {
  const box = (left: number, top: number, width = 100, height = 50) => ({ left, top, width, height });
  it("returns how far to push an element back to where it was", () => {
    expect(flipOffset(box(10, 200), box(310, 20))).toEqual({ x: -300, y: 180 });
  });
  it("treats sub-pixel jitter as no movement", () => {
    expect(flipOffset(box(10, 20), box(10.3, 19.6))).toBeNull();
  });
  it("detects a size change separately from a move", () => {
    expect(resized(box(0, 0, 100, 50), box(0, 0, 210, 50))).toBe(true);
    expect(resized(box(0, 0, 100, 50), box(40, 0, 100.4, 50))).toBe(false);
  });
});

describe("5.0.6.2 routeKey: course tabs share one page, everything else re-enters", () => {
  it("keys the six tabs of one course together", () => {
    for (const tab of ["overview", "work", "calendar", "grades", "materials", "notes"]) expect(routeKey(`/courses/bio-112/${tab}`)).toBe("/courses/bio-112");
    expect(routeKey("/courses/bio-112/notes/")).toBe("/courses/bio-112");
  });
  it("keeps different courses and other routes distinct", () => {
    expect(routeKey("/courses/bio-112/work")).not.toBe(routeKey("/courses/eng-204/work"));
    for (const path of ["/", "/courses", "/courses/bio-112", "/assignments/a-bio-06", "/calendar", "/settings/developer"]) expect(routeKey(path)).toBe(path);
  });
});
