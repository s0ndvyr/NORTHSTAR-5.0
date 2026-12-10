import { useState, type FormEvent } from "react";
import { NavLink, useParams } from "react-router-dom";
import { Archive, ArrowLeft, ArrowUpRight, CalendarDays, Eye, EyeOff, GraduationCap, Library, Pencil, Plus, RotateCcw, Save, X } from "lucide-react";
import type { AcademicCourse, AcademicSnapshot, CourseVisibility } from "../domain/academic";
import { assignmentStateText, dueTime, isFinishedForPlanning, needsAttention } from "../domain/academic";
import { createCourse, setCourseVisibility, updateCourse, type CourseInput } from "../domain/academic-repository";
import { courseDisplayName, courseLinkedRecords, courseState } from "../domain/course-lifecycle";
import { selectCourseProgress } from "../domain/workspace-intelligence";
import { buildCalendarItems, KIND_LABELS } from "../domain/calendar-model";
import { localTimeZone } from "../domain/timezone";
import { useDataSource, useProjectionIndex, useProvider } from "../provider/useProviderStore";
import { CourseContentPanel } from "../provider/ProviderViews";
import { Sheet, originLabel, type LocalWorkspace } from "./shared";

/**
 * Courses (Phase 5.0.3; COURSE-WORKSPACE-AND-LIFECYCLE-SPECIFICATION.md). Identity is the canonical course id (two
 * courses with the same name stay two courses). Canvas facts are read-only; the label, colour, goals, notes and the
 * archive/hide state are the student's own (a local field, or the NORTHSTAR overlay for a Canvas course). WC-04: archive
 * and hide never delete and never detach anything; both are reversible. "Concluded in Canvas" is the institution's state
 * and is shown separately from the student's own archive.
 */
type Section = "active" | "hidden" | "archived" | "concluded";
const SECTIONS: Array<{ id: Section; label: string; empty: string }> = [
  { id: "active", label: "Active", empty: "No active courses. Add one, or restore a course from Hidden or Archived." },
  { id: "hidden", label: "Hidden", empty: "Nothing hidden. Hiding keeps a course and all its work, out of your planning views." },
  { id: "archived", label: "Archived", empty: "Nothing archived. Archive a finished course to keep it as history." },
  { id: "concluded", label: "Concluded in Canvas", empty: "No courses have been concluded in Canvas." },
];
function sectionOf(course: AcademicCourse): Section {
  const state = courseState(course);
  if (state.personal !== "active") return state.personal;
  return state.official === "concluded" ? "concluded" : "active";
}
const LINK_LABELS: Record<keyof ReturnType<typeof courseLinkedRecords>, string> = {
  assignments: "assignments", events: "calendar events", gradeItems: "grade records", resources: "resources", studyCards: "study items", writingDrafts: "writing drafts", attachments: "attachments",
};

/** Saves a personal course change: the local record, or the NORTHSTAR overlay of a Canvas course (Canvas is never written). */
function usePersonalCourseSave(workspace: LocalWorkspace) {
  const provider = useProvider();
  return async (course: AcademicCourse, patch: { visibility?: CourseVisibility; personalGoals?: string; personalNotes?: string; personalLabel?: string }): Promise<string> => {
    if (course.source === "canvas") {
      const overlay = { ...patch, ...(patch.visibility ? { visibility: patch.visibility, visibilityChangedAt: new Date().toISOString() } : {}) };
      return (await provider.saveOverlay("course", course.id, overlay, "Course " + Object.keys(patch).join(", "))).message;
    }
    const ok = workspace.apply(snapshot => {
      let next = snapshot;
      if (patch.visibility) next = setCourseVisibility(next, course.id, patch.visibility);
      const { visibility: _visibility, ...fields } = patch;
      if (Object.keys(fields).length) {
        const current = next.courses.find(item => item.id === course.id);
        if (current) next = updateCourse(next, course.id, { code: current.code, name: current.name, instructor: current.instructor, color: current.color, progress: current.progress, personalLabel: current.personalLabel, personalGoals: current.personalGoals, personalNotes: current.personalNotes, ...fields });
      }
      return next;
    });
    return ok ? "Saved." : "Not saved.";
  };
}

