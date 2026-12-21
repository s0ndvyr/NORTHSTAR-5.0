import { describe, expect, it } from "vitest";
import {
  courseMeetings, emptySchedule, isSchoolDay, momentAt, parseSchoolSchedule, periodInstant, resolveDay, rotationDayOf, scheduleProblems, starterRotation, templateProblems,
  type SchedulePeriod, type SchoolSchedule,
} from "./school-schedule";

let n = 0;
const id = (prefix: string) => `${prefix}-${++n}`;
const period = (name: string, start: string, end: string, extra: Partial<SchedulePeriod> = {}): SchedulePeriod => ({ id: id("p"), kind: "class", name, start, end, ...extra });

/** Monday 2026-01-05 is an A day; Mon–Fri school; A: Bio 8:00–9:00, Lunch 11:30–12:00, Math 12:00–13:00; B: Eng 8:00–9:30. */
function school(): SchoolSchedule {
  const base = starterRotation(emptySchedule("2026-01-01T00:00:00Z"), "2026-01-05", 0, id);
  const [a, b] = base.templates;
  a.periods = [period("Biology", "08:00", "09:00", { room: "S-104", teacher: "Dr. Chen" }), period("Lunch", "11:30", "12:00", { kind: "lunch" }), period("Math", "12:00", "13:00")];
  b.periods = [period("English", "08:00", "09:30")];
  return { ...base, timeZone: "America/New_York" };
}
const label = (s: SchoolSchedule, date: string) => resolveDay(s, date).label;

describe("A/B rotation (D-507-01, D-507-03)", () => {
  it("alternates over school days from the anchor and skips weekends", () => {
    const s = school();
    expect(["2026-01-05", "2026-01-06", "2026-01-07", "2026-01-08", "2026-01-09"].map(date => label(s, date))).toEqual(["A", "B", "A", "B", "A"]);
    expect(resolveDay(s, "2026-01-10")).toMatchObject({ schoolDay: false, reason: "weekend", label: null });
    expect(label(s, "2026-01-12")).toBe("B"); // Friday was A, so Monday is B: never decided by the weekday
  });

  it("counts backwards from the anchor for earlier dates", () => {
    const s = school();
    expect(label(s, "2026-01-02")).toBe("B"); // the Friday before the Monday-A anchor
    expect(label(s, "2026-01-01")).toBe("A");
  });

  it("a closure pauses the rotation by default: Friday A, Monday closed, Tuesday B", () => {
    const s = { ...school(), exceptions: [{ id: "x1", kind: "closure" as const, label: "Snow day", startsOn: "2026-01-12", endsOn: "2026-01-12" }] };
    expect(label(s, "2026-01-09")).toBe("A");
    expect(resolveDay(s, "2026-01-12")).toMatchObject({ schoolDay: false, reason: "closure", periods: [] });
    expect(label(s, "2026-01-13")).toBe("B");
    expect(isSchoolDay(s, "2026-01-12")).toBe(false);
  });

  it("a closure can be set to keep counting: Friday A, Monday closed (would be B), Tuesday A", () => {
    const s = { ...school(), exceptions: [{ id: "x1", kind: "closure" as const, label: "Snow day", startsOn: "2026-01-12", endsOn: "2026-01-12", countsInRotation: true }] };
    expect(label(s, "2026-01-13")).toBe("A");
  });

  it("a multi-day holiday pauses for every school day it covers, and only those dates", () => {
    const s = { ...school(), exceptions: [{ id: "x1", kind: "holiday" as const, label: "Break", startsOn: "2026-01-12", endsOn: "2026-01-16" }] };
    expect([12, 13, 14, 15, 16].map(day => resolveDay(s, `2026-01-${day}`).reason)).toEqual(["holiday", "holiday", "holiday", "holiday", "holiday"]);
    expect(label(s, "2026-01-19")).toBe("B"); // continues from Friday the 9th (A)
    expect(label(s, "2026-01-08")).toBe("B"); // earlier dates are unaffected
  });

  it("a set-day exception changes only its own date", () => {
    const s = { ...school(), exceptions: [{ id: "x1", kind: "set-day" as const, label: "Swap", startsOn: "2026-01-06", endsOn: "2026-01-06", day: 0 }] };
    expect(label(s, "2026-01-06")).toBe("A");
    expect(label(s, "2026-01-07")).toBe("A"); // the underlying rotation is untouched (the 7th was A)
  });

  it("a later anchor re-starts the count from its date without moving earlier dates", () => {
    const s = school();
    s.rotation!.anchors.push({ date: "2026-02-02", day: 0 });
    expect(label(s, "2026-01-30")).toBe(label(school(), "2026-01-30"));
    expect(label(s, "2026-02-02")).toBe("A");
    expect(label(s, "2026-02-03")).toBe("B");
  });

  it("a weekday rule is used only when configured", () => {
    const s = school();
    s.rotation!.weekdayRule = { 1: 1, 2: 0 };
    expect(label(s, "2026-01-05")).toBe("B");
    expect(label(s, "2026-01-06")).toBe("A");
    expect(resolveDay(s, "2026-01-07").label).toBeNull(); // no rule for Wednesday: nothing guessed
  });

  it("supports any number of rotation days", () => {
    const s = school();
    s.rotation!.dayLabels = ["1", "2", "3", "4"]; s.dayTemplates = [s.dayTemplates[0], s.dayTemplates[1], s.dayTemplates[0], s.dayTemplates[1]];
    expect(["05", "06", "07", "08", "09", "12"].map(day => label(s, `2026-01-${day}`))).toEqual(["1", "2", "3", "4", "1", "2"]);
  });

  it("without a rotation nothing is invented", () => {
    expect(resolveDay(emptySchedule("2026-01-01T00:00:00Z"), "2026-01-05")).toMatchObject({ schoolDay: false, reason: "not-configured", label: null, periods: [] });
    expect(rotationDayOf(emptySchedule("x"), "2026-01-05")).toBeNull();
  });
});

