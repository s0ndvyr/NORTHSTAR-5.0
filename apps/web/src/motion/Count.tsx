import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { EASE_OUT, MOTION } from "../domain/motion";
import { motionMs, springCurve } from "./motion-hooks";

const reducedMotion = () => typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/**
 * A number that shows its changes (5.0.6.6 motion engine, docs/5.0.6/MOTION-5.0.6.6.md). The first render shows the value
 * at once. A later change rolls the new number in from the direction of the change (up when it grows) with the spring
 * easing; a change of ten or more also counts through the steps in 420 ms. Reduced motion: the new value appears at once
 * with a short fade. Presentational only: the value itself is never delayed for logic, and the text settles within half a
 * second.
 */
export function Count({ value }: { value: number }) {
  const [shown, setShown] = useState(value);
  const shownRef = useRef(value);
  const element = useRef<HTMLDataElement>(null);
  const previous = useRef(value);

  useLayoutEffect(() => {
    const before = previous.current;
    previous.current = value;
    const node = element.current;
    if (before === value || !node || typeof node.animate !== "function") return;
    node.animate(reducedMotion()
      ? [{ opacity: 0.4 }, { opacity: 1 }]
      : [{ translate: `0 ${value > before ? 0.4 : -0.4}em`, opacity: 0 }, { translate: "0 0", opacity: 1 }],
    { duration: reducedMotion() ? MOTION.reduced : motionMs("slow"), easing: reducedMotion() ? EASE_OUT : springCurve() });
  }, [value]);

  useEffect(() => {
    const start = shownRef.current;
    if (start === value) return;
    const settle = () => { shownRef.current = value; setShown(value); };
    if (Math.abs(value - start) < 10 || reducedMotion() || !Number.isFinite(start)) { settle(); return; }
    const began = performance.now();
    let frame = requestAnimationFrame(function tick(now) {
      const progress = Math.min(1, (now - began) / 420);
      const current = Math.round(start + (value - start) * (1 - Math.pow(1 - progress, 3)));
      shownRef.current = current;
      setShown(current);
      if (progress < 1) frame = requestAnimationFrame(tick);
    });
    return () => { cancelAnimationFrame(frame); shownRef.current = value; };
  }, [value]);

  return <data ref={element} value={value} className="ns-count">{shown}</data>;
}
