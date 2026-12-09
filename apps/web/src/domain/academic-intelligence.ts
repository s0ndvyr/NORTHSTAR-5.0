import { dueTime, isFinishedForPlanning as isAssignmentClosed, isPastDue, selectAssignmentLifecycle, type AcademicAssignment, type AcademicSnapshot } from "./academic";
import type { ProviderViewIndex } from "./academic-projection";
import type { Freshness, ProviderState } from "./provider-store";

/**
 * Workload, calendar and assistant-context intelligence over the unified view (Phase 5.0.1 workstream I and the AI
 * Workspace data contract). These are data contracts for later phases (5.0.3 Calendar, 5.0.4 Dashboard Studio,
 * 5.0.5 AI); 5.0.1 exposes them in the existing surfaces without building those products.
 */
export const WORKLOAD_RULE_VERSION = "workload-1";
/** Used only when no personal estimate exists; always labelled as an assumption. */
export const DEFAULT_ESTIMATE_MINUTES = 60;

export interface Obligation {
  id: string;
  kind: "assignment" | "event";
  title: string;
  courseId: string | null;
  at: string;
  source: AcademicAssignment["source"];
  overdue: boolean;
  freshness: Freshness | null;
}

export interface WorkloadDay { date: string; minutes: number; estimated: boolean; assignments: number }

export interface WorkloadSummary {
  ruleVersion: string;
  days: WorkloadDay[];
  totalMinutes: number;
  /** Open assignments without a personal estimate (their minutes use DEFAULT_ESTIMATE_MINUTES). */
  assumedEstimates: number;
  overdue: number;
  undated: number;
  byCourse: Array<{ courseId: string; minutes: number; open: number }>;
}

function localDay(value: string | number): string {
  const date = new Date(value);
  return date.getFullYear() + "-" + String(date.getMonth() + 1).padStart(2, "0") + "-" + String(date.getDate()).padStart(2, "0");
}

export function selectUpcomingObligations(view: AcademicSnapshot, index: ProviderViewIndex | null, now: number, horizonDays = 7): Obligation[] {
  const horizon = now + horizonDays * 86_400_000;
  const freshness = (id: string) => index?.entities.get(id)?.freshness ?? null;
  const assignments: Obligation[] = view.assignments.filter(item => !isAssignmentClosed(item) && item.dueAt !== null && dueTime(item) <= horizon).map(item => ({
    id: item.id, kind: "assignment", title: item.title, courseId: item.courseId, at: item.dueAt!, source: item.source, overdue: isPastDue(item, now), freshness: freshness(item.id),
  }));
  const events: Obligation[] = (view.events ?? []).filter(item => Date.parse(item.endsAt) >= now && Date.parse(item.startsAt) <= horizon).map(item => ({
    id: item.id, kind: "event", title: item.title, courseId: item.courseId ?? null, at: item.startsAt, source: item.source, overdue: false, freshness: freshness(item.id),
  }));
  return [...assignments, ...events].sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
}

export function selectWorkload(view: AcademicSnapshot, now: number, days = 14): WorkloadSummary {
  const open = view.assignments.filter(item => !isAssignmentClosed(item));
  const buckets = new Map<string, WorkloadDay>();
  for (let offset = 0; offset < days; offset += 1) { const date = localDay(now + offset * 86_400_000); buckets.set(date, { date, minutes: 0, estimated: false, assignments: 0 }); }
  const byCourse = new Map<string, { courseId: string; minutes: number; open: number }>();
  let assumed = 0;
  let total = 0;
  for (const item of open) {
    const minutes = item.estimatedMinutes > 0 ? item.estimatedMinutes : DEFAULT_ESTIMATE_MINUTES;
    if (item.estimatedMinutes <= 0) assumed += 1;
    total += minutes;
    const course = byCourse.get(item.courseId) ?? { courseId: item.courseId, minutes: 0, open: 0 };
    course.minutes += minutes; course.open += 1;
    byCourse.set(item.courseId, course);
    if (item.dueAt === null) continue;
    const day = buckets.get(localDay(item.dueAt));
    if (day) { day.minutes += minutes; day.assignments += 1; day.estimated ||= item.estimatedMinutes <= 0; }
  }
  return {
    ruleVersion: WORKLOAD_RULE_VERSION, days: [...buckets.values()], totalMinutes: total, assumedEstimates: assumed,
    overdue: open.filter(item => isPastDue(item, now)).length, undated: open.filter(item => item.dueAt === null).length,
    byCourse: [...byCourse.values()].sort((a, b) => b.minutes - a.minutes),
  };
}

