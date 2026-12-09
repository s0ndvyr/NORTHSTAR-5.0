import type { AcademicAssignment, AcademicSnapshot, AcademicTerm, WritingDraft } from "./academic";

/**
 * Persisted workspace schema versions and their reversible conversions (Phase 5.0.2; O-2 / NSX-030 / NS-DATA-004;
 * docs/5.0.0/V1-TO-V2-MIGRATION-SPECIFICATION.md sections 3, 4 and 8).
 *
 * The application works on schema version 2 in memory. Version 1 is the shape stored by every build up to 5.0.1:
 * - assignment: one `status` field holding personal and provider-owned values;
 * - term: no `source` (catalogue `sourceKind`);
 * - writing draft: no `updatedAt`.
 * v1 -> v2 is total and deterministic over valid v1 data; v2 -> v1 is the identity on anything that originated in v1 and
 * reports exactly what v1 cannot represent. Pure functions: they never read or write storage.
 */
export type AssignmentStatusV1 = "not_started" | "in_progress" | "submitted" | "graded" | "missing";
export const ASSIGNMENT_STATUSES_V1: readonly AssignmentStatusV1[] = ["not_started", "in_progress", "submitted", "graded", "missing"];

export type AcademicAssignmentV1 = Omit<AcademicAssignment, "personalStatus" | "providerState" | "personalTargetAt"> & { status: AssignmentStatusV1 };
export type AcademicTermV1 = Omit<AcademicTerm, "source">;
export type WritingDraftV1 = Omit<WritingDraft, "updatedAt">;
export type AcademicSnapshotV1 = Omit<AcademicSnapshot, "schemaVersion" | "assignments" | "term" | "writingDrafts"> & {
  schemaVersion: 1;
  term: AcademicTermV1;
  assignments: AcademicAssignmentV1[];
  writingDrafts?: WritingDraftV1[];
};

/** Demo term identity: the only term v1 data can contain that was not created on this device. */
export const DEMO_TERM_ID = "term-fall-2026";

/** v1 -> v2 for one assignment. Keys keep the v1 order, with the two new fields where `status` was. */
export function upgradeAssignment(assignment: AcademicAssignmentV1): AcademicAssignment {
  const { id, courseId, title, description, dueAt, pointsPossible, status, priority, estimatedMinutes, personalNotes, source, updatedAt, ...rest } = assignment;
  const head = { id, courseId, title, description, dueAt, pointsPossible };
  const tail = { priority, estimatedMinutes, personalNotes, source, updatedAt, ...rest };
  if (status === "submitted" || status === "graded") {
    // No provider connection ever wrote v1 data, so a provider-owned v1 value is demo data. The earlier personal value
    // was overwritten in v1 and cannot be recovered; it is not invented.
    return { ...head, providerState: { status, source: "demo", observedAt: updatedAt }, ...tail };
  }
  return { ...head, personalStatus: status, ...tail };
}

export type LossKind =
  | "personal-completed"
  | "personal-with-provider-state"
  | "personal-target-date"
  | "provider-source"
  | "provider-observed-at"
  | "term-source"
  | "draft-updated-at";

export interface DowngradeLoss {
  kind: LossKind;
  recordId: string;
  /** True when the loss removes information the student entered (saving v1 then would drop personal data). */
  personalData: boolean;
}

/** v2 -> v1 for one assignment, in canonical v1 key order. Provider state wins over a personal status (v1 has one field). */
export function downgradeAssignment(assignment: AcademicAssignment): { assignment: AcademicAssignmentV1; losses: DowngradeLoss[] } {
  const { id, courseId, title, description, dueAt, pointsPossible, personalStatus, providerState, priority, estimatedMinutes, personalNotes, personalTargetAt, source, updatedAt, ...rest } = assignment;
  const losses: DowngradeLoss[] = [];
  let status: AssignmentStatusV1;
  if (providerState) {
    status = providerState.status;
    if (personalStatus !== undefined) losses.push({ kind: "personal-with-provider-state", recordId: id, personalData: true });
    if (providerState.source !== "demo") losses.push({ kind: "provider-source", recordId: id, personalData: false });
    if (providerState.observedAt !== updatedAt) losses.push({ kind: "provider-observed-at", recordId: id, personalData: false });
  } else if (personalStatus === "completed") {
    status = "in_progress";
    losses.push({ kind: "personal-completed", recordId: id, personalData: true });
  } else {
    status = personalStatus ?? "not_started";
  }
  if (personalTargetAt !== undefined) losses.push({ kind: "personal-target-date", recordId: id, personalData: true });
  return { assignment: { id, courseId, title, description, dueAt, pointsPossible, status, priority, estimatedMinutes, personalNotes, source, updatedAt, ...rest }, losses };
}

