import { describe, expect, it } from "vitest";
import { connectedEnvironment } from "../../server/test-support";
import { runProviderSync } from "./provider-sync";
import { emptyProviderState, markConnection, type ProviderState } from "./provider-store";
import { createAssignment, createCourse, initialSnapshot } from "./academic-repository";
import type { AcademicSnapshot } from "./academic";
import { projectWorkspace } from "./academic-projection";
import { scopeToActiveCourses } from "./course-lifecycle";
import { courseRows, gradeRows, priorityQueue, scheduleItems, upcomingWork, type WidgetContext } from "./dashboard-data";
import { localRecordsForProviderView, resolveDataSource, scopeCoverage } from "./data-source";
import { workspaceKind, emptyPersonalWorkspace } from "./workspace-kind";

/**
 * 5.0.5.7 Canvas data-source integrity (owner requirements G1–G12, domain level; the browser journeys J135–J140 repeat
 * them on screen at iPad size). Every check identifies records by provenance, never by title.
 */
const NOW = Date.parse("2026-11-29T15:00:00Z");
const TZ = "America/New_York";

async function synced(scenario?: Parameters<Awaited<ReturnType<typeof connectedEnvironment>>["harness"]["scenario"]>[0]) {
  const setup = await connectedEnvironment();
  if (scenario) setup.harness.scenario(scenario);
  const { state, run } = await runProviderSync(setup.env, "initial");
  return { state, run };
}

const ctxOf = (local: AcademicSnapshot, provider: ProviderState): WidgetContext => {
  const { view, index } = projectWorkspace(local, provider, NOW);
  return { view: scopeToActiveCourses(view), fullView: view, index, now: NOW, timeZone: TZ };
};
const demoIds = (local: AcademicSnapshot) => new Set([
  ...local.courses, ...local.assignments, ...(local.events ?? []), ...(local.gradeItems ?? []), ...(local.resources ?? []), ...(local.studyCards ?? []),
].filter(item => item.source === "demo").map(item => item.id));
const source = (local: AcademicSnapshot, provider: ProviderState, online = true) =>
  resolveDataSource({ localKind: workspaceKind(local), provider, online, hidden: projectWorkspace(local, provider, NOW).index.localFilter });

