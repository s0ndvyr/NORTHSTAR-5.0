import type { AcademicAssignment, AcademicCourse, AcademicEvent, AssignmentArtifact, AcademicResource, AcademicSnapshot, PersonalAssignmentStatus, GradeItem, PracticeAttempt, PracticeQuestion, StudyCard, StudyRating, WritingDraft } from "./academic";
import { OFFICIAL_ASSIGNMENT_FIELDS, PERSONAL_ASSIGNMENT_STATUSES, isProviderRecordSource } from "./academic";
import { ASSIGNMENT_STATUSES_V1, downgradeSnapshot, sameSnapshot, upgradeSnapshot, type AcademicSnapshotV1, type DowngradeLoss } from "./academic-schema";
import { isUpgradeGateOpen } from "./data-upgrade-gate";
import { runMigration, type MigrationOutcome, type TextStore } from "./migration-procedure";
import { isCourseVisibility, validCourseExtensions, validEventExtensions, validResourceExtensions, validStudyExtensions } from "./academic-extensions";
import { isCanonicalProviderReference } from "./provider-model";
import { demoAssignments, demoCourses, demoEvents, demoGradeItems, demoResources, demoStudyCards, demoTerm } from "./demo-data";
import { BUILD_INFO } from "./build-info";

export const ACADEMIC_STORAGE_KEY = "northstar-5-academic-demo-v1";
export const ACADEMIC_CONFLICTS_KEY = "northstar-5-academic-conflicts-v1";
/** Byte-for-byte copies of stored academic data that could not be loaded; only the user may delete them. */
export const ACADEMIC_RECOVERY_KEY = "northstar-5-academic-recovery-v1";
/**
 * Exact pre-upgrade copies of the stored v1 workspace (V1-TO-V2-MIGRATION-SPECIFICATION.md BR-1, BR-2). Written before
 * the first v2 write; never removed except by an explicit user action. A list, so a later upgrade of different v1 text
 * (for example after restoring the original) never replaces an earlier copy.
 */
export const ACADEMIC_PREMIGRATION_KEY = "northstar-5-academic-premigration-v1";
export type StoredSchemaVersion = 1 | 2;
/** Journal of a workspace-archive restore in progress (NSX-029, workspace-archive.ts); absent when none is running. */
export const ARCHIVE_RESTORE_JOURNAL_KEY = "northstar-5-archive-restore-journal-v1";
const VALID_PRIORITIES = ["low", "normal", "high", "urgent"] as const;

export type CourseInput = Pick<AcademicCourse, "code" | "name" | "instructor" | "color" | "progress"> & Partial<Pick<AcademicCourse, "personalLabel" | "personalGoals" | "personalNotes">>;
export type AssignmentArtifactInput = Pick<AssignmentArtifact, "id" | "assignmentId" | "fileName" | "mimeType" | "sizeBytes">;
export type AssignmentInput = Pick<AcademicAssignment, "courseId" | "title" | "description" | "dueAt" | "pointsPossible" | "priority" | "estimatedMinutes" | "personalNotes">;
/** Local patches may carry personal planning statuses only; Submitted/Graded are provider-owned (NS-DATA-008). */
export type AssignmentPatch = Partial<AssignmentInput> & { personalStatus?: PersonalAssignmentStatus; personalTargetAt?: string | null };
export type ResourceInput = Pick<AcademicResource, "courseId" | "title" | "kind" | "description" | "url" | "content"> & Partial<Pick<AcademicResource, "resourceType" | "tags" | "assignmentIds" | "topic">>;
export type StudyCardInput = Pick<StudyCard, "courseId" | "prompt" | "answer"> & Partial<Pick<StudyCard, "kind" | "sourceRefs">>;
export type WritingDraftInput = Pick<WritingDraft, "title" | "body"> & { id?: string; assignmentId?: string };
export type AcademicEventInput = Pick<AcademicEvent, "title" | "kind" | "startsAt" | "endsAt" | "notes"> & { courseId?: string; assignmentId?: string }
  & Partial<Pick<AcademicEvent, "timeZone" | "allDay" | "startDate" | "endDate" | "activity" | "recurrence" | "exceptions" | "overrides" | "location" | "reminderMinutes">>;
export type GradeItemInput = Pick<GradeItem, "courseId" | "title" | "score" | "pointsPossible" | "status"> & { assignmentId?: string; feedback?: string };

/**
 * Reference check used by validators: a local ID, or a canonical provider reference (5.0.1). The provider store may
 * not hold that record now; the projection then shows the link as unavailable. Attachment ownership stays local-only.
 */
class ReferenceSet extends Set<string> {
  constructor(ids: Iterable<string>, private readonly kind: "course" | "assignment") { super(ids); }
  override has(id: string): boolean { return super.has(id) || isCanonicalProviderReference(id, this.kind); }
}
const hasCourse = (snapshot: AcademicSnapshot, id: string | undefined) => id !== undefined && (snapshot.courses.some(course => course.id === id) || isCanonicalProviderReference(id, "course"));
const assignmentCourseMismatch = (snapshot: AcademicSnapshot, assignmentId: string, courseId: string | undefined) =>
  !isCanonicalProviderReference(assignmentId, "assignment") && snapshot.assignments.find(item => item.id === assignmentId)?.courseId !== courseId;
const hasAssignment = (snapshot: AcademicSnapshot, id: string | undefined) => id !== undefined && (snapshot.assignments.some(item => item.id === id) || isCanonicalProviderReference(id, "assignment"));

function isValidAssignmentInput(input: AssignmentInput, courseIds: Set<string>): boolean {
  return courseIds.has(input.courseId)
    && typeof input.title === "string" && input.title.trim().length > 0
    && typeof input.description === "string"
    && typeof input.dueAt === "string" && Number.isFinite(Date.parse(input.dueAt))
    && typeof input.pointsPossible === "number" && Number.isFinite(input.pointsPossible) && input.pointsPossible >= 0
    && VALID_PRIORITIES.includes(input.priority)
    && typeof input.estimatedMinutes === "number" && Number.isFinite(input.estimatedMinutes) && input.estimatedMinutes >= 0
    && typeof input.personalNotes === "string";
}


