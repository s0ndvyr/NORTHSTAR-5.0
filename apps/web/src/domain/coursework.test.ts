import { afterEach, describe, expect, it, beforeEach, vi } from "vitest";
import type { AcademicAssignment, AcademicCourse } from "./academic";
import { calendarProblems, localDateOf, parseAcademicCalendar, periodOfDate, periodsFromTerms, resolveCalendar, suggestPeriods, emptyCalendar, type MarkingPeriod } from "./marking-periods";
import { classifyCoursework, currentWindow, scopeToCurrentWork, statusSource, factsFromIndex, formatLocalDate, groupCoursework, inRange, matchesFilter, needsActionNow, sortCoursework, summarizeCoursework, type CourseworkContext, type CourseworkFacts } from "./coursework";
import { courseworkStatus, missingWork, periodWork, priorityQueue, type WidgetContext } from "./dashboard-data";
import { ACADEMIC_CALENDAR_KEY, ACADEMIC_CALENDAR_UNREADABLE_KEY, loadAcademicCalendar, saveAcademicCalendar } from "./academic-calendar-store";

const PERIODS: MarkingPeriod[] = [
  { id: "mp1", name: "Marking Period 1", startsOn: "2026-09-08", endsOn: "2026-11-06" },
  { id: "mp2", name: "Marking Period 2", startsOn: "2026-11-09", endsOn: "2027-01-29" },
  { id: "mp3", name: "Marking Period 3", startsOn: "2027-02-01", endsOn: "2027-04-09" },
  { id: "mp4", name: "Marking Period 4", startsOn: "2027-04-19", endsOn: "2027-06-18" },
];

describe("5.0.6.3 marking periods", () => {
  it("resolves the current and next period, progress and countdowns on a given local day (inclusive boundaries)", () => {
    const today = resolveCalendar({ yearName: "2026–2027", periods: PERIODS }, "2026-12-17");
    expect(today.current?.id).toBe("mp2");
    expect(today.next?.id).toBe("mp3");
    expect(today.previous?.id).toBe("mp1");
    expect(today.year).toEqual({ name: "2026–2027", startsOn: "2026-09-08", endsOn: "2027-06-18" });
    expect(today.daysRemaining).toBe(44); // Dec 17 … Jan 29 inclusive
    expect(today.daysUntilNext).toBe(46);
    expect(today.progress).toBeCloseTo(39 / 82, 5); // day 39 of 82, counting today
    expect(resolveCalendar({ yearName: "", periods: PERIODS }, "2026-11-06").current?.id).toBe("mp1"); // last day belongs to the period
    expect(resolveCalendar({ yearName: "", periods: PERIODS }, "2026-11-09").current?.id).toBe("mp2"); // first day too
  });
  it("between periods there is no current period but a next one; before the year everything is upcoming", () => {
    const gap = resolveCalendar({ yearName: "", periods: PERIODS }, "2027-04-12");
    expect(gap.current).toBeNull();
    expect(gap.next?.id).toBe("mp4");
    expect(gap.daysUntilNext).toBe(7);
    expect(resolveCalendar({ yearName: "", periods: PERIODS }, "2026-08-01").periods.every(period => period.status === "upcoming")).toBe(true);
    expect(resolveCalendar(null, "2026-12-17").configured).toBe(false);
  });
  it("supports any number of periods and finds the period of a date", () => {
    const semesters = suggestPeriods("semesters", "2026-09-01", "2027-06-15");
    expect(semesters).toHaveLength(2);
    expect(semesters[0].startsOn).toBe("2026-09-01");
    expect(semesters[1].endsOn).toBe("2027-06-15");
    expect(semesters[1].startsOn > semesters[0].endsOn).toBe(true);
    expect(suggestPeriods("trimesters", "2026-09-01", "2027-06-15")).toHaveLength(3);
    expect(suggestPeriods("quarters", "2027-06-15", "2026-09-01")).toEqual([]);
    expect(periodOfDate(PERIODS, "2027-04-12")).toBeNull();
    expect(periodOfDate(PERIODS, "2027-04-19")?.id).toBe("mp4");
  });
  it("refuses overlapping, reversed, unnamed or incomplete periods with a reason the student can act on", () => {
    expect(calendarProblems(PERIODS)).toEqual([]);
    expect(calendarProblems([{ ...PERIODS[0], endsOn: "2026-11-10" }, PERIODS[1]]).join(" ")).toMatch(/overlap/);
    expect(calendarProblems([{ ...PERIODS[0], endsOn: "2026-09-01" }]).join(" ")).toMatch(/ends before it starts/);
    expect(calendarProblems([{ ...PERIODS[0], name: " " }]).join(" ")).toMatch(/needs a name/);
    expect(calendarProblems([{ ...PERIODS[0], startsOn: "2026-02-30" }]).join(" ")).toMatch(/enter both dates/);
  });
  it("Canvas terms become local-date periods in the student's time zone (no UTC shift)", () => {
    const periods = periodsFromTerms([{ id: "9", name: "Fall", startsAt: "2026-09-08T04:00:00Z", endsAt: "2027-01-30T04:59:59Z" }, { id: "x", name: "No dates", startsAt: null, endsAt: null }], "America/New_York");
    expect(periods).toEqual([{ id: "term-9", name: "Fall", startsOn: "2026-09-08", endsOn: "2027-01-29" }]);
  });
  it("reads a saved calendar, drops unreadable periods with a problem, and recognises a newer schema", () => {
    const { extra: _ignored, ...base } = emptyCalendar("2026-12-17T00:00:00Z");
    const good = parseAcademicCalendar({ ...base, periods: [...PERIODS, { id: "bad", name: "X", startsOn: "nope", endsOn: "2027-01-01" }], future: 1 });
    expect(good?.calendar.periods).toHaveLength(4);
    expect(good?.problems.length).toBe(1);
    expect(good?.calendar.extra).toEqual({ future: 1 });
    expect(parseAcademicCalendar({ ...emptyCalendar("x"), schemaVersion: 2 })?.future).toBe(true);
    expect(parseAcademicCalendar({ format: "something-else" })).toBeNull();
  });
});

