import { describe, expect, it } from "vitest";
import { connectedEnvironment } from "../../server/test-support";
import { runProviderSync } from "./provider-sync";
import { applyOverlayOperation, validateOverlayPatch, type ProviderState } from "./provider-store";
import type { AcademicSnapshot } from "./academic";
import {
  createAcademicEvent, createAssignment, createCourse, createGradeItem, createResource, createStudyCard, deleteAssignment,
  initialSnapshot, isAcademicSnapshot, saveWritingDraft, setCourseVisibility, updateCourse, addAssignmentArtifact,
} from "./academic-repository";
import { downgradeSnapshot, upgradeSnapshot } from "./academic-schema";
import { projectWorkspace } from "./academic-projection";
import { activeCourseIds, courseDisplayName, courseLinkedRecords, courseState, scopeToActiveCourses, isActiveAndAccessible } from "./course-lifecycle";
import { selectAcademicNotifications, selectCourseProgress } from "./workspace-intelligence";
import { selectWorkload } from "./academic-intelligence";

const NOW = Date.parse("2026-11-29T15:00:00Z");

/** A course with one of every linkable record: assignment, event, grade item, resource, study card, draft, attachment. */
function populated(): { snapshot: AcademicSnapshot; courseId: string } {
  let snapshot = createCourse(initialSnapshot(), { code: "ARC 101", name: "Archive Lab", instructor: "Dr. Keep", color: "rose", progress: 0 });
  const courseId = snapshot.courses.find(course => course.code === "ARC 101")!.id;
  snapshot = createAssignment(snapshot, { courseId, title: "Linked essay", description: "", dueAt: "2026-12-10T17:00:00.000Z", pointsPossible: 10, priority: "normal", estimatedMinutes: 30, personalNotes: "" });
  const assignmentId = snapshot.assignments.find(item => item.title === "Linked essay")!.id;
  snapshot = createAcademicEvent(snapshot, { title: "Linked lecture", kind: "class", startsAt: "2026-12-02T15:00:00.000Z", endsAt: "2026-12-02T16:00:00.000Z", notes: "", courseId, assignmentId });
  snapshot = createGradeItem(snapshot, { courseId, assignmentId, title: "Linked grade", score: 8, pointsPossible: 10, status: "graded" });
  snapshot = createResource(snapshot, { courseId, title: "Linked reading", kind: "note", description: "", url: "", content: "notes", assignmentIds: [assignmentId], resourceType: "reading" });
  snapshot = createStudyCard(snapshot, { courseId, prompt: "Linked prompt", answer: "Answer", kind: "practice-question", sourceRefs: [{ type: "assignment", id: assignmentId, title: "Linked essay" }] });
  snapshot = saveWritingDraft(snapshot, { title: "Linked draft", body: "Text", assignmentId });
  snapshot = addAssignmentArtifact(snapshot, { id: "artifact-arc", assignmentId, fileName: "essay.pdf", mimeType: "application/pdf", sizeBytes: 12 });
  expect(isAcademicSnapshot(snapshot)).toBe(true);
  return { snapshot, courseId };
}

/** Everything except the course list itself (the archive may change only the course's own fields). */
const linkedCollections = (snapshot: AcademicSnapshot) => ({
  assignments: snapshot.assignments, events: snapshot.events, gradeItems: snapshot.gradeItems, resources: snapshot.resources,
  studyCards: snapshot.studyCards, writingDrafts: snapshot.writingDrafts, artifacts: snapshot.artifacts, term: snapshot.term,
});

