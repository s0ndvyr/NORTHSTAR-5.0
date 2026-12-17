import { useState, type FormEvent } from "react";
import { NavLink, useParams } from "react-router-dom";
import { ArrowLeft, ArrowUpRight, CalendarRange, ChevronLeft, ChevronRight, RefreshCw, Download, Filter, Pencil, Plus, Save, Search, Trash2, Upload, X } from "lucide-react";
import type { AcademicAssignment, AcademicSnapshot, AssignmentPriority, PersonalAssignmentStatus } from "../../domain/academic";
import { PERSONAL_ASSIGNMENT_STATUSES, PERSONAL_STATUS_SHORT_LABELS, PROVIDER_STATUS_LABELS, isFinishedForPlanning, isPastDue } from "../../domain/academic";
import type { OfficialFacet, PersonalFacet } from "../../domain/workspace-intelligence";
import { AssignmentStateBadges, PersonalStatusSelect, useWorkspaceCapabilities } from "../../AssignmentState";
import { AssignmentOfficialPanel, SourceNote } from "../../provider/ProviderViews";
import { useProjectionIndex, useProvider } from "../../provider/useProviderStore";
import { canvasFreshness } from "../../domain/dashboard-data";
import { originLabel } from "../../workspaces/shared";
import { dateLabel, dueLabel, localDateTime, type AssignmentSaveInput } from "../academic-context";
import { QUICK_VIEWS, useAssignmentDetailModel, useAssignmentsModel, type AssignmentsModel, type GroupChoice, type QuickView, type RangeChoice, type SortChoice } from "./useAssignmentsModel";
import { STATUS_LABELS, formatLocalDate, type CourseworkItem } from "../../domain/coursework";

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

function AssignmentRow({ a, item, snapshot, onStatus, onEdit, onDelete }: { a: AcademicAssignment; item?: CourseworkItem; snapshot: AcademicSnapshot; onStatus: (id: string, status: PersonalAssignmentStatus) => void; onEdit: (id: string) => void; onDelete: (id: string) => void }) {
  const overdue = isPastDue(a) && !isFinishedForPlanning(a);
  const finished = isFinishedForPlanning(a);
  return <article className={"assignment-row"+(finished?" assignment-row-finished":"")}><div className="assignment-main"><div className="assignment-meta"><span>{snapshot.courses.find(c=>c.id===a.courseId)?.code}</span><span>·</span><span>{a.pointsPossible??"—"} pts</span><span>·</span><span>{a.estimatedMinutes} min</span><span>·</span><span>{a.priority.toUpperCase()}</span><span>·</span><span className="origin-label">{originLabel(a.source)}</span></div><h3><NavLink to={`/assignments/${a.id}`}>{a.title}</NavLink></h3>{item&&<CourseworkLine item={item}/>}<p>{a.description || "No description added."}</p><small className="assignment-due">{dueLabel(a.dueAt)} · {dateLabel(a.dueAt)}{a.personalTargetAt?" · Your target "+dateLabel(a.personalTargetAt):""}</small><NavLink className="text-link assignment-draft-link" to={`/review?assignmentId=${encodeURIComponent(a.id)}`}>Open draft workspace <ArrowUpRight size={12}/></NavLink>{a.personalNotes && <p className="personal-note">Note: {a.personalNotes}</p>}</div><div className="assignment-actions"><AssignmentStateBadges assignment={a} overdue={overdue}/><PersonalStatusSelect assignment={a} label={`Update personal status for ${a.title}`} onStatus={onStatus}/>{a.source!=="canvas"&&<div className="row-actions"><button aria-label={`Edit ${a.title}`} className="icon-action" onClick={()=>onEdit(a.id)}><Pencil size={14}/></button><button aria-label={`Delete ${a.title}`} className="icon-action danger-action" onClick={()=>{if(window.confirm(`Delete “${a.title}” from this local demo?`))onDelete(a.id)}}><Trash2 size={14}/></button></div>}</div></article>;
}

/** NORTHSTAR's reading of the item: status (with how sure it is), marking period, history and Canvas updates. */
export function CourseworkLine({ item }: { item: CourseworkItem }) {
  const why = item.status === "missing" ? (item.certainty === "canvas" ? "Canvas marks this missing" : "You marked this missing")
    : item.status === "overdue" ? "Past due · Canvas has not marked it missing" : item.status === "submitted" ? "Not missing" : "";
  return <div className="cw-line"><span className={"cw-status cw-" + item.status} title={why || undefined}>{STATUS_LABELS[item.status]}</span>{why&&<span className="cw-note">{why}</span>}{item.period&&<span className="cw-chip">{item.period.name}</span>}{item.scope!=="current"&&<span className="cw-chip">{item.scope==="historical"?"Earlier work":"Archived course"}</span>}{item.recentlyUpdated&&<span className="cw-chip cw-updated">Updated in Canvas</span>}{item.facts.late&&<span className="cw-chip">Late in Canvas</span>}</div>;
}

