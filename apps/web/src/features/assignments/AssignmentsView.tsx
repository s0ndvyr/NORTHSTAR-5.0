import { useState, type FormEvent } from "react";
import { NavLink, useParams } from "react-router-dom";
import { ArrowLeft, ArrowUpRight, Download, Filter, Pencil, Plus, Save, Search, Trash2, Upload, X } from "lucide-react";
import type { AcademicAssignment, AcademicSnapshot, AssignmentPriority, PersonalAssignmentStatus } from "../../domain/academic";
import { PERSONAL_ASSIGNMENT_STATUSES, PERSONAL_STATUS_SHORT_LABELS, PROVIDER_STATUS_LABELS, isFinishedForPlanning, isPastDue, needsAttention } from "../../domain/academic";
import type { AssignmentSortMode, OfficialFacet, PersonalFacet } from "../../domain/workspace-intelligence";
import { AssignmentStateBadges, PersonalStatusSelect, useWorkspaceCapabilities } from "../../AssignmentState";
import { AssignmentOfficialPanel, SourceNote } from "../../provider/ProviderViews";
import { useProjectionIndex } from "../../provider/useProviderStore";
import { originLabel } from "../../workspaces/shared";
import { dateLabel, dueLabel, localDateTime, type AssignmentSaveInput } from "../academic-context";
import { useAssignmentDetailModel, useAssignmentsModel, type AssignmentsModel } from "./useAssignmentsModel";

function AssignmentEditor({ courses, initial, onSave, onCancel }: { courses: AcademicSnapshot["courses"]; initial?: AcademicAssignment; onSave: (input: AssignmentSaveInput) => void; onCancel: () => void }) {
  const capabilities = useWorkspaceCapabilities();
  const [target, setTarget] = useState(initial?.personalTargetAt ? localDateTime(initial.personalTargetAt) : "");
  const [courseId, setCourseId] = useState(initial?.courseId ?? courses[0]?.id ?? "");
  const [title, setTitle] = useState(initial?.title ?? "");
  const [description, setDescription] = useState(initial?.description ?? "");
  const [dueAt, setDueAt] = useState(localDateTime(initial?.dueAt));
  const [pointsPossible, setPointsPossible] = useState(String(initial?.pointsPossible ?? 10));
  const [priority, setPriority] = useState<AssignmentPriority>(initial?.priority ?? "normal");
  const [estimatedMinutes, setEstimatedMinutes] = useState(String(initial?.estimatedMinutes ?? 30));
  const [personalNotes, setPersonalNotes] = useState(initial?.personalNotes ?? "");
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    onSave({ courseId, title, description, dueAt: new Date(dueAt).toISOString(), pointsPossible: Math.max(0, Number(pointsPossible)), priority, estimatedMinutes: Math.max(0, Number(estimatedMinutes)), personalNotes, ...(capabilities.localV2 ? { personalTargetAt: target ? new Date(target).toISOString() : null } : {}) });
  };
  return <form className="panel editor-panel" onSubmit={submit}>
    <div className="panel-head"><div><span className="eyebrow">{initial ? "EDIT COURSEWORK" : "NEW COURSEWORK"}</span><h3>{initial ? "Update assignment" : "Create assignment"}</h3></div><button type="button" className="icon-action" aria-label="Close editor" onClick={onCancel}><X size={17}/></button></div>
    <div className="editor-grid">
      <label>Assignment title<input required maxLength={120} value={title} onChange={e=>setTitle(e.target.value)} placeholder="e.g. Research response"/></label>
      <label>Course<select required value={courseId} onChange={e=>setCourseId(e.target.value)}>{courses.map(c=><option key={c.id} value={c.id}>{c.code} — {c.name}</option>)}</select></label>
      <label className="wide">Description<textarea rows={2} value={description} onChange={e=>setDescription(e.target.value)} placeholder="What needs to be completed?"/></label>
      <label>Due date and time<input required type="datetime-local" value={dueAt} onChange={e=>setDueAt(e.target.value)}/></label>
      <label>Priority<select value={priority} onChange={e=>setPriority(e.target.value as AssignmentPriority)}><option value="low">Low</option><option value="normal">Normal</option><option value="high">High</option><option value="urgent">Urgent</option></select></label>
      <label>Points possible<input type="number" min="0" step="0.5" value={pointsPossible} onChange={e=>setPointsPossible(e.target.value)}/></label>
      <label>Estimated minutes<input type="number" min="0" step="5" value={estimatedMinutes} onChange={e=>setEstimatedMinutes(e.target.value)}/></label>
      <label>Your target date (personal)<input type="datetime-local" value={target} disabled={!capabilities.localV2} onChange={e=>setTarget(e.target.value)} aria-describedby="personal-target-hint"/><small id="personal-target-hint" className="field-hint">{capabilities.localV2?"When you plan to finish. Never replaces the due date.":"Available after the saved-data upgrade (Settings)."}</small></label>
      <label className="wide">Personal notes<textarea rows={2} value={personalNotes} onChange={e=>setPersonalNotes(e.target.value)} placeholder="Private notes, reminders, or next steps"/></label>
    </div>
    <div className="editor-actions"><button type="button" className="quiet-action" onClick={onCancel}>Cancel</button><button type="submit" className="primary-action"><Save size={14}/>{initial ? "Save changes" : "Create assignment"}</button></div>
  </form>;
}

