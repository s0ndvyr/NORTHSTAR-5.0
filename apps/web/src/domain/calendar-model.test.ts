import { describe, expect, it } from "vitest";
import type { AcademicEvent, AcademicSnapshot } from "./academic";
import {
  createAcademicEvent, createAssignment, deleteAcademicEvent, createCourse, editEventOccurrence, initialSnapshot, isAcademicSnapshot, restoreEventOccurrence,
  setCourseVisibility, skipEventOccurrence, updateAcademicEvent, updateAssignment, updateAssignmentStatus, type AcademicEventInput,
} from "./academic-repository";
import {
  buildCalendarItems, compactDay, deadlinePressure, detectConflicts, eventOccurrences, itemsOnDate, layoutTimed, shiftAnchor, suggestSlot, viewRange,
  type CalendarItem,
} from "./calendar-model";
import { addMonths, dateKeyOf, wallTime, wallTimeToInstant } from "./timezone";

const NY = "America/New_York";
const iso = (ms: number) => new Date(ms).toISOString();

describe("time zones and daylight saving (timezone.ts)", () => {
  it("converts wall times to instants in the event's zone, including both 2026 transitions", () => {
    expect(iso(wallTimeToInstant("2026-12-02", 9, 0, NY))).toBe("2026-12-02T14:00:00.000Z"); // EST
    expect(iso(wallTimeToInstant("2026-07-01", 9, 0, NY))).toBe("2026-07-01T13:00:00.000Z"); // EDT
    // Spring forward (2026-03-08 02:00 does not exist): 02:30 moves forward by the gap to 03:30 EDT.
    expect(iso(wallTimeToInstant("2026-03-08", 2, 30, NY))).toBe("2026-03-08T07:30:00.000Z");
    // Fall back (2026-11-01 01:30 happens twice): the earlier instant (EDT).
    expect(iso(wallTimeToInstant("2026-11-01", 1, 30, NY))).toBe("2026-11-01T05:30:00.000Z");
  });

  it("dates an instant in the viewer's zone, not in UTC (an evening in New York is still the same day there)", () => {
    const instant = Date.parse("2026-12-02T03:09:16Z");
    expect(dateKeyOf(instant, NY)).toBe("2026-12-01");
    expect(dateKeyOf(instant, "UTC")).toBe("2026-12-02");
    expect(addMonths("2026-01-31", 1)).toBeNull();
    expect(addMonths("2026-01-31", 2)).toBe("2026-03-31");
  });
});

const baseEvent = (patch: Partial<AcademicEvent> = {}): AcademicEvent => ({
  id: "event-1", title: "Biology lecture", kind: "class", startsAt: "2026-10-26T13:00:00.000Z", endsAt: "2026-10-26T14:15:00.000Z",
  notes: "", source: "northstar", updatedAt: "2026-10-01T00:00:00.000Z", timeZone: NY, ...patch,
});

