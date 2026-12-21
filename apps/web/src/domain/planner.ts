/**
 * NORTHSTAR 5.0.7 personal planner (docs/5.0.7/PRODUCTIVITY-5.0.7.md). NORTHSTAR-owned and never sent to Canvas:
 * personal tasks and quick notes, personal effort estimates for assignments, personal grade targets and the focus-session
 * log. Study sessions, reminders and personal events are not here: they are calendar events (academic.ts, kinds "study",
 * "reminder", "personal") so the one calendar shows them. A target grade or an effort estimate is the student's own
 * setting and is always labelled as such; it never changes an official Canvas value.
 */
import { isLocalDate } from "./marking-periods";
import { isWallTime } from "./school-schedule";

export const EFFORTS = ["light", "moderate", "heavy"] as const;
export type Effort = (typeof EFFORTS)[number];
export const EFFORT_LABELS: Record<Effort, string> = { light: "Light", moderate: "Moderate", heavy: "Heavy" };
/** Relative weight of each estimate in the workload forecast (a personal estimate, never a measured time). */
export const EFFORT_WEIGHT: Record<Effort, number> = { light: 1, moderate: 2, heavy: 3 };

export interface PlannerTask {
  id: string;
  /** "task" is a to-do, "note" a quick note (no due date needed). */
  kind: "task" | "note";
  title: string;
  notes: string;
  /** Optional local due date and wall time. */
  dueOn: string;
  dueAt: string;
  courseId?: string;
  assignmentId?: string;
  done: boolean;
  doneAt?: string;
  createdAt: string;
}

export interface GradeGoal {
  /** Target percentage 0–100 for the course (a personal target, never an official grade). */
  target: number;
  note: string;
  setAt: string;
}

export interface FocusSession {
  id: string;
  /** What the session was for (a personal label); it never marks an assignment done or submitted. */
  label: string;
  assignmentId?: string;
  courseId?: string;
  startedAt: string;
  minutes: number;
}

export interface Planner {
  format: "northstar-planner";
  schemaVersion: 1;
  revision: number;
  updatedAt: string;
  tasks: PlannerTask[];
  /** Assignment id -> the student's effort estimate. */
  effort: Record<string, Effort>;
  /** Course id -> the student's target. */
  goals: Record<string, GradeGoal>;
  focus: FocusSession[];
  extra: Record<string, unknown>;
}

export const PLANNER_LIMITS = Object.freeze({ tasks: 2000, focus: 1000, title: 160, notes: 2000 });

export function emptyPlanner(now: string): Planner {
  return { format: "northstar-planner", schemaVersion: 1, revision: 0, updatedAt: now, tasks: [], effort: {}, goals: {}, focus: [], extra: {} };
}

export function taskProblems(task: Pick<PlannerTask, "title" | "dueOn" | "dueAt">): string[] {
  const problems: string[] = [];
  if (!task.title.trim()) problems.push("Give it a title.");
  if (task.title.length > PLANNER_LIMITS.title) problems.push(`Titles are at most ${PLANNER_LIMITS.title} characters.`);
  if (task.dueOn && !isLocalDate(task.dueOn)) problems.push("The date is not valid.");
  if (task.dueAt && !isWallTime(task.dueAt)) problems.push("The time is not valid.");
  if (task.dueAt && !task.dueOn) problems.push("A time needs a date.");
  return problems;
}

/** Open tasks first, by due date (undated last), then by creation; done tasks after, most recent first. */
export function orderTasks(tasks: readonly PlannerTask[]): PlannerTask[] {
  const open = tasks.filter(task => !task.done).sort((a, b) => (a.dueOn || "9999") .localeCompare(b.dueOn || "9999") || (a.dueAt || "99").localeCompare(b.dueAt || "99") || a.createdAt.localeCompare(b.createdAt));
  const done = tasks.filter(task => task.done).sort((a, b) => (b.doneAt ?? "").localeCompare(a.doneAt ?? ""));
  return [...open, ...done];
}

/** Total focused minutes per local date for the last days (a personal log; it never says work was completed). */
export function focusMinutesByDay(sessions: readonly FocusSession[], dateOf: (instant: string) => string): Map<string, number> {
  const byDay = new Map<string, number>();
  for (const session of sessions) { const day = dateOf(session.startedAt); byDay.set(day, (byDay.get(day) ?? 0) + session.minutes); }
  return byDay;
}

// ---- Stored data (never trusted) ----
const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);
const text = (value: unknown, max: number) => (typeof value === "string" ? value.slice(0, max) : "");
const KNOWN = new Set(["format", "schemaVersion", "revision", "updatedAt", "tasks", "effort", "goals", "focus", "extra"]);

export function parsePlanner(raw: unknown): { document: Planner; problems: string[]; future: boolean } | null {
  if (!isRecord(raw) || raw.format !== "northstar-planner" || typeof raw.schemaVersion !== "number") return null;
  const problems: string[] = [];
  const tasks = (Array.isArray(raw.tasks) ? raw.tasks : []).flatMap(item => {
    if (!isRecord(item) || typeof item.id !== "string" || !item.id || typeof item.title !== "string") { problems.push("An unreadable task was left out."); return []; }
    return [{
      id: item.id, kind: item.kind === "note" ? "note" as const : "task" as const, title: text(item.title, PLANNER_LIMITS.title), notes: text(item.notes, PLANNER_LIMITS.notes),
      dueOn: isLocalDate(item.dueOn) ? item.dueOn : "", dueAt: isWallTime(item.dueAt) ? item.dueAt : "",
      courseId: typeof item.courseId === "string" && item.courseId ? item.courseId : undefined, assignmentId: typeof item.assignmentId === "string" && item.assignmentId ? item.assignmentId : undefined,
      done: item.done === true, doneAt: typeof item.doneAt === "string" ? item.doneAt : undefined, createdAt: text(item.createdAt, 40),
    }];
  }).slice(0, PLANNER_LIMITS.tasks);
  const effort = Object.fromEntries(Object.entries(isRecord(raw.effort) ? raw.effort : {}).filter(([, value]) => (EFFORTS as readonly unknown[]).includes(value))) as Record<string, Effort>;
  const goals = Object.fromEntries(Object.entries(isRecord(raw.goals) ? raw.goals : {}).flatMap(([course, goal]) => isRecord(goal) && typeof goal.target === "number" && goal.target >= 0 && goal.target <= 100 ? [[course, { target: goal.target, note: text(goal.note, 300), setAt: text(goal.setAt, 40) }]] : []));
  const focus = (Array.isArray(raw.focus) ? raw.focus : []).flatMap(item => isRecord(item) && typeof item.id === "string" && typeof item.minutes === "number" && item.minutes >= 0 && item.minutes <= 600 && typeof item.startedAt === "string"
    ? [{ id: item.id, label: text(item.label, PLANNER_LIMITS.title), assignmentId: typeof item.assignmentId === "string" ? item.assignmentId : undefined, courseId: typeof item.courseId === "string" ? item.courseId : undefined, startedAt: item.startedAt, minutes: Math.round(item.minutes) }] : []).slice(-PLANNER_LIMITS.focus);
  return {
    document: { format: "northstar-planner", schemaVersion: 1, revision: Number.isInteger(raw.revision) ? raw.revision as number : 0, updatedAt: text(raw.updatedAt, 40), tasks, effort, goals, focus, extra: Object.fromEntries(Object.entries(raw).filter(([key]) => !KNOWN.has(key))) },
    problems: [...new Set(problems)], future: raw.schemaVersion > 1,
  };
}
