/**
 * Dashboard Studio widget data (Phase 5.0.4). Pure selectors over the LIVE projected workspace: nothing is copied into a
 * layout, every figure comes from an existing rule (lifecycle selector, WC-03 progress, calendar model, grade summary,
 * workload), and every item keeps its source so the widget can say where it came from. Missing data is reported as
 * missing, never estimated. Canvas freshness uses the Phase 5.0.1 policy (6 h current, 24 h aging) — no second system.
 */
import { assignmentStateText, dueTime, isFinishedForPlanning, isPastDue, needsAttention, selectAssignmentLifecycle, type AcademicAssignment, type AcademicSnapshot, type RecordSource } from "./academic";
import type { ProviderViewIndex } from "./academic-projection";
import { buildCalendarItems, compareItems, itemsOnDate, KIND_LABELS, type CalendarItem } from "./calendar-model";
import { activeCourseIds, courseState } from "./course-lifecycle";
import { freshnessForAge } from "./provider-store";
import { addDays, dateKeyOf, startOfDay } from "./timezone";
import { selectCourseProgress } from "./workspace-intelligence";
import { selectGradeSummary } from "./academic-repository";
import { selectWorkload, type WorkloadSummary } from "./academic-intelligence";
import { sortCoursework, type CourseworkItem } from "./coursework";
import type { ResolvedCalendar } from "./marking-periods";

export interface WidgetContext {
  /** Active planning (archived, hidden and Canvas-concluded courses left out; WC-04, D-503-02). */
  view: AcademicSnapshot;
  /** The complete projection (for history and course look-ups). */
  fullView: AcademicSnapshot;
  index: ProviderViewIndex;
  now: number;
  timeZone: string;
  /** 5.0.6.3: the shared classification of every assignment in `fullView`, and the student's marking periods. */
  coursework?: readonly CourseworkItem[];
  period?: ResolvedCalendar;
}

export type CanvasFreshness = "not-connected" | "never-synced" | "current" | "aging" | "stale";
/** Freshness of Canvas data shown on the dashboard (Phase 5.0.1 FRESHNESS_POLICY; no second threshold). */
export function canvasFreshness(index: ProviderViewIndex, now: number): CanvasFreshness {
  if (!index.connected && !index.lastSuccessfulSync) return "not-connected";
  if (!index.lastSuccessfulSync) return "never-synced";
  return freshnessForAge(now - Date.parse(index.lastSuccessfulSync));
}
export const SOURCE_LABELS: Record<RecordSource, string> = { canvas: "Canvas", northstar: "Yours", demo: "Demo" };

const inCourse = (course: unknown) => (courseId: string | undefined) => course === "all" || course === undefined || course === "" || courseId === course;

// ---- Courses and progress ---------------------------------------------------------------------------------------------
export interface CourseRow { id: string; code: string; name: string; label: string; instructor: string; progress: number; open: number; total: number; source: RecordSource; state: string }
export function courseRows(ctx: WidgetContext, scope: "active" | "all"): CourseRow[] {
  const view = scope === "all" ? ctx.fullView : ctx.view;
  return view.courses.map(course => {
    const work = view.assignments.filter(item => item.courseId === course.id);
    return { id: course.id, code: course.code, name: course.name, label: course.personalLabel ?? "", instructor: course.instructor, progress: selectCourseProgress(view, course.id), open: work.filter(item => !isFinishedForPlanning(item)).length, total: work.length, source: course.source ?? "demo", state: courseState(course).label };
  });
}
/** WC-03 rule across the selected courses: finished-for-planning ÷ all; null when there is no coursework (not 0 %). */
export function progressSummary(ctx: WidgetContext, course: string): { finished: number; total: number; percent: number | null; courses: number } {
  const work = ctx.view.assignments.filter(item => inCourse(course)(item.courseId));
  const finished = work.filter(item => isFinishedForPlanning(item)).length;
  return { finished, total: work.length, percent: work.length ? Math.round(finished / work.length * 100) : null, courses: course === "all" ? ctx.view.courses.length : 1 };
}
export function findCourse(ctx: WidgetContext, id: string) { return ctx.fullView.courses.find(course => course.id === id) ?? null; }

