import { useRef, useState } from "react";
import { useSegmentIndicator } from "../../motion/motion-hooks";
import { NavLink } from "react-router-dom";
import { Archive, ArrowLeft, ArrowRight, ArrowUpRight, EyeOff, Pencil, Pin, Plus, RotateCcw } from "lucide-react";
import type { AcademicCourse, CourseVisibility } from "../../domain/academic";
import { createCourse, updateCourse, type CourseInput } from "../../domain/academic-repository";
import { courseState, isActiveAndAccessible } from "../../domain/course-lifecycle";
import { selectCourseProgress } from "../../domain/workspace-intelligence";
import { useDataSource } from "../../provider/useProviderStore";
import { originLabel } from "../../workspaces/shared";
import { useAcademic } from "../academic-context";
import { useAppearance } from "../appearance/AppearanceProvider";
import { useAcademicPeriod } from "../academic-period";

/**
 * Course health at a glance (5.0.6.4): this course's current missing, overdue and due-soon work from the shared
 * classification, so the course that needs attention stands out without opening it. History never counts.
 */
function CourseHealth({ courseId }: { courseId: string }) {
  const items = useAcademicPeriod().coursework.filter(item => item.assignment.courseId === courseId && item.scope === "current");
  const count = (...statuses: string[]) => items.filter(item => statuses.includes(item.status)).length;
  const missing = count("missing"), overdue = count("overdue"), soon = count("due-today", "due-soon");
  if (!missing && !overdue && !soon) return <p className="course-health is-clear">Nothing missing or overdue</p>;
  return <p className="course-health">{missing > 0 && <span className="cw-status cw-missing"><i aria-hidden="true"/>{missing} Missing</span>}{overdue > 0 && <span className="cw-status cw-overdue"><i aria-hidden="true"/>{overdue} Overdue</span>}{soon > 0 && <span className="cw-status cw-due-soon"><i aria-hidden="true"/>{soon} Due Soon</span>}</p>;
}
import { CourseEditor, CourseGlyph, VisibilityDialog, usePersonalCourseSave } from "./course-parts";

/**
 * Courses (5.0.3; 5.0.6.1 organization). Identity is the canonical course id. Canvas facts are read-only; the label,
 * goals, notes and archive/hide state are the student's own (local field or NORTHSTAR overlay). 5.0.6.1 adds pinning
 * and a custom order (appearance store, D-6): presentation only, never Canvas data, kept when a course goes missing.
 */
export type CourseSection = "active" | "pinned" | "hidden" | "archived" | "concluded";
const SECTIONS: Array<{ id: CourseSection; label: string; empty: string }> = [
  { id: "active", label: "Active", empty: "No active courses. Add one, or restore a course from Hidden or Archived." },
  { id: "pinned", label: "Pinned", empty: "No active course is pinned. Pin a course to keep it first; pins of archived, hidden or concluded courses are kept and return with the course." },
  { id: "hidden", label: "Hidden", empty: "Nothing hidden. Hiding keeps a course and all its work, out of your planning views." },
  { id: "archived", label: "Archived", empty: "Nothing archived. Archive a finished course to keep it as history." },
  { id: "concluded", label: "Concluded in Canvas", empty: "No courses have been concluded in Canvas." },
];
export function lifecycleSectionOf(course: AcademicCourse): Exclude<CourseSection, "pinned"> {
  const state = courseState(course);
  if (state.personal !== "active") return state.personal;
  return state.official === "concluded" ? "concluded" : "active";
}

export function useCoursesModel() {
  const { view, workspace } = useAcademic();
  const appearance = useAppearance();
  const [editor, setEditor] = useState<"new" | string | null>(null);
  const [section, setSection] = useState<CourseSection>("active");
  const [arranging, setArranging] = useState(false);
  const [pending, setPending] = useState<{ course: AcademicCourse; target: CourseVisibility } | null>(null);
  const [message, setMessage] = useState("");
  const save = usePersonalCourseSave(workspace);
  const pinned = (course: AcademicCourse) => Boolean(appearance.course(course.id).pinned);
  // D-5062-01: the main Pinned section lists active, accessible pinned courses only; other pins are kept and shown on the
  // course's own section (Archived, Hidden, Concluded), and return to Pinned when the course is active again.
  const inSection = (course: AcademicCourse, id: CourseSection) => id === "pinned" ? pinned(course) && isActiveAndAccessible(course) : lifecycleSectionOf(course) === id;
  const ordered = appearance.order(view.courses);
  const counts = Object.fromEntries(SECTIONS.map(item => [item.id, view.courses.filter(course => inSection(course, item.id)).length])) as Record<CourseSection, number>;
  const shown = ordered.filter(course => inSection(course, section));
  const editing = typeof editor === "string" ? view.courses.find(course => course.id === editor) : undefined;
  const submit = (input: CourseInput) => {
    const ok = workspace.apply(snapshot => editor === "new" ? createCourse(snapshot, input) : typeof editor === "string" ? updateCourse(snapshot, editor, input) : snapshot);
    if (!ok) { setMessage("Not saved: the course code may already be in use."); return; }
    setMessage(""); setEditor(null); if (editor === "new") setSection("active");
  };
  const confirmVisibility = async () => {
    if (!pending) return;
    const { course, target } = pending; setPending(null);
    const result = await save(course, { visibility: target });
    setMessage(result.startsWith("Not saved") ? result : (target === "active" ? course.code + " restored to active planning." : course.code + (target === "archived" ? " archived." : " hidden.") + " Nothing was deleted."));
  };
  const togglePin = (course: AcademicCourse) => { const next = !pinned(course); appearance.setPinned(course.id, next); setMessage(course.code + (next ? " pinned." : " unpinned.")); };
  const move = (course: AcademicCourse, delta: -1 | 1) => { appearance.move(shown.map(item => item.id), course.id, delta); setMessage(course.code + " moved " + (delta < 0 ? "earlier." : "later.")); };
  return { view, sections: SECTIONS, section, setSection, counts, shown, editor, setEditor, editing, submit, pending, setPending, confirmVisibility, message, arranging, setArranging, pinned, togglePin, move, appearance };
}

