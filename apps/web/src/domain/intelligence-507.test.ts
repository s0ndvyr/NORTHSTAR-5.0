import { describe, expect, it } from "vitest";
import { agenda, openBlocks } from "./day-plan";
import { forecast, levelOf } from "./workload-forecast";
import { gradeScenario } from "./grade-goals";
import { orderTasks, parsePlanner, taskProblems, emptyPlanner } from "./planner";
import type { ResolvedDay, ResolvedPeriod } from "./school-schedule";
import type { CourseworkItem } from "./coursework";

const p = (name: string, kind: ResolvedPeriod["kind"], start: number, end: number): ResolvedPeriod => ({ id: name, name, kind, start: "", end: "", startMinutes: start, endMinutes: end });
const day = (periods: ResolvedPeriod[]): ResolvedDay => ({ date: "2026-01-05", schoolDay: true, reason: null, day: 0, label: "A", template: null, exceptions: [], periods });

describe("available time (5.0.7 productivity)", () => {
  it("finds open blocks around classes, counts free periods and study halls as open, and never overlaps an event", () => {
    const d = day([p("Bio", "class", 480, 540), p("Study hall", "study-hall", 540, 600), p("Lunch", "lunch", 600, 630), p("Math", "class", 630, 690)]);
    const blocks = openBlocks(d, [{ start: 960, end: 1020, label: "Practice" }], 420, 1200);
    expect(blocks.map(b => [b.start, b.end, b.label])).toEqual([[420, 480, "Before school"], [540, 600, "Study hall"], [690, 960, "After school"], [1020, 1200, "After school"]]);
    expect(blocks[1].inSchool).toBe(true);
    expect(openBlocks(d, [], 420, 1200, 90).map(b => b.minutes)).toEqual([510]);
  });
  it("orders an agenda by time with untimed items after", () => {
    const items = agenda([{ kind: "task", minute: null, endMinute: null, title: "T", detail: "", id: "t", official: false }, { kind: "period", minute: 540, endMinute: 600, title: "B", detail: "", id: "b", official: false }, { kind: "event", minute: 480, endMinute: 500, title: "A", detail: "", id: "a", official: true }]);
    expect(items.map(i => i.id)).toEqual(["a", "b", "t"]);
  });
});

const item = (id: string, dueDate: string | null, status: CourseworkItem["status"], courseId = "c1"): CourseworkItem => ({ assignment: { id, courseId } as never, course: { id: courseId, name: courseId === "c1" ? "Biology" : "History" } as never, status, scope: "current", period: null, dueDate, certainty: "official" as never, facts: {} as never, recentlyUpdated: false });

describe("workload forecast (a counting rule, not a prediction)", () => {
  it("weights open work by the student's effort, counts exams, and keeps missing and overdue work out of future days", () => {
    const items = [item("a", "2026-01-05", "due-today"), item("b", "2026-01-06", "due-soon"), item("c", "2026-01-06", "due-soon", "c2"), item("m", "2026-01-01", "missing"), item("o", "2026-01-02", "overdue"), item("s", "2026-01-06", "submitted")];
    const f = forecast(items, [{ date: "2026-01-07", title: "Bio exam", courseId: "c1" }], { a: "heavy", b: "light" }, "2026-01-05", "2026-03-20");
    expect(f.days[0]).toMatchObject({ date: "2026-01-05", load: 3, level: "busy", unrated: 0 });
    expect(f.days[1]).toMatchObject({ load: 2, unrated: 1 });
    expect(f.days[2]).toMatchObject({ load: 3, exams: [{ title: "Bio exam" }] });
    expect([f.missingNow, f.overdueNow]).toEqual([1, 1]);
    expect(f.ranges.map(r => [r.id, r.due])).toEqual([["today", 1], ["3", 3], ["7", 3], ["14", 3], ["period", 3]]);
    expect(f.ranges[1].busiest?.date).toBe("2026-01-05");
    expect(f.ranges[2].byCourse.map(c => [c.name, c.load])).toEqual([["Biology", 4], ["History", 1]]);
    expect([0, 1, 3, 6].map(levelOf)).toEqual(["free", "light", "busy", "heavy"]);
  });
});

