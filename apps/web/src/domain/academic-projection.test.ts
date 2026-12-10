import { selectAssignmentLifecycle } from "./academic";
import { describe, expect, it } from "vitest";
import { connectedEnvironment } from "../../server/test-support";
import { IDS } from "../../server/fixtures/canvas-fixture-data";
import { runProviderSync } from "./provider-sync";
import { applyOverlayOperation, emptyProviderState, findRecordByExternal, markConnection } from "./provider-store";
import { isAcademicSnapshot, initialSnapshot } from "./academic-repository";
import { projectWorkspace } from "./academic-projection";
import { buildAssistantContext, selectRecentScheduleChanges, selectUpcomingObligations, selectWorkload } from "./academic-intelligence";
import { selectAcademicNotifications, selectCourseProgress, sortAssignments } from "./workspace-intelligence";
import { createAcademicEventConsumer } from "./academic-events";
import { createProviderEvent, parseProviderEvent, type ProviderChangeEvent } from "./provider-events";
import { CONTENT_COVERAGE, MODULE_ITEM_COVERAGE } from "./content-coverage";

const NOW = Date.parse("2026-11-29T15:00:00Z");

async function projected() {
  const setup = await connectedEnvironment();
  const { state } = await runProviderSync(setup.env, "initial");
  const local = initialSnapshot();
  return { ...setup, state, local, ...projectWorkspace(local, state, NOW) };
}

