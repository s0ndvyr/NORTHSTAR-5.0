/**
 * Assignment state model, schema version 2 (NS-DATA-008, NSX-030; docs/5.0.0/PERSONAL-COMPLETED-STATE-SPECIFICATION.md).
 * Two independent fields replace the single v1 `status`:
 * - personalStatus: NORTHSTAR-owned planning state, written only by local commands. "completed" means "I have finished
 *   my own work"; it never claims a submission.
 * - providerState: provider-owned Submitted/Graded with provenance, written only by a provider read (or present in demo
 *   data). No local command can create, change or clear it.
 * The persisted v1 shape (single `status`) lives in academic-schema.ts with the reversible conversions.
 */
export type PersonalAssignmentStatus = "not_started" | "in_progress" | "completed" | "missing";
export const PERSONAL_ASSIGNMENT_STATUSES: readonly PersonalAssignmentStatus[] = ["not_started", "in_progress", "completed", "missing"];
export type ProviderAssignmentStatus = "submitted" | "graded";
export interface ProviderAssignmentState {
  status: ProviderAssignmentStatus;
  /** "demo" for illustrative data (and every converted v1 value); "canvas" only when read from a provider. */
  source: "demo" | "canvas";
  /** When this value was observed at its source (ISO-8601). */
  observedAt: string;
}

/** The derived lifecycle every workspace reads (spec section 4); never read the raw fields for queue or count logic. */
export interface AssignmentLifecycle {
  provider: ProviderAssignmentStatus | null;
  providerSource: ProviderAssignmentState["source"] | null;
  personal: PersonalAssignmentStatus | null;
  /** The provider reports Submitted or Graded (never inferred from a personal status). */
  providerComplete: boolean;
  /** The student marked their own work completed. */
  personallyCompleted: boolean;
  /** Nothing further is expected: provider-complete or personally completed. Queues and counts only; never "submitted". */
  finishedForPlanning: boolean;
  /** The student says they are done but no provider confirmation exists; the UI must say so, not imply submission. */
  completedWithoutProviderConfirmation: boolean;
  /** The student's own "missing" note (official Canvas missing flags are shown from the provider record). */
  markedMissing: boolean;
}

export function selectAssignmentLifecycle(assignment: Pick<AcademicAssignment, "personalStatus" | "providerState">): AssignmentLifecycle {
  const provider = assignment.providerState?.status ?? null;
  const personal = assignment.personalStatus ?? null;
  const providerComplete = provider !== null;
  const personallyCompleted = personal === "completed";
  return {
    provider, providerSource: assignment.providerState?.source ?? null, personal, providerComplete, personallyCompleted,
    finishedForPlanning: providerComplete || personallyCompleted,
    completedWithoutProviderConfirmation: personallyCompleted && !providerComplete,
    markedMissing: personal === "missing" && !providerComplete,
  };
}

/** True when the assignment needs no further planning (provider Submitted/Graded, or personally Completed). */
export function isFinishedForPlanning(assignment: Pick<AcademicAssignment, "personalStatus" | "providerState">): boolean {
  return selectAssignmentLifecycle(assignment).finishedForPlanning;
}
/** Plain-language state for search results and summaries: never says "submitted" for a personal completion. */
export function assignmentStateText(assignment: Pick<AcademicAssignment, "personalStatus" | "providerState">): string {
  const lifecycle = selectAssignmentLifecycle(assignment);
  if (lifecycle.provider) return PROVIDER_STATUS_LABELS[lifecycle.provider] + (lifecycle.providerSource === "demo" ? " (demo data)" : "");
  return PERSONAL_STATUS_SHORT_LABELS[lifecycle.personal ?? "not_started"];
}

/** Open work that is past due or that the student marked missing. */
export function needsAttention(assignment: Pick<AcademicAssignment, "personalStatus" | "providerState" | "dueAt">, now: number = Date.now()): boolean {
  const lifecycle = selectAssignmentLifecycle(assignment);
  return !lifecycle.finishedForPlanning && (lifecycle.markedMissing || isPastDue(assignment, now));
}

/**
 * D-3 field authority (owner direction 2026-11-27; CAI-DEC-03). Demo and NORTHSTAR records are locally editable. A
 * record from a real provider keeps its official fields read-only, while the personal NORTHSTAR overlay stays editable.
 */
