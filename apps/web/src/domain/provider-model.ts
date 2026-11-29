/**
 * Canonical provider-sourced academic records (Phase 5.0.1, NS-CAI-001, NS-CAI-004, CAI-DEC-01, CAI-DEC-03).
 *
 * Contract: docs/5.0.0/CANONICAL-ACADEMIC-DATA-MODEL.md section 10 and docs/5.0.1/CANONICAL-SCHEMA-AND-ENTITY-CATALOGUE.md.
 *
 * A provider record holds ONLY provider-authoritative facts. NORTHSTAR-owned personal information about the same entity
 * lives in a separate PersonalOverlay (provider-overlay.ts), so a provider refresh can never overwrite it and a local
 * edit can never overwrite an official field. Records are additive to the version-1 local workspace snapshot: nothing in
 * this module changes the v1 schema (the v1 -> v2 migration stays deferred to 5.0.2 by owner decision O-2).
 */

export const PROVIDER_SCHEMA_VERSION = 1;
/** Version of the Canvas -> canonical transform. Stored with every record so provenance can name the rule that produced it. */
export const CANVAS_TRANSFORM_VERSION = "canvas-map-1";

export type ProviderId = "canvas";

export type ProviderEntityType =
  | "term"
  | "course"
  | "enrollment"
  | "assignment-group"
  | "assignment"
  | "submission-state"
  | "module"
  | "module-item"
  | "page"
  | "file"
  | "calendar-event";

export const PROVIDER_ENTITY_TYPES: readonly ProviderEntityType[] = [
  "term", "course", "enrollment", "assignment-group", "assignment", "submission-state", "module", "module-item", "page", "file", "calendar-event",
];

/**
 * Record lifecycle (contract section 10.6). Absence from one complete read makes a record `unavailable`; only repeated
 * authoritative evidence (TOMBSTONE_AFTER_MISSING_READS complete reads) makes it `tombstoned`. A concluded Canvas course
 * is `archived` (official state, kept as history) and returns to `active` if the provider makes it available again.
 * No lifecycle state ever deletes a NORTHSTAR-owned overlay, note, draft or attachment.
 */
export type ProviderLifecycle = "active" | "unavailable" | "tombstoned" | "archived";
export const TOMBSTONE_AFTER_MISSING_READS = 2;

/** Namespaced external identity (contract 10.3). Provider IDs are strings; 64-bit Canvas IDs are never numbers. */
export interface ExternalReference {
  provider: ProviderId;
  /** Provider tenant/account scope, e.g. "canvas.example.edu". */
  tenantScope: string;
  objectType: ProviderEntityType;
  externalId: string;
  sourceUrl: string | null;
}

export function externalKey(ref: Pick<ExternalReference, "provider" | "tenantScope" | "objectType" | "externalId">): string {
  return [ref.provider, ref.tenantScope, ref.objectType, ref.externalId].join("|");
}

/** FNV-1a, 2 x 32-bit lanes. Deterministic so two tabs mapping the same provider object agree on its canonical ID. */
function stableHash(value: string): string {
  let a = 0x811c9dc5;
  let b = 0x01000193 ^ value.length;
  for (let index = 0; index < value.length; index += 1) {
    const code = value.charCodeAt(index);
    a = Math.imul(a ^ code, 0x01000193) >>> 0;
    b = Math.imul(b ^ code ^ (a >>> 7), 0x5bd1e995) >>> 0;
  }
  return a.toString(36).padStart(7, "0") + b.toString(36).padStart(7, "0");
}

const ENTITY_ID_PREFIX: Record<ProviderEntityType, string> = {
  term: "trm", course: "crs", enrollment: "enr", "assignment-group": "agr", assignment: "asg", "submission-state": "sub",
  module: "mod", "module-item": "mit", page: "pge", file: "fil", "calendar-event": "evt",
};

/** Stable opaque canonical ID, independent of the provider ID's format (contract 10.1). */
export function canonicalIdFor(ref: Pick<ExternalReference, "provider" | "tenantScope" | "objectType" | "externalId">): string {
  return "ns-" + ENTITY_ID_PREFIX[ref.objectType] + "-" + stableHash(externalKey(ref));
}

const CANONICAL_ID = /^ns-(crs|asg)-[0-9a-z]{14}(-\d{1,3})?$/;
/**
 * A reference from a NORTHSTAR record to a canonical provider course/assignment (5.0.1 cross-application linking).
 * The reference may outlive the provider record (disconnect, removal); readers then show it as unavailable.
 */
export function isCanonicalProviderReference(id: unknown, kind: "course" | "assignment"): id is string {
  const match = typeof id === "string" ? id.match(CANONICAL_ID) : null;
  return match !== null && match[1] === (kind === "course" ? "crs" : "asg");
}

export interface RubricRating { description: string; points: number | null }
export interface RubricCriterion { id: string; description: string; points: number | null; ratings: RubricRating[] }
export interface ProviderLink { label: string; url: string }
export interface FeedbackComment { authorName: string | null; createdAt: string | null; text: string }
export interface RubricAssessmentEntry { criterionId: string; points: number | null; comments: string }

export type CanvasModuleItemType = "File" | "Page" | "Discussion" | "Assignment" | "Quiz" | "SubHeader" | "ExternalUrl" | "ExternalTool";

