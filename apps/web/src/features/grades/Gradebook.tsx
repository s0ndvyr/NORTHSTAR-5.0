import { useState, type FormEvent } from "react";
import { Pencil, Plus, Save, Trash2, X } from "lucide-react";
import type { GradeItem, GradeItemStatus } from "../../domain/academic";
import { GRADE_ITEM_STATUS_LABELS } from "../../domain/academic";
import { selectGradeSummary, type GradeItemInput } from "../../domain/academic-repository";
import { courseState } from "../../domain/course-lifecycle";
import { SourceNote } from "../../provider/ProviderViews";
import { useProjectionIndex } from "../../provider/useProviderStore";
import { originLabel } from "../../workspaces/shared";
import { useAcademic } from "../academic-context";
import { GradeGoalsSection } from "./GradeGoals";

/**
 * Gradebook behaviour (5.0.6.1 extraction). `courseId` scopes it to one course (the course workspace's Grades tab).
 * Only explicit score records are shown; nothing here calculates or invents an official grade.
 */
export function useGradebookModel(courseId?: string) {
  const { view: snapshot, actions } = useAcademic();
  const courses = courseId ? snapshot.courses.filter(course => course.id === courseId) : snapshot.courses;
  const [showEditor, setShowEditor] = useState(false);
  const [editing, setEditing] = useState<GradeItem | undefined>();
  const [form, setForm] = useState({ courseId: courses[0]?.id ?? "", assignmentId: "", title: "", score: "", pointsPossible: "10", status: "pending" as GradeItemStatus, feedback: "" });
  const set = (patch: Partial<typeof form>) => setForm(current => ({ ...current, ...patch }));
  const gradeItems = (snapshot.gradeItems ?? []).filter(item => !courseId || item.courseId === courseId);
  const openNew = () => { setEditing(undefined); setForm({ courseId: courses[0]?.id ?? "", assignmentId: "", title: "", score: "", pointsPossible: "10", status: "pending", feedback: "" }); setShowEditor(true); };
  const openEdit = (item: GradeItem) => { setEditing(item); setForm({ courseId: item.courseId, assignmentId: item.assignmentId ?? "", title: item.title, score: item.score === null ? "" : String(item.score), pointsPossible: String(item.pointsPossible), status: item.status, feedback: item.feedback ?? "" }); setShowEditor(true); };
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const input: GradeItemInput = { courseId: form.courseId, assignmentId: form.assignmentId || undefined, title: form.title, score: form.status === "graded" ? Number(form.score) : null, pointsPossible: Number(form.pointsPossible), status: form.status, feedback: form.feedback || undefined };
    if (editing) actions.updateGrade(editing.id, input); else actions.createGrade(input);
    setShowEditor(false);
  };
  return { snapshot, courses, gradeItems, showEditor, setShowEditor, editing, form, set, openNew, openEdit, submit, remove: actions.deleteGrade, summary: (id: string) => selectGradeSummary(snapshot, id) };
}

const fmt = (value: number | null) => value === null ? "—" : value.toFixed(value % 1 ? 1 : 0);

export type GradebookModel = ReturnType<typeof useGradebookModel>;