// ---- Classification ---------------------------------------------------------------------------------------------------
const NOW = Date.parse("2026-12-17T17:00:00Z"); // 12:00 in New York
const TZ = "America/New_York";
const course = (id: string, extra: Partial<AcademicCourse> = {}): AcademicCourse => ({ id, code: id.toUpperCase(), name: "Course " + id, instructor: "Teacher " + id, termId: "t", color: "blue", progress: 0, source: "canvas", ...extra });
const work = (id: string, courseId: string, dueAt: string | null, extra: Partial<AcademicAssignment> = {}): AcademicAssignment => ({ id, courseId, title: "Work " + id, description: "", dueAt, pointsPossible: 10, priority: "normal", estimatedMinutes: 30, personalNotes: "", source: "canvas", updatedAt: "2026-12-01T00:00:00Z", ...extra });
function context(facts: Record<string, CourseworkFacts> = {}, periods: MarkingPeriod[] = PERIODS, courses: AcademicCourse[] = [course("eng"), course("old"), course("arch", { visibility: "archived" }), course("done", { officialState: "concluded" })]): CourseworkContext {
  return { now: NOW, timeZone: TZ, calendar: resolveCalendar({ yearName: "2026–2027", periods }, localDateOf(NOW, TZ)), courses: new Map(courses.map(item => [item.id, item])), facts: id => facts[id] };
}

