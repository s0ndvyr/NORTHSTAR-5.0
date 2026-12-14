import type { AcademicCourse, AcademicSnapshot, CourseVisibility } from "./academic";

/**
 * Course lifecycle (WC-04, owner decision 2026-11-28; Phase 5.0.3). Two independent states, never merged:
 * - official: what Canvas reports for a Canvas course ("concluded" = finished/archived in Canvas, "unavailable" = Canvas
 *   stopped returning it on the last complete read; that alone is never treated as deletion). Local courses are "active".
 * - personal: the student's own archive/hide (CourseVisibility). It never changes Canvas and never deletes anything.
 *
 * Active planning (dashboard, notifications, workload, the default Assignments/Calendar/Resources views) includes only
 * courses that are personally active and not concluded in Canvas. Archived history stays reachable everywhere through the
 * course and the "include archived" filters; nothing linked to a course is removed, detached or rewritten by these states.
 */
export interface CourseState {
  personal: CourseVisibility;
  official: "active" | "concluded" | "unavailable";
  /** Counts toward active planning and workload. */
  inActivePlanning: boolean;
  /** Plain-language label for badges ("" for an ordinary active course). */
  label: string;
}

export function courseState(course: Pick<AcademicCourse, "visibility" | "officialState">): CourseState {
  const personal = course.visibility ?? "active";
  const official = course.officialState ?? "active";
  const label = personal === "archived" ? "Archived by you" : personal === "hidden" ? "Hidden by you"
    : official === "concluded" ? "Concluded in Canvas" : official === "unavailable" ? "Not returned by Canvas on the last read" : "";
  return { personal, official, inActivePlanning: personal === "active" && official !== "concluded", label };
}

/**
 * D-5062-01 (5.0.6.2): a course is "active and accessible" when it is in active planning (not archived or hidden by the
 * student, not concluded in Canvas) and Canvas returned it on the last complete read. Only such pinned courses appear in
 * the main Pinned section and the course switcher; the pin preference of any other course is kept, never deleted.
 */
export function isActiveAndAccessible(course: Pick<AcademicCourse, "visibility" | "officialState">): boolean {
  const state = courseState(course);
  return state.inActivePlanning && state.official !== "unavailable";
}

export function activeCourseIds(view: Pick<AcademicSnapshot, "courses">): Set<string> {
  return new Set(view.courses.filter(course => courseState(course).inActivePlanning).map(course => course.id));
}

/**
 * The active-planning view: the same canonical records, restricted to active courses. Records without a course (personal
 * events, drafts) stay. Nothing is copied or changed; this is a read-side filter over the projection.
 */
export function scopeToActiveCourses(view: AcademicSnapshot): AcademicSnapshot {
  const active = activeCourseIds(view);
  if (active.size === view.courses.length) return view;
  const keep = (courseId: string | undefined) => courseId === undefined || active.has(courseId) || !view.courses.some(course => course.id === courseId);
  const assignmentIds = new Set(view.assignments.filter(item => keep(item.courseId)).map(item => item.id));
  return {
    ...view,
    courses: view.courses.filter(course => active.has(course.id)),
    assignments: view.assignments.filter(item => assignmentIds.has(item.id)),
    events: (view.events ?? []).filter(item => keep(item.courseId)),
    resources: (view.resources ?? []).filter(item => keep(item.courseId)),
    studyCards: (view.studyCards ?? []).filter(item => keep(item.courseId)),
    gradeItems: (view.gradeItems ?? []).filter(item => keep(item.courseId)),
  };
}

/** Everything linked to a course (shown before archiving, and asserted unchanged by the no-orphan tests). */
export interface CourseLinkedRecords {
  assignments: number;
  events: number;
  gradeItems: number;
  resources: number;
  studyCards: number;
  writingDrafts: number;
  attachments: number;
}

export function courseLinkedRecords(view: AcademicSnapshot, courseId: string): CourseLinkedRecords {
  const assignmentIds = new Set(view.assignments.filter(item => item.courseId === courseId).map(item => item.id));
  return {
    assignments: assignmentIds.size,
    events: (view.events ?? []).filter(item => item.courseId === courseId).length,
    gradeItems: (view.gradeItems ?? []).filter(item => item.courseId === courseId).length,
    resources: (view.resources ?? []).filter(item => item.courseId === courseId).length,
    studyCards: (view.studyCards ?? []).filter(item => item.courseId === courseId).length,
    writingDrafts: (view.writingDrafts ?? []).filter(item => item.assignmentId !== undefined && assignmentIds.has(item.assignmentId)).length,
    attachments: (view.artifacts ?? []).filter(item => assignmentIds.has(item.assignmentId)).length,
  };
}

/** The name a course is shown with: the official name, with the personal label beside it (never instead of it). */
export function courseDisplayName(course: Pick<AcademicCourse, "name" | "personalLabel">): string {
  return course.personalLabel ? course.name + " (" + course.personalLabel + ")" : course.name;
}
