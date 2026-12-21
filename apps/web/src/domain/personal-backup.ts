import { parsePlanner, type Planner } from "./planner";
import { parseSchoolSchedule, type SchoolSchedule } from "./school-schedule";

/**
 * 5.0.7 backup of the two NORTHSTAR-owned personal documents (docs/5.0.7/PRODUCTIVITY-5.0.7.md §Backup): the school
 * schedule and the planner, in one JSON file. The academic workspace keeps its own backup and archive; this file never
 * contains Canvas data, tokens or attachments. A file is read and checked in full before anything is replaced: a damaged
 * or foreign file, or one written by a newer NORTHSTAR, is refused with the reason and nothing changes.
 */
export const PERSONAL_BACKUP_FORMAT = "northstar-personal-backup";
export const PERSONAL_BACKUP_VERSION = 1;

export interface PersonalBackup {
  format: typeof PERSONAL_BACKUP_FORMAT;
  version: typeof PERSONAL_BACKUP_VERSION;
  createdAt: string;
  appVersion: string;
  schedule: SchoolSchedule;
  planner: Planner;
}

export function createPersonalBackup(schedule: SchoolSchedule, planner: Planner, appVersion: string, now: Date): string {
  const backup: PersonalBackup = { format: PERSONAL_BACKUP_FORMAT, version: PERSONAL_BACKUP_VERSION, createdAt: now.toISOString(), appVersion, schedule, planner };
  return JSON.stringify(backup, null, 2);
}

export interface PersonalBackupSummary { createdAt: string; appVersion: string; rotationDays: string[]; bellSchedules: number; periods: number; exceptions: number; tasks: number; notes: number; goals: number; efforts: number; focusSessions: number }

export type PersonalBackupReading =
  | { ok: true; schedule: SchoolSchedule; planner: Planner; summary: PersonalBackupSummary; problems: string[] }
  | { ok: false; reason: string };

export function readPersonalBackup(text: string): PersonalBackupReading {
  let raw: unknown;
  try { raw = JSON.parse(text); } catch { return { ok: false, reason: "This file is not readable JSON." }; }
  if (!raw || typeof raw !== "object" || (raw as { format?: unknown }).format !== PERSONAL_BACKUP_FORMAT) return { ok: false, reason: "This is not a NORTHSTAR schedule and planner backup." };
  const value = raw as Record<string, unknown>;
  if (typeof value.version !== "number" || value.version > PERSONAL_BACKUP_VERSION) return { ok: false, reason: "This backup was made by a newer NORTHSTAR. Restore it there, or update this one." };
  const schedule = parseSchoolSchedule(value.schedule);
  const planner = parsePlanner(value.planner);
  if (!schedule || !planner) return { ok: false, reason: "The backup is incomplete: its " + (!schedule ? "schedule" : "planner") + " could not be read." };
  if (schedule.future || planner.future) return { ok: false, reason: "Part of this backup was saved by a newer NORTHSTAR. Restore it there, or update this one." };
  const s = schedule.schedule, p = planner.document;
  return {
    ok: true, schedule: s, planner: p, problems: [...schedule.problems, ...planner.problems],
    summary: {
      createdAt: typeof value.createdAt === "string" ? value.createdAt : "", appVersion: typeof value.appVersion === "string" ? value.appVersion : "",
      rotationDays: s.rotation?.dayLabels ?? [], bellSchedules: s.templates.length, periods: s.templates.reduce((n, t) => n + t.periods.length, 0), exceptions: s.exceptions.length,
      tasks: p.tasks.filter(t => t.kind === "task").length, notes: p.tasks.filter(t => t.kind === "note").length, goals: Object.keys(p.goals).length, efforts: Object.keys(p.effort).length, focusSessions: p.focus.length,
    },
  };
}
