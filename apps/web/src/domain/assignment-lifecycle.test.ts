import { describe, expect, it } from "vitest";
import type { AcademicAssignmentV1 as AcademicAssignment, AssignmentStatusV1 as AssignmentStatus } from "./academic-schema";
import { demoAssignments, demoAssignmentsV1 } from "./demo-data";
import { downgradeAssignmentV2ToV1, migrateAssignmentV1ToV2, selectAssignmentLifecycle, type AcademicAssignmentV2 } from "./assignment-lifecycle";

const statuses: AssignmentStatus[] = ["not_started", "in_progress", "submitted", "graded", "missing"];

function sample(status: AssignmentStatus, source: "demo" | "northstar" = "northstar"): AcademicAssignment {
  return {
    id: "a-" + status, courseId: "eng-204", title: "Sample " + status, description: "d", dueAt: "2026-12-01T17:00:00.000Z",
    pointsPossible: 10, status, priority: "normal", estimatedMinutes: 30, personalNotes: "note", source, updatedAt: "2026-11-20T10:00:00.000Z",
  };
}

describe("v1 <-> v2 assignment lifecycle conversion (specification-by-code)", () => {
  it("round-trips every v1 status unchanged and losslessly", () => {
    for (const status of statuses) {
      const original = sample(status);
      const v2 = migrateAssignmentV1ToV2(original);
      expect("status" in v2).toBe(false);
      const back = downgradeAssignmentV2ToV1(v2);
      expect(back.lossy).toBe(false);
      expect(back.assignment).toEqual(original);
    }
  });

  it("round-trips every seeded demo assignment unchanged", () => {
    expect(demoAssignmentsV1.length).toBeGreaterThan(0);
    for (const original of demoAssignmentsV1) {
      const back = downgradeAssignmentV2ToV1(migrateAssignmentV1ToV2(original));
      expect(back.lossy).toBe(false);
      expect(back.assignment).toEqual(original);
      // Byte level: the v1 text is reproduced exactly, including key order (spec section 4, T-M1).
      expect(JSON.stringify(back.assignment)).toBe(JSON.stringify(original));
    }
    // The 5.0.2 v2 seed is exactly the conversion of the v1 seed.
    expect(demoAssignments).toEqual(demoAssignmentsV1.map(migrateAssignmentV1ToV2));
  });

  it("maps personal statuses to personalStatus and provider-owned statuses to providerState without inventing a personal status", () => {
    expect(migrateAssignmentV1ToV2(sample("in_progress"))).toMatchObject({ personalStatus: "in_progress" });
    expect(migrateAssignmentV1ToV2(sample("in_progress")).providerState).toBeUndefined();
    const submitted = migrateAssignmentV1ToV2(sample("submitted"));
    expect(submitted.providerState).toEqual({ status: "submitted", source: "demo", observedAt: "2026-11-20T10:00:00.000Z" });
    expect(submitted.personalStatus).toBeUndefined();
    expect(migrateAssignmentV1ToV2(sample("graded")).providerState?.status).toBe("graded");
  });

  it("does not mutate its input", () => {
    const original = sample("submitted");
    const before = JSON.stringify(original);
    migrateAssignmentV1ToV2(original);
    expect(JSON.stringify(original)).toBe(before);
  });

  it("reports a lossy downgrade when v2 holds information v1 cannot represent", () => {
    const completed: AcademicAssignmentV2 = { ...migrateAssignmentV1ToV2(sample("not_started")), personalStatus: "completed" };
    expect(downgradeAssignmentV2ToV1(completed)).toMatchObject({ lossy: true, assignment: { status: "in_progress" } });

    const both: AcademicAssignmentV2 = { ...migrateAssignmentV1ToV2(sample("submitted")), personalStatus: "in_progress" };
    expect(downgradeAssignmentV2ToV1(both)).toMatchObject({ lossy: true, assignment: { status: "submitted" } });
  });

  it("treats a record with neither field as not started on downgrade", () => {
    const empty: AcademicAssignmentV2 = { ...migrateAssignmentV1ToV2(sample("not_started")) };
    delete empty.personalStatus;
    expect(downgradeAssignmentV2ToV1(empty)).toMatchObject({ lossy: false, assignment: { status: "not_started" } });
  });
});

describe("assignment lifecycle selector", () => {
  const base = migrateAssignmentV1ToV2(sample("not_started"));

  it("never lets a personal completed state look like a provider submission", () => {
    const lifecycle = selectAssignmentLifecycle({ ...base, personalStatus: "completed" });
    expect(lifecycle).toEqual({ provider: null, providerSource: null, personal: "completed", providerComplete: false, personallyCompleted: true, finishedForPlanning: true, completedWithoutProviderConfirmation: true, markedMissing: false });
  });

  it("treats provider Submitted/Graded as complete without implying a personal state", () => {
    const lifecycle = selectAssignmentLifecycle(migrateAssignmentV1ToV2(sample("graded")));
    expect(lifecycle).toMatchObject({ provider: "graded", personal: null, providerComplete: true, personallyCompleted: false, finishedForPlanning: true, completedWithoutProviderConfirmation: false });
  });

  it("keeps open work open for every other personal status", () => {
    for (const status of ["not_started", "in_progress", "missing"] as const) {
      expect(selectAssignmentLifecycle({ ...base, personalStatus: status }).finishedForPlanning).toBe(false);
    }
  });

  it("holds provider and personal state side by side", () => {
    const both = selectAssignmentLifecycle({ ...migrateAssignmentV1ToV2(sample("submitted")), personalStatus: "in_progress" });
    expect(both).toMatchObject({ provider: "submitted", personal: "in_progress", finishedForPlanning: true, completedWithoutProviderConfirmation: false });
  });
});
