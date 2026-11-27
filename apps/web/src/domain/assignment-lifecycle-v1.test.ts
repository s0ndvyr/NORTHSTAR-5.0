import { describe, expect, it } from "vitest";
import { isAssignmentClosed, isProviderOwnedStatus, type AssignmentStatus } from "./academic";
import { initialSnapshot, updateAssignment, updateAssignmentStatus } from "./academic-repository";

const ALL: AssignmentStatus[] = ["not_started", "in_progress", "submitted", "graded", "missing"];

describe("v1 lifecycle predicates (NSX-030 single source of truth)", () => {
  it("treats exactly Submitted and Graded as provider-owned and closed", () => {
    expect(ALL.filter(isProviderOwnedStatus)).toEqual(["submitted", "graded"]);
    expect(ALL.filter(status => isAssignmentClosed({ status }))).toEqual(["submitted", "graded"]);
  });

  it("local planning commands still cannot change any provider-owned record in the demo data", () => {
    const snapshot = initialSnapshot();
    const providerOwned = snapshot.assignments.filter(item => isProviderOwnedStatus(item.status));
    expect(providerOwned.length).toBeGreaterThan(0);
    for (const item of providerOwned) {
      expect(updateAssignmentStatus(snapshot, item.id, "in_progress")).toBe(snapshot);
      expect(updateAssignment(snapshot, item.id, { status: "not_started" })).toBe(snapshot);
    }
  });
});
