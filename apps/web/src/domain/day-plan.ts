/**
 * NORTHSTAR 5.0.7 daily plan and available time (docs/5.0.7/PRODUCTIVITY-5.0.7.md). Pure: combines today's resolved
 * school day, calendar events, due work and personal tasks into one ordered agenda, and finds open blocks that do not
 * overlap a class, an event or a personal commitment. Nothing is scheduled automatically; blocks are suggestions only.
 */
import type { ResolvedDay } from "./school-schedule";

export interface BusyInterval { start: number; end: number; label: string }
export interface OpenBlock { start: number; end: number; minutes: number; label: string; inSchool: boolean }

/** Period kinds that are open study opportunities inside the school day (not busy). */
const OPEN_KINDS = new Set(["free", "study-hall"]);

/**
 * Open blocks of at least `minMinutes` between `fromMinute` and `untilMinute` (minutes after local midnight): school
 * periods are busy except free periods and study halls (which become "Free period" blocks), and every event is busy.
 */
export function openBlocks(day: ResolvedDay, events: readonly BusyInterval[], fromMinute: number, untilMinute: number, minMinutes = 20): OpenBlock[] {
  const busy: BusyInterval[] = [
    ...day.periods.filter(p => !OPEN_KINDS.has(p.kind)).map(p => ({ start: p.startMinutes, end: p.endMinutes, label: p.name })),
    ...events,
  ].filter(b => b.end > b.start).sort((a, b) => a.start - b.start);
  const blocks: OpenBlock[] = [];
  let cursor = fromMinute;
  const schoolStart = day.periods[0]?.startMinutes ?? null, schoolEnd = day.periods[day.periods.length - 1]?.endMinutes ?? null;
  const push = (start: number, end: number) => {
    if (end - start < minMinutes) return;
    const inSchool = schoolStart !== null && schoolEnd !== null && start >= schoolStart && end <= schoolEnd;
    const free = day.periods.find(p => OPEN_KINDS.has(p.kind) && p.startMinutes <= start && p.endMinutes >= end);
    blocks.push({ start, end, minutes: end - start, inSchool, label: free ? free.name || "Free period" : inSchool ? "Open time" : start >= (schoolEnd ?? 0) ? "After school" : "Before school" });
  };
  for (const interval of busy) {
    if (interval.end <= cursor) continue;
    if (interval.start > cursor) push(cursor, Math.min(interval.start, untilMinute));
    cursor = Math.max(cursor, interval.end);
    if (cursor >= untilMinute) break;
  }
  if (cursor < untilMinute) push(cursor, untilMinute);
  return blocks;
}

export type AgendaKind = "period" | "event" | "due" | "task";
export interface AgendaItem { kind: AgendaKind; minute: number | null; endMinute: number | null; title: string; detail: string; id: string; href?: string; official: boolean }

/** One ordered agenda: timed items by time, then untimed items (due today, tasks) in their given order. */
export function agenda(items: readonly AgendaItem[]): AgendaItem[] {
  const timed = items.filter(item => item.minute !== null).sort((a, b) => a.minute! - b.minute! || (a.endMinute ?? 0) - (b.endMinute ?? 0));
  return [...timed, ...items.filter(item => item.minute === null)];
}

export const minuteLabel = (minute: number) => { const h = Math.floor(minute / 60), m = minute % 60; return `${((h + 11) % 12) + 1}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`; };