describe("WC-04 archive and hide (no deletion, no orphan)", () => {
  for (const visibility of ["archived", "hidden"] as const) {
    it(`${visibility}: changes only the course's own fields; every linked record stays, still linked, and the workspace stays valid`, () => {
      const { snapshot, courseId } = populated();
      const before = courseLinkedRecords(snapshot, courseId);
      expect(Object.values(before).every(count => count >= 1)).toBe(true);
      const next = setCourseVisibility(snapshot, courseId, visibility);
      expect(next.revision).toBe(snapshot.revision + 1);
      expect(isAcademicSnapshot(next)).toBe(true);
      expect(linkedCollections(next)).toEqual(linkedCollections(snapshot));
      expect(courseLinkedRecords(next, courseId)).toEqual(before);
      const course = next.courses.find(item => item.id === courseId)!;
      expect(course).toMatchObject({ visibility, code: "ARC 101", name: "Archive Lab" });
      expect(courseState(course)).toMatchObject({ personal: visibility, inActivePlanning: false });
      // Other courses are untouched.
      expect(next.courses.filter(item => item.id !== courseId)).toEqual(snapshot.courses.filter(item => item.id !== courseId));
    });
  }

  it("is reversible: making the course active again restores the original record (visibility stored as absence)", () => {
    const { snapshot, courseId } = populated();
    const archived = setCourseVisibility(snapshot, courseId, "archived");
    const restored = setCourseVisibility(archived, courseId, "active");
    const { visibilityChangedAt: _at, ...course } = restored.courses.find(item => item.id === courseId)!;
    expect(course).toEqual(snapshot.courses.find(item => item.id === courseId));
    expect(linkedCollections(restored)).toEqual(linkedCollections(snapshot));
    expect(courseState(restored.courses.find(item => item.id === courseId)!).inActivePlanning).toBe(true);
  });

  it("refuses unknown courses, invalid states and no-op changes", () => {
    const { snapshot, courseId } = populated();
    expect(setCourseVisibility(snapshot, "nope", "archived")).toBe(snapshot);
    expect(setCourseVisibility(snapshot, courseId, "deleted" as never)).toBe(snapshot);
    expect(setCourseVisibility(snapshot, courseId, "active")).toBe(snapshot);
  });

  it("there is still no course deletion command (archive/hide is the only removal from view)", async () => {
    const repository = await import("./academic-repository");
    expect(Object.keys(repository).filter(name => /delete.*course|remove.*course/i.test(name))).toEqual([]);
  });

  it("active planning excludes archived and hidden courses' work; archived history stays reachable in the full view", () => {
    const { snapshot, courseId } = populated();
    const archived = setCourseVisibility(snapshot, courseId, "archived");
    const frozen = JSON.stringify(archived);
    const active = scopeToActiveCourses(archived);
    expect(active.courses.some(course => course.id === courseId)).toBe(false);
    expect(active.assignments.some(item => item.courseId === courseId)).toBe(false);
    expect((active.events ?? []).some(item => item.courseId === courseId)).toBe(false);
    expect(selectAcademicNotifications(active, new Date("2026-12-20T12:00:00.000Z"), 100).some(item => item.title === "Linked essay")).toBe(false);
    expect(selectAcademicNotifications(archived, new Date("2026-12-20T12:00:00.000Z"), 100).some(item => item.title === "Linked essay")).toBe(true);
    expect(selectWorkload(active, Date.parse("2026-12-05T00:00:00.000Z")).byCourse.some(item => item.courseId === courseId)).toBe(false);
    // The full view still holds everything, and progress stays derived from the course's assignments.
    expect(archived.assignments.some(item => item.courseId === courseId)).toBe(true);
    expect(selectCourseProgress(archived, courseId)).toBe(0);
    // A read-side filter: the input is not changed.
    expect(JSON.stringify(archived)).toBe(frozen);
    expect(activeCourseIds(archived).has(courseId)).toBe(false);
  });

  it("survives save formats: the v1 downgrade keeps the personal course fields (no loss) and v2 validates them", () => {
    const { snapshot, courseId } = populated();
    const withPersonal = updateCourse(setCourseVisibility(snapshot, courseId, "hidden"), courseId, { code: "ARC 101", name: "Archive Lab", instructor: "Dr. Keep", color: "rose", progress: 0, personalLabel: "Lab", personalGoals: "Finish strong", personalNotes: "Room 3" });
    expect(isAcademicSnapshot(withPersonal)).toBe(true);
    const down = downgradeSnapshot(withPersonal);
    expect(down.losses.filter(loss => loss.personalData)).toEqual([]);
    expect(upgradeSnapshot(JSON.parse(JSON.stringify(down.snapshot))).courses.find(course => course.id === courseId)).toMatchObject({ visibility: "hidden", personalLabel: "Lab", personalGoals: "Finish strong" });
    // Invalid personal values are refused (the snapshot is not changed).
    expect(updateCourse(withPersonal, courseId, { code: "ARC 101", name: "Archive Lab", instructor: "Dr. Keep", color: "rose", progress: 0, personalLabel: "x".repeat(121) })).toBe(withPersonal);
    expect(isAcademicSnapshot({ ...withPersonal, courses: withPersonal.courses.map(course => course.id === courseId ? { ...course, visibility: "gone" } : course) })).toBe(false);
    expect(isAcademicSnapshot({ ...withPersonal, courses: withPersonal.courses.map(course => course.id === courseId ? { ...course, officialState: "concluded" } : course) })).toBe(false);
  });

  it("the personal label is shown beside the official name, never instead of it", () => {
    expect(courseDisplayName({ name: "Modern World History", personalLabel: "History" })).toBe("Modern World History (History)");
    expect(courseDisplayName({ name: "Modern World History" })).toBe("Modern World History");
  });

  it("deleting an assignment detaches a resource's link to it and keeps the resource (no orphan reference)", () => {
    const { snapshot } = populated();
    const assignmentId = snapshot.assignments.find(item => item.title === "Linked essay")!.id;
    const next = deleteAssignment(snapshot, assignmentId);
    expect(isAcademicSnapshot(next)).toBe(true);
    expect(next.resources!.find(item => item.title === "Linked reading")).toMatchObject({ assignmentIds: [] });
  });
});

