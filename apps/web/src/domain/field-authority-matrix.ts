import type { ProviderEntityType, ProviderFieldsByType } from "./provider-model";

/**
 * Field authority matrix (NS-CAI-004, CAI-DEC-03; docs/5.0.1/FIELD-AUTHORITY-MATRIX.md is generated from the same rules).
 *
 * Every provider field the Canvas mapper produces has exactly one row here; field-authority-matrix.test.ts fails when
 * a mapped field has no row. Authority is per field, never inferred from timestamps or from which workspace edited it:
 * - provider:  official Canvas/institution value. Read-only in NORTHSTAR; replaced only by a validated provider read.
 * - northstar: personal workflow value. Editable only through the overlay service; a provider refresh never touches it.
 * - derived:   calculated by NORTHSTAR from listed inputs with a rule version; labelled as an estimate where relevant.
 */
export type FieldAuthority = "provider" | "northstar" | "derived";
export type FieldSensitivity = "public-course" | "personal" | "academic-record";
export type ReconcileRule = "replace-on-validated-read" | "never-overwritten-by-provider" | "recomputed-from-inputs";

export interface FieldAuthorityRow {
  entity: ProviderEntityType | "overlay" | "derived";
  field: string;
  authority: FieldAuthority;
  editableInNorthstar: boolean;
  /** Canvas source field(s), or the NORTHSTAR rule name. */
  source: string;
  sensitivity: FieldSensitivity;
  reconcile: ReconcileRule;
}

type ProviderRowSpec<T extends ProviderEntityType> = Record<keyof ProviderFieldsByType[T] & string, [source: string, sensitivity?: FieldSensitivity]>;

