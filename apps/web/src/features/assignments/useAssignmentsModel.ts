import { useCallback, useEffect, useMemo, useState } from "react";
import { useLocation, useSearchParams } from "react-router-dom";
import type { AcademicAssignment } from "../../domain/academic";
import { selectAssignmentLifecycle } from "../../domain/academic";
import { activeCourseIds, courseState } from "../../domain/course-lifecycle";
import { groupCoursework, inRange, isOpen, matchesFilter, sortCoursework, summarizeCoursework, type CourseworkGrouping, type CourseworkItem, type CourseworkRange, type CourseworkSort, type CourseworkStatus } from "../../domain/coursework";
import { addDays } from "../../domain/marking-periods";
import { useAcademicPeriod } from "../academic-period";
import { groupAssignmentsForPlanning, matchesStatusFacets, sortAssignments, type AssignmentSortMode, type OfficialFacet, type PersonalFacet } from "../../domain/workspace-intelligence";
import { useAcademic, type AssignmentSaveInput } from "../academic-context";

/** Quick views over the classified coursework (5.0.6.3 §5). Each is a status set or a date rule; never a guess. */
/** Status views (the Status menu). Each is a set of statuses or a date rule from the shared classification; never a guess. */
export const QUICK_VIEWS = [
  { id: "all", label: "All statuses" }, { id: "attention", label: "Missing or Overdue" }, { id: "missing", label: "Missing" }, { id: "overdue", label: "Overdue" },
  { id: "today", label: "Due Today" }, { id: "soon", label: "Due Soon" }, { id: "week", label: "Due This Week" }, { id: "upcoming", label: "Upcoming" }, { id: "undated", label: "No Due Date" },
  { id: "submitted", label: "Submitted · Awaiting Grade" }, { id: "graded", label: "Graded" }, { id: "completed", label: "Done (yours)" }, { id: "updated", label: "Recently Updated" },
] as const;
export type QuickView = typeof QUICK_VIEWS[number]["id"];
const QUICK_STATUSES: Partial<Record<QuickView, CourseworkStatus[]>> = {
  attention: ["missing", "overdue"], missing: ["missing"], overdue: ["overdue"], today: ["due-today"], soon: ["due-soon"], upcoming: ["due-today", "due-soon", "upcoming"],
  undated: ["undated"], submitted: ["submitted"], graded: ["graded"], completed: ["completed"],
};
/**
 * Saved views (5.0.6.4 §3): the combinations a student actually needs, one tap each. A view sets the range, the status
 * and a sort; every other filter is cleared, so the result is exactly what the name says.
 */
export const SAVED_VIEWS = [
  { id: "attention", label: "Needs Attention", range: "current", quick: "attention", sort: "urgent" },
  { id: "missing-period", label: "Missing This Marking Period", range: "period", quick: "missing", sort: "missing-first" },
  { id: "missing-all", label: "All Missing Work", range: "current", quick: "missing", sort: "missing-first" },
  { id: "week", label: "Due This Week", range: "current", quick: "week", sort: "due" },
  { id: "awaiting", label: "Awaiting Grading", range: "current", quick: "submitted", sort: "due-desc" },
  { id: "everything", label: "All Current Work", range: "current", quick: "all", sort: "due" },
] as const;
export type SavedView = typeof SAVED_VIEWS[number];
export type SortChoice = AssignmentSortMode | Exclude<CourseworkSort, "due-asc" | "updated" | "priority">;
export type GroupChoice = "planning" | Exclude<CourseworkGrouping, "none">;
/** "current" = all current work, "period" = the current marking period, "period:<id>" = one period. */
export type RangeChoice = "current" | "period" | "previous" | `period:${string}` | "history" | "all";

interface QueueState { query: string; personal: PersonalFacet; official: OfficialFacet; course: string; sort: SortChoice; view: "grouped" | "list"; groupBy: GroupChoice; includeArchived: boolean; range: RangeChoice; quick: QuickView; source: "all" | "canvas" | "personal"; dueFrom: string; dueTo: string }
/**
 * Filters survive opening an assignment and coming back (in memory for this visit only; nothing is persisted), and the
 * last list's order gives the detail page its previous/next and "back to the list" (5.0.6.3 §8).
 */
