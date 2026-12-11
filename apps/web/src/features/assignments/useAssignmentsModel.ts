import { useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import type { AcademicAssignment } from "../../domain/academic";
import { selectAssignmentLifecycle } from "../../domain/academic";
import { activeCourseIds } from "../../domain/course-lifecycle";
import { groupAssignmentsForPlanning, matchesStatusFacets, sortAssignments, type AssignmentSortMode, type OfficialFacet, type PersonalFacet } from "../../domain/workspace-intelligence";
import { useAcademic, type AssignmentSaveInput } from "../academic-context";

/**
 * Assignments queue behaviour (5.0.6.1). `courseId` scopes the queue to one course (the course workspace's Work tab):
 * the course filter is fixed and the course's work is shown whatever its lifecycle, because the student opened it.
 */
export function useAssignmentsModel(courseId?: string) {
  const { view: snapshot, actions } = useAcademic();
  const [query, setQuery] = useState("");
  const [personal, setPersonal] = useState<PersonalFacet>("all");
  const [official, setOfficial] = useState<OfficialFacet>("all");
  const [chosenCourse, setCourse] = useState("all");
  const course = courseId ?? chosenCourse;
  const [sort, setSort] = useState<AssignmentSortMode>("due");
  const [view, setView] = useState<"grouped" | "list">("grouped");
  const [includeArchived, setIncludeArchived] = useState(false);
  const [searchParams, setSearchParams] = useSearchParams();
  // WC-04: archived, hidden and Canvas-concluded courses leave the default queue; their work is kept and one click away.
  const activeIds = useMemo(() => activeCourseIds(snapshot), [snapshot]);
  const inactiveCourses = courseId ? [] : snapshot.courses.filter(c => !activeIds.has(c.id));
  const scoped = useMemo(() => snapshot.assignments.filter(a => courseId ? a.courseId === courseId
    : includeArchived || activeIds.has(a.courseId) || course === a.courseId || !snapshot.courses.some(c => c.id === a.courseId)), [snapshot, activeIds, includeArchived, course, courseId]);
  const requestedEdit = searchParams.get("edit");
  const [editor, setEditor] = useState<"new" | string | null>(() => requestedEdit && snapshot.assignments.some(item => item.id === requestedEdit) ? requestedEdit : null);
  const filtered = useMemo(() => sortAssignments(scoped.filter(a => {
    const matchesQuery = [a.title, a.description, a.personalNotes].join(" ").toLowerCase().includes(query.toLowerCase());
    return matchesQuery && matchesStatusFacets(a, personal, official) && (course === "all" || a.courseId === course);
  }), sort), [scoped, query, personal, official, course, sort]);
  const groups = useMemo(() => groupAssignmentsForPlanning(filtered), [filtered]);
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
  return {
    snapshot, scoped, filtered, groups, lifecycles, editing, editor, editorCourses, courseOptions, activeIds, inactiveCourses, scopedToCourse: Boolean(courseId),
    filters: { query, personal, official, course, sort, view, includeArchived },
    setQuery, setPersonal, setOfficial, setCourse, setSort, setView, setIncludeArchived, setEditor, openNew, closeEditor, save,
    setStatus: actions.setStatus, remove: actions.deleteAssignment,
  };
}
export type AssignmentsModel = ReturnType<typeof useAssignmentsModel>;

/** Assignment detail behaviour: the record, its course and everything linked to it, plus the existing actions. */
export function useAssignmentDetailModel(assignmentId: string | undefined) {
  const { view: snapshot, actions } = useAcademic();
  const assignment = snapshot.assignments.find(item => item.id === assignmentId);
  if (!assignment) return null;
  return {
    assignment,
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