describe("5.0.6.3 coursework classification", () => {
  it("an assignment due thousands of days ago is historical, never current workload, and never 'missing' by date alone", () => {
    const [ancient] = classifyCoursework([work("a", "old", "2019-03-04T04:59:00Z")], context());
    expect(ancient.scope).toBe("historical");
    expect(ancient.status).toBe("overdue");
    expect(needsActionNow(ancient)).toBe(false);
    expect(inRange(ancient, { kind: "current-period" }, context().calendar)).toBe(false);
    expect(inRange(ancient, { kind: "history" }, context().calendar)).toBe(true);
  });
  it("missing only when Canvas says so or the student marked it; past due without that is 'overdue' (not confirmed missing)", () => {
    const items = classifyCoursework([work("m", "eng", "2026-12-10T04:59:00Z"), work("o", "eng", "2026-12-10T04:59:00Z"), work("p", "eng", "2026-12-10T04:59:00Z", { source: "northstar", personalStatus: "missing" })], context({ m: { missing: true } }));
    expect(items.map(item => [item.status, item.certainty])).toEqual([["missing", "canvas"], ["overdue", "inferred"], ["missing", "personal"]]);
    expect(items.every(needsActionNow)).toBe(true);
  });
  it("submitted but ungraded is 'submitted' even when Canvas flags it late or past due; graded and excused are never open", () => {
    const items = classifyCoursework([
      work("s", "eng", "2026-12-10T04:59:00Z", { providerState: { status: "submitted", source: "canvas", observedAt: "2026-12-11T00:00:00Z" } }),
      work("g", "eng", "2026-12-10T04:59:00Z", { providerState: { status: "graded", source: "canvas", observedAt: "2026-12-11T00:00:00Z" } }),
      work("x", "eng", "2026-12-10T04:59:00Z"),
    ], context({ s: { late: true, missing: false }, x: { excused: true, missing: true } }));
    expect(items.map(item => item.status)).toEqual(["submitted", "graded", "excused"]);
    expect(items.some(needsActionNow)).toBe(false);
  });
  it("work without a due date is kept as 'undated' in current work; it is never discarded", () => {
    const [undated] = classifyCoursework([work("u", "eng", null)], context());
    expect(undated).toMatchObject({ status: "undated", scope: "current", dueDate: null, period: null });
    expect(inRange(undated, { kind: "current-period" }, context().calendar)).toBe(true);
  });
  it("work in an archived, hidden or concluded course is inactive, whatever its date; a course whose term ended before this year is historical", () => {
    const items = classifyCoursework([work("a", "arch", "2026-12-20T04:59:00Z"), work("c", "done", "2026-12-20T04:59:00Z"), work("t", "eng", null)], context({ t: { termEndsAt: "2025-06-20T04:00:00Z" } }));
    expect(items.map(item => item.scope)).toEqual(["inactive-course", "inactive-course", "historical"]);
  });
  it("uses the student's local date: 11:59 PM in New York is still that day, and a deadline later today is 'due today'", () => {
    const items = classifyCoursework([work("late", "eng", "2026-12-18T04:59:00Z"), work("today", "eng", "2026-12-17T22:00:00Z"), work("past", "eng", "2026-12-17T15:00:00Z")], context());
    expect(items[0].dueDate).toBe("2026-12-17");
    expect(items.map(item => item.status)).toEqual(["due-today", "due-today", "overdue"]);
    expect(formatLocalDate("2026-12-17")).toBe("Thursday, December 17, 2026");
    expect(formatLocalDate("2026-12-17", "short")).toBe("Thu, Dec 17, 2026");
  });
  it("assigns marking periods and scopes views to the current period, another period, the year or history", () => {
    const items = classifyCoursework([work("1", "eng", "2026-10-01T15:00:00Z"), work("2", "eng", "2026-12-20T15:00:00Z"), work("3", "eng", "2027-03-01T15:00:00Z"), work("4", "eng", "2018-01-01T15:00:00Z")], context());
    expect(items.map(item => item.period?.id ?? null)).toEqual(["mp1", "mp2", "mp3", null]);
    const calendar = context().calendar;
    expect(items.filter(item => inRange(item, { kind: "current-period" }, calendar)).map(item => item.assignment.id)).toEqual(["2", "3"]); // open future work stays visible
    expect(items.filter(item => inRange(item, { kind: "period", periodId: "mp1" }, calendar)).map(item => item.assignment.id)).toEqual(["1"]);
    expect(items.filter(item => inRange(item, { kind: "current-year" }, calendar))).toHaveLength(3);
    expect(items.filter(item => inRange(item, { kind: "previous-periods" }, calendar)).map(item => item.assignment.id)).toEqual(["1"]); // MP1 ended; 2018 is History
  });
  it("without marking periods the current term, or else a 120-day window, defines current work (marked inferred)", () => {
    const none = context({}, []);
    expect(currentWindow(none).basis).toBe("inferred");
    expect(currentWindow({ ...none, term: { startsAt: "2026-09-01T04:00:00Z", endsAt: "2027-01-31T04:00:00Z" } })).toEqual({ startsOn: "2026-09-01", basis: "term" });
    const [old] = classifyCoursework([work("o", "eng", "2026-06-01T15:00:00Z")], none);
    expect(old.scope).toBe("historical");
  });
  it("sorts, filters, searches and groups consistently", () => {
    const items = classifyCoursework([work("b", "eng", "2026-12-21T15:00:00Z", { title: "Essay draft" }), work("a", "eng", "2026-12-19T15:00:00Z", { title: "Lab report", description: "titration" }), work("c", "eng", null, { title: "Reading" }), work("m", "eng", "2026-12-12T15:00:00Z", { title: "Quiz" })], context({ m: { missing: true, updatedAt: "2026-12-16T00:00:00Z" } }));
    expect(sortCoursework(items, "due-asc").map(item => item.assignment.id)).toEqual(["m", "a", "b", "c"]);
    expect(sortCoursework(items, "due-desc").map(item => item.assignment.id)).toEqual(["b", "a", "m", "c"]);
    expect(sortCoursework(items, "missing-first")[0].assignment.id).toBe("m");
    expect(sortCoursework(items, "updated")[0].assignment.id).toBe("m");
    expect(items.filter(item => matchesFilter(item, { query: "titration" })).map(item => item.assignment.id)).toEqual(["a"]);
    expect(items.filter(item => matchesFilter(item, { statuses: ["missing"] }))).toHaveLength(1);
    expect(items.filter(item => matchesFilter(item, { dueFrom: "2026-12-19", dueTo: "2026-12-20" })).map(item => item.assignment.id)).toEqual(["a"]);
    const groups = groupCoursework(sortCoursework(items, "due-desc"), "date");
    expect(groups.map(group => group.label)).toEqual(["Monday, December 21, 2026", "Saturday, December 19, 2026", "Saturday, December 12, 2026", "No due date"]);
    expect(items.find(item => item.assignment.id === "m")?.recentlyUpdated).toBe(true);
  });
  it("summaries count only what the caller scoped, with this week = today and the next six days", () => {
    const items = classifyCoursework([work("t", "eng", "2026-12-18T04:59:00Z"), work("w", "eng", "2026-12-23T15:00:00Z"), work("n", "eng", "2026-12-30T15:00:00Z"), work("m", "eng", "2026-12-01T15:00:00Z"), work("h", "eng", "2017-01-01T15:00:00Z")], context({ m: { missing: true } }));
    const current = items.filter(item => item.scope === "current");
    expect(summarizeCoursework(current, "2026-12-17")).toMatchObject({ total: 4, missing: 1, dueToday: 1, dueThisWeek: 2, upcoming: 3, historical: 0 });
    expect(summarizeCoursework(items, "2026-12-17").historical).toBe(1);
  });
});

