import { describe, expect, it } from "vitest";
import { isFinishedForPlanning, selectAssignmentLifecycle } from "./academic";
import { initialSnapshot, updateAssignment, updateAssignmentStatus } from "./academic-repository";

// 5.0.0 file name kept for traceability (NSX-030 single source of truth). Since 5.0.2 the stored model is v2: provider
// state and personal status are separate fields, and the single selector replaces the v1 predicates.
describe("lifecycle predicates and provider-state immutability (NSX-030, NS-DATA-008, CS-3)", () => {
  it("treats exactly provider Submitted/Graded and personal Completed as finished for planning", () => {
    const base = initialSnapshot().assignments[0];
    const { personalStatus: _p, providerState: _s, ...bare } = base;
    expect(isFinishedForPlanning(bare as typeof base)).toBe(false);
    for (const status of ["not_started", "in_progress", "missing"] as const) expect(isFinishedForPlanning({ ...bare, personalStatus: status })).toBe(false);
    expect(isFinishedForPlanning({ ...bare, personalStatus: "completed" })).toBe(true);
    for (const status of ["submitted", "graded"] as const) expect(isFinishedForPlanning({ ...bare, providerState: { status, source: "demo", observedAt: base.updatedAt } })).toBe(true);
  });

  it("local planning commands can never create, change or clear provider-owned state in the demo data (CS-3)", () => {
    const snapshot = initialSnapshot();
    const providerOwned = snapshot.assignments.filter(item => item.providerState);
    expect(providerOwned.length).toBe(3);
    for (const item of providerOwned) {
      // A personal status may sit alongside provider state (spec section 3) but never replaces or clears it.
      const next = updateAssignmentStatus(snapshot, item.id, "in_progress");
      expect(next.assignments.find(entry => entry.id === item.id)!.providerState).toEqual(item.providerState);
      expect(selectAssignmentLifecycle(next.assignments.find(entry => entry.id === item.id)!).provider).toBe(item.providerState!.status);
      // A patch naming providerState or the retired v1 status is refused outright.
      expect(updateAssignment(snapshot, item.id, { providerState: undefined } as never)).toBe(snapshot);
      expect(updateAssignment(snapshot, item.id, { status: "not_started" } as never)).toBe(snapshot);
    }
    const local = snapshot.assignments.find(item => !item.providerState)!;
    expect(updateAssignment(snapshot, local.id, { providerState: { status: "submitted", source: "demo", observedAt: local.updatedAt } } as never)).toBe(snapshot);
    expect(updateAssignmentStatus(snapshot, local.id, "submitted" as never)).toBe(snapshot);
    expect(updateAssignmentStatus(snapshot, local.id, "graded" as never)).toBe(snapshot);
  });
});