/**
 * Canvas freshness where coursework is judged (5.0.6.3 §9). Canvas does not push changes: NORTHSTAR reads them when it
 * opens, when it returns to the foreground and on its schedule while open. This line says how old the data is, whether
 * the last read was partial or failed, and offers a refresh; it never claims real-time data.
 */
function CanvasFreshnessLine() {
  const provider = useProvider();
  const index = useProjectionIndex();
  if (!index.connected && !index.lastSuccessfulSync) return null;
  const freshness = canvasFreshness(index, Date.now());
  const finished = provider.state.runs.filter(run => run.finishedAt);
  const last = finished[finished.length - 1];
  const read = index.lastSuccessfulSync ? new Date(index.lastSuccessfulSync).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }) : null;
  const state = provider.syncing ? "Reading Canvas now…" : !provider.online ? `Offline · showing Canvas data from ${read ?? "the last read"}`
    : !read ? "Canvas has not been read yet" : `Canvas data ${freshness === "current" ? "is current" : freshness === "aging" ? "is a few hours old" : "may be out of date"} · last read ${read}`;
  const status = last?.status;
  const note = status === "partial" ? " · some areas could not be read (see Canvas status)" : status && status !== "succeeded" ? " · the last refresh did not finish" : "";
  const every = provider.state.settings.autoRefreshMinutes;
  return <div className={"canvas-freshness fresh-" + freshness} role="status"><RefreshCw size={12} aria-hidden="true"/><span>{state}{note}{every ? ` · checked every ${every} min while open` : ""}</span><button type="button" className="quiet-action" disabled={Boolean(provider.syncing) || !provider.online} onClick={() => void provider.refresh("manual")}>Refresh now</button></div>;
}

const RANGE_NOTE = { "marking-periods": "your marking periods", term: "your current Canvas term", inferred: "the last 120 days (set up marking periods in Settings for an exact start)" } as const;