export function VisibilityDialog({ course, target, view, onConfirm, onClose }: { course: AcademicCourse; target: CourseVisibility; view: AcademicSnapshot; onConfirm: () => void; onClose: () => void }) {
  const linked = courseLinkedRecords(view, course.id);
  const rows = (Object.keys(linked) as Array<keyof typeof linked>).filter(key => linked[key] > 0);
  const verb = target === "archived" ? "Archive" : target === "hidden" ? "Hide" : "Restore";
  return <Sheet eyebrow={course.code} title={verb + " " + course.name + "?"} onClose={onClose}>
    <div className="visibility-dialog">
      {target === "active" ? <p>The course returns to your active planning: dashboard, notifications, workload, calendar and the default lists.</p>
        : <p>{target === "archived" ? "Archiving keeps the course as history." : "Hiding takes the course out of sight for now."} It leaves your dashboard, notifications, workload and the default calendar and lists. <b>Nothing is deleted or unlinked</b>, and you can restore it at any time from the {target === "archived" ? "Archived" : "Hidden"} section.</p>}
      {rows.length > 0 && <><p className="editor-hint">Everything linked to this course stays linked:</p><ul className="linked-counts">{rows.map(key => <li key={key}><b>{linked[key]}</b> {LINK_LABELS[key]}</li>)}</ul></>}
      {course.source === "canvas" && <p className="editor-hint">This changes only your NORTHSTAR view. The course in Canvas, its assignments and grades are not changed.</p>}
      <div className="editor-actions"><button type="button" className="quiet-action" onClick={onClose}>Cancel</button><button type="button" className="primary-action" onClick={onConfirm}>{verb} course</button></div>
    </div>
  </Sheet>;
}

function CourseEditor({ initial, onSave, onCancel }: { initial?: AcademicCourse; onSave: (input: CourseInput) => void; onCancel: () => void }) {
  const [code, setCode] = useState(initial?.code ?? "");
  const [name, setName] = useState(initial?.name ?? "");
  const [instructor, setInstructor] = useState(initial?.instructor ?? "");
  const [color, setColor] = useState(initial?.color ?? "blue");
  const [label, setLabel] = useState(initial?.personalLabel ?? "");
  const [goals, setGoals] = useState(initial?.personalGoals ?? "");
  const [notes, setNotes] = useState(initial?.personalNotes ?? "");
  const submit = (event: FormEvent<HTMLFormElement>) => { event.preventDefault(); onSave({ code, name, instructor, color, progress: initial?.progress ?? 0, personalLabel: label.trim() || undefined, personalGoals: goals.trim() || undefined, personalNotes: notes.trim() || undefined }); };
  return <form className="panel editor-panel" onSubmit={submit}>
    <div className="panel-head"><div><span className="eyebrow">{initial ? "EDIT COURSE" : "NEW COURSE"}</span><h3>{initial ? "Update course details" : "Add a course"}</h3></div><button type="button" className="icon-action" aria-label="Close course editor" onClick={onCancel}><X size={17}/></button></div>
    <div className="editor-grid">
      <label>Course code<input required maxLength={24} value={code} onChange={e => setCode(e.target.value)} placeholder="e.g. PSY 201"/></label>
      <label>Course name<input required maxLength={100} value={name} onChange={e => setName(e.target.value)} placeholder="Course title"/></label>
      <label>Instructor<input required maxLength={100} value={instructor} onChange={e => setInstructor(e.target.value)} placeholder="Instructor name"/></label>
      <label>Course accent<select value={color} onChange={e => setColor(e.target.value)}><option value="blue">Blue</option><option value="green">Green</option><option value="amber">Amber</option><option value="violet">Violet</option><option value="rose">Rose</option></select></label>
      <label>Personal label<input maxLength={120} value={label} onChange={e => setLabel(e.target.value)} placeholder="Optional nickname, shown beside the name"/></label>
      <label className="wide">Goals<textarea rows={2} maxLength={20000} value={goals} onChange={e => setGoals(e.target.value)} placeholder="What do you want from this course?"/></label>
      <label className="wide">Course notes<textarea rows={2} maxLength={20000} value={notes} onChange={e => setNotes(e.target.value)} placeholder="Anything to remember about this course"/></label>
    </div>
    <p className="editor-hint">New courses are added to the current term. Course progress is calculated from the course’s assignments (0% until assignments exist). Existing linked records stay connected when course details change.</p>
    <div className="editor-actions"><button type="button" className="quiet-action" onClick={onCancel}>Cancel</button><button type="submit" className="primary-action"><Save size={14}/>{initial ? "Save course" : "Add course"}</button></div>
  </form>;
}

