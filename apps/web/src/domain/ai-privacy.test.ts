import { describe, expect, it } from "vitest";
import { initialSnapshot } from "./academic-repository";
import { DEFAULT_AI_PERMISSIONS, afterRequest, contextCategories, scrubSecrets, selectAiContext, serializeContext } from "./ai-privacy";

describe("AI privacy defaults (Addendum §7)", () => {
  const view = initialSnapshot();
  const course = view.courses[0];

  it("by default nothing academic is selected and nothing is sent", () => {
    expect(DEFAULT_AI_PERMISSIONS).toEqual({ courseIds: [], includeAssignments: false, includeEvents: false, includeGrades: false, includeNotes: false });
    expect(selectAiContext(view, null, DEFAULT_AI_PERMISSIONS)).toEqual([]);
    expect(contextCategories(DEFAULT_AI_PERMISSIONS)).toEqual(["Only your question (no course information)"]);
  });

  it("a selected course sends only that course; assignments, grades and notes each need their own permission", () => {
    const onlyCourse = selectAiContext(view, null, { ...DEFAULT_AI_PERMISSIONS, courseIds: [course.id] });
    expect(onlyCourse.map(item => item.kind)).toEqual(["course"]);
    const withAssignments = selectAiContext(view, null, { ...DEFAULT_AI_PERMISSIONS, courseIds: [course.id], includeAssignments: true });
    expect(withAssignments.some(item => item.kind === "assignment")).toBe(true);
    expect(withAssignments.every(item => item.kind !== "grade")).toBe(true);
    expect(JSON.stringify(withAssignments)).not.toContain("personalNotes");
    const ids = new Set(view.assignments.filter(item => item.courseId === course.id).map(item => item.id));
    expect(withAssignments.filter(item => item.kind === "assignment").every(item => ids.has(item.id))).toBe(true);
  });

  it("grade and note permissions are per use: they reset after each request", () => {
    const permissions = { ...DEFAULT_AI_PERMISSIONS, courseIds: [course.id], includeAssignments: true, includeGrades: true, includeNotes: true };
    expect(contextCategories(permissions)).toEqual(expect.arrayContaining(["Official grades (this request only)", "Your personal notes on assignments (this request only)"]));
    // Notes travel inside assignment items: without assignments none are sent, so none are listed.
    expect(contextCategories({ ...permissions, includeAssignments: false })).not.toContain("Your personal notes on assignments (this request only)");
    expect(afterRequest(permissions)).toMatchObject({ courseIds: [course.id], includeGrades: false, includeNotes: false });
  });

  it("serializes numbered sources with provenance and freshness, within a size limit", () => {
    const items = selectAiContext(view, null, { ...DEFAULT_AI_PERMISSIONS, courseIds: [course.id], includeAssignments: true });
    const { text, sources, omitted } = serializeContext(items);
    expect(text.split("\n")[0]).toMatch(/^\[S1\] course · .+\(source: (demo|canvas|northstar), local\)$/);
    expect(sources.map(source => source.ref)).toEqual(items.map((_, index) => "S" + (index + 1)));
    expect(omitted).toBe(0);
    const many = Array.from({ length: 400 }, (_, index) => ({ ...items[0], id: "x" + index, label: "y".repeat(80) }));
    const bounded = serializeContext(many);
    expect(bounded.text.length).toBeLessThanOrEqual(12_000);
    expect(bounded.omitted).toBeGreaterThan(0);
  });
});

describe("secret scrubbing (never send credentials, tokens, cookies or secrets)", () => {
  const cases: [string, string][] = [
    ["Authorization: Bearer abcdefghijklmnop1234567890", "abcdefghijklmnop1234567890"],
    ["canvas token 7~" + "Ab1".repeat(22), "Ab1".repeat(22)],
    ["jwt eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.SflKxwRJSMeKKF2QT4fwpMeJf36POk6yJV_adQssw5c", "eyJhbGciOiJIUzI1NiJ9"],
    ["key sk-proj-ABCDEFGHIJKLMNOPQRSTUVWX", "sk-proj-ABCDEFGHIJKLMNOPQRSTUVWX"],
    ["ghp_ABCDEFGHIJKLMNOPQRSTUVWXYZ0123", "ghp_ABCDEFGHIJKLMNOPQRSTUVWXYZ0123"],
    ["aws AKIAABCDEFGHIJKLMNOP", "AKIAABCDEFGHIJKLMNOP"],
    ["my password: hunter2", "hunter2"],
    ["client_secret=s3cr3tvalue", "s3cr3tvalue"],
    ["cookie northstar_owner=abcdefghijklmnopqrstuvwxyz0123456789ABCDEFG", "abcdefghijklmnopqrstuvwxyz0123456789ABCDEFG"],
    ["hash pbkdf2-sha256$100000$c2FsdHNhbHRzYWx0c2FsdA$aGFzaGhhc2hoYXNoaGFzaGhhc2hoYXNoaGFzaGhhc2g", "aGFzaGhhc2hoYXNo"],
    ["-----BEGIN PRIVATE KEY-----\nMIIEv\n-----END PRIVATE KEY-----", "MIIEv"],
  ];
  for (const [input, secret] of cases) it("removes " + input.slice(0, 24) + "…", () => {
    const result = scrubSecrets(input);
    expect(result.text).not.toContain(secret);
    expect(result.redactions).toBeGreaterThan(0);
  });

  it("leaves ordinary academic text alone", () => {
    const text = "Lab report: enzyme activity, due 2026-12-11, 40 points. Read chapter 7 (pages 120-145) and https://example.edu/syllabus.";
    expect(scrubSecrets(text)).toEqual({ text, redactions: 0 });
  });
});