describe("special schedules and timetable", () => {
  it("a special schedule replaces the bell schedule for its dates only and keeps the rotation day", () => {
    const s = school();
    const delayed = { id: "delay", name: "Delayed opening", periods: [period("Biology", "10:00", "10:40")] };
    s.templates.push(delayed);
    s.exceptions = [{ id: "x1", kind: "delayed-opening", label: "Fog delay", startsOn: "2026-01-07", endsOn: "2026-01-07", templateId: "delay" }];
    expect(resolveDay(s, "2026-01-07")).toMatchObject({ label: "A", template: { id: "delay" } });
    expect(resolveDay(s, "2026-01-07").periods.map(p => p.start)).toEqual(["10:00"]);
    expect(resolveDay(s, "2026-01-09").template?.name).toBe("A day");
    expect(label(s, "2026-01-08")).toBe("B"); // the delay still counted as a rotation day
  });

  it("current class, next class and countdowns at an instant, in the school's time zone", () => {
    const s = school();
    const at = periodInstant(s, "2026-01-05", "08:30", "UTC") + 15_000; // 8:30:15 New York on an A day
    const m = momentAt(s, at, "UTC");
    expect(m.day.label).toBe("A");
    expect(m.current).toMatchObject({ name: "Biology", room: "S-104", teacher: "Dr. Chen" });
    expect(m.untilCurrentEnds).toBe(29 * 60 + 45);
    expect(m.next?.name).toBe("Lunch");
    expect(m.untilLunch).toBe(3 * 3600 - 15);
    expect(m.untilDismissal).toBe(4 * 3600 + 29 * 60 + 45);
    expect(m.dayProgress).toBeCloseTo((30 * 60 + 15) / (5 * 3600), 6);
  });

  it("before school, between periods and after dismissal", () => {
    const s = school();
    const before = momentAt(s, periodInstant(s, "2026-01-05", "07:00", "UTC"), "UTC");
    expect(before).toMatchObject({ current: null, next: { name: "Biology" }, untilNext: 3600, dayProgress: null });
    const gap = momentAt(s, periodInstant(s, "2026-01-05", "10:00", "UTC"), "UTC");
    expect(gap).toMatchObject({ current: null, next: { name: "Lunch" } });
    const after = momentAt(s, periodInstant(s, "2026-01-05", "14:00", "UTC"), "UTC");
    expect(after).toMatchObject({ current: null, next: null, untilDismissal: null, dayProgress: null });
  });

  it("wall-clock periods stay put across daylight-saving changes", () => {
    const s = { ...school(), rotation: { ...school().rotation!, anchors: [{ date: "2026-03-06", day: 0 }] } };
    // US DST starts Sunday 2026-03-08: 8:00 New York is 13:00 UTC on Friday and 12:00 UTC on Monday.
    expect(new Date(periodInstant(s, "2026-03-06", "08:00", "UTC")).toISOString()).toBe("2026-03-06T13:00:00.000Z");
    expect(new Date(periodInstant(s, "2026-03-09", "08:00", "UTC")).toISOString()).toBe("2026-03-09T12:00:00.000Z");
    expect(momentAt(s, Date.parse("2026-03-09T12:10:00Z"), "UTC")).toMatchObject({ day: { date: "2026-03-09", label: "B" }, current: { name: "English" } });
  });
});

