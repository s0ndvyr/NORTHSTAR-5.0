import { describe, expect, it } from "vitest";
import { detectConflicts, suggestSlot, type CalendarItem } from "./calendar-model";
import { CALENDAR_CATEGORIES, categoryOf, matchesSearch, mergeSchoolItems, schoolCalendarItems, type SchoolLayer } from "./calendar-school";
import { emptySchedule, starterRotation, type SchedulePeriod, type SchoolSchedule } from "./school-schedule";

let n = 0;
const id = (prefix: string) => `${prefix}-${++n}`;
const period = (name: string, start: string, end: string, extra: Partial<SchedulePeriod> = {}): SchedulePeriod => ({ id: id("p"), kind: "class", name, start, end, ...extra });

/** Monday 2026-01-05 is an A day. A: Biology (bio) 8–9, passing 9–9:05, Lunch 11:30–12, Assembly 13–13:30; B: English (eng) 8–9:30. */
function school(): SchoolSchedule {
  const base = starterRotation(emptySchedule("2026-01-01T00:00:00Z"), "2026-01-05", 0, id);
  const [a, b] = base.templates;
  a.periods = [period("Biology", "08:00", "09:00", { courseId: "bio", room: "S-104", teacher: "Dr. Chen" }), period("Passing", "09:00", "09:05", { kind: "passing" }),
    period("Lunch", "11:30", "12:00", { kind: "lunch" }), period("Assembly", "13:00", "13:30", { kind: "assembly" })];
  b.periods = [period("English", "08:00", "09:30", { courseId: "eng" })];
  return { ...base, timeZone: "America/New_York",
    exceptions: [{ id: "x1", kind: "closure", label: "Snow day", startsOn: "2026-01-07", endsOn: "2026-01-07" }, { id: "x2", kind: "delayed-opening", label: "Delayed opening", startsOn: "2026-01-08", endsOn: "2026-01-08" }] };
}
const ALL = new Set<SchoolLayer>(["schedule", "days", "periods"]);
const week = ["2026-01-05", "2026-01-06", "2026-01-07", "2026-01-08", "2026-01-09", "2026-01-10"];
const periods = [{ id: "q3", name: "Quarter 3", startsOn: "2026-01-06", endsOn: "2026-03-20" }];
const build = (extra: Partial<Parameters<typeof schoolCalendarItems>[0]> = {}) =>
  schoolCalendarItems({ schedule: school(), markingPeriods: periods, days: week, viewerTimeZone: "America/New_York", layers: ALL, courseName: course => ({ bio: "General Biology", eng: "English 10" })[course], ...extra });

describe("calendar school layers (5.0.7 workstream B)", () => {
  it("projects each school day's periods at the school's wall time, with passing time left out", () => {
    const monday = build().filter(item => item.occurrenceKey === "2026-01-05");
    expect(monday.map(item => [item.title, item.kind])).toEqual([["Biology", "class"], ["Lunch", "period"], ["Assembly", "school"]]);
    expect(new Date(monday[0].start).toISOString()).toBe("2026-01-05T13:00:00.000Z"); // 8:00 in New York
    expect(monday[0]).toMatchObject({ courseId: "bio", readOnly: true, editPath: "schedule", source: "northstar", notes: "Dr. Chen · Room S-104" });
  });

  it("shows the rotation day, days off and special schedules as all-day banners, never silently", () => {
    const banners = build().filter(item => item.kind === "day").map(item => [item.startDate, item.title]);
    expect(banners).toEqual([["2026-01-05", "A day"], ["2026-01-06", "B day"], ["2026-01-07", "No school · Snow day"], ["2026-01-08", "A day · Delayed opening"], ["2026-01-09", "B day"]]);
    expect(build().some(item => item.startDate === "2026-01-10")).toBe(false); // Saturday: nothing to show
    expect(build().filter(item => item.occurrenceKey === "2026-01-07")).toEqual([]); // no periods on a closed day
  });

  it("marks marking-period starts and ends that fall in the visible range", () => {
    expect(build().filter(item => item.kind === "boundary").map(item => [item.startDate, item.title, item.editPath])).toEqual([["2026-01-06", "Quarter 3 begins", "periods"]]);
  });

  it("a course filter keeps only that course's periods and drops banners and boundaries", () => {
    const items = build({ courseIds: new Set(["eng"]) });
    expect(items.map(item => item.title)).toEqual(["English", "English"]);
  });

  it("nothing at all before a rotation is set up", () => {
    expect(schoolCalendarItems({ schedule: emptySchedule("2026-01-01T00:00:00Z"), markingPeriods: [], days: week, viewerTimeZone: "UTC", layers: ALL })).toEqual([]);
  });

  it("a class the student already keeps as their own event for the same course is not shown twice", () => {
    const own = { ...build()[1], key: "event:1", sourceId: "e1", editPath: "direct", readOnly: false, source: "northstar", occurrenceKey: undefined, start: Date.parse("2026-01-05T13:05:00Z") } as CalendarItem;
    const merged = mergeSchoolItems([own], build());
    expect(merged.filter(item => item.kind === "class" && item.courseId === "bio" && item.occurrenceKey === "2026-01-05")).toHaveLength(0);
    expect(merged.filter(item => item.kind === "class" && item.courseId === "bio")).toHaveLength(2); // own event + Thursday's period
  });

  it("school periods never conflict with each other; a personal event during class does; open periods never do", () => {
    const school = build();
    expect(detectConflicts(school)).toEqual([]);
    const study = { ...school[1], key: "study", kind: "study", title: "Review", editPath: "direct", readOnly: false, start: Date.parse("2026-01-05T13:30:00Z"), end: Date.parse("2026-01-05T14:30:00Z") } as CalendarItem;
    const lunchStudy = { ...study, key: "lunch-study", start: Date.parse("2026-01-05T16:30:00Z"), end: Date.parse("2026-01-05T16:55:00Z") };
    const conflicts = detectConflicts([...school, study, lunchStudy]);
    expect(conflicts.map(conflict => [conflict.kind, conflict.items.map(item => item.title).sort()])).toEqual([["study-over-fixed", ["Biology", "Review"]]]);
    // The suggestion moves your own study session, never a school period.
    expect(suggestSlot(school.find(item => item.title === "Biology")!, school, "America/New_York")).toBeNull();
  });

  it("every calendar kind has exactly one category; search matches title, notes and course code", () => {
    const kinds = CALENDAR_CATEGORIES.flatMap(category => category.kinds as readonly string[]);
    expect(new Set(kinds).size).toBe(kinds.length);
    expect(categoryOf("period")).toBe("school");
    expect(categoryOf("boundary")).toBe("periods");
    const biology = build()[1];
    expect(matchesSearch(biology, "s-104", () => "BIO 112")).toBe(true);
    expect(matchesSearch(biology, "bio 1", () => "BIO 112")).toBe(true);
    expect(matchesSearch(biology, "english", () => "BIO 112")).toBe(false);
  });
});