describe("Canvas courses: official lifecycle and personal archive/hide stay separate (overlay)", () => {
  async function synced() {
    const setup = await connectedEnvironment();
    const { state } = await runProviderSync(setup.env, "initial");
    return { state, local: initialSnapshot() };
  }
  const overlay = (state: ProviderState, id: string, patch: Record<string, unknown>, revision = 0) => {
    const valid = validateOverlayPatch("course", patch);
    if (!valid.ok) throw new Error(valid.reason);
    return applyOverlayOperation(state, { operationId: "op-" + Math.random(), entityId: id, patch: valid.value, baseOverlayRevision: revision, baseRecordRevision: state.records[id].localRevision, createdAt: "2026-11-29T15:00:00Z", unverified: false, description: "test" }, "2026-11-29T15:00:00Z").state;
  };

  it("a personal archive of a Canvas course changes only the overlay; Canvas facts and coursework are unchanged", async () => {
    const { state, local } = await synced();
    const before = projectWorkspace(local, state, NOW).view;
    const bio = before.courses.find(course => course.code === "BIO 220")!;
    expect(courseState(bio)).toMatchObject({ official: "active", personal: "active" });
    const next = overlay(state, bio.id, { visibility: "archived", visibilityChangedAt: "2026-11-29T15:00:00Z", personalLabel: "Bio", personalGoals: "A grade" });
    const after = projectWorkspace(local, next, NOW).view;
    const course = after.courses.find(item => item.id === bio.id)!;
    expect(course).toMatchObject({ name: bio.name, code: bio.code, instructor: bio.instructor, visibility: "archived", personalLabel: "Bio", personalGoals: "A grade", officialState: "active" });
    expect(next.records).toEqual(state.records);
    expect(after.assignments.filter(item => item.courseId === bio.id)).toEqual(before.assignments.filter(item => item.courseId === bio.id));
    expect(scopeToActiveCourses(after).assignments.some(item => item.courseId === bio.id)).toBe(false);
  });

  it("official fields can never be written through the course overlay", () => {
    for (const field of ["name", "courseCode", "instructors", "workflowState", "termId"]) expect(validateOverlayPatch("course", { [field]: "x" }).ok).toBe(false);
    expect(validateOverlayPatch("course", { visibility: "deleted" }).ok).toBe(false);
  });

  it("a course concluded in Canvas is history (not active planning) without any personal change; personal work is kept", async () => {
    const { state, local } = await synced();
    const view = projectWorkspace(local, state, NOW).view;
    const concluded = view.courses.find(course => course.officialState === "concluded");
    expect(concluded).toBeDefined();
    expect(courseState(concluded!)).toMatchObject({ personal: "active", official: "concluded", inActivePlanning: false, label: "Concluded in Canvas" });
  });

  it("distinct Canvas courses with the same name stay distinct (identity is the canonical id, never the name)", async () => {
    const { state, local } = await synced();
    const original = Object.values(state.records).find(record => record.entityType === "course")!;
    const twinId = "ns-crs-twin0000000000";
    const twin = { ...original, id: twinId, externalRef: { ...original.externalRef, externalId: original.externalRef.externalId + "-x" } };
    const view = projectWorkspace(local, { ...state, records: { ...state.records, [twinId]: twin } }, NOW).view;
    expect(view.courses.filter(course => course.name === (original.fields as { name: string }).name)).toHaveLength(2);
  });
});

describe("D-5062-01: which pinned courses the main Pinned section shows", () => {
  it("only active, accessible courses; archived, hidden, concluded and unavailable courses are not active", () => {
    expect(isActiveAndAccessible({})).toBe(true);
    expect(isActiveAndAccessible({ visibility: "active", officialState: "active" })).toBe(true);
    expect(isActiveAndAccessible({ visibility: "archived" })).toBe(false);
    expect(isActiveAndAccessible({ visibility: "hidden" })).toBe(false);
    expect(isActiveAndAccessible({ officialState: "concluded" })).toBe(false);
    expect(isActiveAndAccessible({ officialState: "unavailable" })).toBe(false);
  });
});