const remembered = new Map<string, { state: QueueState; scrollTop: number }>();
export const lastQueue: { ids: string[]; href: string; label: string } = { ids: [], href: "/assignments", label: "All assignments" };

export function rangeOf(choice: RangeChoice): CourseworkRange {
  if (choice === "period") return { kind: "current-period" };
  if (choice.startsWith("period:")) return { kind: "period", periodId: choice.slice(7) };
  return choice === "history" ? { kind: "history" } : choice === "all" ? { kind: "all" } : choice === "previous" ? { kind: "previous-periods" } : { kind: "current-year" };
}

/**
 * Assignments queue behaviour (5.0.6.1; 5.0.6.3 §5–§6). `courseId` scopes the queue to one course (the course
 * workspace's Work tab): the course filter is fixed, the default is newest first grouped by date, and an archived or
 * concluded course shows all its work because the student opened it.
 */
export function useAssignmentsModel(courseId?: string) {
  const { view: snapshot, actions } = useAcademic();
  const period = useAcademicPeriod();
  const [searchParams, setSearchParams] = useSearchParams();
  const location = useLocation();
  const key = courseId ?? "all";
  const openedCourse = courseId ? snapshot.courses.find(item => item.id === courseId) : undefined;
  const requestedView = searchParams.get("view");
  const [state, setState] = useState<QueueState>(() => {
    const saved = remembered.get(key)?.state;
    const quick = QUICK_VIEWS.some(item => item.id === requestedView) ? requestedView as QuickView : undefined;
    const base: QueueState = saved ?? {
      query: "", personal: "all", official: "all", course: "all", sort: courseId ? "due-desc" : "due", view: "grouped", groupBy: courseId ? "date" : "planning",
      includeArchived: false, range: openedCourse && !courseState(openedCourse).inActivePlanning ? "all" : "current", quick: "all", source: "all", dueFrom: "", dueTo: "",
    };
    return quick ? { ...base, quick, range: base.range === "history" ? "current" : base.range } : base;
  });
  const set = <K extends keyof QueueState>(field: K) => (value: QueueState[K]) => setState(current => ({ ...current, [field]: value }));
  useEffect(() => { remembered.set(key, { state, scrollTop: remembered.get(key)?.scrollTop ?? 0 }); }, [key, state]);
  // Scroll position: restored once after the list renders, recorded when leaving.
  useEffect(() => {
    const main = document.getElementById("main-content");
    const top = remembered.get(key)?.scrollTop ?? 0;
    if (main && top) requestAnimationFrame(() => { main.scrollTop = top; });
    return () => { const entry = remembered.get(key); if (entry && main) entry.scrollTop = main.scrollTop; };
  }, [key]);

  const { query, personal, official, sort, view, includeArchived, groupBy, range, quick, source, dueFrom, dueTo } = state;
  const course = courseId ?? state.course;
  // WC-04: archived, hidden and Canvas-concluded courses leave the default queue; their work is kept and one click away.
  const activeIds = useMemo(() => activeCourseIds(snapshot), [snapshot]);
  const inactiveCourses = courseId ? [] : snapshot.courses.filter(c => !activeIds.has(c.id));
  const today = period.resolved.today;
  const inScope = useCallback((item: CourseworkItem) => {
    if (courseId) return item.assignment.courseId === courseId && (range === "all" || (item.scope === "inactive-course" ? range !== "history" : inRange(item, rangeOf(range), period.resolved)));
    const known = snapshot.courses.some(c => c.id === item.assignment.courseId);
    const courseAllowed = includeArchived || activeIds.has(item.assignment.courseId) || course === item.assignment.courseId || !known;
    if (!courseAllowed) return false;
    // A deliberately included archived or concluded course shows its work in every range except history.
    if (item.scope === "inactive-course") return true;
    return inRange(item, rangeOf(range), period.resolved);
  }, [courseId, range, period.resolved, snapshot.courses, includeArchived, activeIds, course]);
  const scopedItems = useMemo(() => period.coursework.filter(inScope), [period.coursework, inScope]);
  const scoped = useMemo(() => scopedItems.map(item => item.assignment), [scopedItems]);
  const summary = useMemo(() => summarizeCoursework(scopedItems, today), [scopedItems, today]);
  const requestedEdit = searchParams.get("edit");
  const [editor, setEditor] = useState<"new" | string | null>(() => requestedEdit && snapshot.assignments.some(item => item.id === requestedEdit) ? requestedEdit : null);
  const filteredItems = useMemo(() => {
    const statuses = QUICK_STATUSES[quick];
    const weekEnd = addDays(today, 6);
    const items = scopedItems.filter(item => matchesFilter(item, { query, statuses, source, dueFrom, dueTo, courseIds: course === "all" ? undefined : [course] })
      && matchesStatusFacets(item.assignment, personal, official)
      && (quick !== "week" || (isOpen(item) && item.dueDate !== null && item.dueDate >= today && item.dueDate <= weekEnd))
      && (quick !== "updated" || item.recentlyUpdated));
    if (sort === "due" || sort === "target" || sort === "priority" || sort === "updated") {
      const order = sortAssignments(items.map(item => item.assignment), sort);
      const rank = new Map(order.map((assignment, index) => [assignment.id, index]));
      return [...items].sort((a, b) => rank.get(a.assignment.id)! - rank.get(b.assignment.id)!);
    }
    return sortCoursework(items, sort);
  }, [scopedItems, query, quick, source, dueFrom, dueTo, course, personal, official, sort, today]);
  const filtered = useMemo(() => filteredItems.map(item => item.assignment), [filteredItems]);
  const groups = useMemo(() => groupAssignmentsForPlanning(filtered), [filtered]);
  const sections = useMemo(() => groupBy === "planning" ? null : groupCoursework(filteredItems, groupBy), [filteredItems, groupBy]);
  useEffect(() => {
    const label = courseId ? (openedCourse?.code ?? "Course") + " work" : "Assignments";
    const order = sections ? sections.flatMap(section => section.items.map(item => item.assignment.id)) : view === "grouped" ? groups.flatMap(group => group.assignments.map(item => item.id)) : filtered.map(item => item.id);
    Object.assign(lastQueue, { ids: order, href: location.pathname + location.search, label });
  }, [sections, groups, filtered, view, courseId, openedCourse, location.pathname, location.search]);

  const editing: AcademicAssignment | undefined = typeof editor === "string" ? snapshot.assignments.find(a => a.id === editor) : undefined;
  const closeEditor = () => { setEditor(null); if (searchParams.has("edit")) setSearchParams({}); };
  const save = (input: AssignmentSaveInput) => {
    if (editor === "new") actions.createAssignment(input);
    else if (typeof editor === "string") actions.updateAssignment(editor, input);
    closeEditor();
  };
  const openNew = () => { setSearchParams({}); setEditor("new"); };
  const lifecycles = scoped.map(a => selectAssignmentLifecycle(a));
  const editorCourses = courseId ? snapshot.courses.filter(c => c.id === courseId) : snapshot.courses;
  const courseOptions = snapshot.courses.filter(c => includeArchived || activeIds.has(c.id) || c.id === course);
  /** Active filters beyond the range, as removable chips (5.0.6.3 §5). */
  const active: Array<{ id: string; label: string; clear: () => void }> = [];
  if (query) active.push({ id: "query", label: `Search: “${query}”`, clear: () => set("query")("") });
  if (quick !== "all") active.push({ id: "quick", label: QUICK_VIEWS.find(item => item.id === quick)!.label, clear: () => set("quick")("all") });
  if (!courseId && state.course !== "all") active.push({ id: "course", label: snapshot.courses.find(c => c.id === state.course)?.code ?? "Course", clear: () => set("course")("all") });
  if (personal !== "all") active.push({ id: "personal", label: "Personal: " + personal, clear: () => set("personal")("all") });
  if (official !== "all") active.push({ id: "official", label: "Official: " + official, clear: () => set("official")("all") });
  if (source !== "all") active.push({ id: "source", label: source === "canvas" ? "Canvas only" : "Your own only", clear: () => set("source")("all") });
  if (dueFrom || dueTo) active.push({ id: "due", label: `Due ${dueFrom || "…"} – ${dueTo || "…"}`, clear: () => setState(current => ({ ...current, dueFrom: "", dueTo: "" })) });
  const clearAll = () => setState(current => ({ ...current, query: "", quick: "all", course: "all", personal: "all", official: "all", source: "all", dueFrom: "", dueTo: "" }));
  const cleared = !query && personal === "all" && official === "all" && source === "all" && !dueFrom && !dueTo && (courseId !== undefined || state.course === "all");
  const viewRange = (view: SavedView): RangeChoice => view.range === "period" && !period.resolved.current ? "current" : view.range;
  const applyView = (view: SavedView) => setState(current => ({ ...current, query: "", personal: "all", official: "all", source: "all", dueFrom: "", dueTo: "", course: courseId ?? "all", range: viewRange(view), quick: view.quick, sort: view.sort }));
  const activeView = cleared ? SAVED_VIEWS.find(view => viewRange(view) === range && view.quick === quick && view.sort === sort)?.id ?? null : null;
  /** Which courses the shown missing/overdue work comes from (the course strip; one tap filters to that course). */
  const flaggedStatuses = quick === "missing" || quick === "overdue" || quick === "attention" ? QUICK_STATUSES[quick]! : null;
  const byCourse = flaggedStatuses && !courseId ? [...scopedItems.filter(item => flaggedStatuses.includes(item.status)).reduce((map, item) => map.set(item.assignment.courseId, (map.get(item.assignment.courseId) ?? 0) + 1), new Map<string, number>())]
    .map(([id, total]) => ({ id, total, code: snapshot.courses.find(c => c.id === id)?.code ?? "Personal" })).sort((a, b) => b.total - a.total || a.code.localeCompare(b.code)) : [];
  return {
    snapshot, scoped, scopedItems, filtered, filteredItems, groups, sections, summary, lifecycles, editing, editor, editorCourses, courseOptions, activeIds, inactiveCourses, scopedToCourse: Boolean(courseId),
    filters: { query, personal, official, course, sort, view, includeArchived, groupBy, range, quick, source, dueFrom, dueTo }, active, clearAll, applyView, activeView, byCourse,
    resolved: period.resolved, window: period.window, byId: period.byId,
    setQuery: set("query"), setPersonal: set("personal"), setOfficial: set("official"), setCourse: set("course"), setSort: set("sort"), setView: set("view"),
    setIncludeArchived: set("includeArchived"), setGroupBy: set("groupBy"), setRange: set("range"), setQuick: set("quick"), setSource: set("source"),
    setDueFrom: set("dueFrom"), setDueTo: set("dueTo"), setEditor, openNew, closeEditor, save,
    setStatus: actions.setStatus, remove: actions.deleteAssignment,
  };
}
export type AssignmentsModel = ReturnType<typeof useAssignmentsModel>;

