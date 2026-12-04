import { describe, expect, it } from "vitest";
import { createStudyCard, initialSnapshot, setCourseVisibility } from "./academic-repository";
import { buildCourseStudyGuide, searchWorkspaceResults, selectAcademicNotifications } from "./workspace-intelligence";
import { scopeToActiveCourses } from "./course-lifecycle";
import { buildAssistantContext } from "./academic-intelligence";

// Phase 5.0.3 cross-workspace consistency (CROSS-WORKSPACE-INTEGRATION-RECORD.md): active planning excludes archived,
// hidden and concluded courses; search keeps them findable and labelled; study guides list their sources.
// The demo workspace is dated relative to the real clock (demo-data.ts), so "now" must be the real clock too. (5.0.4
// finding: this test pinned 2026-12-02 and so passed only on that date; the assertions are unchanged.)
const NOW = new Date();

describe("active planning versus history", () => {
  it("notifications and the assistant context leave out an archived course; the full view still has every record", () => {
    const base = initialSnapshot();
    const archived = setCourseVisibility(base, "bio-112", "archived");
    const all = selectAcademicNotifications(archived, NOW, 50);
    const active = selectAcademicNotifications(scopeToActiveCourses(archived), NOW, 50);
    const bioAssignments = new Set(base.assignments.filter(item => item.courseId === "bio-112").map(item => item.id));
    // Negative control: without the scope, BIO 112 work is notified.
    expect(all.some(item => [...bioAssignments].some(id => item.id.includes(id)))).toBe(true);
    expect(active.some(item => [...bioAssignments].some(id => item.id.includes(id)))).toBe(false);
    const context = JSON.stringify(buildAssistantContext(scopeToActiveCourses(archived), null, { includeOfficialGrades: false, includePersonalNotes: false }));
    expect(JSON.stringify(buildAssistantContext(archived, null, { includeOfficialGrades: false, includePersonalNotes: false }))).toContain("Module 6 knowledge check"); // negative control
    expect(context).not.toContain("Module 6 knowledge check");
    expect(scopeToActiveCourses(archived).assignments.length + bioAssignments.size).toBe(archived.assignments.length);
  });

  it("search finds archived history and says so", () => {
    const archived = setCourseVisibility(initialSnapshot(), "bio-112", "archived");
    const results = searchWorkspaceResults(archived, "General Biology");
    expect(results.find(item => item.type === "COURSE")?.detail).toContain("Archived by you");
    const assignment = searchWorkspaceResults(archived, "Module 6 knowledge check").find(item => item.type === "ASSIGNMENT");
    expect(assignment?.detail).toContain("Archived by you");
    const resource = searchWorkspaceResults(archived, "Cell transport review").find(item => item.type === "RESOURCE");
    expect(resource?.to).toBe("/resources?course=bio-112&archived=1");
    // Negative control: an active course carries no label.
    expect(searchWorkspaceResults(archived, "Academic Writing").find(item => item.type === "COURSE")?.detail).not.toMatch(/Archived|Hidden|Concluded/);
  });
});

describe("study guide sources", () => {
  it("groups study items by kind and lists each source once", () => {
    let snapshot = initialSnapshot();
    snapshot = createStudyCard(snapshot, { courseId: "bio-112", prompt: "What drives osmosis?", answer: "Solute concentration.", kind: "practice-question", sourceRefs: [{ type: "resource", id: "resource-bio-cell-review", title: "Cell transport review" }] });
    snapshot = createStudyCard(snapshot, { courseId: "bio-112", prompt: "Transport", answer: "Passive and active transport.", kind: "summary", sourceRefs: [{ type: "resource", id: "resource-bio-cell-review", title: "Cell transport review" }] });
    const guide = buildCourseStudyGuide(snapshot, "bio-112")!;
    const section = (title: string) => guide.sections.find(item => item.title === title)?.items ?? [];
    expect(section("Practice questions")).toEqual(["What drives osmosis? — Solute concentration. (source: Cell transport review)"]);
    expect(section("Summaries")).toEqual(["Transport: Passive and active transport. (source: Cell transport review)"]);
    expect(section("Sources referenced")).toEqual(["Resource: Cell transport review"]);
    expect(section("Flashcard recall").some(item => item.startsWith("What drives osmosis?"))).toBe(false);
  });
  it("a study item never stores a score or attempts (self-guided only)", () => {
    const snapshot = initialSnapshot();
    const next = createStudyCard(snapshot, { courseId: "bio-112", prompt: "Q", answer: "A", kind: "practice-question", score: 3 } as never);
    expect(next).toBe(snapshot);
  });
});
