import { NavLink } from "react-router-dom";
import type { AcademicAssignment } from "../../domain/academic";
import { EFFORT_LABELS, EFFORTS, type Effort } from "../../domain/planner";
import { useAcademic } from "../academic-context";
import { useAcademicPeriod } from "../academic-period";
import { usePlanner } from "../personal/PersonalProvider";
import { useProjectionIndex } from "../../provider/useProviderStore";

const when = (iso: string | null | undefined) => (iso ? new Intl.DateTimeFormat("en-US", { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }).format(new Date(iso)) : null);

/**
 * 5.0.7 assignment relationships (docs/5.0.7/ACADEMIC-INTELLIGENCE-5.0.7.md §Relationships): what this assignment is
 * connected to, shown only where the data exists. Official links (availability window, Canvas modules) come from the
 * Canvas record; personal links (study sessions, events, effort) are NORTHSTAR's and labelled as yours. Nothing is
 * inferred: no prerequisites or materials are invented.
 */
export function AssignmentRelations({ assignment }: { assignment: AcademicAssignment }) {
  const { view } = useAcademic();
  const index = useProjectionIndex();
  const period = useAcademicPeriod();
  const planner = usePlanner();
  const detail = index.assignments.get(assignment.id);
  const fields = detail?.record.fields;
  const item = period.coursework.find(entry => entry.assignment.id === assignment.id);
  const events = (view.events ?? []).filter(event => event.assignmentId === assignment.id);
  const resources = (view.resources ?? []).filter(resource => resource.assignmentIds?.includes(assignment.id));
  const effort = planner.document.effort[assignment.id];
  const setEffort = (value: Effort | "") => planner.update(current => { const next = { ...current.effort }; if (value) next[assignment.id] = value; else delete next[assignment.id]; return { ...current, effort: next }; });
  return <section className="detail-section assignment-relations" aria-labelledby="relations-title"><span className="eyebrow">CONNECTIONS</span><h3 id="relations-title">Related</h3>
    <dl>
      {item?.period && <><dt>Marking period</dt><dd>{item.period.name}</dd></>}
      {fields && (fields.unlockAt || fields.lockAt) && <><dt>Available (Canvas)</dt><dd>{when(fields.unlockAt) ?? "Open"} – {when(fields.lockAt) ?? "no close date"}</dd></>}
      {detail && detail.moduleContext.length > 0 && <><dt>Canvas module</dt><dd>{detail.moduleContext.map(m => m.module).filter((name, i, all) => all.indexOf(name) === i).join(", ")}</dd></>}
      {detail?.group && <><dt>Assignment group</dt><dd>{detail.group.fields.name}{detail.group.fields.groupWeight ? ` · ${detail.group.fields.groupWeight}% of the grade (Canvas)` : ""}</dd></>}
      {events.length > 0 && <><dt>In your calendar</dt><dd>{events.map(event => <span key={event.id} className="relation-chip">{event.kind === "study" ? "Study" : event.source === "canvas" ? "Canvas event" : "Event"} · {when(event.startsAt)}</span>)}</dd></>}
      {resources.length > 0 && <><dt>Your linked materials</dt><dd>{resources.map(resource => <NavLink key={resource.id} className="relation-chip" to={`/resources?focus=${encodeURIComponent(resource.id)}`}>{resource.title}</NavLink>)}</dd></>}
    </dl>
    <label className="effort-picker"><span>Your effort estimate <small>(yours; used by the workload forecast)</small></span>
      <span className="segmented" role="group" aria-label="Your effort estimate">{EFFORTS.map(value => <button key={value} type="button" className={effort === value ? "active" : ""} aria-pressed={effort === value} onClick={() => setEffort(effort === value ? "" : value)}>{EFFORT_LABELS[value]}</button>)}</span></label>
    <NavLink className="text-link" to="/planner">Plan study time</NavLink>
  </section>;
}