export const OFFICIAL_ASSIGNMENT_FIELDS = ["title", "courseId", "description", "dueAt", "pointsPossible"] as const;
export const PERSONAL_ASSIGNMENT_FIELDS = ["priority", "estimatedMinutes", "personalNotes", "personalStatus", "personalTargetAt"] as const;

export function isProviderRecordSource(source: string | undefined): boolean {
  return source !== undefined && source !== "demo" && source !== "northstar";
}

export type AssignmentPriority = "low" | "normal" | "high" | "urgent";

/**
 * Origin of a record in the unified workspace view. "canvas" records exist only in the in-memory projection
 * (academic-projection.ts) built from the 5.0.1 provider store; the local workspace validators (v1 and v2) accept only
 * "demo" and "northstar", so a provider record can never be written into the local workspace.
 */
export type RecordSource = "demo" | "northstar" | "canvas";

/** Official due time in ms; an assignment without an official due date sorts last (never treated as overdue). */
export function dueTime(assignment: { dueAt: string | null }): number {
  return assignment.dueAt ? Date.parse(assignment.dueAt) : Number.POSITIVE_INFINITY;
}
export function isPastDue(assignment: { dueAt: string | null }, now: number = Date.now()): boolean {
  return assignment.dueAt !== null && Date.parse(assignment.dueAt) < now;
}

export interface AcademicCourse {
  id: string;
  code: string;
  name: string;
  instructor: string;
  termId: string;
  color: string;
  progress: number;
  /** Origin of this course record; absent only in early version-1 browser snapshots. */
  source?: RecordSource;
  updatedAt?: string;
  // ---- 5.0.3: NORTHSTAR-owned personal course information (never written by a provider) ----
  /** Personal nickname shown beside the official name; never replaces it. */
  personalLabel?: string;
  personalGoals?: string;
  personalNotes?: string;
  /** WC-04 personal archive/hide. Absent = active. Never deletes anything linked to the course. */
  visibility?: CourseVisibility;
  visibilityChangedAt?: string;
  /** Projection only (Canvas courses): the official lifecycle as Canvas reports it. Never stored locally. */
  officialState?: "active" | "concluded" | "unavailable";
}

/**
 * WC-04 (owner decision 2026-11-28; 5.0.3): a course is archived or hidden, never deleted.
 * - "archived": finished for you; kept as history with everything linked to it.
 * - "hidden": not relevant to your planning (for example a non-academic Canvas course); kept, just not shown by default.
 * Both are personal and reversible, and both are separate from a course Canvas concluded (officialState).
 */
export type CourseVisibility = "active" | "hidden" | "archived";
export const COURSE_VISIBILITIES: readonly CourseVisibility[] = ["active", "hidden", "archived"];

export interface AcademicAssignment {
  id: string;
  courseId: string;
  title: string;
  description: string;
  /** null only for provider assignments without an official due date (v1 records always have one). */
  dueAt: string | null;
  /** null only for provider assignments without official points (v1 records always have a number). */
  pointsPossible: number | null;
  /** NORTHSTAR-owned. Absent when the student has recorded no personal state (e.g. a converted provider-owned v1 record). */
  personalStatus?: PersonalAssignmentStatus;
  /** Provider-owned. Read-only to every local command. */
  providerState?: ProviderAssignmentState;
  priority: AssignmentPriority;
  estimatedMinutes: number;
  personalNotes: string;
  /** NORTHSTAR-owned personal target ("plan to finish by"); never an official due date. v2 only. */
  personalTargetAt?: string;
  source: RecordSource;
  updatedAt: string;
}

export interface AcademicTerm {
  id: string;
  name: string;
  startsAt: string;
  endsAt: string;
  /** Catalogue `sourceKind` (NS-DATA-004 gap closed in v2). Optional only because provider terms are projected. */
  source?: "demo" | "northstar" | "canvas";
}

/** "page" and "file" are provider content (5.0.1 projection only); v1 records use note/link/reference. */
export type AcademicResourceKind = "note" | "link" | "reference" | "page" | "file";