describe("recurring personal events (series, exceptions, one-occurrence edits)", () => {
  it("a weekly Mon/Wed 9:00 class stays at 9:00 local time across the daylight-saving change", () => {
    const occurrences = eventOccurrences(baseEvent({ recurrence: { frequency: "weekly", interval: 1, byWeekday: [1, 3], until: "2026-11-11" } }), NY);
    expect(occurrences.map(item => item.key)).toEqual(["2026-10-26", "2026-10-28", "2026-11-02", "2026-11-04", "2026-11-09", "2026-11-11"]);
    for (const item of occurrences) {
      expect(wallTime(item.start, NY)).toEqual({ hour: 9, minute: 0 });
      expect(item.end - item.start).toBe(75 * 60_000);
    }
    expect(iso(occurrences[0].start)).toBe("2026-10-26T13:00:00.000Z"); // EDT
    expect(iso(occurrences[2].start)).toBe("2026-11-02T14:00:00.000Z"); // EST after 1 November
  });

  it("supports daily intervals, counts, skipped occurrences and one-occurrence changes without copying the series", () => {
    const event = baseEvent({
      recurrence: { frequency: "daily", interval: 2, count: 5 }, exceptions: ["2026-10-28"],
      overrides: { "2026-10-30": { startsAt: "2026-10-30T18:00:00.000Z", endsAt: "2026-10-30T19:00:00.000Z", title: "Moved lecture" } },
    });
    const occurrences = eventOccurrences(event, NY);
    // count includes the skipped occurrence (as in iCalendar), so four remain.
    expect(occurrences.map(item => item.key)).toEqual(["2026-10-26", "2026-10-30", "2026-11-01", "2026-11-03"]);
    expect(occurrences[1]).toMatchObject({ title: "Moved lecture", overridden: true, start: Date.parse("2026-10-30T18:00:00.000Z") });
  });

  it("monthly series skip months that lack the day; every series is bounded", () => {
    const occurrences = eventOccurrences(baseEvent({ startsAt: "2026-01-31T14:00:00.000Z", endsAt: "2026-01-31T15:00:00.000Z", recurrence: { frequency: "monthly", interval: 1, until: "2026-06-30" } }), NY);
    expect(occurrences.map(item => item.key)).toEqual(["2026-01-31", "2026-03-31", "2026-05-31"]);
    expect(eventOccurrences(baseEvent({ recurrence: { frequency: "daily", interval: 1, count: 400 } }), NY)).toHaveLength(400);
  });

  it("repository commands edit or skip one occurrence, restore it, and refuse read-only and invalid series", () => {
    let snapshot = initialSnapshot();
    const input: AcademicEventInput = { title: "Weekly study block", kind: "study", startsAt: "2026-10-26T20:00:00.000Z", endsAt: "2026-10-26T21:00:00.000Z", notes: "", timeZone: NY, recurrence: { frequency: "weekly", interval: 1, until: "2026-12-14" } };
    snapshot = createAcademicEvent(snapshot, input);
    const event = snapshot.events!.find(item => item.title === "Weekly study block")!;
    expect(isAcademicSnapshot(snapshot)).toBe(true);
    const edited = editEventOccurrence(snapshot, event.id, "2026-11-02", { startsAt: "2026-11-02T22:00:00.000Z", endsAt: "2026-11-02T23:00:00.000Z" });
    expect(edited.events!.find(item => item.id === event.id)!.overrides).toEqual({ "2026-11-02": { startsAt: "2026-11-02T22:00:00.000Z", endsAt: "2026-11-02T23:00:00.000Z" } });
    expect(edited.events).toHaveLength(snapshot.events!.length); // still ONE record
    const skipped = skipEventOccurrence(edited, event.id, "2026-11-02");
    const series = skipped.events!.find(item => item.id === event.id)!;
    expect(series.exceptions).toEqual(["2026-11-02"]);
    expect(series.overrides).toBeUndefined();
    expect(isAcademicSnapshot(skipped)).toBe(true);
    expect(restoreEventOccurrence(skipped, event.id, "2026-11-02").events!.find(item => item.id === event.id)!.exceptions).toBeUndefined();
    // Ending the series clears its exceptions; the event stays valid.
    const single = updateAcademicEvent(skipped, event.id, { recurrence: undefined });
    expect(single.events!.find(item => item.id === event.id)).not.toHaveProperty("exceptions");
    expect(isAcademicSnapshot(single)).toBe(true);
    // Invalid series are refused: unbounded, no time zone, weekdays on a daily series.
    expect(createAcademicEvent(snapshot, { ...input, recurrence: { frequency: "weekly", interval: 1 } as never })).toBe(snapshot);
    expect(createAcademicEvent(snapshot, { ...input, timeZone: undefined })).toBe(snapshot);
    expect(createAcademicEvent(snapshot, { ...input, recurrence: { frequency: "daily", interval: 1, count: 3, byWeekday: [1] } })).toBe(snapshot);
    expect(createAcademicEvent(snapshot, { ...input, recurrence: { frequency: "daily", interval: 1, count: 3, until: "2026-12-01" } })).toBe(snapshot);
    expect(createAcademicEvent(snapshot, { ...input, recurrence: undefined, exceptions: ["2026-11-02"] })).toBe(snapshot);
    // 5.0.4 (universal event editing): a demo event is a local record and is edited in place; it keeps its id and origin.
    const demo = snapshot.events!.find(item => item.source === "demo")!;
    expect(updateAcademicEvent(snapshot, demo.id, { title: "x" }).events!.find(item => item.id === demo.id)).toMatchObject({ title: "x", source: "demo" });
  });

  it("all-day events keep their dates whatever the viewer's zone; timed all-day flags are validated", () => {
    let snapshot = initialSnapshot();
    snapshot = createAcademicEvent(snapshot, { title: "Reading day", kind: "personal", startsAt: "2026-12-05T05:00:00.000Z", endsAt: "2026-12-07T05:00:00.000Z", notes: "", allDay: true, startDate: "2026-12-05", endDate: "2026-12-06", timeZone: NY });
    expect(isAcademicSnapshot(snapshot)).toBe(true);
    for (const viewer of ["Pacific/Auckland", "America/Los_Angeles", "UTC"]) {
      const items = buildCalendarItems(snapshot, { viewerTimeZone: viewer, now: Date.parse("2026-12-01T12:00:00Z") });
      const dates = ["2026-12-04", "2026-12-05", "2026-12-06", "2026-12-07"].filter(key => itemsOnDate(items, key, viewer).some(item => item.title === "Reading day"));
      expect(dates).toEqual(["2026-12-05", "2026-12-06"]);
    }
    expect(createAcademicEvent(initialSnapshot(), { title: "x", kind: "personal", startsAt: "2026-12-05T05:00:00.000Z", endsAt: "2026-12-06T05:00:00.000Z", notes: "", allDay: true })).toEqual(initialSnapshot());
  });
});

