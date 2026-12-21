import { useRef, useState } from "react";
import { Navigate, NavLink, useNavigate, useParams } from "react-router-dom";
import { Archive, ArrowLeft, ArrowUpRight, Eye, EyeOff, Pin, Plus } from "lucide-react";
import type { AcademicCourse, CourseVisibility } from "../../domain/academic";
import { assignmentStateText, dueTime } from "../../domain/academic";
import { formatLocalDate, isOpen, sortCoursework, summarizeCoursework } from "../../domain/coursework";
import { useAcademicPeriod } from "../academic-period";
import { StatusBadge } from "../StatusBadge";
import { COURSE_COLOURS, COURSE_ICONS, type CourseColour, type CourseIcon } from "../../domain/appearance-store";
import { buildCalendarItems, KIND_LABELS } from "../../domain/calendar-model";
import { courseDisplayName, courseState, isActiveAndAccessible } from "../../domain/course-lifecycle";
import { localTimeZone } from "../../domain/timezone";
import { selectCourseProgress } from "../../domain/workspace-intelligence";
import { CourseContentPanel, CourseOverlayPanel, CourseRecordPanel } from "../../provider/ProviderViews";
import { useProjectionIndex } from "../../provider/useProviderStore";
import { CalendarWorkspace } from "../../workspaces/CalendarWorkspace";
import { ResourceLibraryWorkspace } from "../../workspaces/ResourceLibraryWorkspace";
import { useAcademic } from "../academic-context";
import { useAppearance } from "../appearance/AppearanceProvider";
import { AssignmentQueue } from "../assignments/AssignmentsView";
import { useAssignmentsModel } from "../assignments/useAssignmentsModel";
import { GradebookBody, useGradebookModel } from "../grades/Gradebook";
import { useSegmentIndicator } from "../../motion/motion-hooks";
import { CourseGlyph, CoursePlanPanel, ICON_LABELS, VisibilityDialog, usePersonalCourseSave } from "./course-parts";
import { CourseHome } from "./CourseHome";

/**
 * The course workspace (5.0.6.1, D-2): one course, six destinations. Every tab reuses the existing academic component
 * scoped by the course id; nothing is copied and no record is duplicated. The URL holds the course and the tab, so a
 * tab can be deep-linked, reloaded and reached with back and forward. A course id that is not in the current view shows
 * "Course not found" — never another course.
 */
export const COURSE_TABS = [
  { id: "overview", label: "Overview" },
  { id: "work", label: "Work" },
  { id: "calendar", label: "Calendar" },
  { id: "grades", label: "Grades" },
  { id: "materials", label: "Materials" },
  { id: "notes", label: "Notes" },
] as const;
export type CourseTab = (typeof COURSE_TABS)[number]["id"];
export const isCourseTab = (value: string | undefined): value is CourseTab => COURSE_TABS.some(tab => tab.id === value);

export function useCourseWorkspaceModel(courseId: string | undefined) {
  const { view, workspace } = useAcademic();
  const appearance = useAppearance();
  const course = view.courses.find(item => item.id === courseId);
  // The switcher lists active courses (plus the open one), pinned first, in the student's order (D-5062-01).
  const switchable = appearance.order(view.courses.filter(item => item.id === courseId || isActiveAndAccessible(item)));
  return { view, workspace, course, switchable, appearance, look: course ? appearance.course(course.id) : {} };
}

export function CourseWorkspaceRoute() {
  const { courseId, tab } = useParams();
  if (!isCourseTab(tab)) return <Navigate replace to={`/courses/${encodeURIComponent(courseId ?? "")}/overview`}/>;
  return <CourseWorkspace courseId={courseId} tab={tab}/>;
}