describe("5.0.6.3 time-scoped active planning", () => {
  it("drops historical and inactive assignments from active planning, keeps current and undated ones, and changes nothing else", () => {
    const assignments = [work("cur", "eng", "2026-12-20T15:00:00Z"), work("old", "old", "2019-01-01T15:00:00Z"), work("und", "eng", null)];
    const items = new Map(classifyCoursework(assignments, context()).map(item => [item.assignment.id, item]));
    const view = { assignments, courses: [], events: [{ id: "e" }] } as unknown as Parameters<typeof scopeToCurrentWork>[0];
    const scoped = scopeToCurrentWork(view, items);
    expect(scoped.assignments.map(item => item.id)).toEqual(["cur", "und"]);
    expect(scoped.events).toBe(view.events);
    expect(view.assignments).toHaveLength(3); // the full view is untouched: history stays reachable
    const allCurrent = scopeToCurrentWork({ ...view, assignments: [assignments[0]] }, items);
    expect(allCurrent.assignments).toEqual([assignments[0]]);
  });
});

describe("5.0.6.3 Missing Work and Coursework Status cards", () => {
  const assignments = [
    work("cm", "eng", "2026-12-10T15:00:00Z"), // Canvas missing, MP2
    work("od", "eng", "2026-12-11T15:00:00Z"), // overdue, not confirmed, MP2
    work("p1", "eng", "2026-10-20T15:00:00Z"), // overdue, MP1
    work("sb", "eng", "2026-12-09T15:00:00Z", { providerState: { status: "submitted", source: "canvas", observedAt: "2026-12-09T16:00:00Z" } }),
    work("ex", "eng", "2026-12-09T15:00:00Z"),
    work("old", "old", "2018-02-01T15:00:00Z"), // historical: never counted
    work("up", "eng", "2026-12-21T15:00:00Z"),
  ];
  const ctxFor = (periods = PERIODS): WidgetContext => {
    const cc = context({ cm: { missing: true }, ex: { excused: true } }, periods);
    const view = { assignments, courses: [course("eng"), course("old")] } as unknown as WidgetContext["view"];
    return { view, fullView: view, index: {} as WidgetContext["index"], now: NOW, timeZone: TZ, coursework: classifyCoursework(assignments, cc), period: cc.calendar };
  };
  it("counts missing and overdue separately in the current marking period, excluding submitted, excused and historical work", () => {
    const data = missingWork(ctxFor(), "period", "all", 5);
    expect(data).toMatchObject({ label: "Marking Period 2", missing: 1, confirmedByCanvas: 1, overdue: 1, awaitingGrade: 1, total: 2 });
    expect(data.items.map(item => item.assignment.id)).toEqual(["cm", "od"]);
    expect(data.courses).toMatchObject([{ id: "eng", total: 2 }]);
    expect(missingWork(ctxFor(), "current", "all", 5)).toMatchObject({ label: "Current work", overdue: 2, total: 3 });
  });
  it("falls back to all current work when no marking period is current", () => {
    expect(missingWork(ctxFor([]), "period", "all", 5)).toMatchObject({ label: "Current work", total: 3 });
  });
  it("the status card separates missing from overdue and never counts history", () => {
    expect(courseworkStatus(ctxFor())).toMatchObject({ missing: 1, overdue: 2, attention: 3, upcoming: 1 });
  });
});

