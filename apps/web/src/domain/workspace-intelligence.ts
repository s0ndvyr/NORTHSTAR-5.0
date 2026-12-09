import { type PersonalAssignmentStatus, assignmentStateText, dueTime, isFinishedForPlanning, isPastDue, needsAttention, selectAssignmentLifecycle, type AcademicAssignment, type AcademicSnapshot } from "./academic";
import { courseState } from "./course-lifecycle";

export type WorkspaceResultKind = "WORKSPACE" | "COURSE" | "ASSIGNMENT" | "EVENT" | "RESOURCE" | "DRAFT";
export interface WorkspaceSearchResult {
  id: string;
  title: string;
  detail: string;
  type: WorkspaceResultKind;
  to: string;
}
export interface StudyGuideSection {
  title: string;
  items: string[];
}
export interface CourseStudyGuide {
  courseId: string;
  courseCode: string;
  courseName: string;
  instructor: string;
  progress: number;
  sections: StudyGuideSection[];
}

export type NotificationTone = "urgent" | "today" | "info";
export interface AcademicNotification {
  id: string;
  title: string;
  detail: string;
  to: string;
  tone: NotificationTone;
}

const workspaces = [
  { id: "overview", title: "Overview", detail: "Open workspace", type: "WORKSPACE" as const, to: "/" },
  { id: "assignments", title: "Assignments", detail: "Open workspace", type: "WORKSPACE" as const, to: "/assignments" },
  { id: "courses", title: "Courses", detail: "Open workspace", type: "WORKSPACE" as const, to: "/courses" },
  { id: "calendar", title: "Calendar", detail: "Open workspace", type: "WORKSPACE" as const, to: "/calendar" },
  { id: "study", title: "Study Lab", detail: "Open workspace", type: "WORKSPACE" as const, to: "/study" },
  { id: "gradebook", title: "Gradebook", detail: "Open workspace", type: "WORKSPACE" as const, to: "/gradebook" },
  { id: "review", title: "Review Center", detail: "Open workspace", type: "WORKSPACE" as const, to: "/review" },
  { id: "resources", title: "Resources", detail: "Open workspace", type: "WORKSPACE" as const, to: "/resources" },
  { id: "ai", title: "AI Workspace", detail: "Open workspace", type: "WORKSPACE" as const, to: "/ai" },
  { id: "canvas", title: "Canvas Integration", detail: "View connection readiness", type: "WORKSPACE" as const, to: "/integrations/canvas" },
  { id: "settings", title: "Settings", detail: "Open workspace", type: "WORKSPACE" as const, to: "/settings" },
];

export type AssignmentSortMode = "due" | "priority" | "updated" | "target";

/** The student's own target when set, otherwise the official due date (personal deadlines never replace the official one). */
export function planningTime(assignment: AcademicAssignment): number {
  return assignment.personalTargetAt ? Date.parse(assignment.personalTargetAt) : dueTime(assignment);
}

export function sortAssignments(assignments: AcademicAssignment[], mode: AssignmentSortMode): AcademicAssignment[] {
  const priorityRank: Record<AcademicAssignment["priority"], number> = { urgent: 0, high: 1, normal: 2, low: 3 };
  return assignments.slice().sort((a,b) => mode === "priority"
    ? priorityRank[a.priority] - priorityRank[b.priority] || dueTime(a) - dueTime(b)
    : mode === "updated"
      ? Date.parse(b.updatedAt) - Date.parse(a.updatedAt)
      : mode === "target"
        ? planningTime(a) - planningTime(b) || dueTime(a) - dueTime(b)
        : dueTime(a) - dueTime(b));
}

export type PlanningGroupId = "attention" | "today" | "week" | "later" | "undated" | "finished";
export interface PlanningGroup { id: PlanningGroupId; title: string; note: string; assignments: AcademicAssignment[] }
const PLANNING_GROUPS: Array<Omit<PlanningGroup, "assignments">> = [
  { id: "attention", title: "Needs attention", note: "Past due, or marked missing by you" },
  { id: "today", title: "Due today", note: "Official due date is today" },
  { id: "week", title: "Next 7 days", note: "Due within the coming week" },
  { id: "later", title: "Later", note: "Due after the coming week" },
  { id: "undated", title: "No due date", note: "The course has not set a due date" },
  { id: "finished", title: "Finished for planning", note: "Submitted or Graded by the provider, or completed by you" },
];

/** Assignment-workspace grouping (5.0.2). Each item lands in exactly one group; order inside a group is kept. */
export function groupAssignmentsForPlanning(assignments: AcademicAssignment[], now: Date = new Date()): PlanningGroup[] {
  const time = now.getTime();
  const today = now.toDateString();
  const week = time + 7 * 86_400_000;
  const groupOf = (item: AcademicAssignment): PlanningGroupId => {
    if (isFinishedForPlanning(item)) return "finished";
    if (needsAttention(item, time)) return "attention";
    if (item.dueAt === null) return "undated";
    if (new Date(item.dueAt).toDateString() === today) return "today";
    return Date.parse(item.dueAt) <= week ? "week" : "later";
  };
  const groups = PLANNING_GROUPS.map(group => ({ ...group, assignments: [] as AcademicAssignment[] }));
  for (const item of assignments) groups.find(group => group.id === groupOf(item))!.assignments.push(item);
  return groups.filter(group => group.assignments.length > 0);
}

