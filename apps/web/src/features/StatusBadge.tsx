import { STATUS_LABELS, statusSource, type CourseworkItem } from "../domain/coursework";
import { useAcademicPeriod } from "./academic-period";

/**
 * The one status treatment used wherever coursework appears (5.0.6.4): lists, course pages, the assignment page, dashboard
 * cards, the calendar and search. The label is the shared vocabulary; the small tag says where the status comes from, so
 * an official Canvas status is never confused with NORTHSTAR's reading of a due date or with the student's own mark.
 *
 * Submitted and Graded come only from Canvas (or demo data); for them the badge is also the official status pill
 * (`status-pill status-submitted|graded` with its provenance), so a row shows that status once.
 */
const PROVENANCE = { Canvas: "FROM CANVAS", Demo: "DEMO DATA", Yours: "YOURS", "Due date": "" } as const;
/** Whole days since the official due time (5.0.7 §6), or null when not yet a full day past due. */
export function daysPastDue(item: CourseworkItem, now = Date.now()): number | null {
  const due = item.assignment.dueAt ? Date.parse(item.assignment.dueAt) : NaN;
  const days = Math.floor((now - due) / 86_400_000);
  return Number.isFinite(days) && days >= 1 ? days : null;
}
const pastDue = (item: CourseworkItem) => { const days = daysPastDue(item); return days ? " · " + days + (days === 1 ? " day" : " days") + " past due" : ""; };
const NOTES: Partial<Record<CourseworkItem["status"], (item: CourseworkItem) => string>> = {
  missing: item => (item.certainty === "canvas" ? "Canvas marks this missing" : "You marked this missing") + pastDue(item),
  overdue: item => "Past due" + pastDue(item).replace(" · ", " ").replace(" past due", "") + " · Canvas has not marked it missing",
  submitted: () => "Awaiting grade · not missing",
};

export function StatusBadge({ item, compact = false }: { item: CourseworkItem; compact?: boolean }) {
  const source = statusSource(item);
  const official = item.status === "submitted" || item.status === "graded";
  const note = NOTES[item.status]?.(item);
  return <span className={"cw-status cw-" + item.status + (official ? " status-pill status-" + item.status : "")} title={note} aria-label={STATUS_LABELS[item.status] + (PROVENANCE[source] ? " (" + source.toLowerCase() + ")" : "") + (note && !compact ? ". " + note : "")}>
    <i aria-hidden="true"/>{STATUS_LABELS[item.status]}{PROVENANCE[source] && <small className={official ? "state-provenance" : "cw-src"}>{PROVENANCE[source]}</small>}
  </span>;
}

/** The badge for an assignment id, from the shared classification (nothing when the id is unknown). */
export function StatusFor({ id, compact }: { id: string | undefined; compact?: boolean }) {
  const item = useAcademicPeriod().byId.get(id ?? "");
  return item ? <StatusBadge item={item} compact={compact}/> : null;
}

/** The explanation shown next to the badge in lists and on the assignment page. */
export const statusNote = (item: CourseworkItem) => NOTES[item.status]?.(item) ?? "";
