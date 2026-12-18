/**
 * NORTHSTAR 5.0.6.3 coursework intelligence (docs/5.0.6/ACADEMIC-ORGANIZATION-5.0.6.3.md).
 *
 * One classification of every assignment that every screen uses (dashboard, Assignments, course workspaces, detail):
 * what state it is in (status), whether it belongs to the student's current academic work (scope), which marking period
 * it belongs to, and how sure NORTHSTAR is (certainty). It only reads records; it never changes a Canvas record or a
 * personal record.
 *
 * Why it exists (owner report 2026-12-17): assignments thousands of days past due appeared as current work. Canvas keeps
 * earlier years' courses "available" unless the school concludes them, and the old rule treated any unfinished past-due
 * assignment as needing attention. Now:
 *  - past due alone never means "missing": only Canvas's own missing flag, or the student's own "missing" mark, does;
 *    otherwise it is "overdue" (not confirmed missing);
 *  - submitted but ungraded work is "submitted", never missing; excused work is excluded from every count;
 *  - work dated before the current academic window, in a course whose term ended before it, or in an archived, hidden or
 *    concluded course is historical or inactive: kept and reachable, never part of current workload;
 *  - work without a due date is "undated", kept and shown, never discarded.
 */
import type { AcademicAssignment, AcademicCourse, AcademicSnapshot } from "./academic";
import { selectAssignmentLifecycle } from "./assignment-lifecycle";
import { courseState } from "./course-lifecycle";
import type { ProviderViewIndex } from "./academic-projection";
import { addDays, daysBetween, localDateOf, periodOfDate, type MarkingPeriod, type ResolvedCalendar } from "./marking-periods";

export type CourseworkStatus = "missing" | "overdue" | "due-today" | "due-soon" | "upcoming" | "undated" | "submitted" | "graded" | "completed" | "excused";
export type CourseworkScope = "current" | "historical" | "inactive-course";
/** Where the status comes from: Canvas's own submission record, the student's mark, or NORTHSTAR's reading of dates. */
export type CourseworkCertainty = "canvas" | "personal" | "inferred";

/** One vocabulary everywhere (5.0.6.4). "Overdue" is never "Missing": only Canvas or the student marks work missing. */
export const STATUS_LABELS: Record<CourseworkStatus, string> = {
  missing: "Missing", overdue: "Overdue", "due-today": "Due Today", "due-soon": "Due Soon", upcoming: "Upcoming", undated: "No Due Date",
  submitted: "Submitted", graded: "Graded", completed: "Done", excused: "Excused",
};
export const OPEN_STATUSES: readonly CourseworkStatus[] = ["missing", "overdue", "due-today", "due-soon", "upcoming", "undated"];
/** Open work due within this many days after today is "Due Soon". */
export const DUE_SOON_DAYS = 3;
/** Who the status comes from, shown with every status: Canvas's record, the student's own mark, or NORTHSTAR's reading of the due date. */
export function statusSource(item: Pick<CourseworkItem, "status" | "certainty">): "Canvas" | "Demo" | "Yours" | "Due date" {
  if (item.certainty === "personal") return "Yours";
  if (item.certainty === "canvas") return "Canvas";
  return item.status === "submitted" || item.status === "graded" ? "Demo" : "Due date";
}

/** Provider facts for one assignment (from the projection index); all optional, demo and personal work have none. */
export interface CourseworkFacts {
  missing?: boolean | null;
  excused?: boolean | null;
  late?: boolean | null;
  submittedAt?: string | null;
  /** When the assignment became available (Canvas unlock date) or was created. */
  publishedAt?: string | null;
  /** The provider's last change to the assignment. */
  updatedAt?: string | null;
  termStartsAt?: string | null;
  termEndsAt?: string | null;
  /** Canvas's last due-date change seen by NORTHSTAR (from the provider history), with the previous and new values. */
  dueChange?: { at: string; from: string | null; to: string | null } | null;
  /** Canvas no longer returns the assignment (unpublished, removed or hidden from the student); kept, never deleted. */
  unavailable?: boolean;
}