// ---- Assignments ------------------------------------------------------------------------------------------------------
export interface WorkRow { id: string; title: string; courseCode: string; dueAt: string | null; state: string; flag: "missing" | "overdue" | "today" | "high" | "next"; source: RecordSource; targetAt: string | null }
function flagOf(item: AcademicAssignment, now: number, timeZone: string, classified?: CourseworkItem): WorkRow["flag"] {
  // 5.0.6.4: with the shared classification, Canvas's own missing flag counts as missing too; past due alone stays overdue.
  if (classified?.status === "missing" || selectAssignmentLifecycle(item).markedMissing) return "missing";
  if (classified ? classified.status === "overdue" : isPastDue(item, now)) return "overdue";
  if (item.dueAt && dateKeyOf(Date.parse(item.dueAt), timeZone) === dateKeyOf(now, timeZone)) return "today";
  if (item.priority === "urgent" || item.priority === "high") return "high";
  return "next";
}
const RANK: Record<WorkRow["flag"], number> = { missing: 0, overdue: 1, today: 2, high: 3, next: 4 };
function toRow(ctx: WidgetContext, item: AcademicAssignment): WorkRow {
  return { id: item.id, title: item.title, courseCode: ctx.fullView.courses.find(course => course.id === item.courseId)?.code ?? "Course", dueAt: item.dueAt, state: assignmentStateText(item), flag: flagOf(item, ctx.now, ctx.timeZone, ctx.coursework?.find(entry => entry.assignment.id === item.id)), source: item.source, targetAt: item.personalTargetAt ?? null };
}
/** The established priority rank (5.0.0 contract): missing → overdue → due today → urgent/high → in progress → due date. */
export function priorityQueue(ctx: WidgetContext, course: string, limit: number): WorkRow[] {
  return ctx.view.assignments.filter(item => !isFinishedForPlanning(item) && inCourse(course)(item.courseId))
    .map(item => ({ item, row: toRow(ctx, item), progress: selectAssignmentLifecycle(item).personal === "in_progress" ? 0 : 1 }))
    .sort((a, b) => RANK[a.row.flag] - RANK[b.row.flag] || a.progress - b.progress || dueTime(a.item) - dueTime(b.item))
    .slice(0, limit).map(entry => entry.row);
}
export function upcomingWork(ctx: WidgetContext, course: string, limit: number): WorkRow[] {
  return ctx.view.assignments.filter(item => !isFinishedForPlanning(item) && inCourse(course)(item.courseId)).sort((a, b) => dueTime(a) - dueTime(b)).slice(0, limit).map(item => toRow(ctx, item));
}
/** Spec 5.0.2 §5: official Submitted/Graded and "completed by you" are separate counts, never merged. */
export function courseworkStatus(ctx: WidgetContext) {
  const lifecycles = ctx.view.assignments.map(item => selectAssignmentLifecycle(item));
  const open = ctx.view.assignments.filter(item => !isFinishedForPlanning(item));
  const base = {
    total: ctx.view.assignments.length,
    providerDone: lifecycles.filter(item => item.providerComplete).length,
    completedByYou: lifecycles.filter(item => item.completedWithoutProviderConfirmation).length,
    attention: open.filter(item => needsAttention(item, ctx.now)).length,
    upcoming: open.filter(item => !needsAttention(item, ctx.now)).length,
    missing: null as number | null, overdue: null as number | null,
  };
  if (!ctx.coursework) return base;
  // 5.0.6.3: the shared classification separates missing (Canvas flag or your mark) from overdue (not confirmed missing).
  const items = currentItems(ctx);
  const count = (...statuses: CourseworkItem["status"][]) => items.filter(item => statuses.includes(item.status)).length;
  return { ...base, missing: count("missing"), overdue: count("overdue"), attention: count("missing", "overdue"), upcoming: count("due-today", "upcoming", "undated") };
}
/** Current-work items of the active-planning view (history and inactive courses left out). */
function currentItems(ctx: WidgetContext): CourseworkItem[] {
  const ids = new Set(ctx.view.assignments.map(item => item.id));
  return (ctx.coursework ?? []).filter(item => item.scope === "current" && ids.has(item.assignment.id));
}

/**
 * Marking-period progress (5.0.6.4): the current period's dated work only (work due in another period, undated work and
 * history never count), split into finished (submitted, graded, done by you, excused), missing, overdue and still open.
 */
export function periodWork(ctx: WidgetContext) {
  const current = ctx.period?.current;
  if (!current) return null;
  const items = currentItems(ctx).filter(item => item.period?.id === current.id);
  const count = (...statuses: CourseworkItem["status"][]) => items.filter(item => statuses.includes(item.status)).length;
  const finished = count("submitted", "graded", "completed", "excused");
  return { total: items.length, finished, missing: count("missing"), overdue: count("overdue"), open: count("due-today", "due-soon", "upcoming"), percent: items.length ? Math.round((finished / items.length) * 100) : null };
}