export function initialSnapshot(): AcademicSnapshot {
  return {
    schemaVersion: 2,
    revision: 1,
    term: { ...demoTerm },
    courses: demoCourses.map(course => ({ ...course })),
    assignments: demoAssignments.map(assignment => ({ ...assignment })),
    resources: demoResources.map(resource => ({ ...resource })),
    studyCards: demoStudyCards.map(card => ({ ...card })),
    writingDrafts: [],
    events: demoEvents.map(event => ({ ...event })),
    gradeItems: demoGradeItems.map(item => ({ ...item })),
    artifacts: [],
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isIsoDate(value: unknown): value is string {
  return typeof value === "string" && Number.isFinite(Date.parse(value));
}

function isValidAssignment(value: unknown, courseIds: Set<string>, version: StoredSchemaVersion): value is AcademicAssignment {
  if (!isRecord(value)) return false;
  let validState: boolean;
  if (version === 1) {
    validState = typeof value.status === "string" && ASSIGNMENT_STATUSES_V1.includes(value.status as never);
  } else {
    const provider = value.providerState;
    validState = !("status" in value)
      && (value.personalStatus === undefined || PERSONAL_ASSIGNMENT_STATUSES.includes(value.personalStatus as PersonalAssignmentStatus))
      // A local snapshot never holds a real provider value: provider records live in the 5.0.1 provider store.
      && (provider === undefined || (isRecord(provider) && (provider.status === "submitted" || provider.status === "graded") && provider.source === "demo" && isIsoDate(provider.observedAt)))
      && (value.personalTargetAt === undefined || isIsoDate(value.personalTargetAt));
  }
  return typeof value.id === "string" && value.id.length > 0
    && typeof value.courseId === "string" && courseIds.has(value.courseId)
    && typeof value.title === "string" && value.title.trim().length > 0
    && typeof value.description === "string"
    && typeof value.dueAt === "string" && Number.isFinite(Date.parse(value.dueAt))
    && typeof value.pointsPossible === "number" && Number.isFinite(value.pointsPossible) && value.pointsPossible >= 0
    && validState
    && typeof value.priority === "string" && VALID_PRIORITIES.includes(value.priority as typeof VALID_PRIORITIES[number])
    && typeof value.estimatedMinutes === "number" && Number.isFinite(value.estimatedMinutes) && value.estimatedMinutes >= 0
    && typeof value.personalNotes === "string"
    && (value.source === "demo" || value.source === "northstar")
    && typeof value.updatedAt === "string" && Number.isFinite(Date.parse(value.updatedAt));
}

function isValidResource(value: unknown, courseIds: Set<string>, assignmentIds?: Set<string>): value is AcademicResource {
  if (!isRecord(value) || !validResourceExtensions(value)) return false;
  if (Array.isArray(value.assignmentIds) && assignmentIds && !value.assignmentIds.every(id => assignmentIds.has(String(id)))) return false;
  const validKind = value.kind === "note" || value.kind === "link" || value.kind === "reference";
  let validUrl = typeof value.url === "string";
  if (typeof value.url === "string" && value.url) { try { validUrl = new URL(value.url).protocol === "https:"; } catch { validUrl = false; } }
  return typeof value.id === "string" && value.id.length > 0
    && typeof value.courseId === "string" && courseIds.has(value.courseId)
    && typeof value.title === "string" && value.title.trim().length > 0
    && validKind && typeof value.description === "string" && validUrl
    && typeof value.content === "string"
    && typeof value.createdAt === "string" && Number.isFinite(Date.parse(value.createdAt))
    && typeof value.updatedAt === "string" && Number.isFinite(Date.parse(value.updatedAt))
    && (value.source === "demo" || value.source === "northstar");
}

function isValidEvent(value: unknown, courseIds: Set<string>, assignmentIds: Set<string>): value is AcademicEvent {
  if (!isRecord(value) || !validEventExtensions(value)) return false;
  return typeof value.id === "string" && value.id.length > 0
    && typeof value.title === "string" && value.title.trim().length > 0
    && ["class", "study", "reminder", "personal"].includes(String(value.kind))
    && typeof value.startsAt === "string" && Number.isFinite(Date.parse(value.startsAt))
    && typeof value.endsAt === "string" && Number.isFinite(Date.parse(value.endsAt))
    && Date.parse(value.endsAt) > Date.parse(value.startsAt)
    && (value.courseId === undefined || (typeof value.courseId === "string" && courseIds.has(value.courseId)))
    && (value.assignmentId === undefined || (typeof value.assignmentId === "string" && assignmentIds.has(value.assignmentId)))
    && typeof value.notes === "string"
    && (value.source === "demo" || value.source === "northstar")
    && typeof value.updatedAt === "string" && Number.isFinite(Date.parse(value.updatedAt));
}

function isValidGradeItem(value: unknown, courseIds: Set<string>, assignmentIds: Set<string>): value is GradeItem {
  if (!isRecord(value)) return false;
  const validStatus = ["graded", "pending", "missing", "excused"].includes(String(value.status));
  const validScore = value.score === null || (typeof value.score === "number" && Number.isFinite(value.score) && value.score >= 0);
  const validScoredState = value.status === "graded" ? typeof value.score === "number" : value.score === null;
  return typeof value.id === "string" && value.id.length > 0
    && typeof value.courseId === "string" && courseIds.has(value.courseId)
    && (value.assignmentId === undefined || (typeof value.assignmentId === "string" && assignmentIds.has(value.assignmentId)))
    && typeof value.title === "string" && value.title.trim().length > 0
    && validScore && validScoredState && typeof value.pointsPossible === "number"
    && Number.isFinite(value.pointsPossible) && value.pointsPossible > 0
    && validStatus && (value.feedback === undefined || typeof value.feedback === "string")
    && (value.gradedAt === undefined || (typeof value.gradedAt === "string" && Number.isFinite(Date.parse(value.gradedAt))))
    && (value.source === "demo" || value.source === "northstar")
    && typeof value.updatedAt === "string" && Number.isFinite(Date.parse(value.updatedAt));
}

function isValidAssignmentArtifact(value: unknown, assignmentIds: Set<string>): value is AssignmentArtifact {
  if (!isRecord(value)) return false;
  return typeof value.id === "string" && value.id.length > 0
    && typeof value.assignmentId === "string" && assignmentIds.has(value.assignmentId)
    && typeof value.fileName === "string" && value.fileName.trim().length > 0
    && typeof value.mimeType === "string"
    && typeof value.sizeBytes === "number" && Number.isFinite(value.sizeBytes) && value.sizeBytes >= 0
    && typeof value.addedAt === "string" && Number.isFinite(Date.parse(value.addedAt))
    && value.source === "northstar";
}

function isValidWritingDraft(value: unknown, assignmentIds: Set<string>, version: StoredSchemaVersion): value is WritingDraft {
  if (!isRecord(value)) return false;
  if (version === 2 && !isIsoDate(value.updatedAt)) return false;
  return typeof value.id === "string" && value.id.length > 0
    && typeof value.title === "string" && value.title.trim().length > 0
    && typeof value.body === "string"
    && (value.assignmentId === undefined || (typeof value.assignmentId === "string" && assignmentIds.has(value.assignmentId)))
    && typeof value.revision === "number" && Number.isInteger(value.revision) && value.revision >= 1
    && typeof value.savedAt === "string" && Number.isFinite(Date.parse(value.savedAt))
    && value.source === "northstar";
}

function isValidStudyCard(value: unknown, courseIds: Set<string>): value is StudyCard {
  if (!isRecord(value) || !validStudyExtensions(value)) return false;
  return typeof value.id === "string" && value.id.length > 0
    && typeof value.courseId === "string" && courseIds.has(value.courseId)
    && typeof value.prompt === "string" && value.prompt.trim().length > 0
    && typeof value.answer === "string" && value.answer.trim().length > 0
    && typeof value.nextReviewAt === "string" && Number.isFinite(Date.parse(value.nextReviewAt))
    && typeof value.intervalDays === "number" && Number.isFinite(value.intervalDays) && value.intervalDays >= 0
    && typeof value.easeFactor === "number" && Number.isFinite(value.easeFactor) && value.easeFactor >= 1.3
    && typeof value.repetitions === "number" && Number.isInteger(value.repetitions) && value.repetitions >= 0
    && typeof value.createdAt === "string" && Number.isFinite(Date.parse(value.createdAt))
    && typeof value.updatedAt === "string" && Number.isFinite(Date.parse(value.updatedAt))
    && (value.source === "demo" || value.source === "northstar");
}

function isValidPracticeQuestion(value: unknown, courseIds: Set<string>): value is PracticeQuestion {
  if (!isRecord(value) || !Array.isArray(value.options)) return false;
  const optionIds = new Set<string>();
  for (const option of value.options) {
    if (!isRecord(option) || typeof option.id !== "string" || !option.id || typeof option.text !== "string" || !option.text.trim() || optionIds.has(option.id)) return false;
    optionIds.add(option.id);
  }
  return typeof value.id === "string" && value.id.length > 0
    && typeof value.courseId === "string" && courseIds.has(value.courseId)
    && typeof value.prompt === "string" && value.prompt.trim().length > 0
    && value.options.length >= 2 && typeof value.correctOptionId === "string" && optionIds.has(value.correctOptionId)
    && typeof value.explanation === "string" && value.explanation.trim().length > 0
    && typeof value.concept === "string" && value.concept.trim().length > 0
    && value.source === "demo";
}

function isValidPracticeAttempt(value: unknown, questions: unknown[], courseIds: Set<string>): value is PracticeAttempt {
  if (!isRecord(value) || !Array.isArray(value.questionIds) || !Array.isArray(value.flaggedIds) || !isRecord(value.answers)) return false;
  const questionMap = new Map<string, PracticeQuestion>();
  for (const question of questions) if (isRecord(question) && typeof question.id === "string") questionMap.set(question.id, question as unknown as PracticeQuestion);
  const questionIds = new Set<string>();
  for (const id of value.questionIds) { if (typeof id !== "string" || !questionMap.has(id) || questionIds.has(id)) return false; questionIds.add(id); }
  for (const id of value.flaggedIds) if (typeof id !== "string" || !questionIds.has(id)) return false;
  for (const [questionId, optionId] of Object.entries(value.answers)) { const question = questionMap.get(questionId); if (!question || !question.options.some(option => option.id === optionId)) return false; }
  return typeof value.id === "string" && value.id.length > 0
    && typeof value.courseId === "string" && courseIds.has(value.courseId) && value.questionIds.length > 0 && value.questionIds.every((id: string) => questionMap.get(id)?.courseId === value.courseId)
    && typeof value.startedAt === "string" && Number.isFinite(Date.parse(value.startedAt))
    && (value.completedAt === undefined || (typeof value.completedAt === "string" && Number.isFinite(Date.parse(value.completedAt))))
    && typeof value.elapsedSeconds === "number" && Number.isFinite(value.elapsedSeconds) && value.elapsedSeconds >= 0
    && (value.durationSeconds === undefined || (typeof value.durationSeconds === "number" && Number.isInteger(value.durationSeconds) && value.durationSeconds >= 60 && value.durationSeconds <= 7200))
    && (value.score === undefined || (typeof value.score === "number" && Number.isFinite(value.score) && value.score >= 0 && value.score <= 100))
    && (value.status === "in_progress" || value.status === "completed")
    && (value.status !== "completed" || (typeof value.completedAt === "string" && typeof value.score === "number"))
    && (value.status !== "in_progress" || (value.completedAt === undefined && value.score === undefined));
}
/** Schema version 2: the in-memory workspace and v2 stored text. */
export function isAcademicSnapshot(value: unknown): value is AcademicSnapshot {
  return isValidSnapshot(value, 2);
}

/** Schema version 1, exactly as every build up to 5.0.1 validated it. */
export function isAcademicSnapshotV1(value: unknown): value is AcademicSnapshotV1 {
  return isValidSnapshot(value, 1);
}

function isValidSnapshot(value: unknown, version: StoredSchemaVersion): boolean {
  if (!isRecord(value) || value.schemaVersion !== version || !Number.isInteger(value.revision) || (value.revision as number) < 0) return false;
  if (version === 2 && !(isRecord(value.term) && (value.term.source === "demo" || value.term.source === "northstar"))) return false;
  if (!isRecord(value.term) || typeof value.term.id !== "string" || typeof value.term.name !== "string"
    || typeof value.term.startsAt !== "string" || !Number.isFinite(Date.parse(value.term.startsAt))
    || typeof value.term.endsAt !== "string" || !Number.isFinite(Date.parse(value.term.endsAt)) || Date.parse(value.term.endsAt) <= Date.parse(value.term.startsAt)) return false;
  if (!Array.isArray(value.courses) || !Array.isArray(value.assignments)) return false;
  if (value.resources !== undefined && !Array.isArray(value.resources)) return false;
  if (value.studyCards !== undefined && !Array.isArray(value.studyCards)) return false;
  if (value.writingDrafts !== undefined && !Array.isArray(value.writingDrafts)) return false;
  if (value.events !== undefined && !Array.isArray(value.events)) return false;
  if (value.gradeItems !== undefined && !Array.isArray(value.gradeItems)) return false;
  if (value.artifacts !== undefined && !Array.isArray(value.artifacts)) return false;
  if (value.practiceQuestions !== undefined && !Array.isArray(value.practiceQuestions)) return false;
  if (value.practiceAttempts !== undefined && !Array.isArray(value.practiceAttempts)) return false;
  const courseIds = new Set<string>();
  for (const course of value.courses) {
    if (!isRecord(course) || typeof course.id !== "string" || !course.id
      || typeof course.code !== "string" || typeof course.name !== "string"
      || typeof course.instructor !== "string" || course.termId !== value.term.id
      || typeof course.color !== "string" || typeof course.progress !== "number"
      || !Number.isFinite(course.progress) || course.progress < 0 || course.progress > 100
      || (course.source !== undefined && course.source !== "demo" && course.source !== "northstar")
      || (course.updatedAt !== undefined && (typeof course.updatedAt !== "string" || !Number.isFinite(Date.parse(course.updatedAt))))
      || !validCourseExtensions(course)) return false;
    if (courseIds.has(course.id)) return false;
    courseIds.add(course.id);
  }
  const courseRefs = new ReferenceSet(courseIds, "course");
  const assignmentIds = new Set<string>();
  for (const assignment of value.assignments) {
    if (!isValidAssignment(assignment, courseRefs, version) || assignmentIds.has(assignment.id)) return false;
    assignmentIds.add(assignment.id);
  }
  const assignmentRefs = new ReferenceSet(assignmentIds, "assignment");
  const resourceIds = new Set<string>();
  for (const resource of (value.resources ?? [])) {
    if (!isValidResource(resource, courseRefs, assignmentRefs) || resourceIds.has(resource.id)) return false;
    resourceIds.add(resource.id);
  }
  const studyCardIds = new Set<string>();
  for (const card of (value.studyCards ?? [])) {
    if (!isValidStudyCard(card, courseRefs) || studyCardIds.has(card.id)) return false;
    studyCardIds.add(card.id);
  }
  const practiceQuestionIds = new Set<string>();
  for (const question of (value.practiceQuestions ?? [])) { if (!isValidPracticeQuestion(question, courseIds) || practiceQuestionIds.has(question.id)) return false; practiceQuestionIds.add(question.id); }
  const practiceAttemptIds = new Set<string>();
  for (const attempt of (value.practiceAttempts ?? [])) { if (!isValidPracticeAttempt(attempt, value.practiceQuestions ?? [], courseIds) || practiceAttemptIds.has(attempt.id)) return false; practiceAttemptIds.add(attempt.id); }
  const eventIds = new Set<string>();
  for (const event of (value.events ?? [])) {
    if (!isValidEvent(event, courseRefs, assignmentRefs) || eventIds.has(event.id)) return false;
    if (event.assignmentId && !isCanonicalProviderReference(event.assignmentId, "assignment")) {
      const linkedAssignment = value.assignments.find((entry: unknown) => isRecord(entry) && entry.id === event.assignmentId);
      if (!isRecord(linkedAssignment) || linkedAssignment.courseId !== event.courseId) return false;
    }
    eventIds.add(event.id);
  }
  const gradeItemIds = new Set<string>();
  for (const item of (value.gradeItems ?? [])) {
    if (!isValidGradeItem(item, courseRefs, assignmentRefs) || gradeItemIds.has(item.id)) return false;
    const linkedAssignment = item.assignmentId ? value.assignments.find((entry: unknown) => isRecord(entry) && entry.id === item.assignmentId) : undefined;
    if (linkedAssignment && isRecord(linkedAssignment) && linkedAssignment.courseId !== item.courseId) return false;
    gradeItemIds.add(item.id);
  }
  const artifactIds = new Set<string>();
  for (const artifact of (value.artifacts ?? [])) {
    if (!isValidAssignmentArtifact(artifact, assignmentIds) || artifactIds.has(artifact.id)) return false;
    artifactIds.add(artifact.id);
  }
  const draftIds = new Set<string>();
  for (const draft of (value.writingDrafts ?? [])) {
    if (!isValidWritingDraft(draft, assignmentRefs, version) || draftIds.has(draft.id)) return false;
    draftIds.add(draft.id);
  }
  return true;
}

export type AcademicLoadStatus = "loaded" | "seeded" | "unreadable" | "storage-unavailable";
export type UnreadableReason = "malformed-json" | "unsupported-version" | "invalid-structure";
export interface AcademicLoadResult {
  /** Always schema version 2 in memory. */
  snapshot: AcademicSnapshot;
  status: AcademicLoadStatus;
  /** Schema version of the stored text; present when status is "loaded" or "seeded". */
  storedVersion?: StoredSchemaVersion;
  /** Present only when status is "unreadable". */
  reason?: UnreadableReason;
  /** Length of the stored text that could not be loaded; present only when status is "unreadable". */
  storedLength?: number;
}

export interface ParsedStoredSnapshot {
  version: StoredSchemaVersion;
  /** The stored data as schema version 2 (converted in memory when the text is v1; nothing is written). */
  snapshot: AcademicSnapshot;
}

/** Parses stored workspace text of either supported version. Pure: never writes (T-M5). */
export function parseStoredSnapshot(raw: string): ParsedStoredSnapshot | null {
  let parsed: unknown;
  try { parsed = JSON.parse(raw); } catch { return null; }
  if (isAcademicSnapshot(parsed)) return { version: 2, snapshot: parsed };
  if (isAcademicSnapshotV1(parsed)) return { version: 1, snapshot: upgradeSnapshot(parsed) };
  return null;
}

function classifyUnreadable(raw: string): UnreadableReason {
  let parsed: unknown;
  try { parsed = JSON.parse(raw); } catch { return "malformed-json"; }
  if (isRecord(parsed) && parsed.schemaVersion !== undefined && parsed.schemaVersion !== 1 && parsed.schemaVersion !== 2) return "unsupported-version";
  return "invalid-structure";
}

export interface SerializedSnapshot {
  text: string;
  losses: DowngradeLoss[];
  /** False when the target version cannot hold personal data the student entered; the text must not be stored. */
  storable: boolean;
}

/** Stored text for a workspace in the given schema version. v1 text is refused when it would drop personal data. */
export function serializeSnapshot(snapshot: AcademicSnapshot, version: StoredSchemaVersion): SerializedSnapshot {
  if (version === 2) return { text: JSON.stringify(snapshot), losses: [], storable: true };
  const downgrade = downgradeSnapshot(snapshot);
  return { text: JSON.stringify(downgrade.snapshot), losses: downgrade.losses, storable: !downgrade.lossyPersonalData };
}

/**
 * Version a new write targets when nothing readable is stored: v2 only once the O-2 gate is open, otherwise v1, which
 * every earlier build can read.
 */
export function defaultStoredVersion(): StoredSchemaVersion {
  return isUpgradeGateOpen() ? 2 : 1;
}

/**
 * Loads the saved snapshot and says how it got it. When stored data exists but cannot be loaded, the result is
 * a temporary demo snapshot with status "unreadable": the stored bytes are never modified here, and
 * saveAcademicSnapshot will not overwrite them (see archiveUnreadableStoredData). Stored v1 data is converted in memory
 * only; its bytes stay v1 until a save (and, for the upgrade, until the O-2 gate is open).
 */
export function loadAcademicSnapshotResult(): AcademicLoadResult {
  if (typeof window === "undefined") return { snapshot: initialSnapshot(), status: "storage-unavailable" };
  try {
    const raw = window.localStorage.getItem(ACADEMIC_STORAGE_KEY);
    if (raw !== null) {
      const parsed = parseStoredSnapshot(raw);
      if (parsed) return { snapshot: parsed.snapshot, status: "loaded", storedVersion: parsed.version };
      // Malformed or unsupported bytes are preserved for recovery and never replaced with demo data.
      return { snapshot: initialSnapshot(), status: "unreadable", reason: classifyUnreadable(raw), storedLength: raw.length };
    }
    // Seed synchronously before React mounts so a second tab reads the same persisted
    // initial snapshot instead of creating a competing, time-varying demo snapshot.
    const initial = initialSnapshot();
    const version = defaultStoredVersion();
    try {
      window.localStorage.setItem(ACADEMIC_STORAGE_KEY, serializeSnapshot(initial, version).text);
    } catch {
      return { snapshot: initial, status: "storage-unavailable" };
    }
    return { snapshot: initial, status: "seeded", storedVersion: version };
  } catch {
    // A blocked browser store must not prevent the app from opening.
    return { snapshot: initialSnapshot(), status: "storage-unavailable" };
  }
}

export function loadAcademicSnapshot(): AcademicSnapshot {
  return loadAcademicSnapshotResult().snapshot;
}

/** Schema version of the stored workspace text, or null when absent, unreadable or blocked. */
export function storedSchemaVersion(): StoredSchemaVersion | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(ACADEMIC_STORAGE_KEY);
    return raw === null ? null : parseStoredSnapshot(raw)?.version ?? null;
  } catch {
    return null;
  }
}