export interface CourseworkContext {
  now: number;
  timeZone: string;
  calendar: ResolvedCalendar;
  courses: ReadonlyMap<string, AcademicCourse>;
  facts?: (assignmentId: string) => CourseworkFacts | undefined;
  /** The workspace term ({startsAt, endsAt} instants): the current window when no marking periods are set up. */
  term?: { startsAt: string; endsAt: string } | null;
}

export interface CourseworkItem {
  assignment: AcademicAssignment;
  course: AcademicCourse | null;
  status: CourseworkStatus;
  scope: CourseworkScope;
  period: MarkingPeriod | null;
  /** Due date as the student's local calendar date (YYYY-MM-DD), or null. */
  dueDate: string | null;
  certainty: CourseworkCertainty;
  facts: CourseworkFacts;
  /** The provider changed the assignment within the last three days. */
  recentlyUpdated: boolean;
}

/** Days of past work treated as current when neither marking periods nor a current term are known (inferred). */
export const FALLBACK_WINDOW_DAYS = 120;

/**
 * The first day of the student's current academic work: the academic year's first day when marking periods are set up;
 * otherwise the current term's first day; otherwise a fixed window before today (marked "inferred" on each item).
 */
export function currentWindow(ctx: Pick<CourseworkContext, "calendar" | "term" | "now" | "timeZone">): { startsOn: string; basis: "marking-periods" | "term" | "inferred" } {
  const today = ctx.calendar.today;
  if (ctx.calendar.year && today <= ctx.calendar.year.endsOn) return { startsOn: ctx.calendar.year.startsOn, basis: "marking-periods" };
  if (ctx.term && Date.parse(ctx.term.startsAt) <= ctx.now && ctx.now <= Date.parse(ctx.term.endsAt)) return { startsOn: localDateOf(ctx.term.startsAt, ctx.timeZone), basis: "term" };
  return { startsOn: addDays(today, -FALLBACK_WINDOW_DAYS), basis: "inferred" };
}

export function classifyAssignment(assignment: AcademicAssignment, ctx: CourseworkContext, window = currentWindow(ctx)): CourseworkItem {
  const course = ctx.courses.get(assignment.courseId) ?? null;
  const facts = ctx.facts?.(assignment.id) ?? {};
  const today = ctx.calendar.today;
  const dueDate = assignment.dueAt ? localDateOf(assignment.dueAt, ctx.timeZone) : null;
  const lifecycle = selectAssignmentLifecycle(assignment);

  let status: CourseworkStatus;
  let certainty: CourseworkCertainty = "inferred";
  if (facts.excused) { status = "excused"; certainty = "canvas"; }
  else if (lifecycle.provider === "graded") { status = "graded"; certainty = "canvas"; }
  else if (lifecycle.provider === "submitted") { status = "submitted"; certainty = "canvas"; }
  else if (lifecycle.personallyCompleted) { status = "completed"; certainty = "personal"; }
  else if (facts.missing === true) { status = "missing"; certainty = "canvas"; }
  else if (lifecycle.markedMissing) { status = "missing"; certainty = "personal"; }
  else if (!assignment.dueAt || !dueDate) status = "undated";
  else if (Date.parse(assignment.dueAt) < ctx.now) status = "overdue";
  else status = dueDate === today ? "due-today" : daysBetween(today, dueDate) <= DUE_SOON_DAYS ? "due-soon" : "upcoming";
  if (lifecycle.providerSource === "demo" && (status === "graded" || status === "submitted")) certainty = "inferred";

  const termEnd = facts.termEndsAt ? localDateOf(facts.termEndsAt, ctx.timeZone) : null;
  const scope: CourseworkScope = course && !courseState(course).inActivePlanning ? "inactive-course"
    : (dueDate && dueDate < window.startsOn) || (termEnd !== null && termEnd < window.startsOn) ? "historical"
    : "current";

  return {
    assignment, course, status, scope, dueDate, certainty, facts,
    period: dueDate ? periodOfDate(ctx.calendar.periods, dueDate) : null,
    recentlyUpdated: facts.updatedAt ? ctx.now - Date.parse(facts.updatedAt) < 3 * 86_400_000 && Date.parse(facts.updatedAt) <= ctx.now : false,
  };
}