/** The gradebook content; `inCourse` adds the course tab's own "Add grade record" action. */
export function GradebookBody({ model: m, inCourse = false }: { model: GradebookModel; inCourse?: boolean }) {
  const index = useProjectionIndex();
  const { snapshot, form } = m;
  return <>
    {inCourse && <div className="course-tab-actions"><button className="primary-action" onClick={m.openNew}><Plus size={15}/> Add grade record</button></div>}
    <div className="gradebook-grid">{m.courses.map(course=>{const summary=m.summary(course.id);return <article className="panel grade-card" key={course.id}><span className="eyebrow">{course.code}{courseState(course).label?" · "+courseState(course).label.toUpperCase():""}</span><h3>{course.name}</h3><strong>{summary.percentage===null?"—":`${summary.percentage}%`}<small> · {summary.items} graded items</small></strong><div className="bar"><i style={{width:summary.percentage===null?"0%":`${summary.percentage}%`}}/></div><p>{summary.earned} / {summary.possible} points · pending and missing items excluded</p></article>})}</div>
    {m.showEditor&&<form className="panel editor-panel" onSubmit={m.submit}><div className="panel-head"><div><span className="eyebrow">{m.editing?"EDIT GRADE RECORD":"NEW GRADE RECORD"}</span><h3>{m.editing?"Update score record":"Record a result"}</h3></div><button type="button" className="icon-action" aria-label="Close grade editor" onClick={()=>m.setShowEditor(false)}><X size={17}/></button></div><div className="editor-grid"><label>Course<select value={form.courseId} onChange={e=>m.set({courseId:e.target.value,assignmentId:""})}>{m.courses.map(c=><option key={c.id} value={c.id}>{c.code}</option>)}</select></label><label>Related assignment<select value={form.assignmentId} onChange={e=>m.set({assignmentId:e.target.value})}><option value="">Independent grade item</option>{snapshot.assignments.filter(a=>a.courseId===form.courseId).map(a=><option key={a.id} value={a.id}>{a.title}</option>)}</select></label><label className="wide">Grade item title<input required value={form.title} onChange={e=>m.set({title:e.target.value})} placeholder="e.g. Midterm exam"/></label><label>Status<select value={form.status} onChange={e=>m.set({status:e.target.value as GradeItemStatus})}><option value="pending">Pending</option><option value="graded">{GRADE_ITEM_STATUS_LABELS.graded}</option><option value="missing">Missing</option><option value="excused">Excused</option></select></label><label>Points possible<input required type="number" min="0.1" step="0.1" value={form.pointsPossible} onChange={e=>m.set({pointsPossible:e.target.value})}/></label>{form.status==="graded"&&<label>Score earned<input required type="number" min="0" step="0.1" value={form.score} onChange={e=>m.set({score:e.target.value})}/></label>}<label className="wide">Feedback<textarea rows={2} value={form.feedback} onChange={e=>m.set({feedback:e.target.value})} placeholder="Instructor feedback or personal notes"/></label></div><div className="editor-actions"><button type="button" className="quiet-action" onClick={()=>m.setShowEditor(false)}>Cancel</button><button type="submit" className="primary-action"><Save size={14}/> Save grade</button></div></form>}
    <section className="panel assignment-panel"><div className="panel-head"><div><span className="eyebrow">GRADE RECORDS</span><h3>Course results</h3></div><span>{m.gradeItems.length} records</span></div><div className="grade-record-list">{m.gradeItems.map(item=><div className="grade-record" key={item.id}><span><b>{item.title}</b><small>{snapshot.courses.find(c=>c.id===item.courseId)?.code} · {(item.source==="canvas"&&item.status==="graded"?"Graded":GRADE_ITEM_STATUS_LABELS[item.status]).toUpperCase()} · <span className="origin-label">{originLabel(item.source)}</span>{item.feedback?` · ${item.feedback}`:""}</small>{item.source==="canvas"&&<SourceNote index={index} id={item.id}/>}</span><strong>{item.status==="graded"?fmt(item.score)+" / "+fmt(item.pointsPossible):GRADE_ITEM_STATUS_LABELS[item.status]}</strong>{item.source==="northstar"&&<div className="row-actions"><button className="icon-action" aria-label={`Edit ${item.title}`} onClick={()=>m.openEdit(item)}><Pencil size={13}/></button><button className="icon-action danger-action" aria-label={`Delete ${item.title}`} onClick={()=>{if(window.confirm("Delete this personal grade record?"))m.remove(item.id)}}><Trash2 size={13}/></button></div>}</div>)}{!m.gradeItems.length&&<div className="empty-state">No grade records have been added.</div>}</div><div className="list-footnote">Canvas records are official and read-only (hidden or unposted scores stay hidden). Demo and personal records are yours. Percentages are points-based summaries, not weighted course grades; the official course grade is on each Canvas course hub.</div></section>
  </>;
}

export function GradebookPage() {
  const m = useGradebookModel();
  return <div className="content workspace-page">
    <div className="page-intro page-intro-row"><div><div className="eyebrow"><i/> PERFORMANCE OVERVIEW</div><h1>Gradebook<em>.</em></h1><p>Explicit score records only. Assignment status never implies a grade.</p></div><button className="primary-action" onClick={m.openNew}><Plus size={15}/> Add grade record</button></div>
    <GradeGoalsSection/>
    <GradebookBody model={m}/>
  </div>;
}
