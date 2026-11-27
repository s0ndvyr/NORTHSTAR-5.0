import type { AcademicAssignment } from "./academic";

/**
 * Schema-version-2 assignment lifecycle model (NSX-030, NS-DATA-008).
 *
 * SPECIFICATION-BY-CODE ONLY: nothing in the application reads, writes or persists these types yet. They exist so
 * the reversible v1 -> v2 conversion in docs/5.0.0/V1-TO-V2-MIGRATION-SPECIFICATION.md is executable and tested
 * before any migration is authorized. See docs/5.0.0/PERSONAL-COMPLETED-STATE-SPECIFICATION.md for the state model.
 */

/** NORTHSTAR-owned planning status. "completed" means "I have finished my own work"; it is never a submission claim. */
export type PersonalStatusV2 = "not_started" | "in_progress" | "completed" | "missing";

/** Provider-owned (or demo-simulated) state. Local commands may never create or change it. */
export interface ProviderStateV2 {
  status: "submitted" | "graded";
  source: "demo" | "canvas";
  /** When this value was observed at its source (ISO-8601). */
  observedAt: string;
}

export type AcademicAssignmentV2 = Omit<AcademicAssignment, "status"> & {
  /** Absent when the student has recorded no personal state (for example a provider-owned v1 record). */
  personalStatus?: PersonalStatusV2;
  providerState?: ProviderStateV2;
};

/**
 * v1 -> v2. Deterministic and total over every valid v1 assignment.
 * - A personal v1 status becomes personalStatus.
 * - A provider-owned v1 status (submitted/graded) becomes providerState with source "demo": no provider connection
 *   has ever existed, so such values are demo data. personalStatus is left unset because the student's earlier
 *   personal value was overwritten in v1 and cannot be recovered; it is not invented.
 */
export function migrateAssignmentV1ToV2(assignment: AcademicAssignment): AcademicAssignmentV2 {
  const { status, ...rest } = assignment;
  if (status === "submitted" || status === "graded") {
    return { ...rest, providerState: { status, source: "demo", observedAt: assignment.updatedAt } };
  }
  return { ...rest, personalStatus: status };
}

/**
 * v2 -> v1, used for rollback exports. Lossless for anything that originated in v1. Returns lossy: true when the v2
 * record carries information v1 cannot represent: a "completed" personal status, or a personal status recorded
 * alongside provider state. v1 has a single field, so provider state wins and "completed" degrades to "in_progress".
 */
export function downgradeAssignmentV2ToV1(assignment: AcademicAssignmentV2): { assignment: AcademicAssignment; lossy: boolean } {
  const { personalStatus, providerState, ...rest } = assignment;
  if (providerState) {
    return { assignment: { ...rest, status: providerState.status }, lossy: personalStatus !== undefined };
  }
  if (personalStatus === "completed") return { assignment: { ...rest, status: "in_progress" }, lossy: true };
  return { assignment: { ...rest, status: personalStatus ?? "not_started" }, lossy: false };
}

export interface AssignmentLifecycle {
  provider: ProviderStateV2["status"] | null;
  personal: PersonalStatusV2 | null;
  /** The provider reports Submitted or Graded (never inferred from a personal status). */
  providerComplete: boolean;
  /** The student marked their own work completed. */
  personallyCompleted: boolean;
  /** Nothing further is expected: provider-complete or personally completed. Used for planning queues only. */
  finishedForPlanning: boolean;
  /** The student says they are done but no provider confirmation exists; the UI must say so, not imply submission. */
  completedWithoutProviderConfirmation: boolean;
}

/** The single selector every workspace should use instead of reading a raw status field. */
export function selectAssignmentLifecycle(assignment: AcademicAssignmentV2): AssignmentLifecycle {
  const provider = assignment.providerState?.status ?? null;
  const personal = assignment.personalStatus ?? null;
  const providerComplete = provider !== null;
  const personallyCompleted = personal === "completed";
  return {
    provider,
    personal,
    providerComplete,
    personallyCompleted,
    finishedForPlanning: providerComplete || personallyCompleted,
    completedWithoutProviderConfirmation: personallyCompleted && !providerComplete,
  };
}