// The demo seed's assignments and events are dated relative to the real current date (demo-data.ts), so they must not
// share this fixture with fixed dates: on 2026-12-07 the demo "Problem set 08" (due in three days) fell on 2026-12-10
// and made the heavy-day count 4. The fixture keeps the seed's term and courses and drops only the clock-relative items.
function world(): AcademicSnapshot {
  let snapshot = createCourse({ ...initialSnapshot(), assignments: [], events: [] }, { code: "CAL 101", name: "Calendar Lab", instructor: "Dr. Time", color: "blue", progress: 0 });
  const courseId = snapshot.courses.find(course => course.code === "CAL 101")!.id;
  for (const [title, dueAt] of [["Essay A", "2026-12-10T22:00:00.000Z"], ["Essay B", "2026-12-10T23:00:00.000Z"], ["Essay C", "2026-12-10T23:30:00.000Z"]] as const) {
    snapshot = createAssignment(snapshot, { courseId, title, description: "", dueAt, pointsPossible: 10, priority: "normal", estimatedMinutes: 30, personalNotes: "" });
  }
  return snapshot;
}

describe("assignment deadlines are projections (never copies)", () => {
  it("one deadline item per assignment; the target is separate; due-date changes and completion flow through at once", () => {
    let snapshot = world();
    const essay = snapshot.assignments.find(item => item.title === "Essay A")!;
    snapshot = updateAssignment(snapshot, essay.id, { personalTargetAt: "2026-12-08T22:00:00.000Z" });
    const items = buildCalendarItems(snapshot, { viewerTimeZone: NY, now: Date.parse("2026-12-01T12:00:00Z") });
    expect(items.filter(item => item.sourceId === essay.id).map(item => item.kind).sort()).toEqual(["deadline", "target"]);
    expect(snapshot.events!.some(event => event.assignmentId === essay.id && event.title === "Essay A")).toBe(false);
    const moved = updateAssignment(snapshot, essay.id, { dueAt: "2026-12-12T22:00:00.000Z" });
    expect(buildCalendarItems(moved, { viewerTimeZone: NY }).find(item => item.key === "deadline:" + essay.id)!.start).toBe(Date.parse("2026-12-12T22:00:00.000Z"));
    const done = updateAssignmentStatus(moved, essay.id, "completed");
    const doneItems = buildCalendarItems(done, { viewerTimeZone: NY });
    expect(doneItems.find(item => item.key === "deadline:" + essay.id)).toMatchObject({ finished: true, stateText: "Completed by you" });
    expect(doneItems.some(item => item.key === "target:" + essay.id)).toBe(false);
  });

  it("archived courses leave the default calendar but stay available as history", () => {
    const snapshot = world();
    const courseId = snapshot.courses.find(course => course.code === "CAL 101")!.id;
    const archived = setCourseVisibility(snapshot, courseId, "archived");
    expect(buildCalendarItems(archived, { viewerTimeZone: NY }).some(item => item.courseId === courseId)).toBe(false);
    expect(buildCalendarItems(archived, { viewerTimeZone: NY, includeArchived: true }).filter(item => item.courseId === courseId)).toHaveLength(3);
  });

  // 5.0.4 owner requirement (universal event editing, from the 5.0.3 iPad review): every calendar item has an editing
  // pathway. Local events (yours and the demo's) are edited directly; deadlines go through their assignment; Canvas
  // events take a personal adjustment (calendar-event-adjustment.test.ts). Before 5.0.4, demo events were read-only.
  it("every item has an editing pathway: local events directly, deadlines through the assignment", () => {
    const items = buildCalendarItems(initialSnapshot(), { viewerTimeZone: NY });
    expect(items.length).toBeGreaterThan(0);
    for (const entry of items) expect(["direct", "adjust", "assignment"]).toContain(entry.editPath);
    const demo = items.filter(entry => entry.source === "demo" && entry.kind !== "deadline" && entry.kind !== "target");
    expect(demo.length).toBeGreaterThan(0);
    expect(demo.every(entry => !entry.readOnly && entry.editPath === "direct")).toBe(true);
    expect(items.filter(entry => entry.kind === "deadline").every(entry => entry.editPath === "assignment" && entry.readOnly)).toBe(true);
    const withPersonal = createAcademicEvent(initialSnapshot(), { title: "Mine", kind: "personal", startsAt: "2026-12-03T15:00:00.000Z", endsAt: "2026-12-03T16:00:00.000Z", notes: "" });
    expect(buildCalendarItems(withPersonal, { viewerTimeZone: NY }).find(entry => entry.title === "Mine")).toMatchObject({ readOnly: false, editPath: "direct" });
    // A demo event is edited in place (it is a local record), keeping its identity and origin; nothing is duplicated.
    const demoEvent = initialSnapshot().events!.find(event => event.source === "demo")!;
    const edited = updateAcademicEvent(initialSnapshot(), demoEvent.id, { title: "Renamed lecture", location: "Room 5", reminderMinutes: 15 });
    expect(edited.events!.filter(event => event.id === demoEvent.id)).toEqual([expect.objectContaining({ title: "Renamed lecture", location: "Room 5", reminderMinutes: 15, source: "demo" })]);
    expect(edited.events).toHaveLength(initialSnapshot().events!.length);
    // Deleting stays limited to your own events: seeded demo events cannot be deleted (unchanged since 5.0.0).
    expect(deleteAcademicEvent(edited, demoEvent.id)).toBe(edited);
  });
});