export type PersonalFacet = "all" | "none" | PersonalAssignmentStatus;
export type OfficialFacet = "all" | "none" | "submitted" | "graded";
/** Search/filter facets (spec section 5): personal status and provider status are separate filters. */
export function matchesStatusFacets(item: AcademicAssignment, personal: PersonalFacet, official: OfficialFacet): boolean {
  const lifecycle = selectAssignmentLifecycle(item);
  const personalOk = personal === "all" || (personal === "none" ? lifecycle.personal === null : lifecycle.personal === personal);
  const officialOk = official === "all" || (official === "none" ? lifecycle.provider === null : lifecycle.provider === official);
  return personalOk && officialOk;
}

export function selectCourseProgress(snapshot: AcademicSnapshot, courseId: string): number {
  const course = snapshot.courses.find(item => item.id === courseId);
  if (!course) return 0;
  const assignments = snapshot.assignments.filter(item => item.courseId === courseId);
  // WC-03 (owner decision 2026-11-28): progress is always derived. A course with no assignments is 0%; the stored
  // `course.progress` value is kept untouched for compatibility (no migration) but is no longer read or edited.
  if (!assignments.length) return 0;
  // Counts work the student marked Completed as well as provider Submitted/Graded (spec section 5); the label says so.
  const completed = assignments.filter(isFinishedForPlanning).length;
  return Math.round(completed / assignments.length * 100);
}

export function buildCourseStudyGuide(snapshot: AcademicSnapshot, courseId: string): CourseStudyGuide | null {
  const course = snapshot.courses.find(item => item.id === courseId);
  if (!course) return null;
  const resources = (snapshot.resources ?? []).filter(item => item.courseId === courseId);
  const cards = (snapshot.studyCards ?? []).filter(item => item.courseId === courseId);
  const assignments = snapshot.assignments.filter(item => item.courseId === courseId && !isFinishedForPlanning(item))
    .slice().sort((a,b) => dueTime(a) - dueTime(b));
  const sourceSuffix = (card: { sourceRefs?: Array<{ title: string }> }) => card.sourceRefs?.length ? " (source: " + card.sourceRefs.map(ref => ref.title).join(", ") + ")" : "";
  const sections: StudyGuideSection[] = [
    { title: "Concepts to understand", items: [...new Set(cards.map(item => item.prompt))] },
    { title: "Flashcard recall", items: cards.filter(item => (item.kind ?? "flashcard") === "flashcard").map(item => item.prompt + " — " + item.answer + sourceSuffix(item)) },
    { title: "Practice questions", items: cards.filter(item => item.kind === "practice-question").map(item => item.prompt + " — " + item.answer + sourceSuffix(item)) },
    { title: "Summaries", items: cards.filter(item => item.kind === "summary").map(item => item.prompt + ": " + item.answer + sourceSuffix(item)) },
    // 5.0.3: every study item keeps where it came from; the guide lists those sources once.
    { title: "Sources referenced", items: [...new Set(cards.flatMap(item => (item.sourceRefs ?? []).map(ref => (ref.type === "resource" ? "Resource" : ref.type === "assignment" ? "Assignment" : ref.type === "module" ? "Module" : "Course") + ": " + ref.title)))] },
    { title: "Course materials", items: resources.map(item => item.title + (item.description ? " — " + item.description : "")) },
    { title: "Open coursework", items: assignments.map(item => item.title + " — " + assignmentStateText(item).toLowerCase() + (item.dueAt ? " — due " + new Date(item.dueAt).toLocaleString() : " — no due date")) },
  ].filter(section => section.items.length > 0);
  return {
    courseId, courseCode: course.code, courseName: course.name, instructor: course.instructor,
    progress: selectCourseProgress(snapshot, courseId), sections,
  };
}