export interface AcademicResource {
  id: string;
  courseId: string;
  title: string;
  kind: AcademicResourceKind;
  description: string;
  url: string;
  content: string;
  createdAt: string;
  updatedAt: string;
  source: RecordSource;
  // ---- 5.0.3 resource library (resource-library.ts) ----
  /** Library type; for provider resources a projection of the source (or your correction), never official data. */
  resourceType?: ResourceType;
  tags?: string[];
  /** Personal relationships to assignments (local or canonical provider ids). */
  assignmentIds?: string[];
  topic?: string;
}

/** Approved library types (owner A/A/A/A/A, Courses/Resources decision 2). */
export type ResourceType = "lecture" | "reading" | "slides" | "document" | "video" | "link" | "dataset" | "reference";
export const RESOURCE_TYPES: readonly ResourceType[] = ["lecture", "reading", "slides", "document", "video", "link", "dataset", "reference"];

/** Where a study item came from (owner decision 4: study materials keep their source references). */
export interface SourceRef { type: "resource" | "assignment" | "module" | "course"; id: string; title: string }
export type StudyCardKind = "flashcard" | "practice-question" | "summary";

export interface StudyCard {
  id: string;
  courseId: string;
  prompt: string;
  answer: string;
  nextReviewAt: string;
  intervalDays: number;
  easeFactor: number;
  repetitions: number;
  createdAt: string;
  updatedAt: string;
  source: "demo" | "northstar";
  /** 5.0.3: absent = flashcard. Practice questions are self-check prompts: no score, timer or attempt is ever kept. */
  kind?: StudyCardKind;
  sourceRefs?: SourceRef[];
}

export type StudyRating = "again" | "hard" | "good" | "easy";

export interface WritingDraft {
  id: string;
  title: string;
  body: string;
  assignmentId?: string;
  revision: number;
  savedAt: string;
  /** Catalogue `updatedAt` (NS-DATA-004 gap closed in v2); always equal to savedAt when written by this build. */
  updatedAt?: string;
  source: "northstar";
}

/** "institution" marks an official provider calendar event (5.0.1 projection only). */
export type AcademicEventKind = "class" | "study" | "reminder" | "personal" | "institution";

export interface AcademicEvent {
  id: string;
  title: string;
  kind: AcademicEventKind;
  /** Canonical instant (ISO-8601). For an all-day event: the start of startDate in the event's time zone. */
  startsAt: string;
  endsAt: string;
  courseId?: string;
  assignmentId?: string;
  notes: string;
  source: RecordSource;
  updatedAt: string;
  // ---- 5.0.3 (calendar-model.ts) ----
  /** IANA time zone the event's wall-clock times belong to (recurrence and all-day dates are computed in it). */
  timeZone?: string;
  /** All-day semantics: startDate..endDate (inclusive, YYYY-MM-DD) are the authority; never shifted by a time zone. */
  allDay?: boolean;
  startDate?: string;
  endDate?: string;
  /** Finer activity than `kind` (kept within the 5.0.2 kinds so earlier builds still read the data). */
  activity?: EventActivity;
  recurrence?: EventRecurrence;
  /** Occurrence keys (YYYY-MM-DD of the original start, in timeZone) that were skipped. */
  exceptions?: string[];
  /** Occurrence key -> changes for that occurrence only. */
  overrides?: Record<string, EventOccurrenceOverride>;
  // ---- 5.0.4 (universal event editing) ----
  /** Where the event takes place (free text). */
  location?: string;
  /** Minutes before the start when NORTHSTAR shows a reminder (0 = at the start). */
  reminderMinutes?: number;
  /**
   * Projection only, never stored locally: the event is an official (Canvas) event shown with the student's personal
   * adjustment. `official` keeps Canvas's values; Canvas itself is not changed.
   */
  adjustment?: EventAdjustment;
}

export interface EventAdjustment {
  /** Fields the adjustment changes (title, startsAt, endsAt, location, notes, reminderMinutes). */
  fields: string[];
  official: { title: string; startsAt: string; endsAt: string; location?: string; notes: string };
  updatedAt: string;
  /** Canvas changed one of the adjusted fields after the adjustment was made (shown; the adjustment is kept). */
  canvasChangedSince: boolean;
}

export type EventActivity = "office-hours" | "exam";
export interface EventRecurrence {
  frequency: "daily" | "weekly" | "monthly";
  /** Every N days/weeks/months (1..12). */
  interval: number;
  /** Weekly only: weekdays 0 (Sunday)..6. Defaults to the start date's weekday. */
  byWeekday?: number[];
  /** Last date (inclusive, YYYY-MM-DD) or an occurrence count; exactly one is required (series are always bounded). */
  until?: string;
  count?: number;
}
export interface EventOccurrenceOverride { startsAt: string; endsAt: string; title?: string; notes?: string }

