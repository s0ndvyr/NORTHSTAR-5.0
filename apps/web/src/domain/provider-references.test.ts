import { describe, expect, it } from "vitest";
import { addAssignmentArtifact, createAcademicEvent, createGradeItem, createStudyCard, initialSnapshot, isAcademicSnapshot, saveWritingDraft } from "./academic-repository";
import { isCanonicalProviderReference } from "./provider-model";

describe("NORTHSTAR records may link to canonical provider records (5.0.1 cross-application linking)", () => {
  it("recognises only well-formed canonical course/assignment references", () => {
    expect(isCanonicalProviderReference("ns-crs-0abc1230def4560", "course")).toBe(false);
    expect(isCanonicalProviderReference("ns-crs-0abc1230def456", "course")).toBe(true);
    expect(isCanonicalProviderReference("ns-crs-0abc1230def456-1", "course")).toBe(true);
    expect(isCanonicalProviderReference("ns-crs-0abc1230def456", "assignment")).toBe(false);
    expect(isCanonicalProviderReference("course-1", "course")).toBe(false);
    expect(isCanonicalProviderReference("ns-crs-../../x", "course")).toBe(false);
  });

  it("a flashcard, calendar block, draft and personal grade record can reference a Canvas course/assignment and stay valid v1 data", () => {
    const course = "ns-crs-0abc1230def456";
    const assignment = "ns-asg-0abc1230def456";
    let snapshot = initialSnapshot();
    snapshot = createStudyCard(snapshot, { courseId: course, prompt: "Km?", answer: "Substrate concentration at half Vmax" });
    snapshot = createAcademicEvent(snapshot, { title: "Lab write-up block", kind: "study", startsAt: "2026-11-30T18:00:00.000Z", endsAt: "2026-11-30T20:00:00.000Z", notes: "", courseId: course, assignmentId: assignment });
    snapshot = saveWritingDraft(snapshot, { title: "Lab intro", body: "Enzymes…", assignmentId: assignment });
    snapshot = createGradeItem(snapshot, { courseId: course, assignmentId: assignment, title: "My estimate", score: null, pointsPossible: 50, status: "pending" });
    expect(snapshot.studyCards?.some(card => card.courseId === course)).toBe(true);
    expect(snapshot.events?.some(event => event.assignmentId === assignment)).toBe(true);
    expect(snapshot.writingDrafts?.some(draft => draft.assignmentId === assignment)).toBe(true);
    expect(snapshot.gradeItems?.some(item => item.assignmentId === assignment)).toBe(true);
    expect(isAcademicSnapshot(snapshot)).toBe(true);
  });

  it("attachments stay owned by local assignments only (NSX-029 attachment lifecycle is unchanged)", () => {
    const snapshot = initialSnapshot();
    expect(addAssignmentArtifact(snapshot, { id: "f1", assignmentId: "ns-asg-0abc1230def456", fileName: "x.pdf", mimeType: "application/pdf", sizeBytes: 1 })).toBe(snapshot);
  });

  it("malformed references are still rejected", () => {
    const snapshot = initialSnapshot();
    expect(createStudyCard(snapshot, { courseId: "ns-crs-bad", prompt: "a", answer: "b" })).toBe(snapshot);
    expect(isAcademicSnapshot({ ...snapshot, studyCards: [{ ...snapshot.studyCards![0], courseId: "canvas-123" }] })).toBe(false);
  });
});
