import type { AcademicAssignment } from "./academic";
import { downgradeAssignment, upgradeAssignment, type AcademicAssignmentV1 } from "./academic-schema";

/**
 * Compatibility names for the v1 <-> v2 assignment conversion specified in 5.0.0 (NSX-030). Phase 5.0.2 wired the model
 * into the application: the conversions live in academic-schema.ts and the selector in academic.ts. These names remain
 * so the 5.0.0 conversion tests (T-M1..T-M3) keep exercising exactly the same rules.
 */
export type AcademicAssignmentV2 = AcademicAssignment;
export type { PersonalAssignmentStatus as PersonalStatusV2, ProviderAssignmentState as ProviderStateV2, AssignmentLifecycle } from "./academic";
export { selectAssignmentLifecycle } from "./academic";

export function migrateAssignmentV1ToV2(assignment: AcademicAssignmentV1): AcademicAssignment {
  return upgradeAssignment(assignment);
}

/** lossy: true when the v2 record carries personal information v1 cannot represent (spec section 4). */
export function downgradeAssignmentV2ToV1(assignment: AcademicAssignment): { assignment: AcademicAssignmentV1; lossy: boolean } {
  const result = downgradeAssignment(assignment);
  return { assignment: result.assignment, lossy: result.losses.some(loss => loss.personalData) };
}