describe("unified workspace projection (NS-CAI-001, NS-CAI-010)", () => {
  it("without a provider the view is exactly the local workspace", () => {
    const local = initialSnapshot();
    const { view, index } = projectWorkspace(local, emptyProviderState(), NOW);
    expect(view).toEqual(local);
    expect(index.connected).toBe(false);
  });

  it("adds each provider record once, with a stable canonical ID; demo fixtures are left out of the provider view (5.0.5.7)", async () => {
    const { view, local, index } = await projected();
    // 5.0.5.7 data-source policy: before, every demo course sat beside the provider's (local.courses.length + 3).
    expect(local.courses.every(course => course.source === "demo")).toBe(true);
    expect(view.courses.length).toBe(3);
    expect(view.courses.every(course => course.source === "canvas")).toBe(true);
    expect(index.localFilter).toMatchObject({ hidesLocalDemo: true, hiddenPersonalRecords: 0 });
    expect(index.localFilter.hiddenDemoRecords).toBeGreaterThan(local.courses.length);
    expect(new Set(view.assignments.map(item => item.id)).size).toBe(view.assignments.length);
    expect(view.assignments.filter(item => item.source === "canvas").length).toBe(12);
    const bio = view.courses.find(course => course.code === "BIO 220")!;
    expect(bio).toMatchObject({ source: "canvas", instructor: "Dr. Ada Lin" });
    expect(index.courses.get(bio.id)?.enrollment?.fields.currentGrade).toBe("A-");
    expect(view.term.name).toBe("Fall 2026");
  });

  it("the projected view can never be saved as a v1 snapshot (provider records stay out of the v1 store)", async () => {
    const { view } = await projected();
    expect(isAcademicSnapshot(view)).toBe(false);
  });

  it("status-1 (v2): Graded/Submitted only from the provider; the personal status only from the overlay; both kept apart", async () => {
    const { view, state } = await projected();
    const byTitle = (title: string) => view.assignments.find(item => item.title === title)!;
    expect(byTitle("Problem Set 6").providerState).toMatchObject({ status: "graded", source: "canvas" });
    expect(byTitle("Problem Set 6").personalStatus).toBeUndefined();
    expect(byTitle("Reading Response: Chapter 9").providerState).toMatchObject({ status: "submitted", source: "canvas" });
    const labBefore = byTitle("Lab Report 3: Enzyme Kinetics");
    expect(labBefore.providerState).toBeUndefined();
    expect(selectAssignmentLifecycle(labBefore)).toMatchObject({ provider: null, personal: null, finishedForPlanning: false });
    const lab = findRecordByExternal(state, "assignment", "1000000000000000201")!;
    const edited = applyOverlayOperation(state, { operationId: "op", entityId: lab.id, patch: { personalStatus: "in_progress", priority: "urgent" }, baseOverlayRevision: 0, baseRecordRevision: lab.localRevision, createdAt: "2026-11-29T15:00:00Z", unverified: false, description: "x" }, "2026-11-29T15:00:00Z").state;
    const again = projectWorkspace(initialSnapshot(), edited, NOW).view.assignments.find(item => item.id === lab.id)!;
    expect(again).toMatchObject({ personalStatus: "in_progress", priority: "urgent", dueAt: (lab.fields as { dueAt: string }).dueAt });
    expect(again.providerState).toBeUndefined();
    // NS-DATA-008: "completed" is the student's marker; it never becomes a provider state.
    const done = applyOverlayOperation(edited, { operationId: "op2", entityId: lab.id, patch: { personalStatus: "completed" }, baseOverlayRevision: 1, baseRecordRevision: lab.localRevision, createdAt: "2026-11-29T15:01:00Z", unverified: false, description: "y" }, "2026-11-29T15:01:00Z").state;
    const completed = projectWorkspace(initialSnapshot(), done, NOW).view.assignments.find(item => item.id === lab.id)!;
    expect(selectAssignmentLifecycle(completed)).toMatchObject({ personal: "completed", provider: null, completedWithoutProviderConfirmation: true, finishedForPlanning: true });
  });

  it("official grades are read-only projections with feedback; hidden scores are not shown as zero", async () => {
    const { view } = await projected();
    const grades = (view.gradeItems ?? []).filter(item => item.source === "canvas");
    expect(grades.find(item => item.title === "Problem Set 6")).toMatchObject({ status: "graded", score: 18, pointsPossible: 20, feedback: "Great work on question 4. Review the Michaelis–Menten derivation." });
    expect(grades.find(item => item.title === "Primary Source Analysis 1")).toMatchObject({ status: "pending", score: null });
    expect(grades.find(item => item.title === "Lab Safety Acknowledgement")).toMatchObject({ status: "missing", score: null });
  });

  it("calendar events are official and deadlines stay projected from assignments; cancelled events are not shown", async () => {
    const { view } = await projected();
    const institution = (view.events ?? []).filter(item => item.source === "canvas");
    expect(institution.map(item => item.title).sort()).toEqual(["Exam Review Session", "Guest Lecture: Archives", "Lab Section — Room 214"]);
    expect(institution.every(item => item.kind === "institution")).toBe(true);
    expect(institution.some(item => item.title.includes("Lab Report"))).toBe(false);
  });

  it("course content: modules in order with coverage, pages, files and external links as resources", async () => {
    const { view, index } = await projected();
    const bio = view.courses.find(course => course.code === "BIO 220")!;
    const detail = index.courses.get(bio.id)!;
    expect(detail.modules.map(entry => entry.module.fields.name)).toEqual(["Week 12: Enzymes", "Week 13: Cell Signaling"]);
    expect(detail.modules[0].items.map(entry => [entry.item.fields.itemType, entry.coverage.support])).toEqual([
      ["SubHeader", "full"], ["Page", "full"], ["File", "partial"], ["Assignment", "full"], ["Quiz", "link-only"], ["Discussion", "link-only"], ["ExternalUrl", "full"], ["ExternalTool", "link-only"],
    ]);
    expect(detail.modules[1].items.map(entry => entry.coverage.support)).toEqual(["full", "not-supported"]);
    expect(detail.scopes.files?.status).toBe("succeeded");
    const hist = view.courses.find(course => course.code === "HIST 105")!;
    expect(index.courses.get(hist.id)!.scopes.files?.status).toBe("permission-denied");
    const canvasResources = (view.resources ?? []).filter(item => item.source === "canvas");
    expect(canvasResources.map(item => item.kind).sort()).toEqual(["file", "file", "link", "page", "page", "page", "page"]);
    expect(index.assignments.get(view.assignments.find(item => item.title === "Lab Report 3: Enzyme Kinetics")!.id)!.moduleContext).toEqual([{ module: "Week 12: Enzymes", item: "Lab Report 3: Enzyme Kinetics" }]);
  });

  it("existing workspace selectors work unchanged over the unified view (progress, sorting, notifications)", async () => {
    const { view } = await projected();
    const bio = view.courses.find(course => course.code === "BIO 220")!;
    expect(selectCourseProgress(view, bio.id)).toBe(33); // 2 of 6 provider-confirmed (graded + submitted)
    const sorted = sortAssignments(view.assignments.filter(item => item.courseId === bio.id), "due");
    expect(sorted[sorted.length - 1].dueAt).toBeNull(); // undated sorts last, never "overdue"
    const notifications = selectAcademicNotifications(view, new Date(NOW), 100);
    expect(notifications.some(item => item.title === "Midterm Project Proposal")).toBe(false);
  });

  it("a tombstoned course leaves the working lists but its overlays remain preserved", async () => {
    const { state } = await projected();
    const hist = findRecordByExternal(state, "course", IDS.hist)!;
    const tombstoned = { ...state, records: { ...state.records, [hist.id]: { ...hist, lifecycle: "tombstoned" as const } } };
    const { view } = projectWorkspace(initialSnapshot(), tombstoned, NOW);
    expect(view.courses.some(course => course.id === hist.id)).toBe(false);
    expect(view.assignments.some(item => item.title === "Map Exercise")).toBe(false);
  });
});