/** Stored academic text that exists but is not a loadable snapshot; null when absent, loadable or storage is blocked. */
export function getUnreadableStoredData(): string | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(ACADEMIC_STORAGE_KEY);
    if (raw === null) return null;
    return parseStoredSnapshot(raw) ? null : raw;
  } catch {
    return null;
  }
}

export interface AcademicRecoveryEntry {
  id: string;
  archivedAt: string;
  reason: UnreadableReason;
  /** The exact stored text, unmodified. */
  raw: string;
}

function isRecoveryEntry(value: unknown): value is AcademicRecoveryEntry {
  return isRecord(value) && typeof value.id === "string" && typeof value.archivedAt === "string"
    && typeof value.raw === "string" && ["malformed-json", "unsupported-version", "invalid-structure"].includes(String(value.reason));
}

/** null means the recovery store itself cannot be read safely, so nothing may be written to it. */
function readRecoveryEntries(): AcademicRecoveryEntry[] | null {
  try {
    const raw = window.localStorage.getItem(ACADEMIC_RECOVERY_KEY);
    if (raw === null) return [];
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) && parsed.every(isRecoveryEntry) ? parsed : null;
  } catch {
    return null;
  }
}

export function loadAcademicRecoveryEntries(): AcademicRecoveryEntry[] {
  if (typeof window === "undefined") return [];
  return readRecoveryEntries() ?? [];
}

/** Explicit, user-initiated removal of one archived copy. */
export function removeAcademicRecoveryEntry(id: string): boolean {
  if (typeof window === "undefined") return false;
  try {
    const entries = readRecoveryEntries();
    if (!entries || !entries.some(entry => entry.id === id)) return false;
    const remaining = entries.filter(entry => entry.id !== id);
    if (remaining.length) window.localStorage.setItem(ACADEMIC_RECOVERY_KEY, JSON.stringify(remaining));
    else window.localStorage.removeItem(ACADEMIC_RECOVERY_KEY);
    return true;
  } catch {
    return false;
  }
}

/**
 * Copies unreadable stored academic data, unchanged, into the recovery store and leaves the original in place.
 * Returns the entry (an existing one if the same bytes were already archived), or null when there is nothing
 * unreadable to archive or the copy could not be made.
 */