export interface ScheduleChange { entityId: string; at: string; field: string; from: string | number | boolean | null; to: string | number | boolean | null }

/** Official schedule changes recorded by provider sync (due/lock/unlock dates, points, titles) within the window. */
export function selectRecentScheduleChanges(provider: ProviderState, now: number, windowDays = 14): ScheduleChange[] {
  const since = now - windowDays * 86_400_000;
  return provider.history.filter(entry => entry.kind === "changed" && Date.parse(entry.at) >= since)
    .flatMap(entry => Object.entries(entry.detail).map(([field, change]) => ({ entityId: entry.entityId, at: entry.at, field, from: change.from, to: change.to })))
    .sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
}

/**
 * AI Workspace context contract (NS-CAI-009 least privilege; CANVAS API Policy AI transparency). Builds the
 * permission-filtered, provenance-labelled context a later assistant may receive. Official grades and feedback are
 * excluded unless the policy explicitly allows them; unavailable records and personal note bodies are never included.
 * 5.0.1 builds and tests the contract only: no model is called and nothing leaves the device.
 */
export interface AssistantContextPolicy { includeOfficialGrades: boolean; includePersonalNotes: boolean; courseIds?: string[] }

export interface AssistantContextItem {
  kind: "course" | "assignment" | "event" | "grade";
  id: string;
  label: string;
  facts: Record<string, string | number | null>;
  provenance: "canvas" | "northstar" | "demo";
  freshness: Freshness | "local";
}

/** Spec section 5 (AI context): personal and official states are separate facts; a personal completion is never "submitted". */
function lifecycleFacts(item: AcademicAssignment): Record<string, string | null> {
  const lifecycle = selectAssignmentLifecycle(item);
  return {
    personalStatus: lifecycle.personal ?? null,
    officialStatus: lifecycle.provider ? lifecycle.provider + (lifecycle.providerSource === "demo" ? " (demo data)" : "") : null,
    note: lifecycle.completedWithoutProviderConfirmation ? "marked complete by the student; not confirmed as submitted" : null,
  };
}

export function buildAssistantContext(view: AcademicSnapshot, index: ProviderViewIndex | null, policy: AssistantContextPolicy): AssistantContextItem[] {
  const allowed = (courseId: string | undefined) => !policy.courseIds || (courseId !== undefined && policy.courseIds.includes(courseId));
  const freshness = (id: string): Freshness | "local" => index?.entities.get(id)?.freshness ?? "local";
  const usable = (id: string) => { const entity = index?.entities.get(id); return !entity || (entity.lifecycle !== "unavailable" && entity.lifecycle !== "tombstoned"); };
  const provenance = (source: AcademicAssignment["source"] | undefined) => (source ?? "demo") as AssistantContextItem["provenance"];
  const items: AssistantContextItem[] = [];
  for (const course of view.courses) if (allowed(course.id) && usable(course.id)) items.push({ kind: "course", id: course.id, label: course.code + " " + course.name, facts: { instructor: course.instructor }, provenance: provenance(course.source), freshness: freshness(course.id) });
  for (const item of view.assignments) {
    if (!allowed(item.courseId) || !usable(item.id)) continue;
    items.push({ kind: "assignment", id: item.id, label: item.title, facts: { dueAt: item.dueAt, pointsPossible: item.pointsPossible, ...lifecycleFacts(item), priority: item.priority, ...(policy.includePersonalNotes ? { personalNotes: item.personalNotes || null } : {}) }, provenance: provenance(item.source), freshness: freshness(item.id) });
  }
  for (const event of view.events ?? []) if (allowed(event.courseId) && usable(event.id)) items.push({ kind: "event", id: event.id, label: event.title, facts: { startsAt: event.startsAt, endsAt: event.endsAt }, provenance: provenance(event.source), freshness: freshness(event.id) });
  if (policy.includeOfficialGrades) for (const grade of view.gradeItems ?? []) if (allowed(grade.courseId)) items.push({ kind: "grade", id: grade.id, label: grade.title, facts: { score: grade.score, pointsPossible: grade.pointsPossible, status: grade.status }, provenance: provenance(grade.source), freshness: freshness(grade.id) });
  return items;
}