/**
 * Missing Work card (5.0.6.3): missing (Canvas's flag or your own mark) and overdue-but-not-confirmed work, counted
 * separately, in the current marking period (or all current work when no period is current), with the contributing
 * courses. Submitted, graded, completed and excused work is never counted. Work without a due date counts only if missing.
 */
export function missingWork(ctx: WidgetContext, scope: string, course: string, limit: number) {
  const current = ctx.period?.current ?? null;
  const usePeriod = scope === "period" && current !== null;
  const items = currentItems(ctx).filter(item => inCourse(course)(item.assignment.courseId)
    && (!usePeriod || item.dueDate === null || item.period?.id === current.id));
  const flagged = sortCoursework(items.filter(item => item.status === "missing" || item.status === "overdue"), "missing-first");
  const byCourse = new Map<string, number>();
  for (const item of flagged) byCourse.set(item.assignment.courseId, (byCourse.get(item.assignment.courseId) ?? 0) + 1);
  return {
    label: usePeriod ? current.name : "Current work",
    missing: flagged.filter(item => item.status === "missing").length,
    confirmedByCanvas: flagged.filter(item => item.status === "missing" && item.certainty === "canvas").length,
    overdue: flagged.filter(item => item.status === "overdue").length,
    awaitingGrade: items.filter(item => item.status === "submitted").length,
    courses: [...byCourse].map(([id, total]) => ({ course: findCourse(ctx, id), id, total })).sort((a, b) => b.total - a.total),
    items: flagged.slice(0, limit), total: flagged.length,
  };
}

export function statusBreakdown(ctx: WidgetContext, course: string) {
  const work = ctx.view.assignments.filter(item => inCourse(course)(item.courseId));
  const finished = work.filter(item => isFinishedForPlanning(item)).length;
  const attention = work.filter(item => needsAttention(item, ctx.now)).length;
  return { finished, attention, open: work.length - finished - attention, total: work.length };
}

// ---- Calendar ---------------------------------------------------------------------------------------------------------
function items(ctx: WidgetContext, course = "all", deadlines = true): CalendarItem[] {
  return buildCalendarItems(ctx.view, { viewerTimeZone: ctx.timeZone, now: ctx.now, courseIds: course === "all" ? undefined : new Set([course]), sources: new Set(deadlines ? ["personal", "provider", "deadline"] : ["personal", "provider"]) });
}
export function scheduleItems(ctx: WidgetContext, range: string, deadlines: boolean, limit: number): { items: CalendarItem[]; total: number } {
  const days = range === "today" ? 1 : range === "week" ? 7 : 2;
  const end = startOfDay(addDays(dateKeyOf(ctx.now, ctx.timeZone), days), ctx.timeZone);
  const upcoming = items(ctx, "all", deadlines).filter(item => !item.finished && (item.point ? item.start >= ctx.now : item.end > ctx.now) && item.start < end).sort(compareItems);
  return { items: upcoming.slice(0, limit), total: upcoming.length };
}
export function weekDays(ctx: WidgetContext, course: string): Array<{ date: string; items: CalendarItem[] }> {
  const all = items(ctx, course);
  const today = dateKeyOf(ctx.now, ctx.timeZone);
  return Array.from({ length: 7 }, (_, index) => { const date = addDays(today, index); return { date, items: itemsOnDate(all, date, ctx.timeZone).sort((a, b) => a.priority - b.priority || a.start - b.start) }; });
}
export function monthDays(ctx: WidgetContext): { month: string; today: string; days: Array<{ date: string; inMonth: boolean; count: number; deadlines: number; exams: number }> } {
  const today = dateKeyOf(ctx.now, ctx.timeZone);
  const first = today.slice(0, 8) + "01";
  const weekday = new Date(Date.UTC(+first.slice(0, 4), +first.slice(5, 7) - 1, 1)).getUTCDay();
  const start = addDays(first, -weekday);
  const all = items(ctx);
  return { month: today.slice(0, 7), today, days: Array.from({ length: 42 }, (_, index) => {
    const date = addDays(start, index);
    const on = itemsOnDate(all, date, ctx.timeZone);
    return { date, inMonth: date.slice(0, 7) === today.slice(0, 7), count: on.length, deadlines: on.filter(item => item.kind === "deadline" && !item.finished).length, exams: on.filter(item => item.kind === "exam").length };
  }) };
}
export function deadlineList(ctx: WidgetContext, course: string, limit: number): CalendarItem[] {
  return items(ctx, course).filter(item => (item.kind === "deadline" || item.kind === "target") && !item.finished && item.start >= ctx.now - 86_400_000).sort(compareItems).slice(0, limit);
}
export function deadlineChart(ctx: WidgetContext, days: number, course: string): Array<{ date: string; deadlines: number; events: number }> {
  const all = items(ctx, course);
  const today = dateKeyOf(ctx.now, ctx.timeZone);
  return Array.from({ length: days }, (_, index) => {
    const date = addDays(today, index);
    const on = itemsOnDate(all, date, ctx.timeZone);
    return { date, deadlines: on.filter(item => item.kind === "deadline" && !item.finished).length, events: on.filter(item => item.kind !== "deadline" && item.kind !== "target").length };
  });
}
/** Reminder events, and events whose own reminder time has come. */
export function reminderItems(ctx: WidgetContext, limit: number): Array<{ item: CalendarItem; due: boolean }> {
  const events = new Map((ctx.view.events ?? []).map(event => [event.id, event]));
  return items(ctx, "all", false).filter(item => item.end > ctx.now).flatMap(item => {
    const minutes = events.get(item.sourceId)?.reminderMinutes;
    const due = typeof minutes === "number" && item.start - minutes * 60_000 <= ctx.now && item.start > ctx.now;
    return item.kind === "reminder" || due ? [{ item, due }] : [];
  }).sort((a, b) => Number(b.due) - Number(a.due) || compareItems(a.item, b.item)).slice(0, limit);
}