export function archiveUnreadableStoredData(): AcademicRecoveryEntry | null {
  if (typeof window === "undefined") return null;
  const raw = getUnreadableStoredData();
  if (raw === null) return null;
  try {
    const entries = readRecoveryEntries();
    if (!entries) return null;
    const existing = entries.find(entry => entry.raw === raw);
    if (existing) return existing;
    const entry: AcademicRecoveryEntry = {
      id: "recovery-" + newId(),
      archivedAt: new Date().toISOString(),
      reason: classifyUnreadable(raw),
      raw,
    };
    window.localStorage.setItem(ACADEMIC_RECOVERY_KEY, JSON.stringify([...entries, entry]));
    return entry;
  } catch {
    return null;
  }
}

/**
 * Replaces unreadable stored data with a fresh demo workspace, but only after the original has been archived.
 * If the archive cannot be written (for example, storage quota), nothing is replaced unless the caller states that
 * the user has already exported the original (allowWithoutArchive). Returns null when nothing was replaced.
 */
export function startFreshAfterArchiving(options: { allowWithoutArchive?: boolean } = {}): AcademicSnapshot | null {
  if (typeof window === "undefined") return null;
  const unreadable = getUnreadableStoredData();
  if (unreadable !== null && !archiveUnreadableStoredData() && !options.allowWithoutArchive) return null;
  const fresh = initialSnapshot();
  try {
    window.localStorage.setItem(ACADEMIC_STORAGE_KEY, serializeSnapshot(fresh, defaultStoredVersion()).text);
    return fresh;
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------------------------------------------
// Pre-migration copies (BR-1, BR-2, rollback section 8)
// ---------------------------------------------------------------------------------------------------------------

export interface PremigrationEntry {
  id: string;
  archivedAt: string;
  /** Revision of the archived v1 workspace. */
  revision: number;
  /** The exact stored v1 text, unmodified. */
  raw: string;
}

function isPremigrationEntry(value: unknown): value is PremigrationEntry {
  return isRecord(value) && typeof value.id === "string" && isIsoDate(value.archivedAt) && typeof value.revision === "number" && typeof value.raw === "string";
}

/** null: the stored value is not a list this build understands, so nothing may be written to it. */
function readPremigrationEntries(): PremigrationEntry[] | null {
  try {
    const raw = window.localStorage.getItem(ACADEMIC_PREMIGRATION_KEY);
    if (raw === null) return [];
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) && parsed.every(isPremigrationEntry) ? parsed : null;
  } catch {
    return null;
  }
}

export function loadPremigrationEntries(): PremigrationEntry[] {
  if (typeof window === "undefined") return [];
  return readPremigrationEntries() ?? [];
}

/** Appends an exact copy (deduplicated by text). Returns false when the copy could not be written and read back. */
function archivePremigrationText(raw: string): boolean {
  try {
    const entries = readPremigrationEntries();
    if (!entries) return false;
    if (entries.some(entry => entry.raw === raw)) return true;
    let revision = -1;
    try { const parsed: unknown = JSON.parse(raw); if (isRecord(parsed) && typeof parsed.revision === "number") revision = parsed.revision; } catch { /* kept as text */ }
    const next = [...entries, { id: "premigration-" + newId(), archivedAt: new Date().toISOString(), revision, raw }];
    const text = JSON.stringify(next);
    window.localStorage.setItem(ACADEMIC_PREMIGRATION_KEY, text);
    return window.localStorage.getItem(ACADEMIC_PREMIGRATION_KEY) === text;
  } catch {
    return false;
  }
}

/** Explicit, user-initiated removal of one pre-migration copy (never automatic). */
export function removePremigrationEntry(id: string): boolean {
  if (typeof window === "undefined") return false;
  try {
    const entries = readPremigrationEntries();
    if (!entries || !entries.some(entry => entry.id === id)) return false;
    const remaining = entries.filter(entry => entry.id !== id);
    if (remaining.length) window.localStorage.setItem(ACADEMIC_PREMIGRATION_KEY, JSON.stringify(remaining));
    else window.localStorage.removeItem(ACADEMIC_PREMIGRATION_KEY);
    return true;
  } catch {
    return false;
  }
}

/**
 * Rollback (spec section 8, T-M13): writes the exact archived v1 text back as the workspace. Edits made after the
 * upgrade are replaced; the caller must have offered an export first. The current (v2) text is kept in the recovery
 * store before it is replaced, so this action can itself be undone. Returns the restored workspace or null.
 */
export function restorePremigrationEntry(id: string): AcademicSnapshot | null {
  if (typeof window === "undefined") return null;
  try {
    const entry = readPremigrationEntries()?.find(item => item.id === id);
    if (!entry) return null;
    const parsed = parseStoredSnapshot(entry.raw);
    if (!parsed) return null;
    const current = window.localStorage.getItem(ACADEMIC_STORAGE_KEY);
    if (current !== null && current !== entry.raw && !preserveReplacedWorkspace(current)) return null;
    window.localStorage.setItem(ACADEMIC_STORAGE_KEY, entry.raw);
    if (window.localStorage.getItem(ACADEMIC_STORAGE_KEY) !== entry.raw) return null;
    return parsed.snapshot;
  } catch {
    return null;
  }
}

/** Keeps the workspace an explicit rollback replaces, in the recovery store. Its reason is "unsupported-version": after a rollback the
 * replaced v2 text is exactly that for the restored v1 data and any older build (the recovery-store format is unchanged). */
function preserveReplacedWorkspace(raw: string): boolean {
  const entries = readRecoveryEntries();
  if (!entries) return false;
  if (entries.some(entry => entry.raw === raw)) return true;
  try {
    window.localStorage.setItem(ACADEMIC_RECOVERY_KEY, JSON.stringify([...entries, { id: "recovery-" + newId(), archivedAt: new Date().toISOString(), reason: "unsupported-version", raw }]));
    return true;
  } catch {
    return false;
  }
}

// ---------------------------------------------------------------------------------------------------------------
// Conflicts (snapshot level). Stored entries may hold v1 or v2 snapshots; v1 entries are never rewritten (T-M11).
// ---------------------------------------------------------------------------------------------------------------

export interface AcademicSnapshotConflict {
  id: string;
  detectedAt: string;
  localSnapshot: AcademicSnapshot;
  persistedSnapshot: AcademicSnapshot;
}

function toV2(value: unknown): AcademicSnapshot | null {
  if (isAcademicSnapshot(value)) return value;
  if (isAcademicSnapshotV1(value)) return upgradeSnapshot(value);
  return null;
}

function readableConflict(value: unknown): AcademicSnapshotConflict | null {
  if (!isRecord(value) || typeof value.id !== "string" || typeof value.detectedAt !== "string" || !Number.isFinite(Date.parse(value.detectedAt))) return null;
  const localSnapshot = toV2(value.localSnapshot);
  const persistedSnapshot = toV2(value.persistedSnapshot);
  return localSnapshot && persistedSnapshot ? { id: value.id, detectedAt: value.detectedAt, localSnapshot, persistedSnapshot } : null;
}

export function loadAcademicConflicts(): AcademicSnapshotConflict[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(ACADEMIC_CONFLICTS_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.map(readableConflict).filter((entry): entry is AcademicSnapshotConflict => entry !== null) : [];
  } catch {
    return [];
  }
}

/** Raw stored conflict entries, including any this build cannot validate. null: the stored value is not a JSON array and must not be overwritten. */
function readConflictEntries(): unknown[] | null {
  const raw = window.localStorage.getItem(ACADEMIC_CONFLICTS_KEY);
  if (raw === null) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

export function clearAcademicConflict(id: string): boolean {
  if (typeof window === "undefined") return false;
  try {
    const entries = readConflictEntries();
    if (!entries) return false;
    // Entries this build cannot read are kept: they may be recoverable by another version.
    const remaining = entries.filter(entry => !(readableConflict(entry) !== null && (entry as { id: string }).id === id));
    if (remaining.length) window.localStorage.setItem(ACADEMIC_CONFLICTS_KEY, JSON.stringify(remaining));
    else window.localStorage.removeItem(ACADEMIC_CONFLICTS_KEY);
    return true;
  } catch {
    return false;
  }
}

export function clearAllAcademicConflicts(): boolean {
  if (typeof window === "undefined") return false;
  try {
    const entries = readConflictEntries();
    if (!entries) return true; // Not a conflict list this build understands; leave the bytes untouched.
    const unreadable = entries.filter(entry => readableConflict(entry) === null);
    if (unreadable.length) window.localStorage.setItem(ACADEMIC_CONFLICTS_KEY, JSON.stringify(unreadable));
    else window.localStorage.removeItem(ACADEMIC_CONFLICTS_KEY);
    return true;
  } catch {
    return false;
  }
}

/** Each side is stored in the stored workspace's version when that is lossless, so an older build can still read it. */
function conflictSide(snapshot: AcademicSnapshot, version: StoredSchemaVersion): unknown {
  if (version === 2) return snapshot;
  const downgrade = downgradeSnapshot(snapshot);
  return downgrade.lossyPersonalData ? snapshot : downgrade.snapshot;
}

function preserveSnapshotConflict(localSnapshot: AcademicSnapshot, persistedSnapshot: AcademicSnapshot, version: StoredSchemaVersion): boolean {
  try {
    const entries = readConflictEntries();
    if (!entries) return false;
    if (entries.map(readableConflict).some(conflict => conflict !== null && sameSnapshot(conflict.localSnapshot, localSnapshot) && sameSnapshot(conflict.persistedSnapshot, persistedSnapshot))) return true;
    if (entries.length >= 10) return false;
    const conflict = {
      id: "conflict-" + newId(),
      detectedAt: new Date().toISOString(),
      localSnapshot: conflictSide(localSnapshot, version),
      persistedSnapshot: conflictSide(persistedSnapshot, version),
    };
    window.localStorage.setItem(ACADEMIC_CONFLICTS_KEY, JSON.stringify([...entries, conflict]));
    return true;
  } catch {
    return false;
  }
}

export const ACADEMIC_STORAGE_PROBE_KEY = "northstar-5-storage-probe-v1";

/**
 * Checks, without touching the workspace, that browser storage accepts a write right now. Used before storing
 * attachment bytes, whose owning metadata must be persistable (otherwise the bytes would become an orphan).
 */
export function isAcademicStorageWritable(): boolean {
  if (typeof window === "undefined") return false;
  try {
    window.localStorage.setItem(ACADEMIC_STORAGE_PROBE_KEY, "1");
    window.localStorage.removeItem(ACADEMIC_STORAGE_PROBE_KEY);
    return true;
  } catch {
    return false;
  }
}

/** True only when the saved workspace is exactly this snapshot (it was written, not preserved as a conflict). */
export function isPersistedSnapshot(snapshot: AcademicSnapshot): boolean {
  if (typeof window === "undefined") return false;
  try {
    const raw = window.localStorage.getItem(ACADEMIC_STORAGE_KEY);
    const parsed = raw === null ? null : parseStoredSnapshot(raw);
    return parsed !== null && sameSnapshot(parsed.snapshot, snapshot);
  } catch {
    return false;
  }
}

// ---------------------------------------------------------------------------------------------------------------
// Saving, and the archive-first v1 -> v2 upgrade (spec section 5)
// ---------------------------------------------------------------------------------------------------------------

export type SaveFailure =
  | "unavailable"
  | "invalid-snapshot"
  | "unreadable-stored-data"
  | "conflict-not-preserved"
  /** The change needs schema version 2 (e.g. a personal Completed state), which this device does not store yet. */
  | "needs-upgrade"
  /** The upgrade was attempted and did not complete; the stored v1 data is unchanged (MigrationOutcome says why). */
  | "upgrade-failed"
  | "write-failed";

export type SaveResult =
  | { ok: true; kind: "unchanged" | "written" | "conflict-preserved"; version: StoredSchemaVersion; upgrade?: MigrationOutcome }
  | { ok: false; reason: SaveFailure; upgrade?: MigrationOutcome; losses?: DowngradeLoss[] };

const localStorageText: TextStore = {
  getItem: key => window.localStorage.getItem(key),
  setItem: (key, value) => window.localStorage.setItem(key, value),
};
// Not a stored key: the migration procedure writes its archive here and premigrationStore turns that into an appended entry.
const PREMIGRATION_SLOT = "premigration-archive-slot";
/** The migration procedure archives into a single key; this adapter turns that write into an appended entry. */
const premigrationStore: TextStore = {
  getItem: key => key === PREMIGRATION_SLOT ? lastArchivedText : localStorageText.getItem(key),
  setItem: (key, value) => {
    if (key !== PREMIGRATION_SLOT) { localStorageText.setItem(key, value); return; }
    // Spec 5.2.2 exception: the user downloaded exactly this text and confirmed upgrading without an in-browser copy.
    if (exportedInsteadOfArchive === value) { lastArchivedText = value; return; }
    if (!archivePremigrationText(value)) throw new Error("The pre-upgrade copy could not be stored.");
    lastArchivedText = value;
  },
};
let lastArchivedText: string | null = null;
let exportedInsteadOfArchive: string | null = null;

/** The reversibility check of spec section 5.2.1: v2 text is valid and downgrades back to exactly the v1 source. */
export function verifyUpgradeText(convertedText: string, sourceText: string): boolean {
  try {
    const converted: unknown = JSON.parse(convertedText);
    const source: unknown = JSON.parse(sourceText);
    if (!isAcademicSnapshot(converted) || !isAcademicSnapshotV1(source)) return false;
    const back = downgradeSnapshot(converted);
    // Byte-level reversibility: the downgraded text equals the archived v1 text exactly (key order included).
    return back.losses.length === 0 && JSON.stringify(back.snapshot) === sourceText;
  } catch {
    return false;
  }
}

/** v1 text -> v2 text of the same revision, or null when the text is not a valid v1 workspace. */
export function convertStoredV1Text(sourceText: string): string | null {
  try {
    const parsed: unknown = JSON.parse(sourceText);
    return isAcademicSnapshotV1(parsed) ? JSON.stringify(upgradeSnapshot(parsed)) : null;
  } catch {
    return null;
  }
}

/**
 * Upgrades the STORED v1 workspace to v2 at the same revision, archive-first, with read-back verification and restore
 * (migration-procedure.ts). Runs only when the O-2 gate is open. This is a dedicated write path, so the same-revision
 * write is never seen by the conflict rule (T-M10): it replaces the stored text only while it is exactly the v1 text
 * that was archived.
 */
export function upgradeStoredWorkspace(options: { exportedOriginal?: string } = {}): MigrationOutcome | "gate-closed" | "already-v2" | "original-changed" {
  if (typeof window === "undefined") return "nothing-to-migrate";
  if (!isUpgradeGateOpen()) return "gate-closed";
  try {
    const raw = window.localStorage.getItem(ACADEMIC_STORAGE_KEY);
    if (raw !== null && parseStoredSnapshot(raw)?.version === 2) return "already-v2";
    // The without-archive path is allowed only for the exact text the user downloaded (spec 5.2.2, allowWithoutArchive).
    if (options.exportedOriginal !== undefined && options.exportedOriginal !== raw) return "original-changed";
    lastArchivedText = null;
    exportedInsteadOfArchive = options.exportedOriginal ?? null;
    return runMigration(premigrationStore, { storageKey: ACADEMIC_STORAGE_KEY, premigrationKey: PREMIGRATION_SLOT, convert: convertStoredV1Text, verify: verifyUpgradeText });
  } catch {
    return "write-failed";
  } finally {
    exportedInsteadOfArchive = null;
  }
}

/** The exact stored v1 text, for the download that must precede an upgrade without an in-browser copy; null otherwise. */
export function storedV1TextForExport(): string | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(ACADEMIC_STORAGE_KEY);
    return raw !== null && parseStoredSnapshot(raw)?.version === 1 ? raw : null;
  } catch {
    return null;
  }
}