/**
 * Canvas facts for each provider assignment, read from the projection index: Canvas's own missing / excused / late flags
 * and submission time, the unlock date, Canvas's last change, and the dates of the course's Canvas term. Local and demo
 * assignments have none. Facts are read, never derived or written back.
 */
export function factsFromIndex(index: Pick<ProviderViewIndex, "assignments" | "courses">, assignments: readonly AcademicAssignment[]): (assignmentId: string) => CourseworkFacts | undefined {
  const facts = new Map<string, CourseworkFacts>();
  for (const assignment of assignments) {
    const detail = index.assignments.get(assignment.id);
    if (!detail) continue;
    const submission = detail.submission?.fields;
    const term = index.courses.get(assignment.courseId)?.term?.fields;
    const change = [...detail.history].reverse().find(entry => entry.kind === "changed" && entry.fields.includes("dueAt"));
    const dueDetail = change?.detail?.dueAt as { from?: unknown; to?: unknown } | undefined;
    facts.set(assignment.id, {
      dueChange: change ? { at: change.at, from: typeof dueDetail?.from === "string" ? dueDetail.from : null, to: typeof dueDetail?.to === "string" ? dueDetail.to : null } : null,
      unavailable: detail.record.lifecycle !== "active",
      missing: submission?.missing ?? null, excused: submission?.excused ?? null, late: submission?.late ?? null,
      submittedAt: submission?.submittedAt ?? null, publishedAt: detail.record.fields.unlockAt,
      updatedAt: detail.record.fields.providerUpdatedAt, termStartsAt: term?.startAt ?? null, termEndsAt: term?.endAt ?? null,
    });
  }
  return id => facts.get(id);
}

export function classifyCoursework(assignments: readonly AcademicAssignment[], ctx: CourseworkContext): CourseworkItem[] {
  const window = currentWindow(ctx);
  return assignments.map(assignment => classifyAssignment(assignment, ctx, window));
}

export const isOpen = (item: Pick<CourseworkItem, "status">) => OPEN_STATUSES.includes(item.status);
/** Current work the student should act on now: missing or overdue, in the current academic window. */
export const needsActionNow = (item: CourseworkItem) => item.scope === "current" && (item.status === "missing" || item.status === "overdue");

// ---- Scopes, filters, sorting and grouping (shared by the Assignments page and course workspaces) --------------------

/** Which work a view covers: the current marking period, a named period, the whole current academic window, or everything. */
export type CourseworkRange = { kind: "current-period" } | { kind: "period"; periodId: string } | { kind: "previous-periods" } | { kind: "current-year" } | { kind: "history" } | { kind: "all" };

export function inRange(item: CourseworkItem, range: CourseworkRange, calendar: ResolvedCalendar): boolean {
  switch (range.kind) {
    case "all": return true;
    case "history": return item.scope !== "current";
    case "current-year": return item.scope === "current";
    case "period": return item.period?.id === range.periodId;
    // 5.0.6.5: this school year's marking periods that have ended (never earlier years: those are History).
    case "previous-periods": return item.scope === "current" && item.period !== null && calendar.periods.some(period => period.id === item.period!.id && period.status === "completed");
    case "current-period":
      // Without a current period (none set up, or between periods), the current academic window is used instead.
      if (!calendar.current) return item.scope === "current";
      return item.scope === "current" && (item.period?.id === calendar.current.id || item.dueDate === null || (isOpen(item) && item.dueDate > calendar.current.endsOn));
  }
}

export interface CourseworkFilter {
  query?: string;
  courseIds?: readonly string[];
  statuses?: readonly CourseworkStatus[];
  source?: "all" | "canvas" | "personal";
  /** Local dates, inclusive. */
  dueFrom?: string;
  dueTo?: string;
}

