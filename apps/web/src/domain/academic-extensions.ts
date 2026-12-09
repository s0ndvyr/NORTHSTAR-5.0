import { COURSE_VISIBILITIES, RESOURCE_TYPES, type CourseVisibility, type EventRecurrence, type ResourceType, type SourceRef } from "./academic";

/**
 * Phase 5.0.3 optional fields of the local workspace (schema version 2, additive only: no stored data is rewritten, and
 * earlier builds ignore fields they do not know). These checks run inside the snapshot validators: a present field must
 * be well formed; an absent field is always valid.
 */
const DATE_KEY = /^\d{4}-\d{2}-\d{2}$/;
export const MAX_TEXT = 20000;
export const MAX_OCCURRENCES = 400;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
const optionalText = (value: unknown, max = MAX_TEXT) => value === undefined || (typeof value === "string" && value.length <= max);
const isIso = (value: unknown) => typeof value === "string" && Number.isFinite(Date.parse(value));

/** A real calendar date in YYYY-MM-DD form (rejects 2026-02-30). */
export function isDateKey(value: unknown): value is string {
  if (typeof value !== "string" || !DATE_KEY.test(value)) return false;
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

/** An IANA time zone the runtime knows. */
export function isTimeZone(value: unknown): value is string {
  if (typeof value !== "string" || !value || value.length > 64) return false;
  try { new Intl.DateTimeFormat("en-US", { timeZone: value }); return true; } catch { return false; }
}

export function isCourseVisibility(value: unknown): value is CourseVisibility {
  return COURSE_VISIBILITIES.includes(value as CourseVisibility);
}

export function validCourseExtensions(course: Record<string, unknown>): boolean {
  return optionalText(course.personalLabel, 120) && optionalText(course.personalGoals) && optionalText(course.personalNotes)
    && (course.visibility === undefined || isCourseVisibility(course.visibility))
    && (course.visibilityChangedAt === undefined || isIso(course.visibilityChangedAt))
    // officialState is projection-only: it never appears in a stored local course.
    && course.officialState === undefined;
}

export function isValidRecurrence(value: unknown): value is EventRecurrence {
  if (!isRecord(value)) return false;
  const bounded = (value.until !== undefined) !== (value.count !== undefined);
  return ["daily", "weekly", "monthly"].includes(String(value.frequency))
    && typeof value.interval === "number" && Number.isInteger(value.interval) && value.interval >= 1 && value.interval <= 12
    && (value.byWeekday === undefined || (value.frequency === "weekly" && Array.isArray(value.byWeekday) && value.byWeekday.length > 0 && value.byWeekday.length <= 7
      && value.byWeekday.every(day => Number.isInteger(day) && (day as number) >= 0 && (day as number) <= 6) && new Set(value.byWeekday).size === value.byWeekday.length))
    && bounded
    && (value.until === undefined || isDateKey(value.until))
    && (value.count === undefined || (typeof value.count === "number" && Number.isInteger(value.count) && value.count >= 1 && value.count <= MAX_OCCURRENCES));
}

export const MAX_REMINDER_MINUTES = 7 * 24 * 60;
export function validEventExtensions(event: Record<string, unknown>): boolean {
  // 5.0.4: location and reminder; `adjustment` exists only in the projection of a Canvas event, never in stored data.
  if (!optionalText(event.location, 200) || event.adjustment !== undefined) return false;
  if (event.reminderMinutes !== undefined && !(typeof event.reminderMinutes === "number" && Number.isInteger(event.reminderMinutes) && event.reminderMinutes >= 0 && event.reminderMinutes <= MAX_REMINDER_MINUTES)) return false;
  if (event.timeZone !== undefined && !isTimeZone(event.timeZone)) return false;
  if (event.allDay !== undefined && typeof event.allDay !== "boolean") return false;
  if (event.allDay === true && !(isDateKey(event.startDate) && isDateKey(event.endDate) && (event.endDate as string) >= (event.startDate as string))) return false;
  if (event.allDay !== true && (event.startDate !== undefined || event.endDate !== undefined)) return false;
  if (event.activity !== undefined && event.activity !== "office-hours" && event.activity !== "exam") return false;
  if (event.recurrence !== undefined) {
    if (!isValidRecurrence(event.recurrence) || !isTimeZone(event.timeZone)) return false;
    if (event.recurrence.until !== undefined && isDateKey(event.startDate ?? "") && event.recurrence.until < (event.startDate as string)) return false;
  }
  if (event.exceptions !== undefined && !(event.recurrence !== undefined && Array.isArray(event.exceptions) && event.exceptions.length <= MAX_OCCURRENCES && event.exceptions.every(isDateKey))) return false;
  if (event.overrides !== undefined) {
    if (event.recurrence === undefined || !isRecord(event.overrides) || Object.keys(event.overrides).length > MAX_OCCURRENCES) return false;
    for (const [key, override] of Object.entries(event.overrides)) {
      if (!isDateKey(key) || !isRecord(override) || !isIso(override.startsAt) || !isIso(override.endsAt)
        || Date.parse(override.endsAt as string) <= Date.parse(override.startsAt as string)
        || !optionalText(override.title, 200) || (typeof override.title === "string" && !override.title.trim()) || !optionalText(override.notes)) return false;
    }
  }
  return true;
}

export function isSourceRef(value: unknown): value is SourceRef {
  return isRecord(value) && ["resource", "assignment", "module", "course"].includes(String(value.type))
    && typeof value.id === "string" && value.id.length > 0 && value.id.length <= 200 && typeof value.title === "string" && value.title.length <= 300;
}

export function validResourceExtensions(resource: Record<string, unknown>): boolean {
  return (resource.resourceType === undefined || RESOURCE_TYPES.includes(resource.resourceType as ResourceType))
    && (resource.tags === undefined || (Array.isArray(resource.tags) && resource.tags.length <= 30 && resource.tags.every(tag => typeof tag === "string" && tag.trim().length > 0 && tag.length <= 40)))
    && (resource.assignmentIds === undefined || (Array.isArray(resource.assignmentIds) && resource.assignmentIds.length <= 100 && resource.assignmentIds.every(id => typeof id === "string" && id.length > 0)))
    && optionalText(resource.topic, 120);
}

export function validStudyExtensions(card: Record<string, unknown>): boolean {
  return (card.kind === undefined || card.kind === "flashcard" || card.kind === "practice-question" || card.kind === "summary")
    && (card.sourceRefs === undefined || (Array.isArray(card.sourceRefs) && card.sourceRefs.length <= 20 && card.sourceRefs.every(isSourceRef)))
    // Self-guided only (NS-SCOPE-001): no score or attempt is ever stored on a study item (timers are excluded by the scope guard).
    && card.score === undefined && card.attempts === undefined;
}