describe("grade goals (scenarios, never official grades)", () => {
  it("points basis: computed now, projection, needed average, secured and unreachable", () => {
    const s = gradeScenario({ graded: [{ earned: 80, possible: 100 }], remaining: [{ possible: 100 }] })!;
    expect(s.basis).toBe("points");
    expect(s.computedNow).toBe(80);
    expect(s.projected(90)).toBe(85);
    expect(s.needed(85)).toEqual({ value: 90 });
    expect(s.needed(30)).toMatchObject({ reason: "secured" });
    expect(s.needed(95)).toMatchObject({ reason: "unreachable" });
    expect(s.limits[0]).toMatch(/not modelled/);
  });
  it("weighted basis when every group has a weight, with empty groups renormalised", () => {
    const s = gradeScenario({ graded: [{ earned: 90, possible: 100, groupId: "t" }, { earned: 40, possible: 50, groupId: "h" }], remaining: [{ possible: 100, groupId: "t" }], groups: [{ id: "t", weight: 60 }, { id: "h", weight: 40 }, { id: "q", weight: 10 }] })!;
    expect(s.basis).toBe("weighted");
    expect(s.computedNow).toBeCloseTo((60 * 0.9 + 40 * 0.8) / 100 * 100, 6);
    expect(s.projected(100)).toBeCloseTo((60 * 0.95 + 40 * 0.8) / 100 * 100, 6);
    const needed = s.needed(86) as { value: number };
    expect(s.projected(needed.value)).toBeCloseTo(86, 6);
  });
  it("falls back to points (and says so) when some work has no weighted group; refuses with nothing to compute", () => {
    const s = gradeScenario({ graded: [{ earned: 5, possible: 10, groupId: null }], remaining: [], groups: [{ id: "t", weight: 50 }] })!;
    expect(s.basis).toBe("points");
    expect(s.limits.join(" ")).toMatch(/points are used/);
    expect(s.needed(90)).toMatchObject({ reason: "no-remaining" });
    expect(gradeScenario({ graded: [], remaining: [] })).toBeNull();
  });
});

describe("planner", () => {
  it("orders tasks (open by due date, undated last; done after) and validates input", () => {
    const t = (id: string, dueOn: string, done = false, doneAt?: string) => ({ id, kind: "task" as const, title: id, notes: "", dueOn, dueAt: "", done, doneAt, createdAt: "2026-01-01T00:00:00Z" });
    expect(orderTasks([t("late", "2026-02-01"), t("undated", ""), t("soon", "2026-01-10"), t("done", "2026-01-05", true, "2026-01-05T10:00:00Z")]).map(x => x.id)).toEqual(["soon", "late", "undated", "done"]);
    expect(taskProblems({ title: " ", dueOn: "2026-02-30", dueAt: "10:00" })).toEqual(["Give it a title.", "The date is not valid."]);
    expect(taskProblems({ title: "x", dueOn: "", dueAt: "10:00" })).toEqual(["A time needs a date."]);
  });
  it("reads stored planners defensively and keeps newer fields", () => {
    const parsed = parsePlanner({ ...emptyPlanner("2026-01-01T00:00:00Z"), tasks: [{ id: "a", title: "Read", dueOn: "bad" }, { nope: 1 }], effort: { x: "heavy", y: "huge" }, goals: { c: { target: 92, note: "" }, d: { target: 140 } }, future: true });
    expect(parsed?.document.tasks).toMatchObject([{ id: "a", title: "Read", dueOn: "" }]);
    expect(parsed?.document.effort).toEqual({ x: "heavy" });
    expect(Object.keys(parsed!.document.goals)).toEqual(["c"]);
    expect(parsed?.document.extra).toEqual({ future: true });
    expect(parsed?.problems).toEqual(["An unreadable task was left out."]);
  });
});