const course: ProviderRowSpec<"course"> = {
  name: ["course.name (course_code fallback; nickname is never stored as the official name)"], courseCode: ["course.course_code"],
  workflowState: ["course.workflow_state"], termId: ["course.enrollment_term_id / course.term.id"], startAt: ["course.start_at"],
  endAt: ["course.end_at"], timeZone: ["course.time_zone"], instructors: ["course.teachers[].display_name (include[]=teachers, permission-dependent)"],
  htmlUrl: ["derived from tenant origin + course id (Canvas UI URL)"], uuid: ["course.uuid"],
};
const term: ProviderRowSpec<"term"> = { name: ["course.term.name"], startAt: ["course.term.start_at"], endAt: ["course.term.end_at"] };
const enrollment: ProviderRowSpec<"enrollment"> = {
  courseId: ["enrollment.course_id"], enrollmentType: ["enrollment.type"], enrollmentState: ["enrollment.enrollment_state"],
  sectionExternalId: ["enrollment.course_section_id"], currentScore: ["enrollment.grades.current_score", "academic-record"],
  finalScore: ["enrollment.grades.final_score", "academic-record"], currentGrade: ["enrollment.grades.current_grade", "academic-record"],
  finalGrade: ["enrollment.grades.final_grade", "academic-record"], gradesHtmlUrl: ["enrollment.grades.html_url"],
};
const assignmentGroup: ProviderRowSpec<"assignment-group"> = {
  courseId: ["assignment_group (course scope)"], name: ["assignment_group.name"], position: ["assignment_group.position"], groupWeight: ["assignment_group.group_weight"],
};
const assignment: ProviderRowSpec<"assignment"> = {
  courseId: ["assignment.course_id"], assignmentGroupId: ["assignment.assignment_group_id"], title: ["assignment.name"],
  descriptionText: ["assignment.description (HTML, sanitized to text)"], descriptionLinks: ["assignment.description <a href> (https only)"],
  dueAt: ["assignment.due_at"], unlockAt: ["assignment.unlock_at"], lockAt: ["assignment.lock_at"], pointsPossible: ["assignment.points_possible"],
  gradingType: ["assignment.grading_type"], submissionTypes: ["assignment.submission_types (descriptive only; never enables an action)"],
  published: ["assignment.published"], lockedForUser: ["assignment.locked_for_user"], lockExplanation: ["assignment.lock_explanation (sanitized)"],
  htmlUrl: ["assignment.html_url"], externalToolUrl: ["assignment.external_tool_tag_attributes.url (link only, no LTI launch)"],
  allowedAttempts: ["assignment.allowed_attempts"], omitFromFinalGrade: ["assignment.omit_from_final_grade"],
  rubric: ["assignment.rubric[] (criteria and ratings)"], providerUpdatedAt: ["assignment.updated_at"],
};
const submissionState: ProviderRowSpec<"submission-state"> = {
  courseId: ["submission (course scope)"], assignmentId: ["submission.assignment_id"], workflowState: ["submission.workflow_state", "academic-record"],
  submittedAt: ["submission.submitted_at", "academic-record"], gradedAt: ["submission.graded_at", "academic-record"], postedAt: ["submission.posted_at", "academic-record"],
  late: ["submission.late", "academic-record"], missing: ["submission.missing", "academic-record"], excused: ["submission.excused", "academic-record"],
  score: ["submission.score (null when hidden or unposted)", "academic-record"], grade: ["submission.grade", "academic-record"], attempt: ["submission.attempt", "academic-record"],
  comments: ["submission.submission_comments[] (author_name, created_at, comment)", "academic-record"],
  rubricAssessment: ["submission.rubric_assessment", "academic-record"],
};
const moduleRow: ProviderRowSpec<"module"> = {
  courseId: ["module (course scope)"], name: ["module.name"], position: ["module.position"], unlockAt: ["module.unlock_at"], state: ["module.state"],
  requireSequentialProgress: ["module.require_sequential_progress"], itemCount: ["module.items_count"], published: ["module.published"],
};
const moduleItem: ProviderRowSpec<"module-item"> = {
  courseId: ["module_item (course scope)"], moduleId: ["module_item.module_id"], title: ["module_item.title"], itemType: ["module_item.type (supported vocabulary)"],
  rawType: ["module_item.type (as returned)"], position: ["module_item.position"], indent: ["module_item.indent"], htmlUrl: ["module_item.html_url"],
  externalUrl: ["module_item.external_url (https only)"], contentExternalId: ["module_item.content_id"], pageSlug: ["module_item.page_url"],
  completionRequirement: ["module_item.completion_requirement.type"], lockedForUser: ["module_item.content_details.locked_for_user"], published: ["module_item.published"],
};
const page: ProviderRowSpec<"page"> = {
  courseId: ["page (course scope)"], title: ["page.title"], slug: ["page.url"], htmlUrl: ["page.html_url"], providerUpdatedAt: ["page.updated_at"],
  published: ["page.published"], frontPage: ["page.front_page"], lockedForUser: ["page.locked_for_user"], bodyText: ["page.body (HTML, sanitized to text, read on demand)"],
  bodyLinks: ["page.body <a href> (https only)"], bodyTruncated: ["NORTHSTAR cache bound applied to page.body"], bodyVersion: ["page.updated_at of the cached body"],
};
const file: ProviderRowSpec<"file"> = {
  courseId: ["file (course scope)"], displayName: ["file.display_name"], contentType: ["file.content-type"], sizeBytes: ["file.size"],
  providerUpdatedAt: ["file.updated_at"], locked: ["file.locked"], hidden: ["file.hidden"], lockedForUser: ["file.locked_for_user"],
  htmlUrl: ["derived Canvas UI URL (signed download URLs are never stored)"],
};
const calendarEvent: ProviderRowSpec<"calendar-event"> = {
  courseId: ["calendar_event.context_code (course_*)"], contextCode: ["calendar_event.context_code"], title: ["calendar_event.title"],
  startAt: ["calendar_event.start_at"], endAt: ["calendar_event.end_at"], allDay: ["calendar_event.all_day"], locationName: ["calendar_event.location_name"],
  descriptionText: ["calendar_event.description (HTML, sanitized to text)"], htmlUrl: ["calendar_event.html_url"], workflowState: ["calendar_event.workflow_state"],
  timeZone: ["calendar_event.time_zone_edited / course time zone"],
};

const PROVIDER_SPECS: { [T in ProviderEntityType]: ProviderRowSpec<T> } = {
  term, course, enrollment, "assignment-group": assignmentGroup, assignment, "submission-state": submissionState,
  module: moduleRow, "module-item": moduleItem, page, file, "calendar-event": calendarEvent,
};