export function CoursesWorkspace({ view, workspace }: { view: AcademicSnapshot; workspace: LocalWorkspace }) {
  const [editor, setEditor] = useState<"new" | string | null>(null);
  const [section, setSection] = useState<Section>("active");
  const [pending, setPending] = useState<{ course: AcademicCourse; target: CourseVisibility } | null>(null);
  const [message, setMessage] = useState("");
  const source = useDataSource();
  const save = usePersonalCourseSave(workspace);
  const editing = typeof editor === "string" ? view.courses.find(course => course.id === editor) : undefined;
  const submit = (input: CourseInput) => {
    const ok = workspace.apply(snapshot => editor === "new" ? createCourse(snapshot, input) : typeof editor === "string" ? updateCourse(snapshot, editor, input) : snapshot);
    if (!ok) { setMessage("Not saved: the course code may already be in use."); return; }
    setMessage(""); setEditor(null); if (editor === "new") setSection("active");
  };
  const counts = Object.fromEntries(SECTIONS.map(item => [item.id, view.courses.filter(course => sectionOf(course) === item.id).length])) as Record<Section, number>;
  const shown = view.courses.filter(course => sectionOf(course) === section);
  const current = SECTIONS.find(item => item.id === section)!;
  return <div className="content workspace-page"><div className="page-intro page-intro-row"><div><div className="eyebrow"><i/> YOUR SEMESTER</div><h1>Courses<em>.</em></h1><p>Each course brings its assignments, calendar, study items and materials into one connected hub.</p></div><button className="primary-action" onClick={() => setEditor("new")}><Plus size={15}/> Add course</button></div>
    {editor && <CourseEditor key={editor} initial={editing} onSave={submit} onCancel={() => setEditor(null)}/>}
    <div className="segmented" role="tablist" aria-label="Course sections">{SECTIONS.filter(item => item.id === "active" || counts[item.id] > 0 || section === item.id).map(item => <button key={item.id} role="tab" aria-selected={section === item.id} className={section === item.id ? "active" : ""} onClick={() => setSection(item.id)}>{item.label} <span>{counts[item.id]}</span></button>)}</div>
    {message && <p className="editor-hint" role="status">{message}</p>}
    <div className="course-grid" role="tabpanel" aria-label={current.label + " courses"}>{shown.map(course => {
      const state = courseState(course);
      const progress = selectCourseProgress(view, course.id);
      return <article className={"panel course-card" + (state.inActivePlanning ? "" : " is-inactive")} key={course.id}>
        <NavLink to={`/courses/${course.id}`} className="course-card-link"><div className="course-card-top"><span>{course.code}</span><span className="origin-label">{originLabel(course.source)}</span><GraduationCap size={18}/></div>
          <h3>{course.name}{course.personalLabel && <small className="course-label"> ({course.personalLabel})</small>}</h3><p>{course.instructor}</p>
          {state.label && <span className="course-state-badge">{state.label}</span>}
          <div className="bar"><i style={{ width: `${progress}%` }}/></div><small>{progress}% course progress · {view.assignments.filter(a => a.courseId === course.id).length} assignments</small><span className="course-open">Open course hub <ArrowUpRight size={13}/></span></NavLink>
        <div className="course-card-actions">
          {course.source !== "canvas" && <button className="icon-action" aria-label={`Edit ${course.code}`} onClick={() => setEditor(course.id)}><Pencil size={13}/></button>}
          {state.personal === "active" ? <>
            <button className="icon-action" aria-label={`Hide ${course.code}`} title="Hide" onClick={() => setPending({ course, target: "hidden" })}><EyeOff size={13}/></button>
            <button className="icon-action" aria-label={`Archive ${course.code}`} title="Archive" onClick={() => setPending({ course, target: "archived" })}><Archive size={13}/></button>
          </> : <button className="icon-action" aria-label={`Restore ${course.code}`} title="Restore" onClick={() => setPending({ course, target: "active" })}><RotateCcw size={13}/></button>}
        </div>
      </article>;
    })}{!shown.length && <div className="empty-state">{current.empty}</div>}</div>
    <div className="footnote">{source?.hidesLocalDemo ? (source.providerName ?? "Canvas") + " courses are official and read-only; demo courses are not shown; your own courses are stored in this browser." : "Demo courses are illustrative; personal courses are stored in this browser."} Archived, hidden and concluded courses keep every assignment, grade, resource and study item.</div>
    {pending && <VisibilityDialog course={pending.course} target={pending.target} view={view} onClose={() => setPending(null)} onConfirm={async () => {
      const { course, target } = pending; setPending(null);
      const result = await save(course, { visibility: target });
      setMessage(result.startsWith("Not saved") ? result : (target === "active" ? course.code + " restored to active planning." : course.code + (target === "archived" ? " archived." : " hidden.") + " Nothing was deleted."));
    }}/>}
  </div>;
}

