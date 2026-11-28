import { describe, expect, it } from "vitest";
import { GRADE_ITEM_STATUS_LABELS, isAssignmentClosed } from "./academic";
import { createCourse, initialSnapshot, updateAssignmentStatus, updateCourse } from "./academic-repository";
import { selectCourseProgress } from "./workspace-intelligence";

const COURSE = { code: "PSY 201", name: "Introduction to Psychology", instructor: "Dr. Ellis", color: "rose" as const, progress: 0 };

describe("WC-03: course progress is always derived", () => {
  it("shows 0% for a course with no assignments, whatever value is stored", () => {
    const base = initialSnapshot();
    const created = createCourse(base, { ...COURSE, progress: 73 });
    const course = created.courses.find(item => item.code === "PSY 201")!;
    expect(course.progress).toBe(73); // the stored value is preserved for compatibility…
    expect(selectCourseProgress(created, course.id)).toBe(0); // …but never displayed as progress
  });

  it("derives progress from closed assignments at every completion state", () => {
    const snapshot = initialSnapshot();
    for (const course of snapshot.courses) {
      const assignments = snapshot.assignments.filter(item => item.courseId === course.id);
      if (!assignments.length) { expect(selectCourseProgress(snapshot, course.id)).toBe(0); continue; }
      expect(selectCourseProgress(snapshot, course.id)).toBe(Math.round(assignments.filter(isAssignmentClosed).length / assignments.length * 100));
    }
    // Personal status changes (not provider-owned) do not count as completion in v1.
    const open = snapshot.assignments.find(item => item.status === "not_started")!;
    const before = selectCourseProgress(snapshot, open.courseId);
    expect(selectCourseProgress(updateAssignmentStatus(snapshot, open.id, "in_progress"), open.courseId)).toBe(before);
  });

  it("editing a course keeps its stored value unchanged (no migration)", () => {
    const snapshot = initialSnapshot();
    const course = snapshot.courses[0];
    const next = updateCourse(snapshot, course.id, { code: course.code, name: course.name + " (renamed)", instructor: course.instructor, color: course.color, progress: course.progress });
    expect(next.courses.find(item => item.id === course.id)!.progress).toBe(course.progress);
  });
});

describe("WC-05: grade records display 'Scored'", () => {
  it("labels the stored value graded as Scored and keeps the other labels", () => {
    expect(GRADE_ITEM_STATUS_LABELS).toEqual({ graded: "Scored", pending: "Pending", missing: "Missing", excused: "Excused" });
  });

  it("keeps the stored grade status values unchanged", () => {
    const statuses = new Set((initialSnapshot().gradeItems ?? []).map(item => item.status));
    expect(statuses.has("graded")).toBe(true);
    for (const status of statuses) expect(Object.keys(GRADE_ITEM_STATUS_LABELS)).toContain(status);
  });
});
