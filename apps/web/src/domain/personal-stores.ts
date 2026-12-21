/**
 * NORTHSTAR 5.0.7 personal document stores (owned-store.ts guarantees). Inventory: SOURCE-TREE-AND-PERSISTENCE-INVENTORY.md §20.
 *
 *   localStorage `northstar-5-school-schedule-v1`              the school schedule (school-schedule.ts, schemaVersion 1)
 *   localStorage `northstar-5-school-schedule-unreadable-v1`   an unreadable saved schedule, kept aside once
 *   localStorage `northstar-5-planner-v1`                      the personal planner (planner.ts, schemaVersion 1)
 *   localStorage `northstar-5-planner-unreadable-v1`           an unreadable saved planner, kept aside once
 */
import { ownedStore } from "./owned-store";
import { emptySchedule, parseSchoolSchedule, type SchoolSchedule } from "./school-schedule";
import { emptyPlanner, parsePlanner, type Planner } from "./planner";

export const SCHOOL_SCHEDULE_KEY = "northstar-5-school-schedule-v1";
export const PLANNER_KEY = "northstar-5-planner-v1";

export const scheduleStore = ownedStore<SchoolSchedule>({
  key: SCHOOL_SCHEDULE_KEY, unreadableKey: "northstar-5-school-schedule-unreadable-v1", noun: "your school schedule", empty: emptySchedule,
  parse: raw => { const parsed = parseSchoolSchedule(raw); return parsed && { document: parsed.schedule, problems: parsed.problems, future: parsed.future }; },
});

export const plannerStore = ownedStore<Planner>({
  key: PLANNER_KEY, unreadableKey: "northstar-5-planner-unreadable-v1", noun: "your planner", empty: emptyPlanner, parse: parsePlanner,
});