export interface AssignmentArtifact {
  id: string;
  assignmentId: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  addedAt: string;
  source: "northstar";
}

export type GradeItemStatus = "graded" | "pending" | "missing" | "excused";

export interface GradeItem {
  id: string;
  courseId: string;
  assignmentId?: string;
  title: string;
  score: number | null;
  pointsPossible: number;
  status: GradeItemStatus;
  feedback?: string;
  gradedAt?: string;
  source: RecordSource;
  updatedAt: string;
}

/** @deprecated Legacy local quiz data retained only so older browser backups remain readable. */
export interface PracticeOption {
  id: string;
  text: string;
}

/** @deprecated Legacy local quiz data retained only so older browser backups remain readable. */
export interface PracticeQuestion {
  id: string;
  courseId: string;
  prompt: string;
  options: PracticeOption[];
  correctOptionId: string;
  explanation: string;
  concept: string;
  source: "demo";
}

/** @deprecated Legacy local quiz attempts are preserved for backup compatibility and are not exposed by the 5.0 UI. */
export interface PracticeAttempt {
  id: string;
  courseId: string;
  questionIds: string[];
  answers: Record<string, string>;
  flaggedIds: string[];
  startedAt: string;
  completedAt?: string;
  elapsedSeconds: number;
  durationSeconds?: number;
  score?: number;
  status: "in_progress" | "completed";
}


/** The in-memory workspace is always schema version 2; academic-schema.ts converts stored v1 text reversibly. */
export interface AcademicSnapshot {
  schemaVersion: 2;
  revision: number;
  term: AcademicTerm;
  courses: AcademicCourse[];
  assignments: AcademicAssignment[];
  /** Optional during the version-1 transition so existing browser snapshots remain readable. */
  resources?: AcademicResource[];
  /** Optional during the version-1 transition for existing browser snapshots. */
  studyCards?: StudyCard[];
  /** Local writing drafts remain on this device and can optionally link to coursework. */
  writingDrafts?: WritingDraft[];
  /** Agenda items are separate from assignment due dates. */
  events?: AcademicEvent[];
  /** Scores are explicit records; assignment status alone never implies a numeric grade. */
  gradeItems?: GradeItem[];
  /** File metadata is stored in the snapshot; binary bytes live in a separate IndexedDB object store. */
  artifacts?: AssignmentArtifact[];
  /** @deprecated Read-only compatibility fields for legacy local quiz data; new 5.0 snapshots do not seed or create them. */
  practiceQuestions?: PracticeQuestion[];
  /** @deprecated Preserved in existing snapshots/backups; no 5.0 UI or command creates new attempts. */
  practiceAttempts?: PracticeAttempt[];
}

/**
 * WC-05 (owner decision 2026-11-28): a personal grade record's stored value `graded` is shown as "Scored", so it is
 * never confused with the provider-owned assignment state "Graded". Stored values are unchanged.
 */
export const GRADE_ITEM_STATUS_LABELS: Record<GradeItemStatus, string> = {
  graded: "Scored",
  pending: "Pending",
  missing: "Missing",
  excused: "Excused",
};

export const PERSONAL_STATUS_LABELS: Record<PersonalAssignmentStatus, string> = {
  not_started: "Not started",
  in_progress: "In progress",
  completed: "Completed (marked by you)",
  missing: "Missing (my note)",
};
/** Short form for compact badges; the full label or a provenance note accompanies it where space allows. */
export const PERSONAL_STATUS_SHORT_LABELS: Record<PersonalAssignmentStatus, string> = {
  not_started: "Not started",
  in_progress: "In progress",
  completed: "Completed by you",
  missing: "Missing",
};
export const PROVIDER_STATUS_LABELS: Record<ProviderAssignmentStatus, string> = { submitted: "Submitted", graded: "Graded" };

/** Provenance note for a provider-owned value: demo data is never presented as an official record. */
export function providerStateNote(state: ProviderAssignmentState): string {
  return state.source === "demo" ? "Demo data" : "From Canvas, as of " + new Date(state.observedAt).toLocaleString();
}