function AssignmentRow({ a, snapshot, onStatus, onEdit, onDelete }: { a: AcademicAssignment; snapshot: AcademicSnapshot; onStatus: (id: string, status: PersonalAssignmentStatus) => void; onEdit: (id: string) => void; onDelete: (id: string) => void }) {
  const overdue = isPastDue(a) && !isFinishedForPlanning(a);
  const finished = isFinishedForPlanning(a);
  return <article className={"assignment-row"+(finished?" assignment-row-finished":"")}><div className="assignment-main"><div className="assignment-meta"><span>{snapshot.courses.find(c=>c.id===a.courseId)?.code}</span><span>·</span><span>{a.pointsPossible??"—"} pts</span><span>·</span><span>{a.estimatedMinutes} min</span><span>·</span><span>{a.priority.toUpperCase()}</span><span>·</span><span className="origin-label">{originLabel(a.source)}</span></div><h3><NavLink to={`/assignments/${a.id}`}>{a.title}</NavLink></h3><p>{a.description || "No description added."}</p><small className="assignment-due">{dueLabel(a.dueAt)} · {dateLabel(a.dueAt)}{a.personalTargetAt?" · Your target "+dateLabel(a.personalTargetAt):""}</small><NavLink className="text-link assignment-draft-link" to={`/review?assignmentId=${encodeURIComponent(a.id)}`}>Open draft workspace <ArrowUpRight size={12}/></NavLink>{a.personalNotes && <p className="personal-note">Note: {a.personalNotes}</p>}</div><div className="assignment-actions"><AssignmentStateBadges assignment={a} overdue={overdue}/><PersonalStatusSelect assignment={a} label={`Update personal status for ${a.title}`} onStatus={onStatus}/>{a.source!=="canvas"&&<div className="row-actions"><button aria-label={`Edit ${a.title}`} className="icon-action" onClick={()=>onEdit(a.id)}><Pencil size={14}/></button><button aria-label={`Delete ${a.title}`} className="icon-action danger-action" onClick={()=>{if(window.confirm(`Delete “${a.title}” from this local demo?`))onDelete(a.id)}}><Trash2 size={14}/></button></div>}</div></article>;
}