function CoursePlanPanel({ course, workspace }: { course: AcademicCourse; workspace: LocalWorkspace }) {
  const save = usePersonalCourseSave(workspace);
  const [goals, setGoals] = useState(course.personalGoals ?? "");
  const [notes, setNotes] = useState(course.personalNotes ?? "");
  const [message, setMessage] = useState("");
  return <form className="panel editor-panel course-plan" aria-label="Your goals and notes" onSubmit={async event => { event.preventDefault(); setMessage(await save(course, { personalGoals: goals.trim(), personalNotes: notes.trim() })); }}>
    <div className="panel-head"><div><span className="eyebrow">YOURS · NOT SHARED WITH {course.source === "canvas" ? "CANVAS" : "ANYONE"}</span><h3>Goals and notes</h3></div></div>
    <div className="editor-grid"><label className="wide">Goals<textarea rows={2} maxLength={20000} value={goals} onChange={e => setGoals(e.target.value)} placeholder="What do you want from this course?"/></label><label className="wide">Course notes<textarea rows={3} maxLength={20000} value={notes} onChange={e => setNotes(e.target.value)} placeholder="Anything to remember about this course"/></label></div>
    <div className="editor-actions">{message && <span className="editor-hint" role="status">{message}</span>}<button type="submit" className="primary-action"><Save size={14}/> Save goals and notes</button></div>
  </form>;
}