// ---- Study, resources, grades, workload --------------------------------------------------------------------------------
export function studyQueue(ctx: WidgetContext, course: string, limit: number) {
  const cards = (ctx.view.studyCards ?? []).filter(card => inCourse(course)(card.courseId));
  const due = cards.filter(card => Date.parse(card.nextReviewAt) <= ctx.now).sort((a, b) => Date.parse(a.nextReviewAt) - Date.parse(b.nextReviewAt));
  return { due: due.length, total: cards.length, next: due.slice(0, limit).map(card => ({ id: card.id, prompt: card.prompt, kind: card.kind ?? "flashcard" })) };
}
export function resourceRows(ctx: WidgetContext, course: string, limit: number) {
  const rows = (ctx.view.resources ?? []).filter(resource => inCourse(course)(resource.courseId)).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  return { total: rows.length, rows: rows.slice(0, limit).map(resource => ({ id: resource.id, title: resource.title, type: resource.resourceType ?? resource.kind, courseCode: ctx.fullView.courses.find(course => course.id === resource.courseId)?.code ?? "", source: resource.source })) };
}
/** Recorded points (not an official grade) and, for Canvas courses, Canvas's own visible course grade. */
export function gradeRows(ctx: WidgetContext, course: string) {
  return ctx.view.courses.filter(item => inCourse(course)(item.id)).map(item => {
    const summary = selectGradeSummary(ctx.view, item.id);
    const enrollment = ctx.index.courses.get(item.id)?.enrollment?.fields;
    const official = enrollment ? (enrollment.currentGrade ?? (enrollment.currentScore !== null ? enrollment.currentScore + "%" : null)) : null;
    return { id: item.id, code: item.code, recorded: summary.percentage, earned: summary.earned, possible: summary.possible, items: summary.items, official, canvas: item.source === "canvas" };
  });
}
export function workloadSummary(ctx: WidgetContext, days: number): WorkloadSummary { return selectWorkload(ctx.view, ctx.now, days); }