export function saveAcademicSnapshotResult(snapshot: AcademicSnapshot, force = false): SaveResult {
  if (typeof window === "undefined") return { ok: false, reason: "unavailable" };
  if (!isAcademicSnapshot(snapshot)) return { ok: false, reason: "invalid-snapshot" };
  try {
    let raw = window.localStorage.getItem(ACADEMIC_STORAGE_KEY);
    let stored = raw === null ? null : parseStoredSnapshot(raw);
    if (force) {
      // A forced replace (restore/reset) must never destroy stored data that could not be loaded.
      if (raw !== null && !stored && !archiveUnreadableStoredData()) return { ok: false, reason: "unreadable-stored-data" };
    } else if (raw !== null) {
      if (!stored) return { ok: false, reason: "unreadable-stored-data" };
      if (sameSnapshot(snapshot, stored.snapshot)) return { ok: true, kind: "unchanged", version: stored.version };
      if (loadAcademicConflicts().length > 0 || stored.snapshot.revision >= snapshot.revision) {
        return preserveSnapshotConflict(snapshot, stored.snapshot, stored.version)
          ? { ok: true, kind: "conflict-preserved", version: stored.version }
          : { ok: false, reason: "conflict-not-preserved" };
      }
    }
    // Target version: keep v2 once stored; never write v2 over stored v1 unless the gate is open AND the exact v1 text
    // was archived first (BR-1). Otherwise stay on v1 while that is lossless.
    let version: StoredSchemaVersion = stored ? stored.version : defaultStoredVersion();
    let upgrade: MigrationOutcome | undefined;
    if (stored?.version === 1 && isUpgradeGateOpen()) {
      const outcome = upgradeStoredWorkspace();
      if (outcome === "migrated") {
        upgrade = "migrated";
        version = 2;
        raw = window.localStorage.getItem(ACADEMIC_STORAGE_KEY);
        stored = raw === null ? null : parseStoredSnapshot(raw);
      } else if (outcome !== "gate-closed" && outcome !== "already-v2" && outcome !== "original-changed") {
        upgrade = outcome;
      }
    }
    const serialized = serializeSnapshot(snapshot, version);
    if (!serialized.storable) return { ok: false, reason: upgrade ? "upgrade-failed" : "needs-upgrade", upgrade, losses: serialized.losses };
    window.localStorage.setItem(ACADEMIC_STORAGE_KEY, serialized.text);
    return { ok: true, kind: "written", version, upgrade };
  } catch {
    // The caller keeps the in-memory copy; persistence failure is not silent in the UI.
    return { ok: false, reason: "write-failed" };
  }
}

/**
 * Saves only when the candidate is newer than the persisted revision.
 * A competing same/newer revision is preserved as a two-sided conflict instead
 * of silently replacing the other tab's academic snapshot.
 */
export function saveAcademicSnapshot(snapshot: AcademicSnapshot, force = false): boolean {
  return saveAcademicSnapshotResult(snapshot, force).ok;
}

// ---------------------------------------------------------------------------------------------------------------
// Workspace archive support (NSX-029): the stored text as-is, and the restore journal.
// ---------------------------------------------------------------------------------------------------------------

/** The workspace exactly as stored, for the archive; null when it is absent, unreadable or storage is blocked. */
export function readStoredWorkspace(): { text: string; version: StoredSchemaVersion; snapshot: AcademicSnapshot } | null {
  if (typeof window === "undefined") return null;
  try {
    const text = window.localStorage.getItem(ACADEMIC_STORAGE_KEY);
    const parsed = text === null ? null : parseStoredSnapshot(text);
    return text !== null && parsed ? { text, version: parsed.version, snapshot: parsed.snapshot } : null;
  } catch {
    return null;
  }
}

/** The raw journal value (validated by the caller); null when absent or storage is blocked. */
export function readRestoreJournal(): unknown {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(ARCHIVE_RESTORE_JOURNAL_KEY);
    return raw === null ? null : JSON.parse(raw);
  } catch {
    return null;
  }
}

/** Writes and reads back the journal; false when it could not be stored (the restore must then not start). */
export function writeRestoreJournal(journal: unknown): boolean {
  if (typeof window === "undefined") return false;
  try {
    const text = JSON.stringify(journal);
    window.localStorage.setItem(ARCHIVE_RESTORE_JOURNAL_KEY, text);
    return window.localStorage.getItem(ARCHIVE_RESTORE_JOURNAL_KEY) === text;
  } catch {
    return false;
  }
}