describe("validation and stored data", () => {
  it("reports invalid times, reversed periods and overlaps, but lets passing periods touch", () => {
    expect(templateProblems({ id: "t", name: "A day", periods: [period("Bio", "09:00", "08:00")] })).toEqual(["A day › Bio: it ends before it starts."]);
    expect(templateProblems({ id: "t", name: "A day", periods: [period("Bio", "08:00", "09:00"), period("Math", "08:30", "09:30")] })[0]).toMatch(/overlap/);
    expect(templateProblems({ id: "t", name: "A day", periods: [period("Bio", "08:00", "09:00"), period("", "08:55", "09:05", { kind: "passing" }), period("Math", "09:00", "10:00")] })).toEqual([]);
    expect(templateProblems({ id: "t", name: "A day", periods: [{ ...period("Bio", "8:00", "09:00") }] })[0]).toMatch(/start and an end time/);
  });

  it("reports an incomplete rotation and exceptions without their bell schedule", () => {
    const s = school();
    s.rotation!.anchors = [{ date: "2026-01-10", day: 0 }];
    s.exceptions = [{ id: "x", kind: "special", label: "Assembly", startsOn: "2026-01-07", endsOn: "2026-01-07" }];
    const problems = scheduleProblems(s);
    expect(problems).toContain("The anchor 2026-01-10 is not a school weekday.");
    expect(problems).toContain("Assembly: choose the bell schedule for these dates.");
    expect(scheduleProblems(school())).toEqual([]);
  });

  it("reads back what it stores, drops what it cannot read and keeps fields from a newer NORTHSTAR", () => {
    const s = school();
    const parsed = parseSchoolSchedule(JSON.parse(JSON.stringify({ ...s, future: { x: 1 } })));
    expect(parsed?.schedule.templates).toEqual(s.templates);
    expect(parsed?.schedule.rotation).toEqual(s.rotation);
    expect(parsed?.schedule.extra).toEqual({ future: { x: 1 } });
    const damaged = parseSchoolSchedule({ ...JSON.parse(JSON.stringify(s)), exceptions: [{ id: "bad" }], templates: [{ id: "t", name: "A", periods: [{ id: "p", start: "25:00", end: "26:00" }] }] });
    expect(damaged?.schedule.exceptions).toEqual([]);
    expect(damaged?.schedule.templates[0].periods).toEqual([]);
    expect(damaged?.problems.length).toBeGreaterThan(0);
    expect(parseSchoolSchedule({ ...s, schemaVersion: 2 })?.future).toBe(true);
    expect(parseSchoolSchedule({ format: "other" })).toBeNull();
  });
});

describe("course meetings (5.0.7 course homepage)", () => {
  it("lists each rotation day's periods for the course and finds the next meeting after now", () => {
    const s = school();
    s.templates[0].periods[0].courseId = "bio";
    const now = Date.parse("2026-01-05T14:30:00Z"); // Monday 9:30 New York: Monday's 8:00 Biology has passed
    const { byDay, next } = courseMeetings(s, "bio", "2026-01-05", now, "America/New_York");
    expect(byDay.map(entry => [entry.label, entry.periods.map(p => p.name)])).toEqual([["A", ["Biology"]]]);
    expect(next).toMatchObject({ date: "2026-01-07", label: "A", room: "S-104" }); // Tuesday is B, Wednesday is A
    expect(courseMeetings(s, "nothing", "2026-01-05", now, "America/New_York")).toEqual({ byDay: [], next: null });
  });
});