// ---- Time -------------------------------------------------------------------------------------------------------------
export function termProgress(ctx: WidgetContext): { percent: number | null; name: string; endsAt: string } {
  const start = Date.parse(ctx.fullView.term.startsAt), end = Date.parse(ctx.fullView.term.endsAt);
  const valid = Number.isFinite(start) && Number.isFinite(end) && end > start;
  return { percent: valid ? Math.max(0, Math.min(100, Math.round((ctx.now - start) / (end - start) * 100))) : null, name: ctx.fullView.term.name, endsAt: ctx.fullView.term.endsAt };
}
export interface CountdownTarget { label: string; at: number; allDay: boolean; source: RecordSource | "term" | "yours"; courseCode?: string }
export function countdownTarget(ctx: WidgetContext, config: Record<string, unknown>): CountdownTarget | null {
  const course = typeof config.course === "string" ? config.course : "all";
  const code = (id?: string) => ctx.fullView.courses.find(item => item.id === id)?.code;
  if (config.target === "custom") {
    const at = typeof config.date === "string" ? Date.parse(config.date) : NaN;
    return Number.isFinite(at) ? { label: typeof config.label === "string" && config.label.trim() ? config.label.trim() : "Your date", at, allDay: false, source: "yours" } : null;
  }
  if (config.target === "term-end") { const at = Date.parse(ctx.fullView.term.endsAt); return Number.isFinite(at) ? { label: "End of " + ctx.fullView.term.name, at, allDay: false, source: "term" } : null; }
  const wanted = config.target === "next-exam" ? (item: CalendarItem) => item.kind === "exam" : (item: CalendarItem) => item.kind === "deadline" && !item.finished;
  const next = items(ctx, course).filter(item => wanted(item) && item.start > ctx.now).sort(compareItems)[0];
  return next ? { label: next.title, at: next.start, allDay: next.allDay, source: next.source, courseCode: code(next.courseId) } : null;
}
export function milestoneRows(ctx: WidgetContext, limit: number): Array<{ key: string; label: string; detail: string; at: number }> {
  const all = items(ctx);
  const rows = all.filter(item => item.kind === "exam" && item.start > ctx.now).map(item => ({ key: item.key, label: item.title, detail: KIND_LABELS.exam, at: item.start }));
  const perDay = new Map<string, number>();
  for (const item of all) if (item.kind === "deadline" && !item.finished && item.start > ctx.now) { const day = dateKeyOf(item.start, ctx.timeZone); perDay.set(day, (perDay.get(day) ?? 0) + 1); }
  for (const [day, total] of perDay) if (total >= 3) rows.push({ key: "heavy-" + day, label: total + " deadlines", detail: "Heavy deadline day", at: startOfDay(day, ctx.timeZone) });
  const end = Date.parse(ctx.fullView.term.endsAt);
  if (Number.isFinite(end) && end > ctx.now) rows.push({ key: "term-end", label: "End of " + ctx.fullView.term.name, detail: "Term", at: end });
  return rows.sort((a, b) => a.at - b.at).slice(0, limit);
}

// ---- Custom metric (approved building blocks only) and exam readiness -------------------------------------------------
export function customMetric(ctx: WidgetContext, config: Record<string, unknown>): { value: number; rows: string[] } {
  const course = typeof config.course === "string" ? config.course : "all";
  const days = Number(config.window) || 7;
  const end = startOfDay(addDays(dateKeyOf(ctx.now, ctx.timeZone), days), ctx.timeZone);
  const window = (item: CalendarItem) => item.start >= ctx.now && item.start < end;
  switch (config.source) {
    case "open-work": { const rows = upcomingWork(ctx, course, 1000); return { value: rows.length, rows: rows.map(row => row.title) }; }
    case "attention": { const rows = ctx.view.assignments.filter(item => inCourse(course)(item.courseId) && needsAttention(item, ctx.now)); return { value: rows.length, rows: rows.map(row => row.title) }; }
    case "events": { const rows = items(ctx, course, false).filter(window); return { value: rows.length, rows: rows.map(row => row.title) }; }
    case "study-due": { const queue = studyQueue(ctx, course, 1000); return { value: queue.due, rows: queue.next.map(row => row.prompt) }; }
    case "resources": { const list = resourceRows(ctx, course, 1000); return { value: list.total, rows: list.rows.map(row => row.title) }; }
    default: { const rows = items(ctx, course).filter(item => item.kind === "deadline" && !item.finished && window(item)); return { value: rows.length, rows: rows.map(row => row.title) }; }
  }
}
/** Exams (calendar items marked Exam) with review coverage of that course's study items (repetitions ≥ 1). */
export function examReadiness(ctx: WidgetContext, limit: number) {
  return items(ctx).filter(item => item.kind === "exam" && item.start > ctx.now).sort(compareItems).slice(0, limit).map(item => {
    const cards = (ctx.view.studyCards ?? []).filter(card => item.courseId && card.courseId === item.courseId);
    const reviewed = cards.filter(card => card.repetitions > 0).length;
    return { key: item.key, title: item.title, at: item.start, courseCode: ctx.fullView.courses.find(course => course.id === item.courseId)?.code ?? null, reviewed, cards: cards.length, source: item.source };
  });
}
export function activeCourseCount(ctx: WidgetContext): number { return activeCourseIds(ctx.fullView).size; }
