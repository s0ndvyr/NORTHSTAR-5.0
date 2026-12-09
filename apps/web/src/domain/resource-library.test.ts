import { describe, expect, it } from "vitest";
import { connectedEnvironment } from "../../server/test-support";
import { runProviderSync } from "./provider-sync";
import { applyOverlayOperation, emptyProviderState, validateOverlayPatch, type OverlayEntityType, type ProviderState } from "./provider-store";
import { createAssignment, createCourse, createResource, createStudyCard, initialSnapshot, isAcademicSnapshot, setCourseVisibility } from "./academic-repository";
import { projectWorkspace } from "./academic-projection";
import { buildResourceLibrary, classifyFile, classifyLink, matchesLibraryFilter } from "./resource-library";

const NOW = Date.parse("2026-11-29T15:00:00Z");

async function synced() {
  const setup = await connectedEnvironment();
  const { state } = await runProviderSync(setup.env, "initial");
  return state;
}
function overlay(state: ProviderState, type: OverlayEntityType, id: string, patch: Record<string, unknown>): ProviderState {
  const valid = validateOverlayPatch(type, patch);
  if (!valid.ok) throw new Error(valid.reason);
  return applyOverlayOperation(state, { operationId: "op-" + Math.random(), entityId: id, patch: valid.value, baseOverlayRevision: state.overlays[id]?.revision ?? 0, baseRecordRevision: state.records[id].localRevision, createdAt: "2026-11-29T15:00:00Z", unverified: false, description: "test" }, "2026-11-29T15:00:00Z").state;
}
function library(state: ProviderState, local = initialSnapshot(), options: { includeArchived?: boolean } = {}) {
  const { view, index } = projectWorkspace(local, state, NOW);
  return { view, lib: buildResourceLibrary({ view, index, overlays: state.overlays, history: state.history, records: state.records, now: NOW, ...options }) };
}

