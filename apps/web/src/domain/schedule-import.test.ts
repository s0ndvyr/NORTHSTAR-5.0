import { describe, expect, it } from "vitest";
import { closuresFrom, datesWithPeriods, normaliseTime, parseCsv, parseIcs, periodsFromDate, reviewAgainst, reviewExceptions, rowsToPeriods, suggestMapping } from "./schedule-import";

let n = 0;
const id = (prefix: string) => `${prefix}-${++n}`;
const ICS = [
  "BEGIN:VCALENDAR", "VERSION:2.0",
  "BEGIN:VEVENT", "UID:1", "DTSTART;TZID=America/New_York:20260105T080000", "DTEND;TZID=America/New_York:20260105T090000", "SUMMARY:Biology", "LOCATION:S-104", "END:VEVENT",
  "BEGIN:VEVENT", "UID:2", "DTSTART:20260105T163000Z", "DTEND:20260105T170000Z", "SUMMARY:Lunch", "END:VEVENT",
  "BEGIN:VEVENT", "UID:3", "DTSTART;VALUE=DATE:20260119", "DTEND;VALUE=DATE:20260120", "SUMMARY:MLK Day", "END:VEVENT",
  "BEGIN:VEVENT", "UID:4", "DTSTART;VALUE=DATE:20260216", "DTEND;VALUE=DATE:20260221", "SUMMARY:Winter break", "END:VEVENT",
  "BEGIN:VEVENT", "UID:5", "DTSTART:20260106T080000", "DTEND:20260106T093000", "SUMMARY:English\\, Period 1", "RRULE:FREQ=WEEKLY", "END:VEVENT",
  "BEGIN:VEVENT", "UID:6", "SUMMARY:no start", "END:VEVENT",
  "END:VCALENDAR",
].join("\r\n");

describe("schedule import", () => {
  it("normalises times and refuses to guess", () => {
    expect(["8:05", "08:05", "8:05 AM", "1:30pm", "12:00 PM", "12:15 am", "13:30"].map(normaliseTime)).toEqual(["08:05", "08:05", "08:05", "13:30", "12:00", "00:15", "13:30"]);
    expect(["8", "25:00", "13:00 pm", "noon", ""].map(normaliseTime)).toEqual([null, null, null, null, null]);
  });

  it("reads ICS events: zoned, UTC and floating times, all-day closures with exclusive ends, escapes and repeats", () => {
    const { events, problems } = parseIcs(ICS, "America/New_York");
    expect(events.find(e => e.uid === "1")).toMatchObject({ date: "2026-01-05", start: "08:00", end: "09:00", summary: "Biology", location: "S-104" });
    expect(events.find(e => e.uid === "2")).toMatchObject({ date: "2026-01-05", start: "11:30", end: "12:00" }); // 16:30Z is 11:30 New York
    expect(events.find(e => e.uid === "3")).toMatchObject({ allDay: true, date: "2026-01-19", endDate: "2026-01-19" });
    expect(events.find(e => e.uid === "4")).toMatchObject({ date: "2026-02-16", endDate: "2026-02-20" });
    expect(events.find(e => e.uid === "5")).toMatchObject({ summary: "English, Period 1", recurring: true });
    expect(problems.join(" ")).toMatch(/1 event without a readable start date was left out/);
    expect(problems.join(" ")).toMatch(/repeat/);
    expect(parseIcs("hello", "UTC").problems).toEqual(["This is not an iCalendar (.ics) file."]);
  });

  it("proposes the periods of a chosen date and all-day days as candidate closures", () => {
    const { events } = parseIcs(ICS, "America/New_York");
    expect(datesWithPeriods(events)).toEqual([{ date: "2026-01-05", count: 2 }, { date: "2026-01-06", count: 1 }]);
    expect(periodsFromDate(events, "2026-01-05", id).map(p => [p.name, p.kind, p.start, p.end, p.room])).toEqual([["Biology", "class", "08:00", "09:00", "S-104"], ["Lunch", "lunch", "11:30", "12:00", undefined]]);
    expect(closuresFrom(events, id).map(c => [c.label, c.startsOn, c.endsOn, c.kind])).toEqual([["MLK Day", "2026-01-19", "2026-01-19", "holiday"], ["Winter break", "2026-02-16", "2026-02-20", "holiday"]]);
  });

  it("reads CSV with quotes, suggests a mapping, and reports each bad row without applying it", () => {
    const csv = 'Day,Period,Start,End,Room,Teacher\r\nA,"Biology, Honors",8:00 AM,9:00 AM,S-104,Dr. Chen\nA,Lunch,11:30,12:00,,\nB,English,9:30,9:00,E-2,Ms. Ross\nB,Art,soon,10:00,,\n';
    const { header, rows } = parseCsv(csv);
    expect(header).toEqual(["Day", "Period", "Start", "End", "Room", "Teacher"]);
    const mapping = suggestMapping(header);
    expect(mapping).toMatchObject({ day: 0, name: 1, start: 2, end: 3, room: 4, teacher: 5 });
    const results = rowsToPeriods(rows, mapping, id);
    expect(results[0]).toMatchObject({ day: "A", problems: [], period: { name: "Biology, Honors", start: "08:00", end: "09:00", room: "S-104", teacher: "Dr. Chen", kind: "class" } });
    expect(results[1].period?.kind).toBe("lunch");
    expect(results[2]).toMatchObject({ row: 4, period: null, problems: ["It ends before it starts."] });
    expect(results[3].problems).toEqual(["Start time “soon” is not a time."]);
  });

  it("flags duplicates and conflicts against the existing schedule", () => {
    const existing = { id: "a", name: "A day", periods: [{ id: "x", kind: "class" as const, name: "Biology", start: "08:00", end: "09:00" }] };
    const reviewed = reviewAgainst([
      { id: "1", kind: "class", name: "biology", start: "08:00", end: "09:00" },
      { id: "2", kind: "class", name: "Chemistry", start: "08:30", end: "09:30" },
      { id: "3", kind: "class", name: "Math", start: "09:00", end: "10:00" },
    ], existing);
    expect(reviewed.map(r => r.status)).toEqual(["duplicate", "conflict", "new"]);
    expect(reviewExceptions([{ id: "e", kind: "holiday", label: "x", startsOn: "2026-01-19", endsOn: "2026-01-19" }], [{ id: "f", kind: "closure", label: "y", startsOn: "2026-01-19", endsOn: "2026-01-19" }])[0].duplicate).toBe(true);
  });
});
