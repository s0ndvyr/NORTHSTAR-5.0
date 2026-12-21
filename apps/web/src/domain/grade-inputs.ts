/**
 * NORTHSTAR 5.0.7: what the grade-goal scenarios are computed from, read from the projected view (grade items and
 * assignments) and the Canvas detail index (assignment groups, the official enrollment score). Nothing is invented: work
 * without points is left out, excused or ungraded-with-no-points work never counts, and the official score is only ever
 * Canvas's own.
 */
import type { AcademicSnapshot } from "./academic";
import type { ProviderViewIndex } from "./academic-projection";
import { selectAssignmentLifecycle } from "./assignment-lifecycle";
import { gradeScenario, type GradeInput, type Scenario } from "./grade-goals";

export interface CourseGradePicture {
  courseId: string;
  /** Canvas's own current score and letter, exactly as reported (null without a Canvas enrollment score). */
  official: { score: number | null; grade: string | null } | null;
  input: GradeInput;
  scenario: Scenario | null;
}

export function coursePicture(view: AcademicSnapshot, index: ProviderViewIndex, courseId: string): CourseGradePicture {
  const enrollment = index.courses.get(courseId)?.enrollment?.fields;
  const groupOf = (assignmentId?: string) => (assignmentId ? index.assignments.get(assignmentId)?.group?.id ?? null : null);
  const gradedIds = new Set<string>();
  const graded = (view.gradeItems ?? []).filter(item => item.courseId === courseId && item.status === "graded" && item.score !== null && item.pointsPossible > 0).map(item => {
    if (item.assignmentId) gradedIds.add(item.assignmentId);
    return { earned: item.score!, possible: item.pointsPossible, groupId: groupOf(item.assignmentId) };
  });
  const remaining = view.assignments.filter(a => a.courseId === courseId && !gradedIds.has(a.id) && (a.pointsPossible ?? 0) > 0 && selectAssignmentLifecycle(a).provider !== "graded" && index.assignments.get(a.id)?.submission?.fields.excused !== true)
    .map(a => ({ possible: a.pointsPossible ?? 0, groupId: groupOf(a.id) }));
  const groups = (index.courses.get(courseId)?.groups ?? []).map(group => ({ id: group.id, weight: group.fields.groupWeight }));
  const input: GradeInput = { graded, remaining, groups };
  const scenario = gradeScenario(input);
  if (scenario?.basis === "weighted") scenario.limits.push("Canvas lists a weight for every assignment group here; the scenario assumes your course applies them.");
  return { courseId, official: enrollment && (enrollment.currentScore !== null || enrollment.currentGrade) ? { score: enrollment.currentScore, grade: enrollment.currentGrade } : null, input, scenario };
}