describe("workload, calendar and assistant contracts", () => {
  it("aggregates workload with labelled assumptions and lists upcoming obligations", async () => {
    const { view, index } = await projected();
    const workload = selectWorkload(view, NOW, 14);
    expect(workload.ruleVersion).toBe("workload-1");
    expect(workload.days).toHaveLength(14);
    expect(workload.assumedEstimates).toBeGreaterThan(0);
    expect(workload.undated).toBe(1);
    const upcoming = selectUpcomingObligations(view, index, NOW, 7);
    expect(upcoming.find(item => item.title === "Lab Report 3: Enzyme Kinetics")).toMatchObject({ kind: "assignment", freshness: "current", overdue: false });
    expect(upcoming.some(item => item.kind === "event" && item.title === "Lab Section — Room 214")).toBe(true);
  });

  it("reports official schedule changes from provider history", async () => {
    const { env, harness } = await projected();
    harness.scenario("due-date-changed");
    const { state } = await runProviderSync(env, "manual");
    const changes = selectRecentScheduleChanges(state, NOW);
    expect(changes.some(change => change.field === "dueAt")).toBe(true);
    expect(changes.some(change => change.field === "title" && change.to === "Map Exercise (revised)")).toBe(true);
  });

  it("assistant context excludes grades unless allowed and never includes unavailable records or notes by default", async () => {
    const { view, index } = await projected();
    const context = buildAssistantContext(view, index, { includeOfficialGrades: false, includePersonalNotes: false });
    expect(context.some(item => item.kind === "grade")).toBe(false);
    expect(context.every(item => !("personalNotes" in item.facts))).toBe(true);
    expect(context.find(item => item.label === "Problem Set 6")).toMatchObject({ provenance: "canvas", freshness: "current" });
    expect(buildAssistantContext(view, index, { includeOfficialGrades: true, includePersonalNotes: false }).some(item => item.kind === "grade")).toBe(true);
    const bio = view.courses.find(course => course.code === "BIO 220")!;
    expect(buildAssistantContext(view, index, { includeOfficialGrades: false, includePersonalNotes: false, courseIds: [bio.id] }).every(item => item.kind !== "course" || item.id === bio.id)).toBe(true);
  });
});

describe("provider events and coverage disclosure", () => {
  it("validates envelopes, dedupes and rejects stale revisions", () => {
    const event = createProviderEvent("provider.records.changed.v1", 5, "provider-sync", [{ entityType: "assignment", entityId: "ns-asg-x", kind: "changed" }]);
    expect(parseProviderEvent(JSON.parse(JSON.stringify(event)))).toEqual(event);
    expect(parseProviderEvent({ ...event, eventType: "provider.write.v1" })).toBeNull();
    const consumer = createAcademicEventConsumer<ProviderChangeEvent>(4);
    expect(consumer.accept(event)).toBe("apply");
    expect(consumer.accept(event)).toBe("duplicate");
    expect(consumer.accept(createProviderEvent("provider.sync.progressed.v1", 3, "provider-sync", []))).toBe("stale");
    expect(createProviderEvent("provider.records.changed.v1", 1, "provider-sync", Array.from({ length: 500 }, (_, i) => ({ entityType: "file" as const, entityId: String(i), kind: "created" as const }))).payload.changes).toHaveLength(200);
  });

  it("discloses every unsupported or link-only content type", () => {
    const disclosed = [...CONTENT_COVERAGE, ...MODULE_ITEM_COVERAGE].filter(row => row.support !== "full");
    expect(disclosed.map(row => row.contentType)).toEqual(expect.arrayContaining(["Announcements", "Discussions", "Quizzes / New Quizzes", "External tools (LTI)", "File contents / downloads", "Module item: unrecognised type"]));
    expect(disclosed.every(row => row.note.length > 10)).toBe(true);
  });

  it("disconnect keeps the projection readable from cache but marks freshness stale", async () => {
    const { state } = await projected();
    const disconnected = markConnection(state, { ...state.connection!, state: "disconnected" }, "2026-11-29T16:00:00Z");
    const { view, index } = projectWorkspace(initialSnapshot(), disconnected, NOW);
    const lab = view.assignments.find(item => item.title === "Lab Report 3: Enzyme Kinetics")!;
    expect(index.entities.get(lab.id)?.freshness).toBe("stale");
    expect(index.connected).toBe(false);
  });
});