export function clearRestoreJournal(): boolean {
  if (typeof window === "undefined") return false;
  try {
    window.localStorage.removeItem(ARCHIVE_RESTORE_JOURNAL_KEY);
    return true;
  } catch {
    return false;
  }
}

function newId(): string {
  return typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : Date.now() + "-" + Math.random().toString(36).slice(2);
}

function revise(snapshot: AcademicSnapshot, assignments: AcademicAssignment[]): AcademicSnapshot {
  return { ...snapshot, revision: snapshot.revision + 1, assignments };
}

/**
 * Sets the student's personal planning status (NS-DATA-008). Allowed alongside a provider-owned state (spec section 3);
 * never creates, changes or clears providerState. Whether the result can be stored on a device that has not been
 * upgraded is decided at save time (v1 cannot hold "completed" or a personal status next to Submitted/Graded).
 */
export function updateAssignmentStatus(snapshot: AcademicSnapshot, id: string, status: PersonalAssignmentStatus): AcademicSnapshot {
  if (!PERSONAL_ASSIGNMENT_STATUSES.includes(status)) return snapshot;
  const current = snapshot.assignments.find(assignment => assignment.id === id);
  if (!current) return snapshot;
  return revise(snapshot, snapshot.assignments.map(assignment =>
    assignment.id === id ? { ...assignment, personalStatus: status, updatedAt: new Date().toISOString() } : assignment,
  ));
}

function isValidCourseInput(input: CourseInput): boolean {
  return typeof input.code === "string" && input.code.trim().length > 0
    && typeof input.name === "string" && input.name.trim().length > 0
    && typeof input.instructor === "string" && input.instructor.trim().length > 0
    && typeof input.color === "string" && input.color.trim().length > 0
    && typeof input.progress === "number" && Number.isFinite(input.progress) && input.progress >= 0 && input.progress <= 100
    && validCourseExtensions(input as Record<string, unknown>);
}

export function createCourse(snapshot: AcademicSnapshot, input: CourseInput): AcademicSnapshot {
  if (!isValidCourseInput(input) || snapshot.courses.some(course => course.code.trim().toLocaleLowerCase() === input.code.trim().toLocaleLowerCase())) return snapshot;
  const course: AcademicCourse = {
    ...input, id: "course-" + (typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : Date.now() + "-" + Math.random().toString(36).slice(2)),
    code: input.code.trim().toUpperCase(), name: input.name.trim(), instructor: input.instructor.trim(),
    color: input.color.trim(), termId: snapshot.term.id, source: "northstar", updatedAt: new Date().toISOString(),
  };
  return { ...snapshot, revision: snapshot.revision + 1, courses: [...snapshot.courses, course] };
}

export function updateCourse(snapshot: AcademicSnapshot, id: string, input: CourseInput): AcademicSnapshot {
  if (!snapshot.courses.some(course => course.id === id) || !isValidCourseInput(input)
    || snapshot.courses.some(course => course.id !== id && course.code.trim().toLocaleLowerCase() === input.code.trim().toLocaleLowerCase())) return snapshot;
  return { ...snapshot, revision: snapshot.revision + 1, courses: snapshot.courses.map(course => course.id === id ? {
    ...course, ...input, code: input.code.trim().toUpperCase(), name: input.name.trim(), instructor: input.instructor.trim(), color: input.color.trim(), source: "northstar" as const, updatedAt: new Date().toISOString(),
  } : course) };
}

/**
 * WC-04 (5.0.3): archive or hide a course for yourself, or make it active again. Changes ONLY the course's own
 * visibility fields: every linked assignment, event, grade item, resource, study card, draft and attachment stays exactly
 * as it was, still linked to the course (the no-orphan rule). Canvas courses use the provider overlay instead.
 */
export function setCourseVisibility(snapshot: AcademicSnapshot, id: string, visibility: AcademicCourse["visibility"]): AcademicSnapshot {
  if (!isCourseVisibility(visibility)) return snapshot;
  const current = snapshot.courses.find(course => course.id === id);
  if (!current || (current.visibility ?? "active") === visibility) return snapshot;
  const now = new Date().toISOString();
  return { ...snapshot, revision: snapshot.revision + 1, courses: snapshot.courses.map(course => {
    if (course.id !== id) return course;
    const { visibility: _old, visibilityChangedAt: _at, ...rest } = course;
    // "active" is stored as the absence of the field, so an active course reads exactly as before 5.0.3.
    return visibility === "active" ? { ...rest, visibilityChangedAt: now } : { ...rest, visibility, visibilityChangedAt: now };
  }) };
}

