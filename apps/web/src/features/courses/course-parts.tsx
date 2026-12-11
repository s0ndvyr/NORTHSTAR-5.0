import { useState, type FormEvent } from "react";
import { BookOpen, CalendarDays, ClipboardCheck, FileText, GraduationCap, Library, Save, Sparkles, Target, X } from "lucide-react";
import type { AcademicCourse, AcademicSnapshot, CourseVisibility } from "../../domain/academic";
import { setCourseVisibility, updateCourse, type CourseInput } from "../../domain/academic-repository";
import type { CourseIcon } from "../../domain/appearance-store";
import { courseLinkedRecords } from "../../domain/course-lifecycle";
import { useProvider } from "../../provider/useProviderStore";
import { Sheet, type LocalWorkspace } from "../../workspaces/shared";

/** Saves a personal course change: the local record, or the NORTHSTAR overlay of a Canvas course (Canvas is never written). */
export function usePersonalCourseSave(workspace: LocalWorkspace) {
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

const LINK_LABELS: Record<keyof ReturnType<typeof courseLinkedRecords>, string> = {
  assignments: "assignments", events: "calendar events", gradeItems: "grade records", resources: "resources", studyCards: "study items", writingDrafts: "writing drafts", attachments: "attachments",
};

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

export function CourseEditor({ initial, onSave, onCancel }: { initial?: AcademicCourse; onSave: (input: CourseInput) => void; onCancel: () => void }) {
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

export function CoursePlanPanel({ course, workspace }: { course: AcademicCourse; workspace: LocalWorkspace }) {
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

/** Course icons map to icons NORTHSTAR already ships (no new icon assets). */
const ICONS: Record<CourseIcon, typeof GraduationCap> = { cap: GraduationCap, book: BookOpen, library: Library, target: Target, calendar: CalendarDays, clipboard: ClipboardCheck, document: FileText, spark: Sparkles };
export const ICON_LABELS: Record<CourseIcon, string> = { cap: "Graduation cap", book: "Book", library: "Library", target: "Target", calendar: "Calendar", clipboard: "Clipboard", document: "Document", spark: "Spark" };
export function CourseGlyph({ icon, size = 18 }: { icon?: CourseIcon; size?: number }) {
  const Icon = (icon && ICONS[icon]) || GraduationCap;
  return <Icon size={size} aria-hidden="true"/>;
}
