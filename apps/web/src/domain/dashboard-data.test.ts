import { describe, expect, it } from "vitest";
import { connectedEnvironment } from "../../server/test-support";
import { runProviderSync } from "./provider-sync";
import { emptyProviderState } from "./provider-store";
import { projectWorkspace } from "./academic-projection";
import { createAcademicEvent, createAssignment, createCourse, initialSnapshot, setCourseVisibility, updateAssignmentStatus } from "./academic-repository";
import { scopeToActiveCourses } from "./course-lifecycle";
import { canvasFreshness, countdownTarget, courseRows, courseworkStatus, customMetric, examReadiness, gradeRows, priorityQueue, progressSummary, reminderItems, scheduleItems, statusBreakdown, type WidgetContext } from "./dashboard-data";
import { isFinishedForPlanning, type AcademicSnapshot } from "./academic";
import { selectCourseProgress } from "./workspace-intelligence";

// Dashboard widgets read the live projection; these tests check that each figure is the established rule's figure and
// that missing or stale data is reported, never invented.
const TZ = "America/New_York";
function context(local: AcademicSnapshot = initialSnapshot(), now = Date.now(), provider = emptyProviderState()): WidgetContext {
  const { view, index } = projectWorkspace(local, provider, now);
  return { view: scopeToActiveCourses(view), fullView: view, index, now, timeZone: TZ };
}

describe("Canvas freshness uses the 5.0.1 policy (no second freshness system)", () => {
  it("not connected, current, aging and stale", async () => {
    expect(canvasFreshness(context().index, Date.now())).toBe("not-connected");
    const setup = await connectedEnvironment();
    const { state } = await runProviderSync(setup.env, "initial");
    const synced = Date.parse(context(initialSnapshot(), Date.now(), state).index.lastSuccessfulSync!);
    const index = context(initialSnapshot(), synced, state).index;
    expect(canvasFreshness(index, synced + 60_000)).toBe("current");
    expect(canvasFreshness(index, synced + 7 * 3_600_000)).toBe("aging");
    expect(canvasFreshness(index, synced + 25 * 3_600_000)).toBe("stale");
  });
});

describe("academic figures come from the established rules", () => {
  it("progress is the WC-03 rule; a course with no coursework is 'no data', never 0 % or 100 %", () => {
    const local = createCourse(initialSnapshot(), { code: "EMP 100", name: "Empty", instructor: "Dr. E", color: "blue", progress: 0 });
    const empty = local.courses.find(course => course.code === "EMP 100")!.id;
    const ctx = context(local);
    expect(progressSummary(ctx, empty)).toMatchObject({ total: 0, percent: null });
    const all = progressSummary(ctx, "all");
    expect(all).toMatchObject({ total: ctx.view.assignments.length, finished: ctx.view.assignments.filter(item => isFinishedForPlanning(item)).length });
    expect(all.percent).toBe(Math.round(all.finished / all.total * 100));
    for (const row of courseRows(ctx, "active")) expect(row.progress).toBe(selectCourseProgress(ctx.view, row.id));
  });
  it("coursework status keeps official Submitted/Graded and 'completed by you' separate", () => {
    let local = initialSnapshot();
    const target = local.assignments.find(item => !item.providerState)!;
    local = updateAssignmentStatus(local, target.id, "completed");
    const status = courseworkStatus(context(local));
    const before = courseworkStatus(context());
    expect(status.completedByYou).toBe(before.completedByYou + 1);
    expect(status.providerDone).toBe(before.providerDone); // a personal completion is never counted as submitted
  });
  it("archived courses leave active planning; the full view keeps them", () => {
    const archived = setCourseVisibility(initialSnapshot(), "bio-112", "archived");
    const ctx = context(archived);
    expect(courseRows(ctx, "active").some(row => row.id === "bio-112")).toBe(false);
    expect(courseRows(ctx, "all").find(row => row.id === "bio-112")!.state).toBe("Archived by you");
    expect(priorityQueue(ctx, "all", 50).some(row => row.courseCode === "BIO 112")).toBe(false);
  });
  it("the priority queue ranks missing, overdue and due today first", () => {
    const rows = priorityQueue(context(), "all", 50);
    const ranks = rows.map(row => ["missing", "overdue", "today", "high", "next"].indexOf(row.flag));
    expect([...ranks].sort((a, b) => a - b)).toEqual(ranks);
    expect(statusBreakdown(context(), "all").total).toBe(context().view.assignments.length);
  });
  it("recorded scores are labelled per course; a local course has no official Canvas grade", () => {
    const rows = gradeRows(context(), "all");
    expect(rows.every(row => row.official === null && row.canvas === false)).toBe(true);
    expect(rows.find(row => row.id === "eng-204")!.recorded).not.toBeNull();
  });
  it("Canvas's own course grade is shown only where Canvas makes it visible", async () => {
    const setup = await connectedEnvironment();
    const { state } = await runProviderSync(setup.env, "initial");
    const rows = gradeRows(context(initialSnapshot(), Date.now(), state), "all").filter(row => row.canvas);
    expect(rows.length).toBeGreaterThan(0);
    expect(rows.some(row => row.official === null)).toBe(true); // hidden or not posted: not shown, not zero
  });
});