const item = (key: string, kind: CalendarItem["kind"], start: string, end: string, extra: Partial<CalendarItem> = {}): CalendarItem => ({
  key, sourceId: key, series: false, overridden: false, kind, title: key, start: Date.parse(start), end: Date.parse(end), allDay: false,
  point: kind === "deadline" || kind === "target", source: "northstar", readOnly: false, editPath: "direct", adjusted: false, adjustmentOutdated: false, priority: { deadline: 2, exam: 1, class: 3, institution: 4, "office-hours": 5, study: 6, personal: 7, reminder: 8, target: 9 }[kind],
  stateText: kind, finished: false, attention: false, notes: "", invalidRange: false, ...extra,
});

describe("crowded days: many events on one day, nothing dropped", () => {
  const day = Array.from({ length: 12 }, (_, index) => item("e" + index, (["class", "study", "personal", "reminder", "deadline", "exam"] as const)[index % 6], "2026-12-03T1" + (index % 10) + ":00:00.000Z", "2026-12-03T1" + (index % 10) + ":45:00.000Z"));

  it("compact cells show the most important first and count every other item exactly", () => {
    const { visible, more, total } = compactDay(day, 3);
    expect(total).toBe(12);
    expect(visible.map(entry => entry.kind)).toEqual(["exam", "exam", "deadline"]);
    expect(new Set([...visible, ...more].map(entry => entry.key))).toEqual(new Set(day.map(entry => entry.key)));
  });

  it("the time grid places the most important overlapping items side by side and puts the rest in a +N chip, never hiding one", () => {
    const overlapping = ["exam", "class", "study", "personal", "office-hours"].map((kind, index) => item("o" + index, kind as CalendarItem["kind"], "2026-12-03T15:00:00.000Z", "2026-12-03T16:00:00.000Z"));
    const separate = item("later", "study", "2026-12-03T18:00:00.000Z", "2026-12-03T19:00:00.000Z");
    const { placed, overflow } = layoutTimed([...overlapping, separate], Date.parse("2026-12-03T12:00:00Z"), Date.parse("2026-12-04T03:00:00Z"), 3);
    const shown = [...placed.map(entry => entry.item.key), ...overflow.flatMap(chip => chip.items.map(entry => entry.key))];
    expect(shown.sort()).toEqual([...overlapping, separate].map(entry => entry.key).sort());
    expect(new Set(shown).size).toBe(shown.length);
    expect(placed.filter(entry => entry.item.start === overlapping[0].start).map(entry => entry.item.kind)).toEqual(["exam", "class"]);
    expect(overflow).toHaveLength(1);
    expect(overflow[0].items.map(entry => entry.kind)).toEqual(["office-hours", "study", "personal"]);
    expect(placed.find(entry => entry.item.key === "later")).toMatchObject({ column: 0, columns: 1 });
  });

  it("a cross-midnight event appears on both dates", () => {
    const night = item("night", "study", "2026-12-04T04:00:00.000Z", "2026-12-04T06:00:00.000Z"); // 23:00–01:00 in New York
    expect(itemsOnDate([night], "2026-12-03", NY)).toHaveLength(1);
    expect(itemsOnDate([night], "2026-12-04", NY)).toHaveLength(1);
  });
});