export function matchesFilter(item: CourseworkItem, filter: CourseworkFilter): boolean {
  if (filter.courseIds?.length && !filter.courseIds.includes(item.assignment.courseId)) return false;
  if (filter.statuses?.length && !filter.statuses.includes(item.status)) return false;
  if (filter.source === "canvas" && item.assignment.source !== "canvas") return false;
  if (filter.source === "personal" && item.assignment.source === "canvas") return false;
  if (filter.dueFrom && (!item.dueDate || item.dueDate < filter.dueFrom)) return false;
  if (filter.dueTo && (!item.dueDate || item.dueDate > filter.dueTo)) return false;
  const query = filter.query?.trim().toLowerCase();
  if (query) {
    const haystack = [item.assignment.title, item.assignment.description, item.assignment.personalNotes, item.course?.name, item.course?.code, item.course?.instructor].filter(Boolean).join(" ").toLowerCase();
    if (!query.split(/\s+/).every(word => haystack.includes(word))) return false;
  }
  return true;
}

export type CourseworkSort = "urgent" | "due-asc" | "due-desc" | "updated" | "published" | "course" | "title" | "missing-first" | "status" | "period" | "priority";
export const SORT_LABELS: Record<CourseworkSort, string> = {
  "due-asc": "Due date: soonest first", "due-desc": "Due date: latest first", updated: "Recently updated", published: "Recently published",
  course: "Course", title: "Title", "missing-first": "Oldest missing first", urgent: "Most urgent", status: "Status", period: "Marking period", priority: "Priority",
};
const STATUS_RANK: Record<CourseworkStatus, number> = { missing: 0, overdue: 1, "due-today": 2, "due-soon": 3, upcoming: 4, undated: 5, submitted: 6, completed: 7, graded: 8, excused: 9 };
const PRIORITY_RANK: Record<string, number> = { urgent: 0, high: 1, normal: 2, low: 3 };
const dueKey = (item: CourseworkItem) => item.assignment.dueAt ? Date.parse(item.assignment.dueAt) : Number.POSITIVE_INFINITY;
const stamp = (value: string | null | undefined) => (value ? Date.parse(value) : 0) || 0;

export function sortCoursework(items: readonly CourseworkItem[], sort: CourseworkSort): CourseworkItem[] {
  const byDue = (a: CourseworkItem, b: CourseworkItem) => dueKey(a) - dueKey(b) || a.assignment.title.localeCompare(b.assignment.title);
  const compare: Record<CourseworkSort, (a: CourseworkItem, b: CourseworkItem) => number> = {
    "due-asc": byDue,
    "due-desc": (a, b) => (a.dueDate === null ? 1 : b.dueDate === null ? -1 : dueKey(b) - dueKey(a)) || a.assignment.title.localeCompare(b.assignment.title),
    updated: (a, b) => stamp(b.facts.updatedAt ?? b.assignment.updatedAt) - stamp(a.facts.updatedAt ?? a.assignment.updatedAt) || byDue(a, b),
    published: (a, b) => stamp(b.facts.publishedAt) - stamp(a.facts.publishedAt) || byDue(a, b),
    course: (a, b) => (a.course?.code ?? "").localeCompare(b.course?.code ?? "") || byDue(a, b),
    title: (a, b) => a.assignment.title.localeCompare(b.assignment.title),
    // Most urgent: missing, overdue (oldest first), due today, due soon, upcoming, undated, then finished work.
    urgent: (a, b) => STATUS_RANK[a.status] - STATUS_RANK[b.status] || byDue(a, b),
    "missing-first": (a, b) => Math.min(STATUS_RANK[a.status], 2) - Math.min(STATUS_RANK[b.status], 2) || byDue(a, b),
    status: (a, b) => STATUS_RANK[a.status] - STATUS_RANK[b.status] || byDue(a, b),
    period: (a, b) => (a.period?.startsOn ?? "9999").localeCompare(b.period?.startsOn ?? "9999") || byDue(a, b),
    priority: (a, b) => (PRIORITY_RANK[a.assignment.priority] ?? 2) - (PRIORITY_RANK[b.assignment.priority] ?? 2) || byDue(a, b),
  };
  return [...items].sort(compare[sort]);
}

export type CourseworkGrouping = "date" | "course" | "period" | "status" | "week" | "none";
export interface CourseworkGroup { key: string; label: string; items: CourseworkItem[] }

/** A local date as "Thursday, Dec 17, 2026" (weekday and year always shown; no time-zone shift: the date is already local). */
export function formatLocalDate(date: string, weekday: "long" | "short" = "long"): string {
  const [y, m, d] = date.split("-").map(Number);
  return new Intl.DateTimeFormat("en-US", { timeZone: "UTC", weekday, month: weekday, day: "numeric", year: "numeric" }).format(new Date(Date.UTC(y, m - 1, d)));
}