/** Provider-authoritative fields per entity. Optional/permission-dependent values are null, never 0/false/"". */
export interface ProviderFieldsByType {
  term: { name: string; startAt: string | null; endAt: string | null };
  course: {
    name: string; courseCode: string; workflowState: string; termId: string | null; startAt: string | null; endAt: string | null;
    timeZone: string | null; instructors: string[] | null; htmlUrl: string | null; uuid: string | null;
  };
  enrollment: {
    courseId: string; enrollmentType: string; enrollmentState: string; sectionExternalId: string | null;
    currentScore: number | null; finalScore: number | null; currentGrade: string | null; finalGrade: string | null; gradesHtmlUrl: string | null;
  };
  "assignment-group": { courseId: string; name: string; position: number | null; groupWeight: number | null };
  assignment: {
    courseId: string; assignmentGroupId: string | null; title: string; descriptionText: string; descriptionLinks: ProviderLink[];
    dueAt: string | null; unlockAt: string | null; lockAt: string | null; pointsPossible: number | null; gradingType: string | null;
    submissionTypes: string[]; published: boolean | null; lockedForUser: boolean | null; lockExplanation: string | null;
    htmlUrl: string | null; externalToolUrl: string | null; allowedAttempts: number | null; omitFromFinalGrade: boolean | null;
    rubric: RubricCriterion[] | null; providerUpdatedAt: string | null;
  };
  "submission-state": {
    courseId: string; assignmentId: string; workflowState: string; submittedAt: string | null; gradedAt: string | null; postedAt: string | null;
    late: boolean | null; missing: boolean | null; excused: boolean | null; score: number | null; grade: string | null;
    attempt: number | null; comments: FeedbackComment[]; rubricAssessment: RubricAssessmentEntry[];
  };
  module: { courseId: string; name: string; position: number | null; unlockAt: string | null; state: string | null; requireSequentialProgress: boolean | null; itemCount: number | null; published: boolean | null };
  "module-item": {
    courseId: string; moduleId: string; title: string; itemType: CanvasModuleItemType | "Unknown"; rawType: string; position: number | null; indent: number;
    htmlUrl: string | null; externalUrl: string | null; contentExternalId: string | null; pageSlug: string | null;
    completionRequirement: string | null; lockedForUser: boolean | null; published: boolean | null;
  };
  page: {
    courseId: string; title: string; slug: string; htmlUrl: string | null; providerUpdatedAt: string | null; published: boolean | null;
    frontPage: boolean | null; lockedForUser: boolean | null;
    /** Sanitized plain text of the page body. null until the body has been read (bodies are read on demand). */
    bodyText: string | null; bodyLinks: ProviderLink[]; bodyTruncated: boolean;
    /** provider updated_at of the body that was read; a newer providerUpdatedAt makes the cached body stale. */
    bodyVersion: string | null;
  };
  file: {
    courseId: string; displayName: string; contentType: string | null; sizeBytes: number | null; providerUpdatedAt: string | null;
    locked: boolean | null; hidden: boolean | null; lockedForUser: boolean | null; htmlUrl: string | null;
  };
  "calendar-event": {
    courseId: string | null; contextCode: string; title: string; startAt: string; endAt: string | null; allDay: boolean;
    locationName: string | null; descriptionText: string; htmlUrl: string | null; workflowState: string | null; timeZone: string | null;
  };
}

export interface ProviderRecordOf<T extends ProviderEntityType> {
  id: string;
  entityType: T;
  schemaVersion: typeof PROVIDER_SCHEMA_VERSION;
  /** Monotonic per record; increases only when a provider-authoritative field or the lifecycle changes. */
  localRevision: number;
  lifecycle: ProviderLifecycle;
  externalRef: ExternalReference;
  /** Scope whose complete reads own this record (deletion detection runs per scope). */
  scopeKey: string;
  createdAt: string;
  updatedAt: string;
  /** Last time a validated provider read included this record. */
  observedAt: string;
  /** Provider's own updated_at for the record when it supplies one (never used as a global clock). */
  sourceUpdatedAt: string | null;
  transformVersion: string;
  /** Per-field time of the last observed value change (field-level provenance, contract 10.3 FieldProvenance). */
  fieldChangedAt: Partial<Record<keyof ProviderFieldsByType[T] & string, string>>;
  /** Number of consecutive complete scope reads that did not include this record. */
  missingReads: number;
  missingSince: string | null;
  fields: ProviderFieldsByType[T];
}

export type ProviderRecord = { [T in ProviderEntityType]: ProviderRecordOf<T> }[ProviderEntityType];

/** A validated provider object, mapped but not yet merged into the store. */
export interface MappedProviderObject<T extends ProviderEntityType = ProviderEntityType> {
  entityType: T;
  externalRef: ExternalReference;
  sourceUpdatedAt: string | null;
  fields: ProviderFieldsByType[T];
}
export type AnyMappedProviderObject = { [T in ProviderEntityType]: MappedProviderObject<T> }[ProviderEntityType];

export type RecordOf<T extends ProviderEntityType> = Extract<ProviderRecord, { entityType: T }>;

export function isRecordOfType<T extends ProviderEntityType>(record: ProviderRecord | undefined, type: T): record is RecordOf<T> {
  return record !== undefined && record.entityType === type;
}