const OVERLAY_ROWS: Array<[string, string]> = [
  ["priority", "Personal priority (low/normal/high/urgent)"],
  ["personalStatus", "Personal planning status (not started/in progress/completed by you/missing); never Submitted/Graded"],
  ["personalNotes", "Personal notes"],
  ["estimatedMinutes", "Personal effort estimate"],
  ["personalTargetAt", "Personal target date; separate from the official due date"],
  ["personalLabel", "Personal course label; separate from the official course name"],
  ["color", "Personal course colour"],
  // 5.0.3 (course lifecycle WC-04 and the resource library). Personal only; Canvas is never written.
  ["personalGoals", "Personal course goals"],
  ["visibility", "Personal course archive/hide (active, hidden, archived); separate from the official workflow_state (concluded)"],
  ["visibilityChangedAt", "When the personal archive/hide last changed"],
  ["resourceType", "Personal library type for a Canvas page, file or module link (overrides the inferred type)"],
  ["tags", "Personal library tags"],
  ["confirmedAssignmentIds", "Assignments you linked to a resource (personal relationship)"],
  ["rejectedAssignmentIds", "Suggested relationships you rejected (suggestions only; official links are not rejectable)"],
  ["bookmarked", "Personal bookmark on a library resource"],
  // 5.0.4 universal event editing: a personal adjustment of an official calendar event; Canvas is never written.
  ["eventTitle", "Your title for a Canvas calendar event (Canvas's title is kept and shown as the official value)"],
  ["eventStartsAt", "Your start time for a Canvas calendar event (adjustment; the official time is kept)"],
  ["eventEndsAt", "Your end time for a Canvas calendar event (adjustment; the official time is kept)"],
  ["eventLocation", "Your location for a Canvas calendar event (adjustment)"],
  ["reminderMinutes", "Your reminder for a Canvas calendar event (minutes before it starts)"],
];

const DERIVED_ROWS: Array<[string, string]> = [
  ["assignment.lifecycle", "rule status-1 (v2, 5.0.2): providerState only from the provider submission record; personalStatus only from the overlay; both shown separately"],
  ["assignment.overdue", "rule overdue-1 (5.0.2): official due date passed and not finished for planning (provider Submitted/Graded or personally Completed)"],
  ["course.progress", "rule WC-03 progress-1 (5.0.2): finished-for-planning assignments / assignments; labelled as including work you marked complete"],
  ["course.workloadMinutes", "rule workload-1: sum of personal estimates (or the stated default) of open work; labelled as an estimate"],
  ["gradebook.recordedPercentage", "rule grade-summary-1: scored points / possible points; excludes unscored items; labelled as recorded, not official"],
  ["record.freshness", "rule freshness-1: age of the last successful scope read against FRESHNESS_POLICY"],
  ["course.officialState", "rule course-state-1 (5.0.3): concluded when Canvas workflow_state is completed or the record is archived; unavailable when not returned on the last complete read"],
  ["course.inActivePlanning", "rule course-state-1 (5.0.3): personally active and not concluded; never changes or removes linked records"],
  ["calendar.deadline", "rule calendar-1 (5.0.3): projected from the assignment's official due date (not copied); the personal target is a separate item"],
  ["library.resourceType", "rule library-type-1 (5.0.3): from the file type or Canvas item type (source), else inferred and labelled; yours when set"],
  ["library.relationship", "rule library-relation-1 (5.0.3): instructions link (definite), same module (suggested), or yours"],
  ["library.version", "rule library-version-1 (5.0.3): Canvas-reported changes from the sync history; earlier file contents are not stored"],
  ["calendar.adjustment", "rule event-adjust-1 (5.0.4): a Canvas event is shown with your adjustment; the official values are kept beside it and a later Canvas change to an adjusted field is flagged, never applied over the adjustment"],
  ["dashboard.widget", "rule dashboard-1 (5.0.4): widgets read the live projection through the existing rules; layouts store presentation settings only"],
];

function buildMatrix(): FieldAuthorityRow[] {
  const rows: FieldAuthorityRow[] = [];
  for (const entity of Object.keys(PROVIDER_SPECS) as ProviderEntityType[]) {
    const spec = PROVIDER_SPECS[entity] as Record<string, [string, FieldSensitivity?]>;
    for (const [field, [source, sensitivity]] of Object.entries(spec)) {
      rows.push({ entity, field, authority: "provider", editableInNorthstar: false, source, sensitivity: sensitivity ?? "public-course", reconcile: "replace-on-validated-read" });
    }
  }
  for (const [field, source] of OVERLAY_ROWS) rows.push({ entity: "overlay", field, authority: "northstar", editableInNorthstar: true, source, sensitivity: "personal", reconcile: "never-overwritten-by-provider" });
  for (const [field, source] of DERIVED_ROWS) rows.push({ entity: "derived", field, authority: "derived", editableInNorthstar: false, source, sensitivity: "personal", reconcile: "recomputed-from-inputs" });
  return rows;
}

export const FIELD_AUTHORITY_MATRIX: readonly FieldAuthorityRow[] = buildMatrix();

export function authorityOf(entity: FieldAuthorityRow["entity"], field: string): FieldAuthorityRow | undefined {
  return FIELD_AUTHORITY_MATRIX.find(row => row.entity === entity && row.field === field);
}

/** Overlay field names; the only fields a NORTHSTAR edit of a provider entity may change. */
export const OVERLAY_FIELDS = OVERLAY_ROWS.map(([field]) => field);