/** The queue itself (toolbar, groups, rows). Used by the Assignments page and the course workspace's Work tab. */
export function AssignmentQueue({ model }: { model: AssignmentsModel }) {
  const { snapshot, filters, groups, filtered } = model;
  const row = (a: AcademicAssignment) => <AssignmentRow key={a.id} a={a} snapshot={snapshot} onStatus={model.setStatus} onEdit={model.setEditor} onDelete={model.remove}/>;
  return <>
    <div className="assignment-summary assignment-summary-wide"><div><strong>{model.scoped.length}</strong><span>Tracked items</span></div><div><strong>{model.scoped.filter(a=>!isFinishedForPlanning(a)).length}</strong><span>Open</span></div><div><strong>{model.scoped.filter(a=>needsAttention(a)).length}</strong><span>Needs attention</span></div><div><strong>{model.lifecycles.filter(item=>item.completedWithoutProviderConfirmation).length}</strong><span>Completed by you</span></div><div><strong>{model.lifecycles.filter(item=>item.providerComplete).length}</strong><span>Submitted / graded</span></div></div>
    {model.editor && <AssignmentEditor key={model.editor} courses={model.editorCourses} initial={model.editing} onSave={model.save} onCancel={model.closeEditor}/>}
    <section className="panel assignment-panel"><div className="assignment-toolbar"><label className="assignment-search"><Search size={16}/><input aria-label="Search assignments" placeholder="Search assignments and notes..." value={filters.query} onChange={e=>model.setQuery(e.target.value)}/></label><label className="filter-control"><Filter size={14}/><select aria-label="Filter by personal status" value={filters.personal} onChange={e=>model.setPersonal(e.target.value as PersonalFacet)}><option value="all">Personal: all</option>{PERSONAL_ASSIGNMENT_STATUSES.map(key=><option key={key} value={key}>Personal: {PERSONAL_STATUS_SHORT_LABELS[key]}</option>)}<option value="none">Personal: none recorded</option></select></label><label className="filter-control"><select aria-label="Filter by official status" value={filters.official} onChange={e=>model.setOfficial(e.target.value as OfficialFacet)}><option value="all">Official: all</option><option value="submitted">Official: {PROVIDER_STATUS_LABELS.submitted}</option><option value="graded">Official: {PROVIDER_STATUS_LABELS.graded}</option><option value="none">Official: none recorded</option></select></label>{!model.scopedToCourse&&<label className="filter-control"><select aria-label="Filter by course" value={filters.course} onChange={e=>model.setCourse(e.target.value)}><option value="all">All courses</option>{model.courseOptions.map(c=><option key={c.id} value={c.id}>{c.code}{model.activeIds.has(c.id)?"":" (archived)"}</option>)}</select></label>}{model.inactiveCourses.length>0&&<label className="cal-check"><input type="checkbox" checked={filters.includeArchived} onChange={e=>model.setIncludeArchived(e.target.checked)}/>Include archived and concluded courses ({model.inactiveCourses.length})</label>}<label className="filter-control"><select aria-label="Sort assignments" value={filters.sort} onChange={e=>model.setSort(e.target.value as AssignmentSortMode)}><option value="due">Sort: due date</option><option value="target">Sort: your target date</option><option value="priority">Sort: priority</option><option value="updated">Sort: recently updated</option></select></label><div className="view-toggle" role="group" aria-label="Assignment view"><button type="button" aria-pressed={filters.view==="grouped"} className={filters.view==="grouped"?"active":""} onClick={()=>model.setView("grouped")}>Grouped</button><button type="button" aria-pressed={filters.view==="list"} className={filters.view==="list"?"active":""} onClick={()=>model.setView("list")}>List</button></div></div>
      <div className="assignment-list">{filters.view==="grouped"?groups.map(group=><section className="assignment-group" key={group.id} aria-label={group.title}><header className="assignment-group-head"><b>{group.title}</b><span>{group.assignments.length} · {group.note}</span></header>{group.assignments.map(row)}</section>):filtered.map(row)}
      {filtered.length===0 && <div className="empty-state"><Search size={22}/><b>No assignments match those filters.</b><span>Try a different search or status.</span></div>}</div>
      <div className="list-footnote">Personal statuses, targets and notes are NORTHSTAR planning data. They do not represent official Canvas submission records. “Completed by you” means you finished your own work; it is not a submission. Submitted or Graded appears only when Canvas (or demo data) records it; open a Canvas assignment to edit your personal plan.</div>
    </section>
  </>;
}

export function AssignmentsPage() {
  const model = useAssignmentsModel();
  return <div className="content workspace-page">
    <div className="page-intro page-intro-row"><div><div className="eyebrow"><i/> COURSEWORK MANAGEMENT</div><h1>Assignments<em>.</em></h1><p>One clear queue for every piece of work across your courses.</p></div><button className="primary-action" onClick={model.openNew}><Plus size={15}/> New assignment</button></div>
    <AssignmentQueue model={model}/>
  </div>;
}