describe("5.0.6.3 academic calendar persistence", () => {
  let map: Map<string, string>;
  const localStorage = { getItem: (key: string) => map.get(key) ?? null, setItem: (key: string, value: string) => { map.set(key, value); }, removeItem: (key: string) => { map.delete(key); } };
  beforeEach(() => { map = new Map(); vi.stubGlobal("window", { localStorage }); });
  afterEach(() => vi.unstubAllGlobals());
  it("saves as a new revision, reads back, refuses to overwrite another tab's newer save, and keeps a newer schema", () => {
    const first = loadAcademicCalendar("2026-12-17T00:00:00Z");
    expect(first.status).toBe("new");
    const saved = saveAcademicCalendar({ ...first.calendar, periods: PERIODS, yearName: "2026–2027" }, first.calendar.revision, "2026-12-17T01:00:00Z");
    expect(saved).toMatchObject({ ok: true });
    expect(loadAcademicCalendar().calendar.periods).toHaveLength(4);
    expect(saveAcademicCalendar({ ...first.calendar, periods: [] }, 0)).toMatchObject({ ok: false, reason: "newer-elsewhere" });
    localStorage.setItem(ACADEMIC_CALENDAR_KEY, JSON.stringify({ ...emptyCalendar("x"), schemaVersion: 2, periods: PERIODS }));
    expect(loadAcademicCalendar().status).toBe("future");
    expect(saveAcademicCalendar({ ...first.calendar, periods: [] }, 99)).toEqual({ ok: false, reason: "future" });
  });
  it("keeps unreadable saved text aside instead of overwriting it", () => {
    localStorage.setItem(ACADEMIC_CALENDAR_KEY, "{not json");
    expect(loadAcademicCalendar().status).toBe("recovered");
    expect(localStorage.getItem(ACADEMIC_CALENDAR_UNREADABLE_KEY)).toBe("{not json");
  });
});