describe("type classification (source data first; inference is labelled as such)", () => {
  it("classifies files by extension and content type", () => {
    expect(classifyFile("Lab3-Handout.pdf", "application/pdf")).toEqual({ type: "document", certainty: "source" });
    expect(classifyFile("Week 3.pptx", null)).toEqual({ type: "slides", certainty: "source" });
    expect(classifyFile("data.xlsx", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")).toEqual({ type: "dataset", certainty: "source" });
    expect(classifyFile("clip.mov", "video/quicktime")).toEqual({ type: "video", certainty: "source" });
    expect(classifyFile("Lecture 4 audio.m4a", null)).toEqual({ type: "lecture", certainty: "inferred" });
    expect(classifyFile("diagram.png", "image/png")).toEqual({ type: "reference", certainty: "inferred" });
    expect(classifyFile("Untitled", null)).toEqual({ type: "document", certainty: "inferred" });
  });
  it("classifies links; video hosts are an inference; unsafe URLs are never treated as video", () => {
    expect(classifyLink("https://www.youtube.com/watch?v=x", "Talk")).toEqual({ type: "video", certainty: "inferred" });
    expect(classifyLink("https://example.edu/a", "Reference")).toEqual({ type: "link", certainty: "source" });
    expect(classifyLink("javascript:alert(1)", "x").type).toBe("link");
    expect(classifyLink("https://youtube.com.evil.example/x", "x").type).toBe("link");
  });
});

describe("library hierarchy (Canvas module order preserved; no flattening, no duplicates, nothing dropped)", () => {
  it("lists modules and items in Canvas order with every item type kept, and resources once each", async () => {
    const state = await synced();
    const { lib } = library(state);
    const bio = lib.courses.find(course => course.code === "BIO 220")!;
    expect(bio.official).toBe(true);
    expect(bio.modules.map(module => module.name)).toEqual(["Week 12: Enzymes", "Week 13: Cell Signaling"]);
    const week12 = bio.modules[0];
    expect(week12.items.map(item => item.itemType)).toEqual(["SubHeader", "Page", "File", "Assignment", "Quiz", "Discussion", "ExternalUrl", "ExternalTool"]);
    const page = week12.items[1]; const file = week12.items[2]; const assignment = week12.items[3]; const link = week12.items[6];
    expect(page.entryId && lib.entries.get(page.entryId)).toMatchObject({ title: "Enzyme Kinetics Overview", origin: "page", type: "reading", typeCertainty: "inferred" });
    expect(file.entryId && lib.entries.get(file.entryId)).toMatchObject({ title: "Lab3-Handout.pdf", origin: "file", type: "document", typeCertainty: "source", status: "available" });
    expect(link.entryId && lib.entries.get(link.entryId)).toMatchObject({ origin: "link", type: "link", url: "https://www.khanacademy.org/science/biology/energy-and-enzymes" });
    expect(assignment.entryId).toBeNull();
    expect(assignment.assignmentId).toBeTruthy();
    // Quizzes, discussions, tools and headers are listed (link-only) but are never library entries.
    for (const index of [0, 4, 5, 7]) expect(week12.items[index].entryId).toBeNull();
    // Pages and files no module lists are kept in "Not in a module".
    const unfiled = bio.unfiled.map(id => lib.entries.get(id)!.title).sort();
    expect(unfiled).toEqual(["Enzyme Data.xlsx", "Syllabus Notes"]);
    // A canonical record appears once in the entry map even when referenced from a module.
    const ids = [...lib.entries.values()].filter(entry => entry.courseId === bio.courseId).map(entry => entry.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(lib.entries.get(page.entryId!)!.moduleNames).toEqual(["Week 12: Enzymes"]);
  });

  it("marks locked content and explains a course whose files Canvas does not let this account list", async () => {
    const state = await synced();
    const { lib } = library(state);
    const bio = lib.courses.find(course => course.code === "BIO 220")!;
    const signaling = bio.modules[1].items.find(item => item.title === "Signaling Pathways")!;
    expect(signaling.locked).toBe(true);
    expect(lib.entries.get(signaling.entryId!)).toMatchObject({ status: "locked", statusText: "Locked in Canvas" });
    const hist = lib.courses.find(course => course.code === "HIST 105")!;
    expect(hist.access.some(text => /does not allow this account to list files/.test(text))).toBe(true);
    // Negative control: a course with readable files carries no access note about files.
    expect(bio.access.some(text => /files/.test(text))).toBe(false);
  });
});

describe("relationships (automatic with basis; manual corrections are personal overlays)", () => {
  it("suggests same-module assignments, records instruction links as definite, and applies your confirm/reject", async () => {
    let state = await synced();
    const { lib } = library(state);
    const bio = lib.courses.find(course => course.code === "BIO 220")!;
    const fileId = bio.modules[0].items[2].entryId!;
    const labReportId = bio.modules[0].items[3].assignmentId!;
    expect(lib.entries.get(fileId)!.relations).toEqual([expect.objectContaining({ assignmentId: labReportId, basis: "same-module", definite: false })]);
    // Unfiled files have no module, so nothing is suggested.
    const dataId = bio.unfiled.find(id => lib.entries.get(id)!.title === "Enzyme Data.xlsx")!;
    expect(lib.entries.get(dataId)!.relations).toEqual([]);

    state = overlay(state, "file", fileId, { rejectedAssignmentIds: [labReportId] });
    state = overlay(state, "file", dataId, { confirmedAssignmentIds: [labReportId], resourceType: "dataset", tags: ["lab 3"], bookmarked: true });
    const after = library(state).lib;
    expect(after.entries.get(fileId)!.relations).toEqual([]);
    expect(after.entries.get(dataId)).toMatchObject({ typeCertainty: "yours", tags: ["lab 3"], bookmarked: true, relations: [expect.objectContaining({ assignmentId: labReportId, basis: "yours", definite: true })] });
    // The provider record itself never changes: corrections live only in the overlay.
    const fresh = await synced();
    expect(state.records[fileId].fields).toEqual(fresh.records[fileId].fields);
  });

  it("an assignment whose official instructions link to a resource URL is a definite relationship", async () => {
    const state = await synced();
    const { view, index } = projectWorkspace(initialSnapshot(), state, NOW);
    const bio = view.courses.find(course => course.code === "BIO 220")!;
    const detail = index.courses.get(bio.id)!;
    const pageRecord = detail.pages.find(page => page.fields.title === "Syllabus Notes")!;
    const assignment = [...index.assignments.values()].find(item => item.record.fields.courseId === detail.record.externalRef.externalId)!;
    const linked = { ...assignment, record: { ...assignment.record, fields: { ...assignment.record.fields, descriptionLinks: [{ url: pageRecord.fields.htmlUrl!, label: "syllabus" }] } } };
    const patchedIndex = { ...index, assignments: new Map([...index.assignments, [assignment.record.id, linked]]) };
    const lib = buildResourceLibrary({ view, index: patchedIndex, overlays: state.overlays, history: state.history, now: NOW });
    expect(lib.entries.get(pageRecord.id)!.relations).toEqual([expect.objectContaining({ assignmentId: assignment.record.id, basis: "instructions-link", definite: true })]);
    // Negative control: without the link the unfiled page has no relationship.
    expect(buildResourceLibrary({ view, index, overlays: state.overlays, history: state.history, now: NOW }).entries.get(pageRecord.id)!.relations).toEqual([]);
  });

  it("only allowed personal fields can be written to a resource overlay", () => {
    for (const field of ["displayName", "title", "url", "htmlUrl", "contentType", "bodyText", "locked"]) expect(validateOverlayPatch("file", { [field]: "x" }).ok).toBe(false);
    expect(validateOverlayPatch("page", { resourceType: "quiz" }).ok).toBe(false);
    expect(validateOverlayPatch("page", { resourceType: "reading", tags: ["a"] }).ok).toBe(true);
  });
});

describe("versions, updates and removals", () => {
  it("reports Canvas changes to a file as versions (with the previous identity), and a removal keeps your personal data visible", async () => {
    const setup = await connectedEnvironment();
    let { state } = await runProviderSync(setup.env, "initial");
    const fileId = Object.values(state.records).find(record => record.entityType === "file" && (record.fields as { displayName: string }).displayName === "Lab3-Handout.pdf")!.id;
    const file = state.records[fileId];
    // Simulate a later read in which Canvas replaced the file (new name and time) by recording the history entry the sync writes.
    state = { ...state, history: [...state.history, { at: "2026-11-28T10:00:00Z", entityType: "file", entityId: fileId, kind: "changed", fields: ["displayName", "providerUpdatedAt"], detail: { displayName: { from: "Lab3-Handout.pdf", to: "Lab3-Handout-v2.pdf" } } } as never] };
    let entry = library(state).lib.entries.get(fileId)!;
    expect(entry.versions[0]).toMatchObject({ kind: "changed", fields: ["displayName", "providerUpdatedAt"] });
    expect(entry.updatedRecently).toBe(true);
    expect(matchesLibraryFilter(entry, { status: "updated" })).toBe(true);

    state = overlay(state, "file", fileId, { personalNotes: "My annotations" });
    state = { ...state, records: { ...state.records, [fileId]: { ...file, lifecycle: "tombstoned" } } };
    entry = library(state).lib.entries.get(fileId)!;
    expect(entry).toMatchObject({ status: "removed", personalNotes: "My annotations" });
    expect(entry.statusText).toMatch(/kept/);
    expect(matchesLibraryFilter(entry, { status: "attention" })).toBe(true);
    expect(library(state).lib.courses.find(course => course.code === "BIO 220")!.removed).toEqual([fileId]);
  });

  it("a removed Canvas resource without personal data is not shown (negative control)", async () => {
    const state = await synced();
    const fileId = Object.values(state.records).find(record => record.entityType === "file")!.id;
    const removed = { ...state, records: { ...state.records, [fileId]: { ...state.records[fileId], lifecycle: "tombstoned" as const } } };
    expect(library(removed).lib.entries.has(fileId)).toBe(false);
  });

  it("an old change outside the recent window is a version but not 'updated recently' (negative control)", async () => {
    let state = await synced();
    const fileId = Object.values(state.records).find(record => record.entityType === "file")!.id;
    state = { ...state, history: [...state.history, { at: "2026-09-01T10:00:00Z", entityType: "file", entityId: fileId, kind: "changed", fields: ["sizeBytes"], detail: {} } as never] };
    const entry = library(state).lib.entries.get(fileId)!;
    expect(entry.versions).toHaveLength(1);
    expect(entry.updatedRecently).toBe(false);
  });

});

describe("personal resources and study sources", () => {
  it("includes your own resources in the course's personal group with your type, links and study items", () => {
    let local = createCourse(initialSnapshot(), { code: "PSY 101", name: "Intro Psych", instructor: "Dr. P", color: "teal", progress: 0 });
    const courseId = local.courses.find(course => course.code === "PSY 101")!.id;
    local = createAssignment(local, { courseId, title: "Memory essay", description: "", dueAt: "2026-12-10T17:00:00.000Z", pointsPossible: 10, priority: "normal", estimatedMinutes: 30, personalNotes: "" });
    const assignmentId = local.assignments.find(item => item.title === "Memory essay")!.id;
    local = createResource(local, { courseId, title: "Working memory talk", kind: "link", description: "", url: "https://vimeo.com/123", content: "", assignmentIds: [assignmentId], tags: ["memory"], topic: "Memory" });
    const resourceId = local.resources!.find(item => item.title === "Working memory talk")!.id;
    local = createStudyCard(local, { courseId, prompt: "Define working memory", answer: "...", kind: "flashcard", sourceRefs: [{ type: "resource", id: resourceId, title: "Working memory talk" }] });
    expect(isAcademicSnapshot(local)).toBe(true);
    const { view, index } = projectWorkspace(local, { ...emptyProvider() }, NOW);
    const lib = buildResourceLibrary({ view, index, overlays: {}, history: [], now: NOW });
    const psy = lib.courses.find(course => course.courseId === courseId)!;
    expect(psy.official).toBe(false);
    expect(psy.personal).toEqual([resourceId]);
    expect(lib.entries.get(resourceId)).toMatchObject({ type: "video", typeCertainty: "inferred", topic: "Memory", tags: ["memory"], relations: [expect.objectContaining({ assignmentId, basis: "yours" })], studyItems: [expect.objectContaining({ prompt: "Define working memory", kind: "flashcard" })] });
    expect(matchesLibraryFilter(lib.entries.get(resourceId)!, { assignmentId })).toBe(true);
    expect(matchesLibraryFilter(lib.entries.get(resourceId)!, { studyLinked: true, query: "memory" })).toBe(true);
    expect(matchesLibraryFilter(lib.entries.get(resourceId)!, { type: "dataset" })).toBe(false);

    // Archived courses leave the library by default but nothing is deleted; including archived shows them again.
    const archived = setCourseVisibility(local, courseId, "archived");
    const projected = projectWorkspace(archived, emptyProvider(), NOW);
    expect(buildResourceLibrary({ view: projected.view, index: projected.index, overlays: {}, history: [], now: NOW }).courses.some(course => course.courseId === courseId)).toBe(false);
    expect(buildResourceLibrary({ view: projected.view, index: projected.index, overlays: {}, history: [], now: NOW, includeArchived: true }).entries.has(resourceId)).toBe(true);
    expect(archived.resources).toEqual(local.resources);
  });
});

function emptyProvider(): ProviderState {
  return emptyProviderState();
}