/** Assignment detail behaviour: the record, its course and everything linked to it, plus the existing actions. */
export function useAssignmentDetailModel(assignmentId: string | undefined) {
  const { view: snapshot, actions } = useAcademic();
  const period = useAcademicPeriod();
  const assignment = snapshot.assignments.find(item => item.id === assignmentId);
  if (!assignment) return null;
  // Previous/next follow the list the student came from, in its order; without one, the Assignments page.
  const at = lastQueue.ids.indexOf(assignment.id);
  const neighbours = at < 0 ? { backHref: "/assignments", backLabel: "All assignments", previous: null, next: null, position: null }
    : { backHref: lastQueue.href, backLabel: "Back to " + lastQueue.label, previous: lastQueue.ids[at - 1] ?? null, next: lastQueue.ids[at + 1] ?? null, position: `${at + 1} of ${lastQueue.ids.length}` };
  return {
    assignment, item: period.byId.get(assignment.id), neighbours, timeZone: period.timeZone,
    course: snapshot.courses.find(item => item.id === assignment.courseId),
    grade: snapshot.gradeItems?.find(item => item.assignmentId === assignment.id),
    linkedEvents: (snapshot.events ?? []).filter(item => item.assignmentId === assignment.id),
    artifacts: (snapshot.artifacts ?? []).filter(item => item.assignmentId === assignment.id),
    draft: (snapshot.writingDrafts ?? []).find(item => item.assignmentId === assignment.id),
    official: assignment.source === "canvas",
    setStatus: actions.setStatus,
    attach: actions.attachArtifact,
    download: actions.downloadArtifact,
    removeArtifact: actions.deleteArtifact,
    artifactMessage: actions.artifactMessage,
  };
}