describe("schedule, countdown, reminders and exams use the calendar model", () => {
  it("upcoming schedule counts every item and shows the most important first, deadlines optional", () => {
    const ctx = context();
    const withDeadlines = scheduleItems(ctx, "week", true, 3);
    const withoutDeadlines = scheduleItems(ctx, "week", false, 50);
    expect(withDeadlines.items.length).toBeLessThanOrEqual(3);
    expect(withDeadlines.total).toBeGreaterThanOrEqual(withDeadlines.items.length);
    expect(withoutDeadlines.items.some(item => item.kind === "deadline")).toBe(false);
  });
  it("countdowns: next deadline, term end, a date you choose; nothing invented when there is no target", () => {
    const ctx = context();
    expect(countdownTarget(ctx, { target: "next-deadline", course: "all" })!.at).toBeGreaterThan(ctx.now);
    expect(countdownTarget(ctx, { target: "custom", date: "2027-01-15T14:00:00.000Z", label: "Trip" })).toMatchObject({ label: "Trip", source: "yours" });
    expect(countdownTarget(ctx, { target: "custom", date: "" })).toBeNull();
    expect(countdownTarget(ctx, { target: "next-exam", course: "all" })).toBeNull(); // the demo has no exam
  });
  it("exam readiness counts the exam course's study items reviewed at least once", () => {
    let local = initialSnapshot();
    const start = new Date(Date.now() + 3 * 86_400_000);
    local = createAcademicEvent(local, { title: "Biology midterm", kind: "class", activity: "exam", courseId: "bio-112", startsAt: start.toISOString(), endsAt: new Date(start.getTime() + 3_600_000).toISOString(), notes: "" });
    const [exam] = examReadiness(context(local), 3);
    const cards = (local.studyCards ?? []).filter(card => card.courseId === "bio-112");
    expect(exam).toMatchObject({ title: "Biology midterm", courseCode: "BIO 112", cards: cards.length, reviewed: cards.filter(card => card.repetitions > 0).length });
  });
  it("an event's reminder appears when its reminder time has come", () => {
    const start = Date.now() + 30 * 60_000;
    const local = createAcademicEvent(initialSnapshot(), { title: "Lab meeting", kind: "personal", startsAt: new Date(start).toISOString(), endsAt: new Date(start + 3_600_000).toISOString(), notes: "", reminderMinutes: 60 });
    expect(reminderItems(context(local), 5).find(entry => entry.item.title === "Lab meeting")).toMatchObject({ due: true });
    const later = createAcademicEvent(initialSnapshot(), { title: "Lab meeting", kind: "personal", startsAt: new Date(start).toISOString(), endsAt: new Date(start + 3_600_000).toISOString(), notes: "", reminderMinutes: 10 });
    expect(reminderItems(context(later), 5).some(entry => entry.item.title === "Lab meeting")).toBe(false); // negative control
  });
});

describe("custom metric: approved building blocks only", () => {
  it("counts open work, deadlines in a window and study items due from the real sources", () => {
    const ctx = context();
    expect(customMetric(ctx, { source: "open-work", course: "all" }).value).toBe(ctx.view.assignments.filter(item => !isFinishedForPlanning(item)).length);
    const local = createAssignment(initialSnapshot(), { courseId: "eng-204", title: "Tomorrow essay", description: "", dueAt: new Date(Date.now() + 86_400_000).toISOString(), pointsPossible: 10, priority: "normal", estimatedMinutes: 30, personalNotes: "" });
    expect(customMetric(context(local), { source: "deadlines", window: "7", course: "all" }).rows).toContain("Tomorrow essay");
    expect(customMetric(context(local), { source: "deadlines", window: "7", course: "mat-151" }).rows).not.toContain("Tomorrow essay");
    expect(customMetric(ctx, { source: "unknown-source" }).value).toBeGreaterThanOrEqual(0); // falls back to the default block
  });
});