/** The queue itself (overview, scope, toolbar, groups, rows). Used by the Assignments page and the course workspace's Work tab. */
export function AssignmentQueue({ model }: { model: AssignmentsModel }) {
  const { snapshot, filters, groups, filtered, summary, resolved, byId } = model;
  const row = (a: AcademicAssignment) => <AssignmentRow key={a.id} a={a} item={byId.get(a.id)} snapshot={snapshot} onStatus={model.setStatus} onEdit={model.setEditor} onDelete={model.remove}/>;
  const stat = (quick: QuickView, value: number, label: string, tone = "") => <button type="button" className={"cw-stat" + (tone ? " " + tone : "")} aria-pressed={filters.quick === quick} onClick={() => model.setQuick(filters.quick === quick ? "all" : quick)}><strong>{value}</strong><span>{label}</span></button>;
  return <>
    <div className="coursework-overview" role="group" aria-label="Coursework overview">
      {stat("all", summary.total, filters.range === "history" ? "Earlier work" : filters.range === "all" ? "All work" : "In view")}
      {stat("missing", summary.missing, "Missing", summary.missing ? "tone-danger" : "")}
      {stat("overdue", summary.overdue, "Overdue · not confirmed", summary.overdue ? "tone-warning" : "")}
      {stat("week", summary.dueThisWeek, "Due this week")}
      {stat("submitted", summary.submitted, "Awaiting grade")}
      {stat("completed", summary.completed, "Done (your mark)")}
    </div>
    <CanvasFreshnessLine/>
    {model.editor && <AssignmentEditor key={model.editor} courses={model.editorCourses} initial={model.editing} onSave={model.save} onCancel={model.closeEditor}/>}
    <section className="panel assignment-panel">
      <div className="assignment-scope-bar">
        <label className="filter-control range-control"><CalendarRange size={14}/><select aria-label="Show work from" value={filters.range} onChange={e=>model.setRange(e.target.value as RangeChoice)}>
          <option value="current">{resolved.configured ? "This school year" : "Current work"}</option>
          {resolved.current&&<option value="period">This marking period · {resolved.current.name}</option>}
          {resolved.periods.filter(item => item.id !== resolved.current?.id).map(item=><option key={item.id} value={"period:"+item.id}>{item.name} · {item.status === "completed" ? "ended" : "upcoming"}</option>)}
          <option value="history">History · earlier work</option><option value="all">Everything</option>
        </select></label>
        <div className="quick-views" role="group" aria-label="Quick views">{QUICK_VIEWS.map(item=><button key={item.id} type="button" aria-pressed={filters.quick===item.id} className={filters.quick===item.id?"active":""} onClick={()=>model.setQuick(item.id)}>{item.label}</button>)}</div>
      </div>
      <div className="assignment-toolbar"><label className="assignment-search"><Search size={16}/><input aria-label="Search assignments" placeholder="Search titles, courses, teachers, descriptions, notes..." value={filters.query} onChange={e=>model.setQuery(e.target.value)}/></label><label className="filter-control"><Filter size={14}/><select aria-label="Filter by personal status" value={filters.personal} onChange={e=>model.setPersonal(e.target.value as PersonalFacet)}><option value="all">Personal: all</option>{PERSONAL_ASSIGNMENT_STATUSES.map(key=><option key={key} value={key}>Personal: {PERSONAL_STATUS_SHORT_LABELS[key]}</option>)}<option value="none">Personal: none recorded</option></select></label><label className="filter-control"><select aria-label="Filter by official status" value={filters.official} onChange={e=>model.setOfficial(e.target.value as OfficialFacet)}><option value="all">Official: all</option><option value="submitted">Official: {PROVIDER_STATUS_LABELS.submitted}</option><option value="graded">Official: {PROVIDER_STATUS_LABELS.graded}</option><option value="none">Official: none recorded</option></select></label>{!model.scopedToCourse&&<label className="filter-control"><select aria-label="Filter by course" value={filters.course} onChange={e=>model.setCourse(e.target.value)}><option value="all">All courses</option>{model.courseOptions.map(c=><option key={c.id} value={c.id}>{c.code}{model.activeIds.has(c.id)?"":" (archived)"}</option>)}</select></label>}{model.inactiveCourses.length>0&&<label className="cal-check"><input type="checkbox" checked={filters.includeArchived} onChange={e=>model.setIncludeArchived(e.target.checked)}/>Include archived and concluded courses ({model.inactiveCourses.length})</label>}<label className="filter-control"><select aria-label="Sort assignments" value={filters.sort} onChange={e=>model.setSort(e.target.value as SortChoice)}><option value="due">Sort: due date, soonest</option><option value="due-desc">Sort: due date, latest first</option><option value="missing-first">Sort: missing and overdue first</option><option value="target">Sort: your target date</option><option value="priority">Sort: priority</option><option value="updated">Sort: recently updated</option><option value="published">Sort: recently published</option><option value="course">Sort: course</option><option value="title">Sort: title</option><option value="status">Sort: status</option><option value="period">Sort: marking period</option></select></label>{filters.view==="grouped"&&<label className="filter-control"><select aria-label="Group assignments by" value={filters.groupBy} onChange={e=>model.setGroupBy(e.target.value as GroupChoice)}><option value="planning">Group: planning</option><option value="date">Group: due date</option><option value="week">Group: week</option><option value="course">Group: course</option><option value="period">Group: marking period</option><option value="status">Group: status</option></select></label>}<div className="view-toggle" role="group" aria-label="Assignment view"><button type="button" aria-pressed={filters.view==="grouped"} className={filters.view==="grouped"?"active":""} onClick={()=>model.setView("grouped")}>Grouped</button><button type="button" aria-pressed={filters.view==="list"} className={filters.view==="list"?"active":""} onClick={()=>model.setView("list")}>List</button></div>
        <details className="more-filters"><summary>More filters</summary><div><label>Source<select aria-label="Filter by source" value={filters.source} onChange={e=>model.setSource(e.target.value as "all" | "canvas" | "personal")}><option value="all">Canvas and your own</option><option value="canvas">Canvas only</option><option value="personal">Your own only</option></select></label><label>Due from<input type="date" aria-label="Due from" value={filters.dueFrom} onChange={e=>model.setDueFrom(e.target.value)}/></label><label>Due until<input type="date" aria-label="Due until" value={filters.dueTo} onChange={e=>model.setDueTo(e.target.value)}/></label></div></details>
      </div>
      {model.active.length>0&&<div className="active-filters" aria-label="Active filters">{model.active.map(chip=><button key={chip.id} type="button" className="filter-chip" aria-label={"Remove filter " + chip.label} onClick={chip.clear}>{chip.label}<X size={11}/></button>)}<button type="button" className="clear-filters" onClick={model.clearAll}>Clear all</button></div>}
      <div className="assignment-list">{filters.view==="grouped"?(model.sections?model.sections.map(section=><section className={"assignment-group" + (filters.groupBy==="date"?" date-group":"")} key={section.key} aria-label={section.label}><header className="assignment-group-head"><b>{section.label}</b><span>{section.items.length} {section.items.length===1?"item":"items"}</span></header>{section.items.map(item=>row(item.assignment))}</section>):groups.map(group=><section className="assignment-group" key={group.id} aria-label={group.title}><header className="assignment-group-head"><b>{group.title}</b><span>{group.assignments.length} · {group.note}</span></header>{group.assignments.map(row)}</section>)):filtered.map(row)}
      {filtered.length===0 && <div className="empty-state"><Search size={22}/><b>{model.scoped.length===0&&filters.range!=="all"?"No work in this range.":"No assignments match those filters."}</b><span>{model.scoped.length===0&&filters.range!=="all"?"Choose another range above, such as History or Everything.":"Try a different search, view or filter."}</span></div>}</div>
      <div className="list-footnote">Current work starts {formatLocalDate(model.window.startsOn, "short")}, from {RANGE_NOTE[model.window.basis]}. Earlier work is kept under History. Missing means Canvas marked it missing or you did; past-due work Canvas has not marked missing is shown as overdue. Personal statuses, targets and notes are NORTHSTAR planning data. They do not represent official Canvas submission records. “Completed by you” means you finished your own work; it is not a submission. Submitted or Graded appears only when Canvas (or demo data) records it; open a Canvas assignment to edit your personal plan.</div>
    </section>
  </>;
}

