/**
 * NORTHSTAR 5.0.7 workload forecast (docs/5.0.7/ACADEMIC-INTELLIGENCE-5.0.7.md §Workload). A counting rule, not a
 * prediction: each open assignment due on a day adds its personal effort weight (light 1, moderate 2, heavy 3; unrated
 * counts 1 and is reported), and each exam adds 3. Official statuses come from the shared classification (coursework.ts);
 * the effort estimates are the student's own and are always labelled as such.
 */
import { addDays, daysBetween } from "./marking-periods";
import { isOpen, type CourseworkItem } from "./coursework";
import { EFFORT_WEIGHT, type Effort } from "./planner";

export const EXAM_WEIGHT = 3;
export type LoadLevel = "free" | "light" | "busy" | "heavy";
export interface ForecastDay { date: string; due: CourseworkItem[]; exams: { title: string; courseId?: string }[]; load: number; level: LoadLevel; unrated: number }
export interface ForecastRange { id: "today" | "3" | "7" | "14" | "period"; label: string; from: string; to: string; due: number; load: number; busiest: ForecastDay | null; byCourse: { courseId: string; name: string; due: number; load: number }[] }
export interface Forecast { days: ForecastDay[]; ranges: ForecastRange[]; missingNow: number; overdueNow: number; unratedTotal: number }

export function levelOf(load: number): LoadLevel { return load === 0 ? "free" : load <= 2 ? "light" : load <= 5 ? "busy" : "heavy"; }

/**
 * Day-by-day load from today through `horizonEnd` (inclusive; at most 120 days), and the standard ranges. Missing and
 * overdue work is counted separately ("outstanding now"), never spread over future days.
 */
export function forecast(items: readonly CourseworkItem[], exams: readonly { date: string; title: string; courseId?: string }[], effort: Readonly<Record<string, Effort>>, today: string, periodEnd: string | null): Forecast {
  const horizonEnd = periodEnd && periodEnd >= addDays(today, 14) ? periodEnd : addDays(today, 14);
  const length = Math.min(120, daysBetween(today, horizonEnd) + 1);
  const current = items.filter(item => item.scope === "current");
  const open = current.filter(item => isOpen(item) && item.dueDate && item.status !== "missing" && item.status !== "overdue");
  const days: ForecastDay[] = Array.from({ length }, (_, i) => {
    const date = addDays(today, i);
    const due = open.filter(item => item.dueDate === date);
    const dayExams = exams.filter(exam => exam.date === date);
    const unrated = due.filter(item => !effort[item.assignment.id]).length;
    const load = due.reduce((sum, item) => sum + (EFFORT_WEIGHT[effort[item.assignment.id]] ?? 1), 0) + dayExams.length * EXAM_WEIGHT;
    return { date, due, exams: dayExams.map(e => ({ title: e.title, courseId: e.courseId })), load, level: levelOf(load), unrated };
  });
  const range = (id: ForecastRange["id"], label: string, to: string): ForecastRange => {
    const inside = days.filter(day => day.date <= to);
    const courses = new Map<string, { courseId: string; name: string; due: number; load: number }>();
    for (const day of inside) for (const item of day.due) {
      const key = item.assignment.courseId; const entry = courses.get(key) ?? { courseId: key, name: item.course?.name ?? "Unknown course", due: 0, load: 0 };
      entry.due++; entry.load += EFFORT_WEIGHT[effort[item.assignment.id]] ?? 1; courses.set(key, entry);
    }
    const busiest = inside.reduce<ForecastDay | null>((max, day) => (day.load > (max?.load ?? 0) ? day : max), null);
    return { id, label, from: today, to, due: inside.reduce((n, d) => n + d.due.length, 0), load: inside.reduce((n, d) => n + d.load, 0), busiest, byCourse: [...courses.values()].sort((a, b) => b.load - a.load) };
  };
  const ranges = [range("today", "Today", today), range("3", "Next 3 days", addDays(today, 2)), range("7", "Next 7 days", addDays(today, 6)), range("14", "Next 14 days", addDays(today, 13))];
  if (periodEnd && periodEnd > addDays(today, 13)) ranges.push(range("period", "Rest of the marking period", periodEnd));
  return { days, ranges, missingNow: current.filter(item => item.status === "missing").length, overdueNow: current.filter(item => item.status === "overdue").length, unratedTotal: days.reduce((n, d) => n + d.unrated, 0) };
}