function CourseWorkspace({ courseId, tab }: { courseId: string | undefined; tab: CourseTab }) {
  const m = useCourseWorkspaceModel(courseId);
  const navigate = useNavigate();
  const index = useProjectionIndex();
  const tabsRef = useRef<HTMLElement>(null);
  useSegmentIndicator(tabsRef, tab);
  const course = m.course;
  if (!course) return <div className="content workspace-page"><div className="empty-state" role="alert"><b>Course not found.</b><span>This course is not in your NORTHSTAR workspace right now. Nothing from another course is shown.</span><NavLink to="/courses">Return to courses</NavLink></div></div>;
  const pinned = Boolean(m.look.pinned);
  return <div className="content workspace-page course-workspace" data-course-id={course.id} data-course-tab={tab}>
    <div className="page-intro"><NavLink className="text-link" to="/courses"><ArrowLeft size={13}/> All courses</NavLink><div className="eyebrow"><i/> COURSE HUB · {course.code}{course.source === "canvas" && " · CANVAS"}</div><h1 className={m.look.color ? "course-tone-text tone-" + m.look.color : undefined}><CourseGlyph icon={m.look.icon} size={26}/> {courseDisplayName(course)}<em>.</em></h1><p>{course.instructor} · {index.courses.get(course.id)?.term?.fields.name ?? m.view.term.name}</p></div>
    <div className="course-toolbar">
      <label className="filter-control"><select aria-label="Switch course" value={course.id} onChange={event => navigate(`/courses/${encodeURIComponent(event.target.value)}/${tab}`)}>{m.switchable.map(item => <option key={item.id} value={item.id}>{m.appearance.course(item.id).pinned ? "★ " : ""}{item.code} — {item.name}</option>)}</select></label>
      <button type="button" className={"quiet-action" + (pinned ? " active" : "")} aria-pressed={pinned} onClick={() => m.appearance.setPinned(course.id, !pinned)}><Pin size={13}/> {pinned ? "Pinned" : "Pin course"}</button>
    </div>
    <nav ref={tabsRef} className="segmented course-tabs" aria-label="Course sections">{COURSE_TABS.map(item => <NavLink key={item.id} to={`/courses/${encodeURIComponent(course.id)}/${item.id}`} className={({ isActive }) => isActive ? "active" : ""}>{item.label}</NavLink>)}</nav>
    <div key={tab} className="course-tab-panel">{tab === "overview" ? <OverviewTab course={course}/>
      : tab === "work" ? <WorkTab courseId={course.id}/>
      : tab === "calendar" ? <CalendarWorkspace view={m.view} workspace={m.workspace} courseId={course.id}/>
      : tab === "grades" ? <GradesTab course={course}/>
      : tab === "materials" ? <>{course.source === "canvas" && <CourseContentPanel index={index} id={course.id}/>}<ResourceLibraryWorkspace view={m.view} workspace={m.workspace} courseId={course.id}/></>
      : <NotesTab course={course}/>}</div>
  </div>;
}

