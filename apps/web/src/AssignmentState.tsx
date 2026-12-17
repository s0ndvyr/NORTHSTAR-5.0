import { createContext, useContext } from "react";
import { CheckCircle2 } from "lucide-react";
import type { AcademicAssignment, PersonalAssignmentStatus } from "./domain/academic";
import { PERSONAL_ASSIGNMENT_STATUSES, PERSONAL_STATUS_LABELS, PERSONAL_STATUS_SHORT_LABELS, PROVIDER_STATUS_LABELS, providerStateNote, selectAssignmentLifecycle } from "./domain/academic";

/**
 * Assignment state presentation (NS-DATA-008, PERSONAL-COMPLETED-STATE-SPECIFICATION.md section 2). The personal state and
 * the provider-owned state are two badges with their own words and provenance; they never share a label.
 */

/** Whether this device can store schema-version-2 personal data for NORTHSTAR (local) assignments right now. */
export interface WorkspaceCapabilities {
  /** True once the stored workspace is v2, or the O-2 gate is open so the next save upgrades it. */
  localV2: boolean;
}
export const WorkspaceCapabilitiesContext = createContext<WorkspaceCapabilities>({ localV2: false });
export const useWorkspaceCapabilities = () => useContext(WorkspaceCapabilitiesContext);

/** Canvas records keep personal data in the provider overlay, which never depended on the v1 snapshot. */
export function canStoreV2PersonalData(assignment: Pick<AcademicAssignment, "source">, capabilities: WorkspaceCapabilities): boolean {
  return assignment.source === "canvas" || capabilities.localV2;
}

/**
 * The official provider pill and the personal-plan pill. Since 5.0.6.4 a list row passes `showProvider={false}`: its
 * StatusBadge already shows Submitted/Graded as the official pill, and "overdue" is part of that status, never a second pill.
 */
export function AssignmentStateBadges({ assignment, overdue = false, showProvider = true }: { assignment: AcademicAssignment; overdue?: boolean; showProvider?: boolean }) {
  const lifecycle = selectAssignmentLifecycle(assignment);
  const personal = lifecycle.personal ?? (lifecycle.provider ? null : "not_started");
  return <span className="state-badges">
    {showProvider && lifecycle.provider && assignment.providerState && <span className={"status-pill status-" + lifecycle.provider} title={providerStateNote(assignment.providerState)}>
      {PROVIDER_STATUS_LABELS[lifecycle.provider]}<small className="state-provenance">{lifecycle.providerSource === "demo" ? "DEMO DATA" : "FROM CANVAS"}</small>
    </span>}
    {personal && !(personal === "missing" && !showProvider) && <span className={"status-pill status-" + personal + " personal-state"}>
      {lifecycle.personallyCompleted && <CheckCircle2 size={10} aria-hidden="true"/>}{PERSONAL_STATUS_SHORT_LABELS[personal]}
    </span>}
    {showProvider && overdue && !lifecycle.finishedForPlanning && personal !== "missing" && <span className="status-pill status-missing">Past due</span>}
    {lifecycle.completedWithoutProviderConfirmation && <small className="state-note">Not confirmed as submitted</small>}
  </span>;
}

/**
 * The personal status control. Provider state is never offered. "Completed (marked by you)" and a personal status next to
 * a Submitted/Graded record need schema version 2; on a device whose saved workspace is still v1 and not authorized to
 * upgrade (O-2), those choices are shown but unavailable, with the reason.
 */
export function PersonalStatusSelect({ assignment, label, onStatus, className }: { assignment: AcademicAssignment; label: string; onStatus: (id: string, status: PersonalAssignmentStatus) => void; className?: string }) {
  const capabilities = useWorkspaceCapabilities();
  const v2 = canStoreV2PersonalData(assignment, capabilities);
  const lifecycle = selectAssignmentLifecycle(assignment);
  if (lifecycle.provider && !v2) return <span className="assignment-status-readonly">Recorded status</span>;
  const value = lifecycle.personal ?? "";
  return <select className={className} aria-label={label} value={value} onChange={event => { if (event.target.value) onStatus(assignment.id, event.target.value as PersonalAssignmentStatus); }}>
    {value === "" && <option value="">No personal status</option>}
    {PERSONAL_ASSIGNMENT_STATUSES.map(status => <option key={status} value={status} disabled={status === "completed" && !v2}>
      {PERSONAL_STATUS_LABELS[status]}{status === "completed" && !v2 ? " — after the data upgrade" : ""}
    </option>)}
  </select>;
}