const fullDate = (iso: string | null | undefined, timeZone: string) => iso ? new Intl.DateTimeFormat("en-US", { timeZone, weekday: "short", month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit", timeZoneName: "short" }).format(new Date(iso)) : null;

/** NORTHSTAR's interpretation, kept apart from the official record below it and from the personal plan (5.0.6.3 §8). */
function CourseworkReading({ item, timeZone }: { item: CourseworkItem; timeZone: string }) {
  const facts: Array<[string, string, string]> = [
    ["Status in NORTHSTAR", STATUS_LABELS[item.status], item.status === "missing" ? (item.certainty === "canvas" ? "Canvas marks it missing" : "You marked it missing") : item.status === "overdue" ? "Past due; Canvas has not marked it missing" : item.certainty === "inferred" ? "From the due date" : item.certainty === "canvas" ? "From Canvas" : "From your own mark"],
    ["Marking period", item.period?.name ?? (item.dueDate ? "Outside your periods" : "No due date"), item.scope === "current" ? "Current work" : item.scope === "historical" ? "Earlier work (History)" : "Archived or concluded course"],
    ["Due", fullDate(item.assignment.dueAt, timeZone) ?? "No due date", item.dueDate ? "Your time zone" : "Set by the course, or none"],
    ["Published", fullDate(item.facts.publishedAt, timeZone) ?? "—", item.facts.publishedAt ? "When it opened in Canvas" : "Not provided"],
    ["Last changed", fullDate(item.facts.updatedAt, timeZone) ?? "—", item.recentlyUpdated ? "Updated in the last 3 days" : item.facts.updatedAt ? "Canvas's last change" : "Not provided"],
  ];
  return <section className="panel coursework-reading" aria-label="NORTHSTAR reading"><div className="panel-head"><div><span className="eyebrow">NORTHSTAR READING · DERIVED, NOT OFFICIAL</span><h3>Where this stands</h3></div><span className={"cw-status cw-" + item.status}>{STATUS_LABELS[item.status]}</span></div>
    <div className="assignment-detail-facts">{facts.map(([label, value, note]) => <div key={label}><span>{label}</span><b>{value}</b><small>{note}</small></div>)}</div></section>;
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
  const { assignment, course, grade, linkedEvents, artifacts, draft, official, item, neighbours } = model;
  const overdue=isPastDue(assignment)&&!isFinishedForPlanning(assignment);
  return <div className="content workspace-page assignment-detail-page">
    <div className="page-intro"><nav className="detail-nav" aria-label="Assignment navigation"><NavLink className="text-link" to={neighbours.backHref}><ArrowLeft size={13}/> {neighbours.backLabel}</NavLink>{neighbours.position&&<span className="detail-position">{neighbours.position}</span>}{neighbours.previous&&<NavLink className="quiet-action" to={"/assignments/"+encodeURIComponent(neighbours.previous)}><ChevronLeft size={13}/> Previous</NavLink>}{neighbours.next&&<NavLink className="quiet-action" to={"/assignments/"+encodeURIComponent(neighbours.next)}>Next <ChevronRight size={13}/></NavLink>}</nav><div className="eyebrow"><i/> ASSIGNMENT BRIEF · {course?.code??"COURSE"} · <span className="origin-label">{originLabel(assignment.source)}</span></div><h1>{assignment.title}<em>.</em></h1><p>{course?.name??"Course unavailable"} · {course?.instructor??"Instructor not listed"}</p></div>
    {item&&<CourseworkReading item={item} timeZone={model.timeZone}/>}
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