describe("5.0.5.7 data-source policy: provider records replace demo fixtures in every official view", () => {
  it("G1–G5, G12: after Canvas sync no demo course, assignment, deadline, grade, resource or study card is in any view or widget", async () => {
    const { state } = await synced();
    const local = initialSnapshot();
    const demo = demoIds(local);
    expect(demo.size).toBeGreaterThan(20);
    const ctx = ctxOf(local, state);
    const views = [ctx.view, ctx.fullView];
    for (const view of views) {
      for (const list of [view.courses, view.assignments, view.events ?? [], view.gradeItems ?? [], view.resources ?? [], view.studyCards ?? []]) {
        expect(list.filter(item => demo.has(item.id))).toEqual([]);
        expect(list.filter(item => item.source === "demo")).toEqual([]);
      }
    }
    expect(ctx.fullView.courses.length).toBeGreaterThan(0);
    expect(ctx.fullView.courses.every(course => course.source === "canvas")).toBe(true);
    // Dashboard widgets read the same view: every row they show comes from a Canvas record.
    const canvasIds = new Set([...ctx.fullView.courses, ...ctx.fullView.assignments, ...(ctx.fullView.events ?? []), ...(ctx.fullView.gradeItems ?? [])].map(item => item.id));
    for (const row of [...priorityQueue(ctx, "all", 50), ...upcomingWork(ctx, "all", 50)]) expect(canvasIds.has(row.id)).toBe(true);
    for (const row of courseRows(ctx, "all")) { expect(row.source).toBe("canvas"); expect(demo.has(row.id)).toBe(false); }
    for (const item of scheduleItems(ctx, "month", true, 200).items) { expect(demo.has(item.sourceId)).toBe(false); expect(canvasIds.has(item.sourceId)).toBe(true); }
    const grades = gradeRows(ctx, "all");
    expect(JSON.stringify(grades)).not.toMatch(/eng-204|bio-112|his-210|mat-151/);
    // The demo term is demo data too.
    expect(ctx.fullView.term.source === "demo").toBe(false);
    // G12: the label names the source of what is on screen.
    const resolved = source(local, state);
    expect(resolved.kind).toBe("provider-partial"); // the fixture's HIST course does not share Files (Canvas 403)
    expect(resolved.label).toBe("SIMULATED PROVIDER DATA · PARTIAL SYNC");
    expect(resolved.hidden.hiddenDemoRecords).toBe(demo.size);
  });

  it("G6: the student's own records stay visible and distinguishable; records on a demo course are hidden with it, never deleted", async () => {
    const { state } = await synced();
    let local = createCourse(initialSnapshot(), { code: "MY 101", name: "My course", instructor: "Me", color: "blue", progress: 0 });
    const mine = local.courses.find(course => course.code === "MY 101")!;
    local = createAssignment(local, { courseId: mine.id, title: "My own task", description: "", dueAt: "2026-12-03T17:00:00Z", pointsPossible: 10, priority: "normal", estimatedMinutes: 30, personalNotes: "" });
    local = createAssignment(local, { courseId: "eng-204", title: "Mine, on a demo course", description: "", dueAt: "2026-12-04T17:00:00Z", pointsPossible: 10, priority: "normal", estimatedMinutes: 30, personalNotes: "" });
    const before = JSON.stringify(local);
    const { view, index } = projectWorkspace(local, state, NOW);
    expect(JSON.stringify(local)).toBe(before); // pure: the stored workspace is untouched
    expect(view.courses.find(course => course.id === mine.id)).toMatchObject({ source: "northstar" });
    expect(view.assignments.find(item => item.title === "My own task")).toMatchObject({ source: "northstar", courseId: mine.id });
    expect(view.assignments.some(item => item.title === "Mine, on a demo course")).toBe(false);
    expect(index.localFilter.hiddenPersonalRecords).toBe(1);
    expect(local.assignments.some(item => item.title === "Mine, on a demo course")).toBe(true);
    // A personal workspace (demo archived) shows every own record beside Canvas; nothing is hidden.
    const personal = createCourse(emptyPersonalWorkspace(new Date(NOW), 1), { code: "OWN 1", name: "Own", instructor: "Me", color: "teal", progress: 0 });
    const projected = projectWorkspace(personal, state, NOW);
    expect(projected.index.localFilter).toMatchObject({ hiddenDemoRecords: 0, hiddenPersonalRecords: 0 });
    expect(projected.view.courses.filter(course => course.source === "northstar").length).toBe(1);
  });

  it("G7–G8: a course area Canvas does not share (Files 403, Pages 404) is reported, adds no demo record, and blocks nothing else", async () => {
    const { state, run } = await synced("pages-disabled");
    // 5.0.5.7: areas Canvas refuses are not failures of the run; the coverage still reports them.
    expect(run).toMatchObject({ status: "succeeded", scopesFailed: 0, scopesRestricted: 2 });
    const coverage = scopeCoverage(state);
    expect(coverage.restrictedBy).toEqual([{ resource: "files", count: 1 }, { resource: "pages", count: 1 }]);
    expect(coverage.failed).toBe(0);
    expect(coverage.succeeded).toBe(coverage.total - 2);
    const local = initialSnapshot();
    const { view } = projectWorkspace(local, state, NOW);
    // Assignments, grades and calendar of the restricted courses still arrive.
    expect(view.assignments.filter(item => item.source === "canvas").length).toBe(12);
    expect((view.gradeItems ?? []).some(item => item.source === "canvas")).toBe(true);
    expect((view.events ?? []).some(item => item.source === "canvas")).toBe(true);
    expect(view.courses.some(course => course.source === "demo")).toBe(false);
    const resolved = source(local, state);
    expect(resolved.kind).toBe("provider-partial");
    expect(resolved.detail).toContain("Not shared by Simulated provider: Files in 1 scope, Pages in 1 scope.");
  });

  it("G9: offline, the same records are labelled cached; demo records stay out", async () => {
    const { state } = await synced();
    const local = initialSnapshot();
    const resolved = source(local, state, false);
    expect(resolved).toMatchObject({ kind: "provider-cached", label: "CACHED SIMULATED PROVIDER DATA" });
    expect(resolved.detail).toContain("This device is offline.");
    expect(projectWorkspace(local, state, NOW).view.courses.some(course => course.source === "demo")).toBe(false);
  });

  it("G10: after disconnecting (cached data kept) the view shows the cached records, labelled cached, never demo", async () => {
    const { state } = await synced();
    const disconnected = markConnection(state, { ...state.connection!, state: "disconnected", disconnectedAt: new Date(NOW).toISOString(), grantedResources: [] }, new Date(NOW).toISOString());
    const local = initialSnapshot();
    const { view } = projectWorkspace(local, disconnected, NOW);
    expect(view.courses.length).toBeGreaterThan(0);
    expect(view.courses.every(course => course.source === "canvas")).toBe(true);
    expect(source(local, disconnected)).toMatchObject({ kind: "provider-cached", label: "CACHED SIMULATED PROVIDER DATA" });
    expect(source(local, disconnected).detail).toContain("is disconnected.");
  });

  it("G11: a new installation without Canvas is the labelled demo workspace, exactly as stored", () => {
    const local = initialSnapshot();
    const { view, index } = projectWorkspace(local, emptyProviderState(), NOW);
    expect(view).toEqual(local);
    expect(index.localFilter).toEqual({ hidesLocalDemo: false, hiddenDemoRecords: 0, hiddenPersonalRecords: 0 });
    expect(source(local, emptyProviderState())).toMatchObject({ kind: "demo", label: "LOCAL DEMO DATA" });
    expect(source(emptyPersonalWorkspace(new Date(NOW), 1), emptyProviderState())).toMatchObject({ kind: "personal", label: "PERSONAL WORKSPACE" });
  });

  it("connected before the first record arrives: an honest empty state, no demo filling", async () => {
    const setup = await connectedEnvironment();
    const state = await setup.persistence.load();
    const local = initialSnapshot();
    const { view } = projectWorkspace(local, state, NOW);
    expect(view.courses).toEqual([]);
    expect(view.assignments).toEqual([]);
    expect(source(local, state)).toMatchObject({ kind: "provider-empty", label: "SIMULATED PROVIDER · NO RECORDS YET" });
  });

  it("a fully read provider is labelled without PARTIAL SYNC (Canvas name for the Canvas mode)", async () => {
    const { state } = await synced();
    const complete: ProviderState = {
      ...state,
      connection: { ...state.connection!, mode: "canvas" },
      checkpoints: Object.fromEntries(Object.entries(state.checkpoints).map(([key, checkpoint]) => [key, { ...checkpoint, status: "succeeded", errorClass: null }])),
      runs: state.runs.map(run => ({ ...run, status: "succeeded" })),
    };
    expect(source(initialSnapshot(), complete)).toMatchObject({ kind: "provider", label: "CANVAS DATA" });
  });

  it("filtering is by provenance only: a personal record with a demo-looking title is kept", () => {
    const demoTitle = initialSnapshot().assignments[0].title;
    const withCourse = createCourse(initialSnapshot(), { code: "WRI 300", name: "Academic Writing", instructor: "Dr. Morgan", color: "blue", progress: 0 });
    const twin = withCourse.courses.find(course => course.source === "northstar")!;
    const local = createAssignment(withCourse, { courseId: twin.id, title: demoTitle, description: "", dueAt: "2026-12-03T17:00:00Z", pointsPossible: 10, priority: "normal", estimatedMinutes: 0, personalNotes: "" });
    const filtered = localRecordsForProviderView(local).snapshot;
    expect(filtered.courses.map(course => course.id)).toEqual([twin.id]);
    expect(filtered.assignments.map(item => item.source)).toEqual(["northstar"]);
    expect(filtered.assignments[0].title).toBe(demoTitle);
  });
});