export function CourseDetailWorkspace({ view, workspace }: { view: AcademicSnapshot; workspace: LocalWorkspace }) {
  const { courseId } = useParams();
  const index = useProjectionIndex();
  const [pending, setPending] = useState<CourseVisibility | null>(null);
  const [message, setMessage] = useState("");
  const save = usePersonalCourseSave(workspace);
  const course = view.courses.find(item => item.id === courseId);
  if (!course) return <div className="content workspace-page"><div className="empty-state"><b>Course not found.</b><NavLink to="/courses">Return to courses</NavLink></div></div>;
  const state = courseState(course);
  const assignments = view.assignments.filter(item => item.courseId === course.id).sort((a, b) => dueTime(a) - dueTime(b));
  const resources = (view.resources ?? []).filter(item => item.courseId === course.id);
  const cards = (view.studyCards ?? []).filter(item => item.courseId === course.id);
  const official = course.source === "canvas";
  const timeZone = localTimeZone();
  const now = Date.now();
  const upcoming = buildCalendarItems(view, { viewerTimeZone: timeZone, includeArchived: true, courseIds: new Set([course.id]) }).filter(item => item.end >= now && item.start <= now + 14 * 86_400_000 && !item.finished).slice(0, 8);
  const progress = selectCourseProgress(view, course.id);
  return <div className="content workspace-page"><div className="page-intro"><NavLink className="text-link" to="/courses"><ArrowLeft size={13}/> All courses</NavLink><div className="eyebrow"><i/> COURSE HUB · {course.code}{official && " · CANVAS"}</div><h1>{courseDisplayName(course)}<em>.</em></h1><p>{course.instructor} · {index.courses.get(course.id)?.term?.fields.name ?? view.term.name}</p></div>
    {state.label && <div className="course-state-banner" role="note"><b>{state.label}.</b><span>{state.personal !== "active" ? "This course is out of your active planning. Everything linked to it is kept." : state.official === "concluded" ? "Canvas reports this course as finished. It stays here as history with all your work." : "Canvas did not return this course on the last complete read. Nothing was removed."}</span>{state.personal !== "active" && <button type="button" className="quiet-action" onClick={() => setPending("active")}><Eye size={13}/> Restore</button>}</div>}
    {message && <p className="editor-hint" role="status">{message}</p>}
    {official && <CourseContentPanel index={index} id={course.id}/>}
    <div className="assignment-summary"><div><strong>{assignments.length}</strong><span>Assignments</span></div><div><strong>{resources.length}</strong><span>Resources</span></div><div><strong>{cards.length}</strong><span>Study items</span></div></div>
    <section className="course-detail-progress panel"><div><span className="eyebrow">COURSE PROGRESS</span><strong>{progress}%</strong></div><div className="bar"><i style={{ width: `${progress}%` }}/></div><small className="editor-hint">Calculated from this course’s assignments (finished for planning ÷ all). Not a grade.</small></section>
    <div className="course-detail-grid">
      <section className="panel"><div className="panel-head"><div><span className="eyebrow">COURSEWORK</span><h3>Assignments</h3></div><NavLink to="/assignments">Manage <ArrowUpRight size={13}/></NavLink></div>{assignments.map(item => <div className="priority" key={item.id}><i className={needsAttention(item) ? "urgent" : isFinishedForPlanning(item) ? "complete" : "next"}/><span><b><NavLink className="course-assignment-link" to={`/assignments/${item.id}`}>{item.title}</NavLink></b><small>{item.dueAt === null ? "No official due date" : new Date(item.dueAt).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })} · {assignmentStateText(item)}</small></span></div>)}{!assignments.length && <p className="empty-inline">No assignments linked to this course.</p>}</section>
      <section className="panel"><div className="panel-head"><div><span className="eyebrow">NEXT TWO WEEKS</span><h3>Calendar</h3></div><NavLink to={"/calendar?course=" + course.id + (state.inActivePlanning ? "" : "&archived=1")}>Open <CalendarDays size={13}/></NavLink></div>{upcoming.map(item => <div className="priority" key={item.key}><i className={item.kind === "deadline" ? (item.attention ? "urgent" : "next") : "today"}/><span><b>{item.title}</b><small>{KIND_LABELS[item.kind]} · {new Date(item.start).toLocaleString("en-US", { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}</small></span></div>)}{!upcoming.length && <p className="empty-inline">Nothing scheduled in the next two weeks.</p>}</section>
      <section className="panel"><div className="panel-head"><div><span className="eyebrow">REFERENCE MATERIAL</span><h3>Resources</h3></div><NavLink to={"/resources?course=" + course.id + (state.inActivePlanning ? "" : "&archived=1")}>Library <Library size={13}/></NavLink></div>{resources.map(item => <div className="priority" key={item.id}><i className="next"/><span><b>{item.title}</b><small>{item.kind.toUpperCase()} · {item.description}</small></span></div>)}{!resources.length && <p className="empty-inline">No resources linked to this course.</p>}</section>
      <section className="panel"><div className="panel-head"><div><span className="eyebrow">LEARNING & RETENTION</span><h3>Study items</h3></div><NavLink to="/study">Study Lab <ArrowUpRight size={13}/></NavLink></div>{cards.map(item => <div className="priority" key={item.id}><i className="next"/><span><b>{item.prompt}</b><small>{item.kind === "practice-question" ? "Practice question" : item.kind === "summary" ? "Summary" : "Flashcard"} · next review {new Date(item.nextReviewAt).toLocaleDateString("en-US", { month: "short", day: "numeric" })}</small></span></div>)}{!cards.length && <p className="empty-inline">No study items linked to this course.</p>}</section>
    </div>
    <CoursePlanPanel key={course.id + (course.personalGoals ?? "") + (course.personalNotes ?? "")} course={course} workspace={workspace}/>
    {state.personal === "active" && <div className="course-lifecycle-actions"><button type="button" className="quiet-action" onClick={() => setPending("hidden")}><EyeOff size={13}/> Hide course</button><button type="button" className="quiet-action" onClick={() => setPending("archived")}><Archive size={13}/> Archive course</button></div>}
    {pending && <VisibilityDialog course={course} target={pending} view={view} onClose={() => setPending(null)} onConfirm={async () => { const target = pending; setPending(null); const result = await save(course, { visibility: target }); setMessage(result.startsWith("Not saved") ? result : target === "active" ? "Restored to active planning." : (target === "archived" ? "Archived" : "Hidden") + ". Nothing was deleted."); }}/>}
  </div>;
}