export function createAssignment(snapshot: AcademicSnapshot, input: AssignmentInput & { personalTargetAt?: string | null }): AcademicSnapshot {
  if (!isValidAssignmentInput(input, new ReferenceSet(snapshot.courses.map(course => course.id), "course"))) return snapshot;
  if (input.personalTargetAt && !Number.isFinite(Date.parse(input.personalTargetAt))) return snapshot;
  const { personalTargetAt: target, ...fields } = input;
  const now = new Date().toISOString();
  const assignment: AcademicAssignment = {
    ...fields,
    ...(target ? { personalTargetAt: new Date(target).toISOString() } : {}),
    id: `local-${typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`}`,
    title: input.title.trim(),
    description: input.description.trim(),
    personalNotes: input.personalNotes.trim(),
    personalStatus: "not_started",
    source: "northstar",
    updatedAt: now,
  };
  return revise(snapshot, [...snapshot.assignments, assignment]);
}

export function updateAssignment(snapshot: AcademicSnapshot, id: string, patch: AssignmentPatch): AcademicSnapshot {
  const current = snapshot.assignments.find(assignment => assignment.id === id);
  if (!current) return snapshot;
  // Runtime guard (types are erased): a local edit must never create, change or clear provider-owned state, and the
  // retired v1 `status` field is not accepted from any caller.
  const raw = patch as Record<string, unknown>;
  if ("providerState" in raw || "status" in raw) return snapshot;
  if (patch.personalStatus !== undefined && !PERSONAL_ASSIGNMENT_STATUSES.includes(patch.personalStatus)) return snapshot;
  if (patch.personalTargetAt !== undefined && patch.personalTargetAt !== null && !Number.isFinite(Date.parse(patch.personalTargetAt))) return snapshot;
  // D-3: official fields of a real provider record are read-only locally; only the personal overlay may change.
  if (isProviderRecordSource(current.source) && OFFICIAL_ASSIGNMENT_FIELDS.some(field => patch[field] !== undefined && patch[field] !== current[field])) return snapshot;
  const { personalTargetAt, ...rest } = patch;
  const merged: AcademicAssignment = { ...current, ...rest, title: (patch.title ?? current.title).trim(), updatedAt: new Date().toISOString() };
  const next: AcademicAssignment = personalTargetAt === undefined ? merged
    : personalTargetAt === null ? (({ personalTargetAt: _cleared, ...without }) => without)(merged)
      : { ...merged, personalTargetAt: new Date(personalTargetAt).toISOString() };
  const input: AssignmentInput = {
    courseId: next.courseId, title: next.title, description: next.description, dueAt: next.dueAt,
    pointsPossible: next.pointsPossible, priority: next.priority, estimatedMinutes: next.estimatedMinutes,
    personalNotes: next.personalNotes,
  };
  if (!isValidAssignmentInput(input, new ReferenceSet(snapshot.courses.map(course => course.id), "course"))) return snapshot;
  const assignments = snapshot.assignments.map(assignment => assignment.id === id ? next : assignment);
  if (next.courseId === current.courseId) return revise(snapshot, assignments);
  // Moving an assignment to another course must keep linked records valid: events and grade items that
  // reference it carry the same courseId (enforced by isAcademicSnapshot), so they follow it. Nothing is deleted.
  const events = (snapshot.events ?? []).map(event => event.assignmentId === id ? { ...event, courseId: next.courseId } : event);
  const gradeItems = (snapshot.gradeItems ?? []).map(item => item.assignmentId === id ? { ...item, courseId: next.courseId } : item);
  return { ...revise(snapshot, assignments), events, gradeItems };
}

export function addAssignmentArtifact(snapshot: AcademicSnapshot, input: AssignmentArtifactInput): AcademicSnapshot {
  if (!snapshot.assignments.some(item => item.id === input.assignmentId)
    || !input.id.trim() || !input.fileName.trim()
    || !Number.isFinite(input.sizeBytes) || input.sizeBytes < 0
    || (snapshot.artifacts ?? []).some(item => item.id === input.id)) return snapshot;
  const artifact: AssignmentArtifact = {
    ...input, fileName: input.fileName.trim(), source: "northstar", addedAt: new Date().toISOString(),
  };
  return { ...snapshot, revision: snapshot.revision + 1, artifacts: [...(snapshot.artifacts ?? []), artifact] };
}

export function deleteAssignmentArtifact(snapshot: AcademicSnapshot, id: string): AcademicSnapshot {
  if (!(snapshot.artifacts ?? []).some(item => item.id === id)) return snapshot;
  return { ...snapshot, revision: snapshot.revision + 1, artifacts: (snapshot.artifacts ?? []).filter(item => item.id !== id) };
}

export function deleteAssignment(snapshot: AcademicSnapshot, id: string): AcademicSnapshot {
  if (!snapshot.assignments.some(assignment => assignment.id === id)) return snapshot;
  const writingDrafts = (snapshot.writingDrafts ?? []).map(draft => draft.assignmentId === id ? { ...draft, assignmentId: undefined } : draft);
  const events = (snapshot.events ?? []).map(event => event.assignmentId === id ? { ...event, assignmentId: undefined } : event);
  const gradeItems = (snapshot.gradeItems ?? []).map(item => item.assignmentId === id ? { ...item, assignmentId: undefined } : item);
  const artifacts = (snapshot.artifacts ?? []).filter(item => item.assignmentId !== id);
  // 5.0.3: a resource's personal link to the deleted assignment is detached; the resource itself is kept.
  const resources = (snapshot.resources ?? []).map(item => item.assignmentIds?.includes(id) ? { ...item, assignmentIds: item.assignmentIds.filter(other => other !== id) } : item);
  return { ...revise(snapshot, snapshot.assignments.filter(assignment => assignment.id !== id)), writingDrafts, events, gradeItems, artifacts, ...(snapshot.resources ? { resources } : {}) };
}

/** Returns the fresh demo snapshot, or null when it could not be saved (the current data is then left as it was). */
export function resetAcademicSnapshot(): AcademicSnapshot | null {
  const fresh = initialSnapshot();
  return saveAcademicSnapshot(fresh, true) ? fresh : null;
}

/** Removes keys whose value is undefined (an explicit "clear"), so stored JSON never depends on undefined handling. */
function compact<T extends object>(value: T): T {
  return Object.fromEntries(Object.entries(value).filter(([, entry]) => entry !== undefined)) as T;
}

function resourceLinksValid(snapshot: AcademicSnapshot, resource: Record<string, unknown>): boolean {
  if (!validResourceExtensions(resource)) return false;
  const ids = resource.assignmentIds;
  return !Array.isArray(ids) || ids.every(id => hasAssignment(snapshot, String(id)));
}

export function createResource(snapshot: AcademicSnapshot, input: ResourceInput): AcademicSnapshot {
  if (!hasCourse(snapshot, input.courseId) || !input.title.trim()) return snapshot;
  if (input.url) { try { if (new URL(input.url).protocol !== "https:") return snapshot; } catch { return snapshot; } }
  const now = new Date().toISOString();
  const resource: AcademicResource = {
    ...input,
    id: "resource-" + (typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : String(Date.now()) + "-" + Math.random().toString(36).slice(2)),
    title: input.title.trim(), description: input.description.trim(), url: input.url.trim(), content: input.content.trim(),
    createdAt: now, updatedAt: now, source: "northstar",
  };
  if (!resourceLinksValid(snapshot, resource as unknown as Record<string, unknown>)) return snapshot;
  return { ...snapshot, revision: snapshot.revision + 1, resources: [...(snapshot.resources ?? []), compact(resource)] };
}

export function updateResource(snapshot: AcademicSnapshot, id: string, patch: Partial<ResourceInput>): AcademicSnapshot {
  const resources = snapshot.resources ?? [];
  const current = resources.find(resource => resource.id === id);
  if (!current) return snapshot;
  const next = compact({ ...current, ...patch, title: (patch.title ?? current.title).trim(), updatedAt: new Date().toISOString() });
  if (!next.title || !hasCourse(snapshot, next.courseId) || !resourceLinksValid(snapshot, next as unknown as Record<string, unknown>)) return snapshot;
  if (next.url) { try { if (new URL(next.url).protocol !== "https:") return snapshot; } catch { return snapshot; } }
  return { ...snapshot, revision: snapshot.revision + 1, resources: resources.map(resource => resource.id === id ? next : resource) };
}

export function deleteResource(snapshot: AcademicSnapshot, id: string): AcademicSnapshot {
  const resources = snapshot.resources ?? [];
  if (!resources.some(resource => resource.id === id)) return snapshot;
  return { ...snapshot, revision: snapshot.revision + 1, resources: resources.filter(resource => resource.id !== id) };
}

export function createStudyCard(snapshot: AcademicSnapshot, input: StudyCardInput): AcademicSnapshot {
  if (!hasCourse(snapshot, input.courseId) || !input.prompt.trim() || !input.answer.trim()) return snapshot;
  const now = new Date().toISOString();
  const card: StudyCard = compact({ ...input, id: "study-" + (typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : String(Date.now()) + "-" + Math.random().toString(36).slice(2)), prompt: input.prompt.trim(), answer: input.answer.trim(), nextReviewAt: now, intervalDays: 0, easeFactor: 2.5, repetitions: 0, createdAt: now, updatedAt: now, source: "northstar" as const });
  if (!validStudyExtensions(card as unknown as Record<string, unknown>)) return snapshot;
  return { ...snapshot, revision: snapshot.revision + 1, studyCards: [...(snapshot.studyCards ?? []), card] };
}

export function updateStudyCard(snapshot: AcademicSnapshot, id: string, patch: Partial<StudyCardInput>): AcademicSnapshot {
  const cards = snapshot.studyCards ?? [];
  const current = cards.find(card => card.id === id);
  if (!current) return snapshot;
  const next = { ...current, ...patch, prompt: (patch.prompt ?? current.prompt).trim(), answer: (patch.answer ?? current.answer).trim(), updatedAt: new Date().toISOString() };
  if (!next.prompt || !next.answer || !hasCourse(snapshot, next.courseId)) return snapshot;
  return { ...snapshot, revision: snapshot.revision + 1, studyCards: cards.map(card => card.id === id ? next : card) };
}

export function deleteStudyCard(snapshot: AcademicSnapshot, id: string): AcademicSnapshot {
  const cards = snapshot.studyCards ?? [];
  if (!cards.some(card => card.id === id)) return snapshot;
  return { ...snapshot, revision: snapshot.revision + 1, studyCards: cards.filter(card => card.id !== id) };
}

/** `now` is injectable so review scheduling is deterministic under test; callers in the app use the real clock. */
export function rateStudyCard(snapshot: AcademicSnapshot, id: string, rating: StudyRating, now: Date = new Date()): AcademicSnapshot {
  const cards = snapshot.studyCards ?? [];
  const current = cards.find(card => card.id === id);
  if (!current || !["again", "hard", "good", "easy"].includes(rating)) return snapshot;
  let interval = current.intervalDays;
  let ease = current.easeFactor;
  let repetitions = current.repetitions;
  if (rating === "again") { interval = 1 / 24; repetitions = 0; ease = Math.max(1.3, ease - 0.2); }
  else if (rating === "hard") { interval = Math.max(1, Math.round(Math.max(1, interval) * 1.2)); repetitions += 1; ease = Math.max(1.3, ease - 0.15); }
  else if (rating === "good") { interval = repetitions === 0 ? 1 : repetitions === 1 ? 3 : Math.max(1, Math.round(interval * ease)); repetitions += 1; }
  else { interval = repetitions === 0 ? 3 : repetitions === 1 ? 5 : Math.max(1, Math.round(interval * (ease + 0.3))); repetitions += 1; ease += 0.15; }
  if (!Number.isFinite(now.getTime())) return snapshot;
  const nextReviewAt = new Date(now.getTime() + interval * 86400000).toISOString();
  const updated = { ...current, intervalDays: interval, easeFactor: ease, repetitions, nextReviewAt, updatedAt: now.toISOString() };
  return { ...snapshot, revision: snapshot.revision + 1, studyCards: cards.map(card => card.id === id ? updated : card) };
}


export function saveWritingDraft(snapshot: AcademicSnapshot, input: WritingDraftInput): AcademicSnapshot {
  const title = input.title.trim();
  if (!title || !input.body.trim()) return snapshot;
  if (input.assignmentId && !hasAssignment(snapshot, input.assignmentId)) return snapshot;
  const drafts = snapshot.writingDrafts ?? [];
  const existing = input.id ? drafts.find(draft => draft.id === input.id) : undefined;
  const id = input.id?.trim() || `draft-${typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`}`;
  const now = new Date().toISOString();
  const draft: WritingDraft = {
    id, title, body: input.body, assignmentId: input.assignmentId,
    revision: (existing?.revision ?? 0) + 1, savedAt: now, updatedAt: now, source: "northstar",
  };
  const nextDrafts = existing
    ? drafts.map(item => item.id === existing.id ? draft : item)
    : [...drafts, draft];
  return { ...snapshot, revision: snapshot.revision + 1, writingDrafts: nextDrafts };
}

export function deleteWritingDraft(snapshot: AcademicSnapshot, id: string): AcademicSnapshot {
  const drafts = snapshot.writingDrafts ?? [];
  if (!drafts.some(draft => draft.id === id)) return snapshot;
  return { ...snapshot, revision: snapshot.revision + 1, writingDrafts: drafts.filter(draft => draft.id !== id) };
}

export const ACADEMIC_BACKUP_FORMAT = "northstar-academic-backup";

/**
 * JSON backup of the workspace (BR-4). `version` follows the stored schema: a device still on v1 exports v1, which every
 * earlier build can import; an upgraded device exports v2. Binary files live in IndexedDB and are not embedded here:
 * the workspace archive (attachment-archive.ts) carries them.
 */
export function createAcademicBackup(snapshot: AcademicSnapshot, version: StoredSchemaVersion = 2): string {
  if (!isAcademicSnapshot(snapshot)) throw new Error("Cannot export an invalid academic snapshot.");
  const withoutFiles = { ...snapshot, artifacts: [] };
  if (version === 1) {
    const downgrade = downgradeSnapshot(withoutFiles);
    if (downgrade.lossyPersonalData) throw new Error("This workspace holds information a version-1 backup cannot represent; use the explicit older-version export.");
    return JSON.stringify({ format: ACADEMIC_BACKUP_FORMAT, version: 1, exportedAt: new Date().toISOString(), appVersion: BUILD_INFO.version, snapshot: downgrade.snapshot }, null, 2);
  }
  return JSON.stringify({
    format: ACADEMIC_BACKUP_FORMAT,
    version: 2,
    exportedAt: new Date().toISOString(),
    // The NORTHSTAR application version that wrote the backup (informational; import never depends on it).
    appVersion: BUILD_INFO.version,
    attachments: "Binary file attachments are not included in a JSON backup. Use the workspace archive to keep them.",
    snapshot: withoutFiles,
  }, null, 2);
}

/**
 * Rollback export (BR-5, spec section 8): a v1 backup an older NORTHSTAR build can import, with every loss stated in the
 * file and returned to the caller. Provider-owned Submitted/Graded values round-trip exactly; "completed" is shown as
 * In progress.
 */
export function createLossyV1Backup(snapshot: AcademicSnapshot): { text: string; losses: DowngradeLoss[] } {
  if (!isAcademicSnapshot(snapshot)) throw new Error("Cannot export an invalid academic snapshot.");
  const downgrade = downgradeSnapshot({ ...snapshot, artifacts: [] });
  const personal = downgrade.losses.filter(loss => loss.personalData);
  return {
    losses: downgrade.losses,
    text: JSON.stringify({
      format: ACADEMIC_BACKUP_FORMAT,
      version: 1,
      exportedAt: new Date().toISOString(),
      downgradeNotice: personal.length
        ? personal.length + " personal value(s) could not be represented in version 1 and were changed or dropped: " + [...new Set(personal.map(loss => loss.kind))].join(", ")
        : "No personal information was lost in this version-1 export.",
      downgradeLosses: downgrade.losses,
      snapshot: downgrade.snapshot,
    }, null, 2),
  };
}

export interface ParsedBackup {
  /** Always schema version 2 in memory. */
  snapshot: AcademicSnapshot;
  version: StoredSchemaVersion;
  /** Assignments imported from a backup that claims Submitted/Graded for a NORTHSTAR record: kept as demo provenance and flagged for review. */
  unverifiedProviderStates: string[];
}

export function parseAcademicBackupDetailed(raw: string): ParsedBackup | null {
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!isRecord(parsed) || parsed.format !== ACADEMIC_BACKUP_FORMAT || (parsed.version !== 1 && parsed.version !== 2)) return null;
    let snapshot: AcademicSnapshot;
    if (parsed.version === 1) {
      if (!isAcademicSnapshotV1(parsed.snapshot)) return null;
      snapshot = upgradeSnapshot(parsed.snapshot);
    } else {
      if (!isAcademicSnapshot(parsed.snapshot)) return null;
      snapshot = parsed.snapshot;
    }
    return {
      version: parsed.version,
      unverifiedProviderStates: snapshot.assignments.filter(item => item.source === "northstar" && item.providerState).map(item => item.id),
      snapshot: {
        ...snapshot,
        resources: snapshot.resources ?? [],
        studyCards: snapshot.studyCards ?? [],
        writingDrafts: snapshot.writingDrafts ?? [],
        events: snapshot.events ?? [],
        gradeItems: snapshot.gradeItems ?? [],
        practiceQuestions: snapshot.practiceQuestions ?? [],
        practiceAttempts: snapshot.practiceAttempts ?? [],
        // The portable JSON envelope never contains IndexedDB file bytes.
        artifacts: [],
      },
    };
  } catch {
    return null;
  }
}