describe("5.0.6.4 status vocabulary, urgency and period progress", () => {
  it("open work due within three days is Due Soon; later is Upcoming; the label set is the shared vocabulary", () => {
    const items = classifyCoursework([work("t", "eng", "2026-12-17T22:00:00Z"), work("s1", "eng", "2026-12-18T15:00:00Z"), work("s3", "eng", "2026-12-20T15:00:00Z"), work("u", "eng", "2026-12-21T15:00:00Z")], context());
    expect(items.map(item => item.status)).toEqual(["due-today", "due-soon", "due-soon", "upcoming"]);
  });
  it("says where every status comes from: Canvas, the student, demo data or NORTHSTAR's reading of the due date", () => {
    const items = classifyCoursework([
      work("c", "eng", "2026-12-10T15:00:00Z"), work("p", "eng", "2026-12-10T15:00:00Z", { personalStatus: "missing", source: "northstar" }),
      work("o", "eng", "2026-12-10T15:00:00Z"), work("d", "eng", "2026-12-10T15:00:00Z", { source: "demo", providerState: { status: "graded", source: "demo", observedAt: "2026-12-11T00:00:00Z" } }),
    ], context({ c: { missing: true } }));
    expect(items.map(statusSource)).toEqual(["Canvas", "Yours", "Due date", "Demo"]);
  });
  it("most urgent: missing, overdue (oldest first), due today, due soon, upcoming, undated, then finished work", () => {
    const items = classifyCoursework([work("up", "eng", "2026-12-28T15:00:00Z"), work("od2", "eng", "2026-12-14T15:00:00Z"), work("m", "eng", "2026-12-15T15:00:00Z"), work("od1", "eng", "2026-12-01T15:00:00Z"), work("nd", "eng", null), work("ds", "eng", "2026-12-19T15:00:00Z")], context({ m: { missing: true } }));
    expect(sortCoursework(items, "urgent").map(item => item.assignment.id)).toEqual(["m", "od1", "od2", "ds", "up", "nd"]);
  });
  it("Canvas due-date changes and records Canvas stopped returning become facts (never deleted)", () => {
    const record = (lifecycle: string) => ({ record: { lifecycle, fields: { unlockAt: null, providerUpdatedAt: null } }, submission: null, history: [{ at: "2026-12-16T10:00:00Z", kind: "changed", fields: ["dueAt"], detail: { dueAt: { from: "2026-12-12T04:59:00Z", to: "2026-12-19T04:59:00Z" } } }] });
    const index = { assignments: new Map([["a", record("active")], ["b", record("unavailable")]]), courses: new Map() } as unknown as Parameters<typeof factsFromIndex>[0];
    const facts = factsFromIndex(index, [work("a", "eng", null), work("b", "eng", null)]);
    expect(facts("a")).toMatchObject({ dueChange: { at: "2026-12-16T10:00:00Z", from: "2026-12-12T04:59:00Z", to: "2026-12-19T04:59:00Z" }, unavailable: false });
    expect(facts("b")?.unavailable).toBe(true);
  });
  it("marking-period progress counts only the current period's dated current work", () => {
    const assignments = [
      work("f1", "eng", "2026-12-01T15:00:00Z", { providerState: { status: "graded", source: "canvas", observedAt: "2026-12-02T00:00:00Z" } }),
      work("m", "eng", "2026-12-05T15:00:00Z"), work("o", "eng", "2026-12-06T15:00:00Z"), work("u", "eng", "2026-12-21T15:00:00Z"),
      work("mp1", "eng", "2026-10-01T15:00:00Z"), work("nd", "eng", null), work("h", "old", "2019-01-01T15:00:00Z"),
    ];
    const cc = context({ m: { missing: true } });
    const view = { assignments, courses: [course("eng"), course("old")] } as unknown as WidgetContext["view"];
    const ctx: WidgetContext = { view, fullView: view, index: {} as WidgetContext["index"], now: NOW, timeZone: TZ, coursework: classifyCoursework(assignments, cc), period: cc.calendar };
    expect(periodWork(ctx)).toEqual({ total: 4, finished: 1, missing: 1, overdue: 1, open: 1, percent: 25 });
    expect(periodWork({ ...ctx, period: context({}, []).calendar })).toBeNull();
    // Canvas's own missing flag ranks first in the Priority Queue; past due alone is overdue.
    // (The dashboard's view is active planning, which never contains historical work.)
    const current = { ...ctx, view: { ...view, assignments: assignments.filter(item => item.id !== "h") } };
    expect(priorityQueue(current, "all", 3).map(row => [row.id, row.flag])).toEqual([["m", "missing"], ["mp1", "overdue"], ["o", "overdue"]]);
  });
});

