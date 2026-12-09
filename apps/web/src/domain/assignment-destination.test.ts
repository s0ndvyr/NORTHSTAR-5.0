import { describe, expect, it } from "vitest";
import { resolveAssignmentDestination, toolName } from "./assignment-destination";

const page = "https://canvas.example.edu/courses/1/assignments/2";
const base = { submissionTypes: [] as string[], externalToolUrl: null, htmlUrl: page, descriptionLinks: [] };

describe("assignment work destination (5.0.2 routing principles)", () => {
  it("routes an external tool (e.g. Google Assignments) to that tool through Canvas's launch, never a forged launch", () => {
    const destination = resolveAssignmentDestination({ ...base, submissionTypes: ["external_tool"], externalToolUrl: "https://assignments.google.com/lti/a" });
    expect(destination).toMatchObject({ kind: "external-tool", label: "Open Google Assignments", url: page, providerLink: null });
    expect(destination.note).toContain("does not launch tools or submit");
    expect(toolName("https://tool.example.org/launch")).toBe("the course's external tool");
    expect(toolName("javascript:alert(1)")).toBe("the course's external tool");
  });

  it("routes Google Docs work to the document linked in the official instructions, keeping the Canvas link available", () => {
    const destination = resolveAssignmentDestination({ ...base, submissionTypes: ["online_upload"], descriptionLinks: [{ label: "guide", url: "https://example.org/x" }, { label: "Template", url: "https://docs.google.com/document/d/abc/edit" }] });
    expect(destination).toMatchObject({ kind: "google-document", url: "https://docs.google.com/document/d/abc/edit", providerLink: page });
  });

  it("does not infer a Google destination from an unsafe or non-Google link", () => {
    expect(resolveAssignmentDestination({ ...base, submissionTypes: ["online_text_entry"], descriptionLinks: [{ label: "x", url: "http://docs.google.com/document/d/abc" }, { label: "y", url: "https://docs.google.com.evil.example/d" }] }).kind).toBe("canvas-turn-in");
  });

  it("routes writing and PDF (annotation/upload) work to the Canvas assignment page as the primary action", () => {
    for (const type of ["online_text_entry", "online_upload", "student_annotation", "online_url", "media_recording"]) {
      expect(resolveAssignmentDestination({ ...base, submissionTypes: [type] })).toMatchObject({ kind: "canvas-turn-in", url: page, providerLink: null });
    }
    expect(resolveAssignmentDestination({ ...base, submissionTypes: ["student_annotation"] }).note).toContain("PDF annotation");
  });

  it("sends quizzes and discussions to Canvas (no quiz or discussion engine) and has no destination for on-paper work", () => {
    expect(resolveAssignmentDestination({ ...base, submissionTypes: ["online_quiz"] })).toMatchObject({ kind: "canvas-activity", label: "Open the quiz in Canvas" });
    expect(resolveAssignmentDestination({ ...base, submissionTypes: ["discussion_topic"] })).toMatchObject({ kind: "canvas-activity", label: "Open the discussion in Canvas" });
    expect(resolveAssignmentDestination({ ...base, submissionTypes: ["on_paper"] })).toMatchObject({ kind: "no-online-submission", url: null, providerLink: page });
    expect(resolveAssignmentDestination({ ...base, htmlUrl: "javascript:alert(1)", submissionTypes: ["on_paper"] }).providerLink).toBeNull();
  });
});