export function searchWorkspaceResults(snapshot: AcademicSnapshot, query: string, limit = 14): WorkspaceSearchResult[] {
  const normalized = query.trim().toLocaleLowerCase();
  // 5.0.3: search covers archived, hidden and concluded courses too (history stays findable), labelled as such.
  const courseTag = (courseId: string | undefined) => {
    const course = snapshot.courses.find(item => item.id === courseId);
    if (!course) return { code: undefined, note: "", inactive: false };
    const state = courseState(course);
    return { code: course.code, note: state.inActivePlanning ? "" : " · " + state.label, inactive: !state.inActivePlanning };
  };
  const archivedQuery = (courseId: string | undefined) => courseTag(courseId).inactive ? "&archived=1" : "";
  const rows: WorkspaceSearchResult[] = [
    ...workspaces,
    ...snapshot.courses.map(item => ({
      id: "course-" + item.id, title: item.name, detail: item.code + " · " + item.instructor + (item.personalLabel ? " · " + item.personalLabel : "") + courseTag(item.id).note,
      type: "COURSE" as const, to: "/courses/" + item.id,
    })),
    ...snapshot.assignments.map(item => ({
      id: "assignment-" + item.id, title: item.title,
      detail: (courseTag(item.courseId).code ?? "COURSE") + " · " + assignmentStateText(item) + courseTag(item.courseId).note,
      type: "ASSIGNMENT" as const, to: "/assignments/" + item.id,
    })),
    ...(snapshot.events ?? []).map(item => ({
      id: "event-" + item.id, title: item.title,
      detail: "Calendar · " + new Date(item.startsAt).toLocaleDateString() + (item.recurrence ? " · repeats" : "") + courseTag(item.courseId).note,
      type: "EVENT" as const, to: "/calendar?view=agenda" + archivedQuery(item.courseId),
    })),
    ...(snapshot.resources ?? []).map(item => ({
      id: "resource-" + item.id, title: item.title,
      detail: "Resource · " + (courseTag(item.courseId).code ?? "General") + (item.topic ? " · " + item.topic : "") + (item.tags?.length ? " · " + item.tags.join(", ") : "") + courseTag(item.courseId).note,
      type: "RESOURCE" as const, to: "/resources?course=" + encodeURIComponent(item.courseId) + archivedQuery(item.courseId),
    })),
    ...(snapshot.writingDrafts ?? []).map(item => ({
      id: "draft-" + item.id, title: item.title,
      detail: "Saved writing · " + new Date(item.savedAt).toLocaleDateString(),
      type: "DRAFT" as const, to: "/review",
    })),
  ];
  const filtered = normalized
    ? rows.filter(row => (row.title + " " + row.detail + " " + row.type).toLocaleLowerCase().includes(normalized))
    : rows;
  return filtered.slice(0, Math.max(0, limit));
}

export function selectAcademicNotifications(snapshot: AcademicSnapshot, now = new Date(), limit = 12): AcademicNotification[] {
  const time = now.getTime();
  const today = now.toDateString();
  const horizon = time + 7 * 24 * 60 * 60 * 1000;
  const notifications: AcademicNotification[] = [
    ...snapshot.assignments
      .filter(item => needsAttention(item, time))
      .map(item => ({
        id: "assignment-" + item.id, title: item.title,
        detail: (snapshot.courses.find(course => course.id === item.courseId)?.code ?? "COURSE") + " · " + (selectAssignmentLifecycle(item).markedMissing ? "Marked missing" : "Past due"),
        to: "/assignments", tone: "urgent" as const,
      })),
    ...snapshot.assignments
      .filter(item => !isFinishedForPlanning(item) && !selectAssignmentLifecycle(item).markedMissing && item.dueAt !== null && new Date(item.dueAt).toDateString() === today)
      .map(item => ({
        id: "today-" + item.id, title: item.title,
        detail: (snapshot.courses.find(course => course.id === item.courseId)?.code ?? "COURSE") + " · Due today",
        to: "/assignments", tone: "today" as const,
      })),
    // Spec section 5: past due and personally completed without provider confirmation is a low-key nudge, never an alert.
    ...snapshot.assignments
      .filter(item => selectAssignmentLifecycle(item).completedWithoutProviderConfirmation && isPastDue(item, time))
      .map(item => ({
        id: "unconfirmed-" + item.id, title: item.title,
        detail: "You marked this complete; it is not confirmed as submitted",
        to: "/assignments/" + item.id, tone: "info" as const,
      })),
    ...(snapshot.events ?? [])
      .filter(item => Date.parse(item.startsAt) >= time && Date.parse(item.startsAt) <= horizon)
      .map(item => ({
        id: "event-" + item.id, title: item.title,
        detail: "Upcoming · " + new Date(item.startsAt).toLocaleString(),
        to: "/calendar", tone: "info" as const,
      })),
    ...(snapshot.studyCards ?? [])
      .filter(item => Date.parse(item.nextReviewAt) <= time)
      .map(item => ({
        id: "study-" + item.id, title: "Flashcard due: " + item.prompt,
        detail: snapshot.courses.find(course => course.id === item.courseId)?.code ?? "Study Lab",
        to: "/study", tone: "info" as const,
      })),
    ...(snapshot.gradeItems ?? [])
      .filter(item => item.status === "pending")
      .map(item => ({
        id: "grade-" + item.id, title: "Grade pending: " + item.title,
        detail: snapshot.courses.find(course => course.id === item.courseId)?.code ?? "Gradebook",
        to: "/gradebook", tone: "info" as const,
      })),
  ];
  return notifications.slice(0, Math.max(0, limit));
}
