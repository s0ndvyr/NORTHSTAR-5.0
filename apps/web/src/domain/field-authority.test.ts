import { describe, expect, it } from "vitest";
import { OFFICIAL_ASSIGNMENT_FIELDS, isProviderRecordSource, type AcademicAssignment } from "./academic";
import { initialSnapshot, updateAssignment } from "./academic-repository";

// A provider record cannot be stored in the local workspace (the validator accepts only "demo" and "northstar"); the cast models a
// future provider-sourced record so the rule is proven before any adapter exists.
function withProviderAssignment() {
  const base = initialSnapshot();
  const original = base.assignments.find(item => item.personalStatus === "not_started" || item.personalStatus === "in_progress")!;
  const provider = { ...original, source: "canvas" } as unknown as AcademicAssignment;
  return { snapshot: { ...base, assignments: base.assignments.map(item => item.id === original.id ? provider : item) }, id: original.id, provider };
}

describe("D-3 field authority", () => {
  it("only sources other than demo and northstar count as provider records", () => {
    expect(isProviderRecordSource("demo")).toBe(false);
    expect(isProviderRecordSource("northstar")).toBe(false);
    expect(isProviderRecordSource(undefined)).toBe(false);
    expect(isProviderRecordSource("canvas")).toBe(true);
  });

  it("demo records stay editable, official fields included", () => {
    const snapshot = initialSnapshot();
    const demo = snapshot.assignments.find(item => item.source === "demo" && item.personalStatus === "not_started")!;
    const next = updateAssignment(snapshot, demo.id, { title: "Renamed demo", pointsPossible: (demo.pointsPossible ?? 0) + 1 });
    expect(next).not.toBe(snapshot);
    expect(next.assignments.find(item => item.id === demo.id)!.title).toBe("Renamed demo");
  });

  it("refuses every official-field change on a provider record", () => {
    const { snapshot, id, provider } = withProviderAssignment();
    const changes: Record<(typeof OFFICIAL_ASSIGNMENT_FIELDS)[number], unknown> = {
      title: "Changed", courseId: snapshot.courses.find(course => course.id !== provider.courseId)!.id, description: "Changed",
      dueAt: "2027-01-01T17:00:00.000Z", pointsPossible: (provider.pointsPossible ?? 0) + 10,
    };
    for (const field of OFFICIAL_ASSIGNMENT_FIELDS) expect(updateAssignment(snapshot, id, { [field]: changes[field] })).toBe(snapshot);
  });

  it("keeps the personal overlay of a provider record editable, including an unchanged official value in the patch", () => {
    const { snapshot, id, provider } = withProviderAssignment();
    const next = updateAssignment(snapshot, id, { priority: "urgent", estimatedMinutes: 99, personalNotes: "Mine", personalStatus: "in_progress", title: provider.title });
    expect(next).not.toBe(snapshot);
    expect(next.assignments.find(item => item.id === id)).toMatchObject({ priority: "urgent", estimatedMinutes: 99, personalNotes: "Mine", personalStatus: "in_progress", title: provider.title });
  });
});
