import { useEffect, useState } from "react";
import { momentAt, type SchoolSchedule } from "../../domain/school-schedule";
import { localTimeZone } from "../../domain/timezone";

/**
 * 5.0.7 live time for countdowns. Only the component that shows seconds ticks (once a second, aligned to the second);
 * the dashboard, the calendar and every other screen are never re-rendered by it. The timer stops while the page is
 * hidden and catches up when it is shown again.
 */
export function useTick(intervalMs = 1000): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    let timer = 0;
    const schedule = () => { timer = window.setTimeout(() => { setNow(Date.now()); schedule(); }, intervalMs - (Date.now() % intervalMs) + 5); };
    const onVisible = () => { if (document.visibilityState === "visible") { window.clearTimeout(timer); setNow(Date.now()); schedule(); } else window.clearTimeout(timer); };
    schedule();
    document.addEventListener("visibilitychange", onVisible);
    return () => { window.clearTimeout(timer); document.removeEventListener("visibilitychange", onVisible); };
  }, [intervalMs]);
  return now;
}

/** The schedule at this second (current and next period, countdowns), for one live component. */
export function useScheduleMoment(schedule: SchoolSchedule, intervalMs = 1000) {
  const now = useTick(intervalMs);
  return momentAt(schedule, now, localTimeZone());
}

/** 1:05:09 / 5:09 / 0:09 for a countdown in seconds. */
export function countdown(seconds: number | null): string {
  if (seconds === null || seconds < 0) return "—";
  const h = Math.floor(seconds / 3600), m = Math.floor((seconds % 3600) / 60), s = seconds % 60;
  return h ? `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}` : `${m}:${String(s).padStart(2, "0")}`;
}