export function AssignmentDetailPage() {
  const { assignmentId } = useParams();
  const index = useProjectionIndex();
  const model = useAssignmentDetailModel(assignmentId);
  if(!model)return <div className="content workspace-page"><div className="empty-state"><b>Assignment not found.</b><NavLink to="/assignments">Return to assignments</NavLink></div></div>;
  const { assignment, course, grade, linkedEvents, artifacts, draft, official } = model;
  const overdue=isPastDue(assignment)&&!isFinishedForPlanning(assignment);
  return <div className="content workspace-page assignment-detail-page">
    <div className="page-intro"><NavLink className="text-link" to="/assignments"><ArrowLeft size={13}/> All assignments</NavLink><div className="eyebrow"><i/> ASSIGNMENT BRIEF · {course?.code??"COURSE"} · <span className="origin-label">{originLabel(assignment.source)}</span></div><h1>{assignment.title}<em>.</em></h1><p>{course?.name??"Course unavailable"} · {course?.instructor??"Instructor not listed"}</p></div>
    {official&&<AssignmentOfficialPanel index={index} id={assignment.id}/>}
    <div className="assignment-detail-grid">
      <section className="panel assignment-brief">
        <div className="panel-head"><div><span className="eyebrow">COURSEWORK DETAILS</span><h3>Assignment brief</h3></div><AssignmentStateBadges assignment={assignment} overdue={overdue}/></div>
        <p className="assignment-detail-description">{assignment.description||(official?"Canvas provides no instructions for this assignment.":"No assignment instructions have been added to this local record.")}</p>{official&&<SourceNote index={index} id={assignment.id}/>}
        <div className="assignment-detail-facts"><div><span>Due date</span><b>{dateLabel(assignment.dueAt)}</b><small>{assignment.dueAt?new Date(assignment.dueAt).toLocaleTimeString([], {hour:"numeric",minute:"2-digit"}):"Not set by the course"}</small></div><div><span>Points possible</span><b>{assignment.pointsPossible??"—"}</b><small>Points</small></div><div><span>Estimated effort</span><b>{assignment.estimatedMinutes}</b><small>Minutes</small></div><div><span>Priority</span><b>{assignment.priority.toUpperCase()}</b><small>Personal priority</small></div></div>
        <div className="assignment-detail-notes"><span className="eyebrow">PERSONAL NOTES</span><p>{assignment.personalNotes||(official?"No personal notes yet. Add them in Your personal plan.":"No personal notes yet. Use Edit in the assignment list to add your own reminders.")}</p></div>
        {official?<p className="editor-hint">Local file attachments are available for NORTHSTAR assignments; for Canvas assignments, use Canvas or a writing draft.</p>:<div className="assignment-artifacts"><div className="panel-head"><div><span className="eyebrow">LOCAL FILES</span><h3>Attachments</h3></div><label className="primary-action file-attach-action"><Upload size={13}/> Attach file<input type="file" onChange={event=>{const file=event.target.files?.[0];if(file)model.attach(assignment.id,file);event.target.value="";}}/></label></div>{artifacts.length?artifacts.map(item=><div className="artifact-row" key={item.id}><span><b>{item.fileName}</b><small>{item.mimeType} · {(item.sizeBytes/1024/1024).toFixed(item.sizeBytes>=1024*1024?1:2)} MB</small></span><button className="icon-action" aria-label={"Download "+item.fileName} onClick={()=>model.download(item.id)}><Download size={13}/></button><button className="icon-action danger-action" aria-label={"Remove "+item.fileName} onClick={()=>{if(window.confirm("Remove this local attachment?"))model.removeArtifact(item.id);}}><Trash2 size={13}/></button></div>):<p className="empty-inline">No local files attached yet.</p>}{model.artifactMessage&&<p className="editor-hint" role="status">{model.artifactMessage}</p>}<p className="editor-hint">Files stay in this browser's IndexedDB. They are not uploaded to Canvas or included in a normal academic JSON backup.</p></div>}
        <div className="assignment-detail-actions">{!official&&<NavLink className="quiet-action" to={`/assignments?edit=${encodeURIComponent(assignment.id)}`}><Pencil size={13}/> Edit assignment</NavLink>}<label>Personal workflow status<PersonalStatusSelect assignment={assignment} label="Personal assignment status" onStatus={model.setStatus}/></label><NavLink className="primary-action" to={`/review?assignmentId=${encodeURIComponent(assignment.id)}`}><Pencil size={14}/>{draft?"Continue saved draft":"Open writing workspace"}</NavLink></div>
        <p className="editor-hint">Personal workflow statuses stay in NORTHSTAR. “Completed (marked by you)” records that you finished your own work; it is not a submission. Submitted and Graded come only from the provider (or demo data) and are display-only; NORTHSTAR does not submit work or change institution records.</p>
      </section>
      <aside className="assignment-detail-aside">
        <section className="panel"><span className="eyebrow">COURSE CONTEXT</span><h3>{course?.code??"Course"}</h3><p>{course?.name??"This assignment is not linked to an available course."}</p>{course&&<NavLink className="text-link" to={`/courses/${course.id}/work`}>Open course hub <ArrowUpRight size={12}/></NavLink>}</section>
        <section className="panel"><span className="eyebrow">CONNECTED WORK</span><div className="detail-related"><b>{draft?"Saved writing draft":"No linked draft"}</b><small>{draft?`Last saved ${dateLabel(draft.savedAt)}`:"Writing drafts can be linked from the writing workspace."}</small></div><div className="detail-related"><b>{linkedEvents.length} calendar item{linkedEvents.length===1?"":"s"}</b><small>Personal events linked to this assignment</small></div>{grade&&<div className="detail-related"><b>{grade.status==="graded"?`${grade.score} / ${grade.pointsPossible} points`:"Grade pending"}</b><small>{grade.feedback||"Gradebook record"}</small></div>}<NavLink className="text-link" to="/calendar">Open calendar <ArrowUpRight size={12}/></NavLink></section>
      </aside>
    </div>
  </div>;
}