export function parseAcademicBackup(raw: string): AcademicSnapshot | null {
  return parseAcademicBackupDetailed(raw)?.snapshot ?? null;
}


export function createAcademicEvent(snapshot: AcademicSnapshot, input: AcademicEventInput): AcademicSnapshot {
  if (!input.title.trim() || !Number.isFinite(Date.parse(input.startsAt)) || !Number.isFinite(Date.parse(input.endsAt))
    || Date.parse(input.endsAt) <= Date.parse(input.startsAt)
    || (input.courseId && !hasCourse(snapshot, input.courseId))
    || (input.assignmentId && assignmentCourseMismatch(snapshot, input.assignmentId, input.courseId))) return snapshot;
  const now = new Date().toISOString();
  const event: AcademicEvent = compact({
    ...input, id: "event-" + (typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : Date.now() + "-" + Math.random().toString(36).slice(2)),
    title: input.title.trim(), notes: input.notes.trim(), source: "northstar" as const, updatedAt: now,
  });
  if (!validEventExtensions(event as unknown as Record<string, unknown>)) return snapshot;
  return { ...snapshot, revision: snapshot.revision + 1, events: [...(snapshot.events ?? []), event] };
}

/**
 * 5.0.4 universal event editing: local events (yours and the demo's, both stored only in this workspace) are edited
 * directly. Canvas events are never edited here; they take a personal adjustment (provider overlay) instead.
 */
const isLocalEditable = (source: AcademicEvent["source"]) => source === "northstar" || source === "demo";

export function updateAcademicEvent(snapshot: AcademicSnapshot, id: string, patch: Partial<AcademicEventInput>): AcademicSnapshot {
  const events = snapshot.events ?? [];
  const current = events.find(event => event.id === id);
  if (!current || !isLocalEditable(current.source)) return snapshot;
  const merged = { ...current, ...patch, title: (patch.title ?? current.title).trim(), notes: (patch.notes ?? current.notes).trim(), updatedAt: new Date().toISOString() };
  // Ending a series also ends its per-occurrence exceptions and changes; leaving all-day clears its dates.
  if ("recurrence" in patch && patch.recurrence === undefined) { merged.exceptions = undefined; merged.overrides = undefined; }
  if ("allDay" in patch && !patch.allDay) { merged.startDate = undefined; merged.endDate = undefined; }
  const next = compact(merged);
  if (!next.title || !Number.isFinite(Date.parse(next.startsAt)) || !Number.isFinite(Date.parse(next.endsAt))
    || Date.parse(next.endsAt) <= Date.parse(next.startsAt)
    || (next.courseId && !hasCourse(snapshot, next.courseId))
    || (next.assignmentId && assignmentCourseMismatch(snapshot, next.assignmentId, next.courseId))
    || !validEventExtensions(next as unknown as Record<string, unknown>)) return snapshot;
  return { ...snapshot, revision: snapshot.revision + 1, events: events.map(event => event.id === id ? next : event) };
}

/**
 * Recurring personal events (5.0.3): change ONE occurrence (stored as an override of the series, never a copy), or skip
 * one occurrence (an exception). The series and its other occurrences are unchanged. Demo and provider events are read-only.
 */
export function editEventOccurrence(snapshot: AcademicSnapshot, id: string, occurrenceKey: string, change: { startsAt: string; endsAt: string; title?: string; notes?: string }): AcademicSnapshot {
  const current = (snapshot.events ?? []).find(event => event.id === id);
  if (!current || !isLocalEditable(current.source) || !current.recurrence || current.exceptions?.includes(occurrenceKey)) return snapshot;
  const override = compact({ startsAt: change.startsAt, endsAt: change.endsAt, title: change.title?.trim() || undefined, notes: change.notes?.trim() });
  return updateAcademicEvent(snapshot, id, { overrides: { ...(current.overrides ?? {}), [occurrenceKey]: override } });
}

export function skipEventOccurrence(snapshot: AcademicSnapshot, id: string, occurrenceKey: string): AcademicSnapshot {
  const current = (snapshot.events ?? []).find(event => event.id === id);
  if (!current || !isLocalEditable(current.source) || !current.recurrence || current.exceptions?.includes(occurrenceKey)) return snapshot;
  const { [occurrenceKey]: _dropped, ...overrides } = current.overrides ?? {};
  return updateAcademicEvent(snapshot, id, { exceptions: [...(current.exceptions ?? []), occurrenceKey].sort(), overrides: Object.keys(overrides).length ? overrides : undefined });
}

export function restoreEventOccurrence(snapshot: AcademicSnapshot, id: string, occurrenceKey: string): AcademicSnapshot {
  const current = (snapshot.events ?? []).find(event => event.id === id);
  if (!current || !isLocalEditable(current.source) || !current.exceptions?.includes(occurrenceKey)) return snapshot;
  const exceptions = current.exceptions.filter(key => key !== occurrenceKey);
  return updateAcademicEvent(snapshot, id, { exceptions: exceptions.length ? exceptions : undefined });
}

export function deleteAcademicEvent(snapshot: AcademicSnapshot, id: string): AcademicSnapshot {
  const events = snapshot.events ?? [];
  if (!events.some(event => event.id === id && event.source === "northstar")) return snapshot;
  return { ...snapshot, revision: snapshot.revision + 1, events: events.filter(event => event.id !== id) };
}

export function createGradeItem(snapshot: AcademicSnapshot, input: GradeItemInput): AcademicSnapshot {
  if (!hasCourse(snapshot, input.courseId) || !input.title.trim()
    || !Number.isFinite(input.pointsPossible) || input.pointsPossible <= 0
    || (input.assignmentId && assignmentCourseMismatch(snapshot, input.assignmentId, input.courseId))
    || (input.status === "graded" ? typeof input.score !== "number" || !Number.isFinite(input.score) || input.score < 0 : input.score !== null)) return snapshot;
  const now = new Date().toISOString();
  const item: GradeItem = {
    ...input, id: "grade-" + (typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : Date.now() + "-" + Math.random().toString(36).slice(2)),
    title: input.title.trim(), feedback: input.feedback?.trim(), gradedAt: input.status === "graded" ? now : undefined,
    source: "northstar", updatedAt: now,
  };
  return { ...snapshot, revision: snapshot.revision + 1, gradeItems: [...(snapshot.gradeItems ?? []), item] };
}

export function updateGradeItem(snapshot: AcademicSnapshot, id: string, input: GradeItemInput): AcademicSnapshot {
  const items = snapshot.gradeItems ?? [];
  const current = items.find(item => item.id === id);
  if (!current || !isLocalEditable(current.source)) return snapshot;
  if (!hasCourse(snapshot, input.courseId) || !input.title.trim()
    || !Number.isFinite(input.pointsPossible) || input.pointsPossible <= 0
    || (input.assignmentId && assignmentCourseMismatch(snapshot, input.assignmentId, input.courseId))
    || (input.status === "graded" ? typeof input.score !== "number" || !Number.isFinite(input.score) || input.score < 0 : input.score !== null)) return snapshot;
  const now = new Date().toISOString();
  const next: GradeItem = { ...input, id, title: input.title.trim(), feedback: input.feedback?.trim(), gradedAt: input.status === "graded" ? current.gradedAt ?? now : undefined, source: "northstar", updatedAt: now };
  return { ...snapshot, revision: snapshot.revision + 1, gradeItems: items.map(item => item.id === id ? next : item) };
}

export function deleteGradeItem(snapshot: AcademicSnapshot, id: string): AcademicSnapshot {
  const items = snapshot.gradeItems ?? [];
  if (!items.some(item => item.id === id && item.source === "northstar")) return snapshot;
  return { ...snapshot, revision: snapshot.revision + 1, gradeItems: items.filter(item => item.id !== id) };
}

export function selectGradeSummary(snapshot: AcademicSnapshot, courseId?: string) {
  const items = (snapshot.gradeItems ?? []).filter(item => item.status === "graded" && item.score !== null && (!courseId || item.courseId === courseId));
  const earned = items.reduce((sum, item) => sum + (item.score ?? 0), 0);
  const possible = items.reduce((sum, item) => sum + item.pointsPossible, 0);
  return { items: items.length, earned, possible, percentage: possible > 0 ? Math.round((earned / possible) * 1000) / 10 : null };
}
