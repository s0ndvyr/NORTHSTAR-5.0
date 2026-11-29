export type AssignmentStatus = "not_started" | "in_progress" | "submitted" | "graded" | "missing";
export type PersonalAssignmentStatus = Exclude<AssignmentStatus, "submitted" | "graded">;
/**
 * Single source of the v1 lifecycle rules (NSX-030, NS-DATA-008). Every consumer asks these instead of comparing raw
 * status values, so the v2 split (personalStatus + providerState, see V1-TO-V2-MIGRATION-SPECIFICATION.md) changes one place.
 * v1 stores one field: Submitted/Graded are provider-owned (demo data until a provider is connected) and read-only locally.
 */
export function isProviderOwnedStatus(status: AssignmentStatus): status is "submitted" | "graded" {
  return status === "submitted" || status === "graded";
}

/** True when the assignment no longer needs work. In v1 only a provider-recorded Submitted/Graded state closes it. */
export function isAssignmentClosed(assignment: { status: AssignmentStatus }): boolean {
  return isProviderOwnedStatus(assignment.status);
}

/**
 * D-3 field authority (owner direction 2026-11-27; CAI-DEC-03). Demo and NORTHSTAR records are locally editable. A
 * record from a real provider (any source other than "demo" or "northstar"; none can exist until a provider adapter is
 * authorized, because the v1 validator accepts only those two) keeps its official fields read-only, while the personal
 * NORTHSTAR overlay stays editable.
 */
export const OFFICIAL_ASSIGNMENT_FIELDS = ["title", "courseId", "description", "dueAt", "pointsPossible"] as const;
export const PERSONAL_ASSIGNMENT_FIELDS = ["priority", "estimatedMinutes", "personalNotes", "status"] as const;

export function isProviderRecordSource(source: string | undefined): boolean {
  return source !== undefined && source !== "demo" && source !== "northstar";
}

export type AssignmentPriority = "low" | "normal" | "high" | "urgent";

/**
 * Origin of a record in the unified workspace view. "canvas" records exist only in the in-memory projection
 * (academic-projection.ts) built from the 5.0.1 provider store; the v1 snapshot validator accepts only "demo" and
 * "northstar", so a provider record can never be written into the v1 snapshot (O-2: no v1 schema change in 5.0.1).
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
}

export interface AcademicAssignment {
  id: string;
  courseId: string;
  title: string;
  description: string;
  /** null only for provider assignments without an official due date (v1 records always have one). */
  dueAt: string | null;
  /** null only for provider assignments without official points (v1 records always have a number). */
  pointsPossible: number | null;
  status: AssignmentStatus;
  priority: AssignmentPriority;
  estimatedMinutes: number;
  personalNotes: string;
  source: RecordSource;
  updatedAt: string;
}

export interface AcademicTerm {
  id: string;
  name: string;
  startsAt: string;
  endsAt: string;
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
}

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
}

export type StudyRating = "again" | "hard" | "good" | "easy";

export interface WritingDraft {
  id: string;
  title: string;
  body: string;
  assignmentId?: string;
  revision: number;
  savedAt: string;
  source: "northstar";
}

/** "institution" marks an official provider calendar event (5.0.1 projection only). */
export type AcademicEventKind = "class" | "study" | "reminder" | "personal" | "institution";

export interface AcademicEvent {
  id: string;
  title: string;
  kind: AcademicEventKind;
  startsAt: string;
  endsAt: string;
  courseId?: string;
  assignmentId?: string;
  notes: string;
  source: RecordSource;
  updatedAt: string;
}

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


export interface AcademicSnapshot {
  schemaVersion: 1;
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

export const ASSIGNMENT_STATUS_LABELS: Record<AssignmentStatus, string> = {
  not_started: "Not started",
  in_progress: "In progress",
  submitted: "Submitted",
  graded: "Graded",
  missing: "Missing",
};