describe("conflicts and suggestions (never automatic)", () => {
  it("classifies overlaps; deadlines, targets and reminders never count as overlaps", () => {
    const conflicts = detectConflicts([
      item("class", "class", "2026-12-03T15:00:00.000Z", "2026-12-03T16:00:00.000Z"),
      item("study", "study", "2026-12-03T15:30:00.000Z", "2026-12-03T16:30:00.000Z"),
      item("dinner", "personal", "2026-12-03T22:00:00.000Z", "2026-12-03T23:00:00.000Z"),
      item("canvas", "institution", "2026-12-03T22:30:00.000Z", "2026-12-03T23:30:00.000Z", { source: "canvas", readOnly: true }),
      item("due", "deadline", "2026-12-03T15:30:00.000Z", "2026-12-03T15:30:00.000Z"),
      item("ping", "reminder", "2026-12-03T15:10:00.000Z", "2026-12-03T15:20:00.000Z"),
    ]);
    expect(conflicts.map(conflict => [conflict.kind, ...conflict.items.map(entry => entry.key)])).toEqual([
      ["study-over-fixed", "class", "study"],
      ["personal-vs-provider", "dinner", "canvas"],
    ]);
    expect(detectConflicts([item("bad", "institution", "2026-12-03T15:00:00.000Z", "2026-12-03T15:00:00.000Z", { invalidRange: true, point: true })])[0].kind).toBe("invalid-range");
  });

  it("suggests the earliest free slot of the same length and changes nothing itself", () => {
    const items = [
      item("class", "class", "2026-12-03T13:00:00.000Z", "2026-12-03T15:00:00.000Z"),
      item("study", "study", "2026-12-03T14:00:00.000Z", "2026-12-03T15:00:00.000Z"),
    ];
    const frozen = JSON.stringify(items);
    const slot = suggestSlot(items[1], items, NY, { startHour: 8, endHour: 22 });
    expect(iso(slot!)).toBe("2026-12-03T15:00:00.000Z"); // 10:00 in New York, right after the class
    expect(JSON.stringify(items)).toBe(frozen);
    expect(suggestSlot({ ...items[1], readOnly: true }, items, NY)).toBeNull();
  });

  it("reports deadline pressure: three deadlines on one date, and a target after the due date", () => {
    let snapshot = world();
    const essay = snapshot.assignments.find(item => item.title === "Essay B")!;
    snapshot = updateAssignment(snapshot, essay.id, { personalTargetAt: "2026-12-11T15:00:00.000Z" });
    const pressure = deadlinePressure(snapshot, NY);
    expect(pressure.find(entry => entry.kind === "heavy-day")).toMatchObject({ date: "2026-12-10", message: "3 deadlines on one day" });
    expect(pressure.find(entry => entry.kind === "target-after-due")!.assignmentIds).toEqual([essay.id]);
  });
});

describe("view ranges", () => {
  const term = { startsAt: "2026-08-24T00:00:00", endsAt: "2026-12-18T23:59:59" };
  it("week starts on Sunday; month and semester show whole weeks; navigation keeps a sensible anchor", () => {
    expect(viewRange("week", "2026-12-02", term, NY)).toMatchObject({ start: "2026-11-29", end: "2026-12-05" });
    const month = viewRange("month", "2026-12-02", term, NY);
    expect([month.start, month.end, month.days.length % 7]).toEqual(["2026-11-29", "2027-01-02", 0]);
    const semester = viewRange("semester", "2026-12-02", term, NY);
    expect(semester.days.length % 7).toBe(0);
    expect(semester.days[0] <= "2026-08-24" && semester.days.at(-1)! >= "2026-12-18").toBe(true);
    expect(shiftAnchor("month", "2026-01-31", 1)).toBe("2026-02-01");
    expect(shiftAnchor("day", "2026-12-31", 1)).toBe("2027-01-01");
  });
});