function OverviewTab({ course }: { course: AcademicCourse }) {
  const { view, workspace, appearance, look } = useCourseWorkspaceModel(course.id);
  const index = useProjectionIndex();
  const [pending, setPending] = useState<CourseVisibility | null>(null);
  const [message, setMessage] = useState("");
  const save = usePersonalCourseSave(workspace);
  const state = courseState(course);
  const assignments = view.assignments.filter(item => item.courseId === course.id).sort((a, b) => dueTime(a) - dueTime(b));
  // 5.0.6.3: the same classification as Assignments and the dashboard. An archived or concluded course shows all its work.
  const period = useAcademicPeriod();
  const items = period.coursework.filter(item => item.assignment.courseId === course.id && (item.scope === "current" || !state.inActivePlanning));
  const summary = summarizeCoursework(items, period.resolved.today);
  const open = sortCoursework(items.filter(item => isOpen(item)), "due-asc").slice(0, 5);
  const updated = sortCoursework(items.filter(item => item.recentlyUpdated), "updated").slice(0, 3);
  const resources = (view.resources ?? []).filter(item => item.courseId === course.id);
  const cards = (view.studyCards ?? []).filter(item => item.courseId === course.id);
  const now = Date.now();
  const upcoming = buildCalendarItems(view, { viewerTimeZone: localTimeZone(), includeArchived: true, courseIds: new Set([course.id]) }).filter(item => item.end >= now && item.start <= now + 14 * 86_400_000 && !item.finished).slice(0, 5);
  const progress = selectCourseProgress(view, course.id);
  const base = "/courses/" + encodeURIComponent(course.id);
  return <>
    {state.label && <div className="course-state-banner" role="note"><b>{state.label}.</b><span>{state.personal !== "active" ? "This course is out of your active planning. Everything linked to it is kept." : state.official === "concluded" ? "Canvas reports this course as finished. It stays here as history with all your work." : "Canvas did not return this course on the last complete read. Nothing was removed."}</span>{state.personal !== "active" && <button type="button" className="quiet-action" onClick={() => setPending("active")}><Eye size={13}/> Restore</button>}</div>}
    {message && <p className="editor-hint" role="status">{message}</p>}
    {course.source === "canvas" && <CourseRecordPanel index={index} id={course.id}/>}
    <div className="assignment-summary"><div><strong>{assignments.length}</strong><span>Assignments</span></div><div><strong>{resources.length}</strong><span>Resources</span></div><div><strong>{cards.length}</strong><span>Study items</span></div></div>
    <div className="coursework-overview course-overview-stats" role="group" aria-label="Current work in this course">
      {([["missing", summary.missing, "Missing", "tone-danger"], ["overdue", summary.overdue, "Overdue", "tone-warning"], ["week", summary.dueThisWeek, "Due This Week", ""], ["submitted", summary.submitted, "Awaiting Grade", ""], ["graded", summary.graded, "Graded", ""]] as const).map(([view, value, label, tone]) => <NavLink key={view} className={"cw-stat" + (value && tone ? " " + tone : "")} to={base + "/work?view=" + view}><strong>{value}</strong><span>{label}</span></NavLink>)}
      <div className="cw-stat cw-period"><strong>{period.resolved.current?.name ?? "—"}</strong><span>{period.resolved.current ? period.resolved.daysRemaining + " days left in the period" : period.resolved.configured ? "Between marking periods" : "Marking periods not set up"}</span></div>
    </div>
    <section className="course-detail-progress panel"><div><span className="eyebrow">COURSE PROGRESS</span><strong>{progress}%</strong></div><div className="bar"><i style={{ width: `${progress}%` }}/></div><small className="editor-hint">Calculated from this course’s assignments (finished for planning ÷ all). Not a grade.</small></section>
    <CourseHome course={course}/>
    <div className="course-detail-grid">
      <section className="panel"><div className="panel-head"><div><span className="eyebrow">COURSEWORK</span><h3>Open work</h3></div><NavLink to={base + "/work"}>All work <ArrowUpRight size={13}/></NavLink></div>{open.map(entry => { const { assignment: item, status, dueDate } = entry; return <div className="priority" key={item.id}><i className={status === "missing" || status === "overdue" ? "urgent" : "next"}/><span><b><NavLink className="course-assignment-link" to={`/assignments/${item.id}`}>{item.title}</NavLink></b><small>{dueDate === null ? "No official due date" : "Due " + formatLocalDate(dueDate, "short")} · {assignmentStateText(item)}</small></span><StatusBadge item={entry} compact/></div>; })}{!open.length && <p className="empty-inline">No open current work in this course.</p>}
        {updated.length > 0 && <><span className="eyebrow course-updated-head">RECENTLY UPDATED IN CANVAS</span>{updated.map(({ assignment: item, facts }) => <div className="priority" key={"u" + item.id}><i className="today"/><span><b><NavLink className="course-assignment-link" to={`/assignments/${item.id}`}>{item.title}</NavLink></b><small>Changed {facts.updatedAt ? new Date(facts.updatedAt).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }) : ""}</small></span></div>)}</>}</section>
      <section className="panel"><div className="panel-head"><div><span className="eyebrow">NEXT TWO WEEKS</span><h3>Calendar</h3></div><NavLink to={base + "/calendar"}>Calendar <ArrowUpRight size={13}/></NavLink></div>{upcoming.map(item => <div className="priority" key={item.key}><i className={item.kind === "deadline" ? (item.attention ? "urgent" : "next") : "today"}/><span><b>{item.title}</b><small>{KIND_LABELS[item.kind]} · {new Date(item.start).toLocaleString("en-US", { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}</small></span></div>)}{!upcoming.length && <p className="empty-inline">Nothing scheduled in the next two weeks.</p>}</section>
    </div>
    <section className="panel settings-panel" aria-label="Course appearance"><div><span className="eyebrow">YOURS · APPEARANCE IN NORTHSTAR</span><b>Colour and icon</b><small>Shown on this course in NORTHSTAR only. Never sent to Canvas, and kept if the course is archived or leaves Canvas.</small></div>
      <div className="course-look"><label>Colour<select value={look.color ?? ""} onChange={event => appearance.setColour(course.id, (event.target.value || null) as CourseColour | null)}><option value="">Default</option>{COURSE_COLOURS.map(colour => <option key={colour} value={colour}>{colour[0].toUpperCase() + colour.slice(1)}</option>)}</select></label><label>Icon<select value={look.icon ?? ""} onChange={event => appearance.setIcon(course.id, (event.target.value || null) as CourseIcon | null)}><option value="">Default</option>{COURSE_ICONS.map(icon => <option key={icon} value={icon}>{ICON_LABELS[icon]}</option>)}</select></label></div></section>
    {state.personal === "active" && <div className="course-lifecycle-actions"><button type="button" className="quiet-action" onClick={() => setPending("hidden")}><EyeOff size={13}/> Hide course</button><button type="button" className="quiet-action" onClick={() => setPending("archived")}><Archive size={13}/> Archive course</button></div>}
    {pending && <VisibilityDialog course={course} target={pending} view={view} onClose={() => setPending(null)} onConfirm={async () => { const target = pending; setPending(null); const result = await save(course, { visibility: target }); setMessage(result.startsWith("Not saved") ? result : target === "active" ? "Restored to active planning." : (target === "archived" ? "Archived" : "Hidden") + ". Nothing was deleted."); }}/>}
  </>;
}

function WorkTab({ courseId }: { courseId: string }) {
  const model = useAssignmentsModel(courseId);
  return <><div className="course-tab-actions"><button className="primary-action" onClick={model.openNew}><Plus size={15}/> New assignment</button></div><AssignmentQueue model={model}/></>;
}

function GradesTab({ course }: { course: AcademicCourse }) {
  const model = useGradebookModel(course.id);
  const index = useProjectionIndex();
  const enrollment = index.courses.get(course.id)?.enrollment?.fields;
  return <>
    {course.source === "canvas" && <p className="editor-hint" role="note">Official course grade from Canvas: <b>{enrollment?.currentGrade ?? (typeof enrollment?.currentScore === "number" ? enrollment.currentScore + "%" : "not visible to you")}</b>. NORTHSTAR does not calculate official grades.</p>}
    <GradebookBody model={model} inCourse/>
  </>;
}

function NotesTab({ course }: { course: AcademicCourse }) {
  const { view, workspace } = useCourseWorkspaceModel(course.id);
  const index = useProjectionIndex();
  const cards = (view.studyCards ?? []).filter(item => item.courseId === course.id);
  const assignmentIds = new Set(view.assignments.filter(item => item.courseId === course.id).map(item => item.id));
  const drafts = (view.writingDrafts ?? []).filter(item => item.assignmentId && assignmentIds.has(item.assignmentId));
  return <>
    <CoursePlanPanel key={course.id + (course.personalGoals ?? "") + (course.personalNotes ?? "")} course={course} workspace={workspace}/>
    {course.source === "canvas" && <CourseOverlayPanel index={index} id={course.id}/>}
    <div className="course-detail-grid">
      <section className="panel"><div className="panel-head"><div><span className="eyebrow">LEARNING & RETENTION</span><h3>Study items</h3></div><NavLink to="/study">Study Lab <ArrowUpRight size={13}/></NavLink></div>{cards.map(item => <div className="priority" key={item.id}><i className="next"/><span><b>{item.prompt}</b><small>{item.kind === "practice-question" ? "Practice question" : item.kind === "summary" ? "Summary" : "Flashcard"} · next review {new Date(item.nextReviewAt).toLocaleDateString("en-US", { month: "short", day: "numeric" })}</small></span></div>)}{!cards.length && <p className="empty-inline">No study items linked to this course.</p>}</section>
      <section className="panel"><div className="panel-head"><div><span className="eyebrow">YOUR WRITING</span><h3>Writing drafts</h3></div><NavLink to="/review">Review Center <ArrowUpRight size={13}/></NavLink></div>{drafts.map(item => <div className="priority" key={item.id}><i className="next"/><span><b>{item.title}</b><small>{view.assignments.find(a => a.id === item.assignmentId)?.title ?? "Coursework draft"}</small></span></div>)}{!drafts.length && <p className="empty-inline">No writing drafts linked to this course’s assignments.</p>}</section>
    </div>
  </>;
}