export function CoursesPage() {
  const m = useCoursesModel();
  const sectionsRef = useRef<HTMLDivElement>(null);
  useSegmentIndicator(sectionsRef, m.section);
  const source = useDataSource();
  const current = m.sections.find(item => item.id === m.section)!;
  return <div className="content workspace-page"><div className="page-intro page-intro-row"><div><div className="eyebrow"><i/> YOUR SEMESTER</div><h1>Courses<em>.</em></h1><p>Each course brings its assignments, calendar, study items and materials into one connected hub.</p></div><button className="primary-action" onClick={() => m.setEditor("new")}><Plus size={15}/> Add course</button></div>
    {m.editor && <CourseEditor key={m.editor} initial={m.editing} onSave={m.submit} onCancel={() => m.setEditor(null)}/>}
    <div className="course-toolbar"><div ref={sectionsRef} className="segmented" role="tablist" aria-label="Course sections">{m.sections.filter(item => item.id === "active" || m.counts[item.id] > 0 || m.section === item.id).map(item => <button key={item.id} role="tab" aria-selected={m.section === item.id} className={m.section === item.id ? "active" : ""} onClick={() => m.setSection(item.id)}>{item.label} <span>{m.counts[item.id]}</span></button>)}</div>
      {m.shown.length > 1 && <button type="button" className="quiet-action" aria-pressed={m.arranging} onClick={() => m.setArranging(value => !value)}>{m.arranging ? "Done arranging" : "Arrange"}</button>}</div>
    {m.message && <p className="editor-hint" role="status">{m.message}</p>}
    <div className="course-grid" role="tabpanel" aria-label={current.label + " courses"}>{m.shown.map((course, index) => {
      const state = courseState(course);
      const progress = selectCourseProgress(m.view, course.id);
      const look = m.appearance.course(course.id);
      const isPinned = m.pinned(course);
      const peers = m.shown.filter(item => m.pinned(item) === isPinned);
      const at = peers.indexOf(course);
      return <article className={"panel course-card" + (state.inActivePlanning ? "" : " is-inactive") + (look.color ? " course-tone tone-" + look.color : "")} key={course.id} data-course-id={course.id} data-pinned={isPinned || undefined}>
        <NavLink to={`/courses/${course.id}/overview`} className="course-card-link"><div className="course-card-top"><span>{course.code}</span><span className="origin-label">{originLabel(course.source)}</span><CourseGlyph icon={look.icon}/></div>
          <h3>{course.name}{course.personalLabel && <small className="course-label"> ({course.personalLabel})</small>}</h3><p>{course.instructor}</p>
          {state.label && <span className="course-state-badge">{state.label}</span>}
          <CourseHealth courseId={course.id}/>
          <div className="bar"><i style={{ width: `${progress}%` }}/></div><small>{progress}% course progress · {m.view.assignments.filter(a => a.courseId === course.id).length} assignments</small><span className="course-open">Open course hub <ArrowUpRight size={13}/></span></NavLink>
        <div className="course-card-actions">
          {m.arranging ? <>
            <button className="icon-action" aria-label={`Move ${course.code} earlier`} disabled={at <= 0} onClick={() => m.move(course, -1)}><ArrowLeft size={13}/></button>
            <button className="icon-action" aria-label={`Move ${course.code} later`} disabled={at < 0 || at >= peers.length - 1} onClick={() => m.move(course, 1)}><ArrowRight size={13}/></button>
          </> : <>
            <button className={"icon-action" + (isPinned ? " active" : "")} aria-pressed={isPinned} aria-label={(isPinned ? "Unpin " : "Pin ") + course.code} title={isPinned ? "Unpin" : "Pin"} onClick={() => m.togglePin(course)}><Pin size={13}/></button>
            {course.source !== "canvas" && <button className="icon-action" aria-label={`Edit ${course.code}`} onClick={() => m.setEditor(course.id)}><Pencil size={13}/></button>}
            {state.personal === "active" ? <>
              <button className="icon-action" aria-label={`Hide ${course.code}`} title="Hide" onClick={() => m.setPending({ course, target: "hidden" })}><EyeOff size={13}/></button>
              <button className="icon-action" aria-label={`Archive ${course.code}`} title="Archive" onClick={() => m.setPending({ course, target: "archived" })}><Archive size={13}/></button>
            </> : <button className="icon-action" aria-label={`Restore ${course.code}`} title="Restore" onClick={() => m.setPending({ course, target: "active" })}><RotateCcw size={13}/></button>}
          </>}
        </div>
        {m.arranging && <small className="editor-hint">Position {index + 1}{isPinned ? " · pinned" : ""}</small>}
      </article>;
    })}{!m.shown.length && <div className="empty-state">{current.empty}</div>}</div>
    <div className="footnote">{source?.hidesLocalDemo ? (source.providerName ?? "Canvas") + " courses are official and read-only; demo courses are not shown; your own courses are stored in this browser." : "Demo courses are illustrative; personal courses are stored in this browser."} Archived, hidden and concluded courses keep every assignment, grade, resource and study item. Pins and order are yours and never sent to Canvas.</div>
    {m.pending && <VisibilityDialog course={m.pending.course} target={m.pending.target} view={m.view} onClose={() => m.setPending(null)} onConfirm={m.confirmVisibility}/>}
  </div>;
}