/** v1 -> v2, preserving the stored key order (so converted text and comparisons stay stable). */
export function upgradeSnapshot(snapshot: AcademicSnapshotV1): AcademicSnapshot {
  const result: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(snapshot)) {
    if (key === "schemaVersion") result.schemaVersion = 2;
    else if (key === "term") result.term = { ...snapshot.term, source: snapshot.term.id === DEMO_TERM_ID ? "demo" : "northstar" };
    else if (key === "assignments") result.assignments = snapshot.assignments.map(upgradeAssignment);
    // A v1 snapshot without the optional collection stays without it.
    else if (key === "writingDrafts") result.writingDrafts = snapshot.writingDrafts?.map(draft => ({ ...draft, updatedAt: draft.savedAt }));
    else result[key] = value;
  }
  return result as unknown as AcademicSnapshot;
}

export interface SnapshotDowngrade {
  snapshot: AcademicSnapshotV1;
  losses: DowngradeLoss[];
  /** True when at least one loss is personal data the student entered. */
  lossyPersonalData: boolean;
}

export function downgradeSnapshot(snapshot: AcademicSnapshot): SnapshotDowngrade {
  const losses: DowngradeLoss[] = [];
  const result: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(snapshot)) {
    if (key === "schemaVersion") result.schemaVersion = 1;
    else if (key === "term") {
      const { source: termSource, ...termV1 } = snapshot.term;
      if (termSource !== undefined && termSource !== (snapshot.term.id === DEMO_TERM_ID ? "demo" : "northstar")) losses.push({ kind: "term-source", recordId: snapshot.term.id, personalData: false });
      result.term = termV1;
    } else if (key === "assignments") {
      result.assignments = snapshot.assignments.map(item => { const converted = downgradeAssignment(item); losses.push(...converted.losses); return converted.assignment; });
    } else if (key === "writingDrafts") {
      result.writingDrafts = snapshot.writingDrafts?.map(({ updatedAt, ...draft }) => {
        if (updatedAt !== undefined && updatedAt !== draft.savedAt) losses.push({ kind: "draft-updated-at", recordId: draft.id, personalData: false });
        return draft;
      });
    } else result[key] = value;
  }
  return { snapshot: result as unknown as AcademicSnapshotV1, losses, lossyPersonalData: losses.some(loss => loss.personalData) };
}

/**
 * Order-independent equality of two workspaces (JSON values). Stored text from another build, a backup or a conversion
 * may list keys in a different order; that is never a change and never a conflict.
 */
export function sameSnapshot(a: unknown, b: unknown): boolean {
  return canonicalJson(a) === canonicalJson(b);
}
/** Stable, order-independent fingerprint (FNV-1a, 2 x 32-bit) of a workspace's content; used by the restore journal. */
export function snapshotFingerprint(value: unknown): string {
  const text = canonicalJson(value);
  let a = 0x811c9dc5;
  let b = 0x01000193 ^ text.length;
  for (let index = 0; index < text.length; index += 1) {
    const code = text.charCodeAt(index);
    a = Math.imul(a ^ code, 0x01000193) >>> 0;
    b = Math.imul(b ^ code ^ (a >>> 7), 0x5bd1e995) >>> 0;
  }
  return a.toString(16).padStart(8, "0") + b.toString(16).padStart(8, "0") + "-" + text.length;
}

function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) return "[" + value.map(canonicalJson).join(",") + "]";
  if (value !== null && typeof value === "object") {
    return "{" + Object.keys(value).filter(key => (value as Record<string, unknown>)[key] !== undefined).sort()
      .map(key => JSON.stringify(key) + ":" + canonicalJson((value as Record<string, unknown>)[key])).join(",") + "}";
  }
  return JSON.stringify(value) ?? "null";
}

export const LOSS_DESCRIPTIONS: Record<LossKind, string> = {
  "personal-completed": "“Completed (marked by you)” is shown as In progress",
  "personal-with-provider-state": "your personal status on an item with a recorded Submitted/Graded state is dropped",
  "personal-target-date": "your personal target date is dropped",
  "provider-source": "the provider provenance of a Submitted/Graded value is dropped",
  "provider-observed-at": "when a Submitted/Graded value was observed is replaced by the record's update time",
  "term-source": "the term's origin label is recomputed",
  "draft-updated-at": "a draft's update time is replaced by its saved time",
};