/** Groups in the order the items arrive (sort first); items without the grouped value go to a final group. */
export function groupCoursework(items: readonly CourseworkItem[], by: CourseworkGrouping): CourseworkGroup[] {
  if (by === "none") return [{ key: "all", label: "All work", items: [...items] }];
  const groups = new Map<string, CourseworkGroup>();
  const weekStart = (date: string) => { const [y, m, d] = date.split("-").map(Number); const weekday = new Date(Date.UTC(y, m - 1, d)).getUTCDay(); return addDays(date, -((weekday + 6) % 7)); };
  for (const item of items) {
    let key: string; let label: string;
    if (by === "date") { key = item.dueDate ?? "undated"; label = item.dueDate ? formatLocalDate(item.dueDate) : "No due date"; }
    else if (by === "week") { key = item.dueDate ? weekStart(item.dueDate) : "undated"; label = item.dueDate ? "Week of " + formatLocalDate(weekStart(item.dueDate), "short") : "No due date"; }
    else if (by === "course") { key = item.assignment.courseId; label = item.course ? `${item.course.code} · ${item.course.name}` : "Personal work"; }
    else if (by === "period") { key = item.period?.id ?? "none"; label = item.period?.name ?? "Outside the marking periods"; }
    else { key = item.status; label = STATUS_LABELS[item.status]; }
    let group = groups.get(key);
    if (!group) { group = { key, label, items: [] }; groups.set(key, group); }
    group.items.push(item);
  }
  const ordered = [...groups.values()];
  const tail = ordered.filter(group => group.key === "undated" || group.key === "none");
  return [...ordered.filter(group => !tail.includes(group)), ...tail];
}

// ---- Summaries --------------------------------------------------------------------------------------------------------

export interface CourseworkSummary {
  total: number;
  current: number;
  missing: number;
  overdue: number;
  dueToday: number;
  dueSoon: number;
  dueThisWeek: number;
  upcoming: number;
  submitted: number;
  graded: number;
  completed: number;
  undated: number;
  historical: number;
  recentlyUpdated: number;
}

/** Counts over the given items (already scoped by the caller's range); "this week" is today and the next six days. */
export function summarizeCoursework(items: readonly CourseworkItem[], today: string): CourseworkSummary {
  const weekEnd = addDays(today, 6);
  const count = (predicate: (item: CourseworkItem) => boolean) => items.filter(predicate).length;
  return {
    total: items.length,
    current: count(item => item.scope === "current"),
    missing: count(item => item.status === "missing"),
    overdue: count(item => item.status === "overdue"),
    dueToday: count(item => item.status === "due-today"),
    dueSoon: count(item => item.status === "due-soon"),
    dueThisWeek: count(item => isOpen(item) && item.dueDate !== null && item.dueDate >= today && item.dueDate <= weekEnd),
    upcoming: count(item => item.status === "upcoming" || item.status === "due-soon" || item.status === "due-today"),
    submitted: count(item => item.status === "submitted"),
    graded: count(item => item.status === "graded"),
    completed: count(item => item.status === "completed"),
    undated: count(item => item.status === "undated"),
    historical: count(item => item.scope !== "current"),
    recentlyUpdated: count(item => item.recentlyUpdated),
  };
}

/** Days from today to the item's due date (negative when past). */
export const daysUntilDue = (item: CourseworkItem, today: string) => (item.dueDate ? daysBetween(today, item.dueDate) : null);

/**
 * Active planning, time-scoped: the active-course view limited to current work. Historical work (before the current
 * academic window or in an ended Canvas term) stays in the full view and is reached through the history views; it never
 * counts toward dashboard workload, notifications or attention.
 */
export function scopeToCurrentWork(view: AcademicSnapshot, items: ReadonlyMap<string, Pick<CourseworkItem, "scope">>): AcademicSnapshot {
  const assignments = view.assignments.filter(assignment => (items.get(assignment.id)?.scope ?? "current") === "current");
  return assignments.length === view.assignments.length ? view : { ...view, assignments };
}
