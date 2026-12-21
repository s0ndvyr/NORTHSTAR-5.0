import { describe, expect, it } from "vitest";
import { createPersonalBackup, readPersonalBackup } from "./personal-backup";
import { emptyPlanner } from "./planner";
import { emptySchedule, starterRotation } from "./school-schedule";

let n = 0;
const id = (prefix: string) => `${prefix}-${++n}`;
const schedule = () => ({ ...starterRotation(emptySchedule("2026-12-01T00:00:00Z"), "2026-12-14", 0, id), exceptions: [{ id: "x", kind: "holiday" as const, label: "Winter break", startsOn: "2026-12-24", endsOn: "2027-01-01" }] });
const planner = () => ({ ...emptyPlanner("2026-12-01T00:00:00Z"), tasks: [{ id: "t1", kind: "task" as const, title: "Pack lab kit", notes: "", dueOn: "2026-12-22", dueAt: "", done: false, createdAt: "2026-12-20T10:00:00Z" }], goals: { "bio-112": { target: 90, note: "", setAt: "2026-12-20T10:00:00Z" } }, effort: { "a-1": "heavy" as const } });

describe("schedule and planner backup (5.0.7)", () => {
  it("round-trips both documents and summarises them before restoring", () => {
    const text = createPersonalBackup(schedule(), planner(), "5.0.7", new Date("2026-12-21T12:00:00Z"));
    const read = readPersonalBackup(text);
    expect(read.ok).toBe(true);
    if (!read.ok) return;
    expect(read.summary).toMatchObject({ createdAt: "2026-12-21T12:00:00.000Z", rotationDays: ["A", "B"], exceptions: 1, tasks: 1, notes: 0, goals: 1, efforts: 1 });
    expect(read.schedule.exceptions[0].label).toBe("Winter break");
    expect(read.planner.goals["bio-112"].target).toBe(90);
    expect(text).not.toMatch(/token|secret|password/i);
  });

  it("refuses damaged, foreign, incomplete and newer files, with a reason, and changes nothing", () => {
    expect(readPersonalBackup("{not json")).toEqual({ ok: false, reason: "This file is not readable JSON." });
    expect(readPersonalBackup(JSON.stringify({ format: "northstar-workspace-archive" }))).toMatchObject({ ok: false, reason: expect.stringContaining("not a NORTHSTAR schedule") });
    const good = JSON.parse(createPersonalBackup(schedule(), planner(), "5.0.7", new Date()));
    expect(readPersonalBackup(JSON.stringify({ ...good, version: 2 }))).toMatchObject({ ok: false, reason: expect.stringContaining("newer NORTHSTAR") });
    expect(readPersonalBackup(JSON.stringify({ ...good, planner: null }))).toMatchObject({ ok: false, reason: expect.stringContaining("planner") });
    expect(readPersonalBackup(JSON.stringify({ ...good, schedule: { ...good.schedule, schemaVersion: 9 } }))).toMatchObject({ ok: false, reason: expect.stringContaining("newer NORTHSTAR") });
  });
});
