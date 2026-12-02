import { useEffect, useMemo, useRef, useState, type FormEvent, type ChangeEvent, type KeyboardEvent as ReactKeyboardEvent } from "react";
import { safeExternalUrl } from "./domain/external-links";
import { NavLink, Route, Routes, useLocation, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { AnimatePresence, MotionConfig, motion, useReducedMotion } from "framer-motion";
import { routeTransition } from "./domain/route-transition";
import { Activity, ArrowLeft, ArrowRight, ArrowUpRight, Bell, BookOpen, BookOpenCheck, CalendarDays, ClipboardCheck, CheckCircle2, ChevronRight, Download, FileText, Filter, GraduationCap, LayoutDashboard, Library, Pencil, Plus, Power, RotateCcw, Save, Search, Settings2, Sparkles, Target, Timer, Trash2, Upload, X } from "lucide-react";
import type { AcademicAssignment, AcademicEvent, AcademicEventKind, AcademicResource, AcademicResourceKind, AcademicSnapshot, AssignmentPriority, PersonalAssignmentStatus, GradeItem, GradeItemStatus, RecordSource, StudyRating } from "./domain/academic";
import { GRADE_ITEM_STATUS_LABELS, PERSONAL_ASSIGNMENT_STATUSES, PERSONAL_STATUS_SHORT_LABELS, PROVIDER_STATUS_LABELS, assignmentStateText, dueTime, isFinishedForPlanning, isPastDue, needsAttention, selectAssignmentLifecycle } from "./domain/academic";
import { AssignmentStateBadges, PersonalStatusSelect, WorkspaceCapabilitiesContext, useWorkspaceCapabilities } from "./AssignmentState";
import { BUILD_INFO, buildBadgeLabel } from "./domain/build-info";
import { buildCourseStudyGuide, groupAssignmentsForPlanning, matchesStatusFacets, searchWorkspaceResults, selectAcademicNotifications, selectCourseProgress, sortAssignments, type AssignmentSortMode, type OfficialFacet, type PersonalFacet } from "./domain/workspace-intelligence";
import { createSimulationAssistant, summarizeAcademicContext, type AssistanceAction } from "./domain/ai-assistance";
import { deleteAssignmentArtifactFile, readAssignmentArtifactFile, saveAssignmentArtifactFile } from "./domain/assignment-artifact-storage";
import { projectWorkspace } from "./domain/academic-projection";
import { buildAssistantContext, selectRecentScheduleChanges, selectWorkload } from "./domain/academic-intelligence";
import { ProjectionIndexContext, ProviderContext, useProjectionIndex, useProvider, useProviderStore } from "./provider/useProviderStore";
import { AssignmentOfficialPanel, CanvasConnectionPage, CourseContentPanel, SourceNote, SyncStatusIndicator } from "./provider/ProviderViews";
import { saveAcademicSnapshotResult, storedV1TextForExport, upgradeStoredWorkspace, loadPremigrationEntries, readRestoreJournal, clearRestoreJournal, storedSchemaVersion, type SaveResult, type StoredSchemaVersion, ACADEMIC_STORAGE_KEY, ACADEMIC_CONFLICTS_KEY, loadAcademicConflicts, clearAllAcademicConflicts, createAcademicBackup, parseAcademicBackup, addAssignmentArtifact, deleteAssignmentArtifact, createCourse, updateCourse, createAcademicEvent, updateAcademicEvent, createGradeItem, createAssignment, createResource, createStudyCard, deleteAcademicEvent, deleteGradeItem, deleteAssignment, deleteResource, deleteStudyCard, loadAcademicSnapshotResult, isPersistedSnapshot, isAcademicStorageWritable, getUnreadableStoredData, startFreshAfterArchiving, loadAcademicRecoveryEntries, resetAcademicSnapshot, saveAcademicSnapshot, updateAssignment, updateAssignmentStatus, updateResource, updateGradeItem, rateStudyCard, saveWritingDraft, selectGradeSummary, deleteWritingDraft, type UnreadableReason, type AcademicEventInput, type CourseInput, type AssignmentInput, type GradeItemInput, type ResourceInput, type StudyCardInput, type WritingDraftInput } from "./domain/academic-repository";
import { releaseArtifactBytes } from "./domain/artifact-audit";
import { ACADEMIC_EVENT_CHANNEL, createAcademicEventConsumer, createSnapshotSavedEvent, parseAcademicEvent, type AcademicEventSource } from "./domain/academic-events";
import { StorageHealthPanel } from "./StorageHealthPanel";
import { StorageRecoveryBanner } from "./StorageRecoveryBanner";
import { upgradeGate } from "./domain/data-upgrade-gate";
import { DataUpgradePanel, downloadText } from "./DataUpgradePanel";
import { WorkspaceArchivePanel } from "./WorkspaceArchivePanel";
import { classifyInterruptedRestore, isRestoreJournal, type RestoreJournal } from "./domain/workspace-archive";
import { isQuotaError } from "./domain/assignment-artifact-storage";

const links = [
  { label: "Overview", to: "/", icon: LayoutDashboard },
  { label: "Assignments", to: "/assignments", icon: CheckCircle2 },
  { label: "Courses", to: "/courses", icon: GraduationCap },
  { label: "Calendar", to: "/calendar", icon: CalendarDays },
  { label: "Study Lab", to: "/study", icon: BookOpen },
  { label: "Gradebook", to: "/gradebook", icon: Target },
  { label: "Review Center", to: "/review", icon: ClipboardCheck },
  { label: "Resources", to: "/resources", icon: Library },
  { label: "AI Workspace", to: "/ai", icon: Sparkles },
  { label: "Settings", to: "/settings", icon: Settings2 },
];
const pages: Record<string, { eyebrow: string; title: string; copy: string }> = {
  "/ai": { eyebrow: "INTELLIGENT ASSISTANCE", title: "AI Workspace", copy: "A future-ready workspace. AI providers are not connected." },
  "/settings": { eyebrow: "PERSONALIZE", title: "Settings", copy: "Manage your local demo workspace." },
};
const dateLabel = (value: string | null) => value === null ? "No due date" : new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric" }).format(new Date(value));
const originLabel = (source?: RecordSource) => source === "canvas" ? "CANVAS" : source === "northstar" ? "PERSONAL" : "DEMO";
const localDateTime = (value?: string | null) => {
  const date = value ? new Date(value) : new Date(Date.now() + 86400000);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
};
const dueLabel = (value: string | null) => {
  if (value === null) return "No official due date";
  const due = new Date(value); const today = new Date();
  if (due.toDateString() === today.toDateString()) return "Due today";
  const tomorrow = new Date(today); tomorrow.setDate(today.getDate() + 1);
  if (due.toDateString() === tomorrow.toDateString()) return "Due tomorrow";
  return dateLabel(value);
};
function Sidebar({ snapshot }: { snapshot: AcademicSnapshot }) {
  const outstanding = snapshot.assignments.filter(a => !isFinishedForPlanning(a)).length;
  const termStart = new Date(snapshot.term.startsAt).getTime();
  const termEnd = new Date(snapshot.term.endsAt).getTime();
  const semesterProgress = Number.isFinite(termStart) && Number.isFinite(termEnd) && termEnd > termStart ? Math.max(0,Math.min(100,Math.round((Date.now()-termStart)/(termEnd-termStart)*100))) : 0;
  return <aside className="sidebar">
    <NavLink to="/" className="brand"><span className="brand-mark"><i /></span><b>NORTHSTAR</b><small>5.0</small></NavLink>
    <div className="side-label">WORKSPACE</div>
    <nav aria-label="Primary navigation">{links.filter(({ to }) => to !== "/settings").map(({ label, to, icon: Icon }) => <NavLink key={to} to={to} end={to === "/"} className={({ isActive }) => `nav-link${isActive ? " active" : ""}`}><Icon size={17}/><span>{label}</span>{label === "Assignments" && <small className="count">{outstanding}</small>}</NavLink>)}</nav>
    <div className="side-bottom">
      <div className="semester"><span className="side-label">CURRENT TERM</span><strong>{snapshot.term.name}</strong><div className="progress"><i style={{width:`${semesterProgress}%`}}/></div><small><span>Semester progress</span><b>{semesterProgress}%</b></small></div>
      <NavLink to="/settings" className="nav-link"><Settings2 size={17}/><span>Settings</span></NavLink>
      <div className="profile"><span className="avatar">N</span><span><b>Student workspace</b><small>Personal environment</small></span><i/></div>
    </div>
  </aside>;
}
function ConnectivityIndicator() {
  const [online,setOnline]=useState(()=>typeof navigator==="undefined"?true:navigator.onLine);
  useEffect(()=>{const update=()=>setOnline(navigator.onLine);window.addEventListener("online",update);window.addEventListener("offline",update);return()=>{window.removeEventListener("online",update);window.removeEventListener("offline",update);};},[]);
  return <span className={"connectivity-state "+(online?"online":"offline")}><i/>{online?"ONLINE":"OFFLINE · LOCAL"}</span>;
}

function Topbar({ pathname, onOpenPalette, onToggleNotifications, notificationCount }: { pathname: string; onOpenPalette:()=>void; onToggleNotifications:()=>void; notificationCount:number }) {
  const title = pathname.startsWith("/assignments/") ? "Assignment" : pathname.startsWith("/courses/") ? "Course" : pathname === "/" ? "Overview" : pathname.slice(1).replace(/^./, c => c.toUpperCase());
  return <header className="topbar"><div className="crumb">Workspace <span>/</span> <b>{title}</b></div><div className="top-actions"><ConnectivityIndicator/><SyncStatusIndicator index={useProjectionIndex()}/><span className="demo-state"><i/> LOCAL DEMO DATA</span><span className="demo-state preview-state">{buildBadgeLabel(BUILD_INFO)}</span><button type="button" className="quick command-trigger" onClick={onOpenPalette} aria-label="Open command palette"><Search size={13}/> Search / Go <kbd>⌘ K</kbd></button><button type="button" className="notification-trigger" onClick={onToggleNotifications} aria-label={notificationCount?(`Open notifications, ${notificationCount} items`):"Open notifications"}><Bell size={15}/>{notificationCount>0&&<i>{notificationCount>9?"9+":notificationCount}</i>}</button></div></header>;
}

function CommandPalette({ snapshot, onClose, onNavigate }: { snapshot:AcademicSnapshot; onClose:()=>void; onNavigate:(path:string)=>void }) {
  const [query,setQuery]=useState("");
  const [activeIndex,setActiveIndex]=useState(0);
  const results=useMemo(()=>searchWorkspaceResults(snapshot,query),[snapshot,query]);
  useEffect(()=>setActiveIndex(0),[query]);
  const openResult=(index:number)=>{const result=results[index];if(!result)return;onNavigate(result.to);onClose();};
  const onSearchKeyDown=(event:ReactKeyboardEvent<HTMLInputElement>)=>{
    if(event.key==="ArrowDown"){event.preventDefault();setActiveIndex(index=>Math.min(index+1,Math.max(0,results.length-1)));}
    else if(event.key==="ArrowUp"){event.preventDefault();setActiveIndex(index=>Math.max(0,index-1));}
    else if(event.key==="Enter"){event.preventDefault();openResult(activeIndex);}
  };
  return <div className="palette-backdrop" role="presentation" onMouseDown={event=>{if(event.target===event.currentTarget)onClose();}}>
    <section className="command-palette" role="dialog" aria-modal="true" aria-label="NORTHSTAR command palette">
      <div className="palette-search"><Search size={17}/><input autoFocus role="combobox" aria-autocomplete="list" aria-expanded="true" aria-controls="northstar-palette-results" aria-activedescendant={results[activeIndex]?"palette-"+results[activeIndex].id:undefined} value={query} onChange={event=>setQuery(event.target.value)} onKeyDown={onSearchKeyDown} placeholder="Search courses, assignments, events, resources…" aria-label="Search NORTHSTAR"/><kbd>ESC</kbd></div>
      <div className="palette-results" id="northstar-palette-results" role="listbox">{results.length?results.map((result,index)=>{const Icon=result.type==="WORKSPACE"?(links.find(item=>item.to===result.to)?.icon??Search):result.type==="COURSE"?GraduationCap:result.type==="ASSIGNMENT"?CheckCircle2:result.type==="EVENT"?CalendarDays:result.type==="RESOURCE"?Library:FileText;return <button type="button" role="option" aria-selected={index===activeIndex} id={"palette-"+result.id} className={index===activeIndex?"selected":""} key={result.id} onMouseEnter={()=>setActiveIndex(index)} onClick={()=>openResult(index)}><i><Icon size={15}/></i><span><b>{result.title}</b><small>{result.detail}</small></span><em>{result.type}</em></button>}):<div className="palette-empty">No matching items. Try a course code, assignment title or workspace name.</div>}</div>
      <footer><span><kbd>↑↓</kbd> Navigate</span><span><kbd>↵</kbd> Open result</span><span><kbd>ESC</kbd> Close</span></footer>
    </section>
  </div>;
}

function NotificationCenter({ snapshot, onNavigate, onClose }: { snapshot:AcademicSnapshot; onNavigate:(path:string)=>void; onClose:()=>void }) {
  const items=selectAcademicNotifications(snapshot);
  return <div className="notification-layer" onMouseDown={event=>{if(event.target===event.currentTarget)onClose();}}>
    <section className="notification-panel" role="dialog" aria-modal="true" aria-label="Academic notifications">
      <div className="notification-head"><div><span className="eyebrow">ACADEMIC SIGNALS</span><h3>Notifications</h3></div><button type="button" className="icon-action" aria-label="Close notifications" onClick={onClose}><X size={16}/></button></div>
      {items.length?items.map(item=><button type="button" className="notification-item" key={item.id} onClick={()=>{onNavigate(item.to);onClose();}}><i className={item.tone}/><span><b>{item.title}</b><small>{item.detail}</small></span><ChevronRight size={14}/></button>):<div className="notification-empty"><Bell size={20}/><b>All clear for now</b><span>No overdue work or upcoming reminders in this snapshot.</span></div>}
      <footer>Local reminders · Based on your current academic snapshot</footer>
    </section>
  </div>;
}

function Stat({ label, value, note, icon: Icon }: { label: string; value: string; note: string; icon: typeof Timer }) {
  return <article className="stat"><div><span>{label}</span><i><Icon size={16}/></i></div><strong>{value}</strong><small>{note}</small></article>;
}
function Dashboard({ snapshot }: { snapshot: AcademicSnapshot }) {
  const now = new Date();
  const date = new Intl.DateTimeFormat("en-US", { weekday: "long", month: "long", day: "numeric" }).format(now);
  // Spec section 5: provider Submitted/Graded and personal completions are separate counts, never one merged "done" figure.
  const lifecycles = snapshot.assignments.map(a => selectAssignmentLifecycle(a));
  const providerDone = lifecycles.filter(item => item.providerComplete).length;
  const completedByYou = lifecycles.filter(item => item.completedWithoutProviderConfirmation).length;
  const open = snapshot.assignments.filter(a => !isFinishedForPlanning(a));
  const overdue = open.filter(a => needsAttention(a, now.getTime())).length;
  const upcoming = open.filter(a => !needsAttention(a, now.getTime())).length;
  const missing = (a: AcademicAssignment) => selectAssignmentLifecycle(a).markedMissing;
  const priorities = [...open].sort((a,b) => {
    const rank = (a: AcademicAssignment) => missing(a) ? 0 : isPastDue(a, now.getTime()) ? 1 : (a.dueAt!==null&&new Date(a.dueAt).toDateString()===now.toDateString())?2:a.priority === "urgent" ? 3 : a.priority === "high" ? 4 : selectAssignmentLifecycle(a).personal==="in_progress"?5:6;
    return rank(a)-rank(b) || dueTime(a)-dueTime(b);
  }).slice(0,5);
  const courseName = (id: string) => snapshot.courses.find(c => c.id === id)?.code ?? "COURSE";
  const semesterStart = new Date(snapshot.term.startsAt).getTime();
  const semesterEnd = new Date(snapshot.term.endsAt).getTime();
  const semesterProgress = Number.isFinite(semesterStart)&&Number.isFinite(semesterEnd)&&semesterEnd>semesterStart?Math.max(0,Math.min(100,Math.round((now.getTime()-semesterStart)/(semesterEnd-semesterStart)*100))):0;
  const upcomingEvents = (snapshot.events??[]).filter(event=>new Date(event.endsAt)>=now).slice().sort((a,b)=>Date.parse(a.startsAt)-Date.parse(b.startsAt));
  const nextEvent = upcomingEvents[0];
  const gradeSummary = selectGradeSummary(snapshot);
  const drafts = (snapshot.writingDrafts??[]).slice().sort((a,b)=>Date.parse(b.savedAt)-Date.parse(a.savedAt));
  const latestDraft = drafts[0];
  const draftCount = drafts.length;
  const eventTime = nextEvent ? new Intl.DateTimeFormat("en-US",{weekday:"short",month:"short",day:"numeric",hour:"numeric",minute:"2-digit"}).format(new Date(nextEvent.startsAt)) : "No events scheduled";
  return <div className="content">
    <div className="welcome"><div><div className="eyebrow"><i/> YOUR ACADEMIC COMMAND CENTER <span/> {date.toUpperCase()}</div><h1>Make today <em>count.</em></h1><p>Your semester, your priorities, all moving in the right direction.</p></div><div className="focus"><i/><span><b>Focus mode</b><small>{priorities[0]?"Your next priority is ready":"Ready when you are"}</small></span></div></div>
    <section className="hero"><div className="hero-copy"><div className="eyebrow">✦ &nbsp; SEMESTER OVERVIEW</div><h2>Stay close to<br/>what <em>matters.</em></h2><p>Your academic picture, brought into focus. Build momentum one thoughtful step at a time.</p><NavLink to="/assignments">View your priorities <ArrowUpRight size={15}/></NavLink></div><div className="cosmos" aria-hidden="true"><div className="stars"/><div className="halo"/><div className="planet"><i/><b/><span/></div><div className="orbit orbit-a"/><div className="orbit orbit-b"/><small>01 / 02 &nbsp; — &nbsp; SEMESTER IN MOTION</small></div><span className="hero-index">N° 01</span></section>
    <section className="stats"><Stat label="COURSES" value={String(snapshot.courses.length)} note="Active this semester" icon={GraduationCap}/><Stat label="SUBMITTED / GRADED" value={String(providerDone)} note={completedByYou?`${completedByYou} more completed by you · not confirmed as submitted`:`Of ${snapshot.assignments.length} tracked items`} icon={CheckCircle2}/><Stat label="OVERDUE / MISSING" value={String(overdue)} note="Needs your attention" icon={CalendarDays}/><Stat label="UPCOMING WORK" value={String(upcoming)} note="Still on your list" icon={Timer}/></section>
    <section className="columns">
      <article className="panel"><div className="panel-head"><div><span className="eyebrow">YOUR NEXT MOVES</span><h3>Priority queue</h3></div><NavLink to="/assignments">All assignments <ChevronRight size={14}/></NavLink></div>
        {priorities.length?priorities.map(a=><div className="priority" key={a.id}><i className={missing(a) || isPastDue(a, now.getTime()) ? "urgent" : a.priority === "high" || (a.dueAt!==null&&new Date(a.dueAt).toDateString()===now.toDateString()) ? "today" : "next"}/><span><b>{a.title}</b><small>{courseName(a.courseId)} · {dueLabel(a.dueAt)}</small></span><em className={missing(a) || isPastDue(a, now.getTime()) ? "urgent" : "next"}>{missing(a) ? "MISSING" : isPastDue(a, now.getTime()) ? "OVERDUE" : (a.dueAt??"").slice(0,10)===now.toISOString().slice(0,10)?"DUE TODAY":"UP NEXT"}</em></div>):<div className="empty-state">You have no open assignments in this snapshot.</div>}
      </article>
      <article className="panel continue"><div className="panel-head"><div><span className="eyebrow">PICK UP WHERE YOU LEFT OFF</span><h3>Continue working</h3></div><span>{latestDraft?"SAVED DRAFT":"COURSEWORK"}</span></div><div className="document"><FileText size={27}/><b>{latestDraft?"WRITING":priorities[0]?courseName(priorities[0].courseId):"NORTHSTAR"}</b><i/><i/><i/></div><strong>{latestDraft?latestDraft.title:priorities[0]?.title??"You're all caught up"}</strong><small>{latestDraft?"Saved "+new Date(latestDraft.savedAt).toLocaleDateString() : priorities[0]?"Your next priority is ready":"No outstanding assignments"}</small><NavLink to={latestDraft?"/review":"/assignments"}>{latestDraft?"Open Review Center":"Open coursework"} <ArrowUpRight size={14}/></NavLink></article>
    </section>
    <section className="columns lower">
      <article className="panel"><div className="panel-head"><div><span className="eyebrow">LEARNING IN MOTION</span><h3>Course pulse</h3></div><NavLink to="/courses">View courses <ChevronRight size={14}/></NavLink></div>{snapshot.courses.map(course=>{const progress=selectCourseProgress(snapshot,course.id);return <div className="course" key={course.id}><i>{course.code.slice(0,2)}</i><span><b>{course.name}</b><small>{course.code} · {course.instructor}</small></span><div className="bar"><i style={{width:`${progress}%`}}/></div><small>{progress}%</small></div>})}</article>
      <article className="panel"><div className="panel-head"><div><span className="eyebrow">ACADEMIC SNAPSHOT</span><h3>At a glance</h3></div><Activity size={17}/></div>
        <div className="dashboard-meter"><div><span>Semester progress</span><b>{semesterProgress}%</b></div><div className="bar"><i style={{width:`${semesterProgress}%`}}/></div></div>
        <div className="activity"><i><Target size={14}/></i><span><b>{gradeSummary.percentage===null?"No scored items":gradeSummary.percentage+"% recorded points"}</b><small>{gradeSummary.earned} of {gradeSummary.possible} points · excludes pending and missing</small></span><NavLink to="/gradebook" aria-label="Open Gradebook"><ChevronRight size={14}/></NavLink></div>
        <div className="activity"><i><CalendarDays size={14}/></i><span><b>{nextEvent?.title??"No upcoming calendar event"}</b><small>{eventTime}{nextEvent?" · "+(nextEvent.courseId?courseName(nextEvent.courseId):"Personal schedule"):" · Add a class or study block"}</small></span><NavLink to="/calendar" aria-label="Open Calendar"><ChevronRight size={14}/></NavLink></div>
        <DashboardIntelligence snapshot={snapshot}/><div className="activity"><i><FileText size={14}/></i><span><b>{draftCount} saved writing {draftCount===1?"draft":"drafts"}</b><small>{latestDraft?latestDraft.title:"Create and resume work in Review Center"}</small></span><NavLink to="/review" aria-label="Open Review Center"><ChevronRight size={14}/></NavLink></div>
      </article>
    </section>
    <div className="dashboard-term-note"><span>TERM</span><b>{snapshot.term.name}</b><span>{new Date(snapshot.term.startsAt).toLocaleDateString()} — {new Date(snapshot.term.endsAt).toLocaleDateString()}</span></div>
    <DashboardSourceNote/>
  </div>;
}

/** Assignment fields plus the personal target date, which only a v2 workspace can store (O-2). */
type AssignmentSaveInput = AssignmentInput & { personalTargetAt?: string | null };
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

function AssignmentDetail({ snapshot, onStatus, onArtifactAttach, onArtifactDownload, onArtifactDelete, artifactMessage }: { snapshot:AcademicSnapshot; onStatus:(id:string,status:PersonalAssignmentStatus)=>void; onArtifactAttach:(assignmentId:string,file:File)=>void; onArtifactDownload:(id:string)=>void; onArtifactDelete:(id:string)=>void; artifactMessage:string }) {
  const { assignmentId } = useParams();
  const index = useProjectionIndex();
  const assignment=snapshot.assignments.find(item=>item.id===assignmentId);
  if(!assignment)return <div className="content workspace-page"><div className="empty-state"><b>Assignment not found.</b><NavLink to="/assignments">Return to assignments</NavLink></div></div>;
  const course=snapshot.courses.find(item=>item.id===assignment.courseId);
  const grade=snapshot.gradeItems?.find(item=>item.assignmentId===assignment.id);
  const linkedEvents=(snapshot.events??[]).filter(item=>item.assignmentId===assignment.id);
  const artifacts=(snapshot.artifacts??[]).filter(item=>item.assignmentId===assignment.id);
  const draft=(snapshot.writingDrafts??[]).find(item=>item.assignmentId===assignment.id);
  const overdue=isPastDue(assignment)&&!isFinishedForPlanning(assignment);
  const official=assignment.source==="canvas";
  return <div className="content workspace-page assignment-detail-page">
    <div className="page-intro"><NavLink className="text-link" to="/assignments"><ArrowLeft size={13}/> All assignments</NavLink><div className="eyebrow"><i/> ASSIGNMENT BRIEF · {course?.code??"COURSE"} · <span className="origin-label">{originLabel(assignment.source)}</span></div><h1>{assignment.title}<em>.</em></h1><p>{course?.name??"Course unavailable"} · {course?.instructor??"Instructor not listed"}</p></div>
    {official&&<AssignmentOfficialPanel index={index} id={assignment.id}/>}
    <div className="assignment-detail-grid">
      <section className="panel assignment-brief">
        <div className="panel-head"><div><span className="eyebrow">COURSEWORK DETAILS</span><h3>Assignment brief</h3></div><AssignmentStateBadges assignment={assignment} overdue={overdue}/></div>
        <p className="assignment-detail-description">{assignment.description||(official?"Canvas provides no instructions for this assignment.":"No assignment instructions have been added to this local record.")}</p>{official&&<SourceNote index={index} id={assignment.id}/>}
        <div className="assignment-detail-facts"><div><span>Due date</span><b>{dateLabel(assignment.dueAt)}</b><small>{assignment.dueAt?new Date(assignment.dueAt).toLocaleTimeString([], {hour:"numeric",minute:"2-digit"}):"Not set by the course"}</small></div><div><span>Points possible</span><b>{assignment.pointsPossible??"—"}</b><small>Points</small></div><div><span>Estimated effort</span><b>{assignment.estimatedMinutes}</b><small>Minutes</small></div><div><span>Priority</span><b>{assignment.priority.toUpperCase()}</b><small>Personal priority</small></div></div>
        <div className="assignment-detail-notes"><span className="eyebrow">PERSONAL NOTES</span><p>{assignment.personalNotes||(official?"No personal notes yet. Add them in Your personal plan.":"No personal notes yet. Use Edit in the assignment list to add your own reminders.")}</p></div>
        {official?<p className="editor-hint">Local file attachments are available for NORTHSTAR assignments; for Canvas assignments, use Canvas or a writing draft.</p>:<div className="assignment-artifacts"><div className="panel-head"><div><span className="eyebrow">LOCAL FILES</span><h3>Attachments</h3></div><label className="primary-action file-attach-action"><Upload size={13}/> Attach file<input type="file" onChange={event=>{const file=event.target.files?.[0];if(file)onArtifactAttach(assignment.id,file);event.target.value="";}}/></label></div>{artifacts.length?artifacts.map(item=><div className="artifact-row" key={item.id}><span><b>{item.fileName}</b><small>{item.mimeType} · {(item.sizeBytes/1024/1024).toFixed(item.sizeBytes>=1024*1024?1:2)} MB</small></span><button className="icon-action" aria-label={"Download "+item.fileName} onClick={()=>onArtifactDownload(item.id)}><Download size={13}/></button><button className="icon-action danger-action" aria-label={"Remove "+item.fileName} onClick={()=>{if(window.confirm("Remove this local attachment?"))onArtifactDelete(item.id);}}><Trash2 size={13}/></button></div>):<p className="empty-inline">No local files attached yet.</p>}{artifactMessage&&<p className="editor-hint" role="status">{artifactMessage}</p>}<p className="editor-hint">Files stay in this browser's IndexedDB. They are not uploaded to Canvas or included in a normal academic JSON backup.</p></div>}
        <div className="assignment-detail-actions">{!official&&<NavLink className="quiet-action" to={`/assignments?edit=${encodeURIComponent(assignment.id)}`}><Pencil size={13}/> Edit assignment</NavLink>}<label>Personal workflow status<PersonalStatusSelect assignment={assignment} label="Personal assignment status" onStatus={onStatus}/></label><NavLink className="primary-action" to={`/review?assignmentId=${encodeURIComponent(assignment.id)}`}><Pencil size={14}/>{draft?"Continue saved draft":"Open writing workspace"}</NavLink></div>
        <p className="editor-hint">Personal workflow statuses stay in NORTHSTAR. “Completed (marked by you)” records that you finished your own work; it is not a submission. Submitted and Graded come only from the provider (or demo data) and are display-only; NORTHSTAR does not submit work or change institution records.</p>
      </section>
      <aside className="assignment-detail-aside">
        <section className="panel"><span className="eyebrow">COURSE CONTEXT</span><h3>{course?.code??"Course"}</h3><p>{course?.name??"This assignment is not linked to an available course."}</p>{course&&<NavLink className="text-link" to={`/courses/${course.id}`}>Open course hub <ArrowUpRight size={12}/></NavLink>}</section>
        <section className="panel"><span className="eyebrow">CONNECTED WORK</span><div className="detail-related"><b>{draft?"Saved writing draft":"No linked draft"}</b><small>{draft?`Last saved ${dateLabel(draft.savedAt)}`:"Writing drafts can be linked from the writing workspace."}</small></div><div className="detail-related"><b>{linkedEvents.length} calendar item{linkedEvents.length===1?"":"s"}</b><small>Personal events linked to this assignment</small></div>{grade&&<div className="detail-related"><b>{grade.status==="graded"?`${grade.score} / ${grade.pointsPossible} points`:"Grade pending"}</b><small>{grade.feedback||"Gradebook record"}</small></div>}<NavLink className="text-link" to="/calendar">Open calendar <ArrowUpRight size={12}/></NavLink></section>
      </aside>
    </div>
  </div>;
}

function AssignmentRow({ a, snapshot, onStatus, onEdit, onDelete }: { a: AcademicAssignment; snapshot: AcademicSnapshot; onStatus: (id: string, status: PersonalAssignmentStatus) => void; onEdit: (id: string) => void; onDelete: (id: string) => void }) {
  const overdue = isPastDue(a) && !isFinishedForPlanning(a);
  const finished = isFinishedForPlanning(a);
  return <article className={"assignment-row"+(finished?" assignment-row-finished":"")}><div className="assignment-main"><div className="assignment-meta"><span>{snapshot.courses.find(c=>c.id===a.courseId)?.code}</span><span>·</span><span>{a.pointsPossible??"—"} pts</span><span>·</span><span>{a.estimatedMinutes} min</span><span>·</span><span>{a.priority.toUpperCase()}</span><span>·</span><span className="origin-label">{originLabel(a.source)}</span></div><h3><NavLink to={`/assignments/${a.id}`}>{a.title}</NavLink></h3><p>{a.description || "No description added."}</p><small className="assignment-due">{dueLabel(a.dueAt)} · {dateLabel(a.dueAt)}{a.personalTargetAt?" · Your target "+dateLabel(a.personalTargetAt):""}</small><NavLink className="text-link assignment-draft-link" to={`/review?assignmentId=${encodeURIComponent(a.id)}`}>Open draft workspace <ArrowUpRight size={12}/></NavLink>{a.personalNotes && <p className="personal-note">Note: {a.personalNotes}</p>}</div><div className="assignment-actions"><AssignmentStateBadges assignment={a} overdue={overdue}/><PersonalStatusSelect assignment={a} label={`Update personal status for ${a.title}`} onStatus={onStatus}/>{a.source!=="canvas"&&<div className="row-actions"><button aria-label={`Edit ${a.title}`} className="icon-action" onClick={()=>onEdit(a.id)}><Pencil size={14}/></button><button aria-label={`Delete ${a.title}`} className="icon-action danger-action" onClick={()=>{if(window.confirm(`Delete “${a.title}” from this local demo?`))onDelete(a.id)}}><Trash2 size={14}/></button></div>}</div></article>;
}

function Assignments({ snapshot, onStatus, onCreate, onUpdate, onDelete }: { snapshot: AcademicSnapshot; onStatus: (id: string, status: PersonalAssignmentStatus) => void; onCreate: (input: AssignmentSaveInput) => void; onUpdate: (id: string, input: AssignmentSaveInput) => void; onDelete: (id: string) => void }) {
  const [query, setQuery] = useState(""); const [personal, setPersonal] = useState<PersonalFacet>("all"); const [official, setOfficial] = useState<OfficialFacet>("all"); const [course, setCourse] = useState("all"); const [sort,setSort]=useState<AssignmentSortMode>("due");
  const [view,setView]=useState<"grouped"|"list">("grouped");
  const [searchParams,setSearchParams]=useSearchParams();
  const requestedEdit=searchParams.get("edit");
  const [editor, setEditor] = useState<"new" | string | null>(()=>requestedEdit&&snapshot.assignments.some(item=>item.id===requestedEdit)?requestedEdit:null);
  const filtered = useMemo(() => sortAssignments(snapshot.assignments.filter(a => {
    const matchesQuery = [a.title, a.description, a.personalNotes].join(" ").toLowerCase().includes(query.toLowerCase());
    return matchesQuery && matchesStatusFacets(a, personal, official) && (course === "all" || a.courseId === course);
  }), sort), [snapshot.assignments, query, personal, official, course, sort]);
  const groups = useMemo(() => groupAssignmentsForPlanning(filtered), [filtered]);
  const editing = typeof editor === "string" ? snapshot.assignments.find(a=>a.id===editor) : undefined;
  const handleSave = (input: AssignmentSaveInput) => {
    if (editor === "new") onCreate(input);
    else if (typeof editor === "string") onUpdate(editor, input);
    setEditor(null);
    if(searchParams.has("edit"))setSearchParams({});
  };
  const lifecycles = snapshot.assignments.map(a => selectAssignmentLifecycle(a));
  const row = (a: AcademicAssignment) => <AssignmentRow key={a.id} a={a} snapshot={snapshot} onStatus={onStatus} onEdit={setEditor} onDelete={onDelete}/>;
  return <div className="content workspace-page">
    <div className="page-intro page-intro-row"><div><div className="eyebrow"><i/> COURSEWORK MANAGEMENT</div><h1>Assignments<em>.</em></h1><p>One clear queue for every piece of work across your courses.</p></div><button className="primary-action" onClick={()=>{setSearchParams({});setEditor("new");}}><Plus size={15}/> New assignment</button></div>
    <div className="assignment-summary assignment-summary-wide"><div><strong>{snapshot.assignments.length}</strong><span>Tracked items</span></div><div><strong>{snapshot.assignments.filter(a=>!isFinishedForPlanning(a)).length}</strong><span>Open</span></div><div><strong>{snapshot.assignments.filter(a=>needsAttention(a)).length}</strong><span>Needs attention</span></div><div><strong>{lifecycles.filter(item=>item.completedWithoutProviderConfirmation).length}</strong><span>Completed by you</span></div><div><strong>{lifecycles.filter(item=>item.providerComplete).length}</strong><span>Submitted / graded</span></div></div>
    {editor && <AssignmentEditor key={editor} courses={snapshot.courses} initial={editing} onSave={handleSave} onCancel={()=>{setEditor(null);if(searchParams.has("edit"))setSearchParams({});}}/>}
    <section className="panel assignment-panel"><div className="assignment-toolbar"><label className="assignment-search"><Search size={16}/><input aria-label="Search assignments" placeholder="Search assignments and notes..." value={query} onChange={e=>setQuery(e.target.value)}/></label><label className="filter-control"><Filter size={14}/><select aria-label="Filter by personal status" value={personal} onChange={e=>setPersonal(e.target.value as PersonalFacet)}><option value="all">Personal: all</option>{PERSONAL_ASSIGNMENT_STATUSES.map(key=><option key={key} value={key}>Personal: {PERSONAL_STATUS_SHORT_LABELS[key]}</option>)}<option value="none">Personal: none recorded</option></select></label><label className="filter-control"><select aria-label="Filter by official status" value={official} onChange={e=>setOfficial(e.target.value as OfficialFacet)}><option value="all">Official: all</option><option value="submitted">Official: {PROVIDER_STATUS_LABELS.submitted}</option><option value="graded">Official: {PROVIDER_STATUS_LABELS.graded}</option><option value="none">Official: none recorded</option></select></label><label className="filter-control"><select aria-label="Filter by course" value={course} onChange={e=>setCourse(e.target.value)}><option value="all">All courses</option>{snapshot.courses.map(c=><option key={c.id} value={c.id}>{c.code}</option>)}</select></label><label className="filter-control"><select aria-label="Sort assignments" value={sort} onChange={e=>setSort(e.target.value as AssignmentSortMode)}><option value="due">Sort: due date</option><option value="target">Sort: your target date</option><option value="priority">Sort: priority</option><option value="updated">Sort: recently updated</option></select></label><div className="view-toggle" role="group" aria-label="Assignment view"><button type="button" aria-pressed={view==="grouped"} className={view==="grouped"?"active":""} onClick={()=>setView("grouped")}>Grouped</button><button type="button" aria-pressed={view==="list"} className={view==="list"?"active":""} onClick={()=>setView("list")}>List</button></div></div>
      <div className="assignment-list">{view==="grouped"?groups.map(group=><section className="assignment-group" key={group.id} aria-label={group.title}><header className="assignment-group-head"><b>{group.title}</b><span>{group.assignments.length} · {group.note}</span></header>{group.assignments.map(row)}</section>):filtered.map(row)}
      {filtered.length===0 && <div className="empty-state"><Search size={22}/><b>No assignments match those filters.</b><span>Try a different search or status.</span></div>}</div>
      <div className="list-footnote">Personal statuses, targets and notes are NORTHSTAR planning data. They do not represent official Canvas submission records. “Completed by you” means you finished your own work; it is not a submission. Submitted or Graded appears only when Canvas (or demo data) records it; open a Canvas assignment to edit your personal plan.</div>
    </section>
  </div>;
}

function CourseEditor({ initial, onSave, onCancel }: { initial?:AcademicSnapshot["courses"][number]; onSave:(input:CourseInput)=>void; onCancel:()=>void }) {
  const [code,setCode]=useState(initial?.code??"");
  const [name,setName]=useState(initial?.name??"");
  const [instructor,setInstructor]=useState(initial?.instructor??"");
  const [color,setColor]=useState(initial?.color??"blue");
  const submit=(event:FormEvent<HTMLFormElement>)=>{event.preventDefault();onSave({code,name,instructor,color,progress:initial?.progress??0});};
  return <form className="panel editor-panel" onSubmit={submit}>
    <div className="panel-head"><div><span className="eyebrow">{initial?"EDIT COURSE":"NEW COURSE"}</span><h3>{initial?"Update course details":"Add a course"}</h3></div><button type="button" className="icon-action" aria-label="Close course editor" onClick={onCancel}><X size={17}/></button></div>
    <div className="editor-grid"><label>Course code<input required maxLength={24} value={code} onChange={e=>setCode(e.target.value)} placeholder="e.g. PSY 201"/></label><label>Course name<input required maxLength={100} value={name} onChange={e=>setName(e.target.value)} placeholder="Course title"/></label><label>Instructor<input required maxLength={100} value={instructor} onChange={e=>setInstructor(e.target.value)} placeholder="Instructor name"/></label><label>Course accent<select value={color} onChange={e=>setColor(e.target.value)}><option value="blue">Blue</option><option value="green">Green</option><option value="amber">Amber</option><option value="violet">Violet</option><option value="rose">Rose</option></select></label></div>
    <p className="editor-hint">New courses are added to the current term. Course progress is calculated from the course’s assignments (0% until assignments exist). Existing linked records stay connected when course details change.</p>
    <div className="editor-actions"><button type="button" className="quiet-action" onClick={onCancel}>Cancel</button><button type="submit" className="primary-action"><Save size={14}/>{initial?"Save course":"Add course"}</button></div>
  </form>;
}

function Courses({ snapshot, onCreate, onUpdate }: { snapshot:AcademicSnapshot; onCreate:(input:CourseInput)=>void; onUpdate:(id:string,input:CourseInput)=>void }) {
  const [editor,setEditor]=useState<"new"|string|null>(null);
  const editing=typeof editor==="string"?snapshot.courses.find(course=>course.id===editor):undefined;
  const save=(input:CourseInput)=>{if(editor==="new")onCreate(input);else if(typeof editor==="string")onUpdate(editor,input);setEditor(null);};
  return <div className="content workspace-page"><div className="page-intro page-intro-row"><div><div className="eyebrow"><i/> YOUR SEMESTER</div><h1>Courses<em>.</em></h1><p>Each course brings its assignments, study cards and resources into one connected hub.</p></div><button className="primary-action" onClick={()=>setEditor("new")}><Plus size={15}/> Add course</button></div>
    {editor&&<CourseEditor key={editor} initial={editing} onSave={save} onCancel={()=>setEditor(null)}/>}
    <div className="course-grid">{snapshot.courses.map(course=><article className="panel course-card" key={course.id}><NavLink to={`/courses/${course.id}`} className="course-card-link"><div className="course-card-top"><span>{course.code}</span><span className="origin-label">{originLabel(course.source)}</span><GraduationCap size={18}/></div><h3>{course.name}</h3><p>{course.instructor}</p><div className="bar"><i style={{width:`${selectCourseProgress(snapshot,course.id)}%`}}/></div><small>{selectCourseProgress(snapshot,course.id)}% course progress · {snapshot.assignments.filter(a=>a.courseId===course.id).length} assignments</small><span className="course-open">Open course hub <ArrowUpRight size={13}/></span></NavLink>{course.source!=="canvas"&&<button className="icon-action course-edit-action" aria-label={`Edit ${course.code}`} onClick={()=>setEditor(course.id)}><Pencil size={13}/></button>}</article>)}</div>
    <div className="footnote">Course records are illustrative demo data, not institution-connected records. New and edited courses are stored locally in this browser.</div>
  </div>;
}

function CourseDetail({ snapshot }: { snapshot: AcademicSnapshot }) {
  const { courseId } = useParams();
  const index = useProjectionIndex();
  const course=snapshot.courses.find(item=>item.id===courseId);
  if(!course)return <div className="content workspace-page"><div className="empty-state"><b>Course not found.</b><NavLink to="/courses">Return to courses</NavLink></div></div>;
  const assignments=snapshot.assignments.filter(item=>item.courseId===course.id).sort((a,b)=>dueTime(a)-dueTime(b));
  const resources=(snapshot.resources??[]).filter(item=>item.courseId===course.id);
  const cards=(snapshot.studyCards??[]).filter(item=>item.courseId===course.id);
  const official=course.source==="canvas";
  return <div className="content workspace-page"><div className="page-intro"><NavLink className="text-link" to="/courses"><ArrowLeft size={13}/> All courses</NavLink><div className="eyebrow"><i/> COURSE HUB · {course.code}{official&&" · CANVAS"}</div><h1>{course.name}<em>.</em></h1><p>{course.instructor} · {index.courses.get(course.id)?.term?.fields.name??snapshot.term.name}</p></div>{official&&<CourseContentPanel index={index} id={course.id}/>}<div className="assignment-summary"><div><strong>{assignments.length}</strong><span>Assignments</span></div><div><strong>{resources.length}</strong><span>Resources</span></div><div><strong>{cards.length}</strong><span>Study cards</span></div></div><section className="course-detail-progress panel"><div><span className="eyebrow">COURSE PROGRESS</span><strong>{selectCourseProgress(snapshot,course.id)}%</strong></div><div className="bar"><i style={{width:`${selectCourseProgress(snapshot,course.id)}%`}}/></div></section><div className="course-detail-grid"><section className="panel"><div className="panel-head"><div><span className="eyebrow">COURSEWORK</span><h3>Assignments</h3></div><NavLink to="/assignments">Manage <ArrowUpRight size={13}/></NavLink></div>{assignments.map(item=><div className="priority" key={item.id}><i className={needsAttention(item)?"urgent":isFinishedForPlanning(item)?"complete":"next"}/><span><b><NavLink className="course-assignment-link" to={`/assignments/${item.id}`}>{item.title}</NavLink></b><small>{dueLabel(item.dueAt)} · {assignmentStateText(item)}</small></span></div>)}{!assignments.length&&<p className="empty-inline">No assignments linked to this course.</p>}</section><section className="panel"><div className="panel-head"><div><span className="eyebrow">REFERENCE MATERIAL</span><h3>Resources</h3></div><NavLink to="/resources">Library <ArrowUpRight size={13}/></NavLink></div>{resources.map(item=><div className="priority" key={item.id}><i className="next"/><span><b>{item.title}</b><small>{item.kind.toUpperCase()} · {item.description}</small></span></div>)}{!resources.length&&<p className="empty-inline">No resources linked to this course.</p>}</section><section className="panel"><div className="panel-head"><div><span className="eyebrow">LEARNING & RETENTION</span><h3>Study cards</h3></div><NavLink to="/study">Study Lab <ArrowUpRight size={13}/></NavLink></div>{cards.map(item=><div className="priority" key={item.id}><i className="next"/><span><b>{item.prompt}</b><small>Next review {dateLabel(item.nextReviewAt)}</small></span></div>)}{!cards.length&&<p className="empty-inline">No study cards linked to this course.</p>}</section></div></div>;
}
function Calendar({ snapshot, onCreateEvent, onUpdateEvent, onDeleteEvent }: { snapshot:AcademicSnapshot; onCreateEvent:(input:AcademicEventInput)=>void; onUpdateEvent:(id:string,input:AcademicEventInput)=>void; onDeleteEvent:(id:string)=>void }) {
  const [showEditor,setShowEditor]=useState(false);
  const [editingEvent,setEditingEvent]=useState<AcademicEvent|undefined>();
  const [title,setTitle]=useState("");
  const [kind,setKind]=useState<AcademicEventKind>("class");
  const [courseId,setCourseId]=useState("");
  const [assignmentId,setAssignmentId]=useState("");
  const [startsAt,setStartsAt]=useState(localDateTime());
  const [endsAt,setEndsAt]=useState(localDateTime(new Date(Date.now()+90000000).toISOString()));
  const [notes,setNotes]=useState("");
  const [eventError,setEventError]=useState("");
  const assignments=snapshot.assignments.flatMap(item=>item.dueAt===null?[]:[{id:item.id,title:item.title,courseId:item.courseId,startsAt:item.dueAt,endsAt:item.dueAt,kind:"deadline" as const,notes:item.personalNotes,source:item.source,state:assignmentStateText(item),finished:isFinishedForPlanning(item),attention:needsAttention(item)}]);
  // Personal targets are NORTHSTAR planning entries, shown apart from the official deadline they never replace.
  const targets=snapshot.assignments.flatMap(item=>item.personalTargetAt&&!isFinishedForPlanning(item)?[{id:"target-"+item.id,title:item.title,courseId:item.courseId,startsAt:item.personalTargetAt,endsAt:item.personalTargetAt,kind:"target" as const,notes:"",source:item.source,state:"Your target",finished:false,attention:false}]:[]);
  const events=(snapshot.events??[]).map(item=>({...item,kind:item.kind as string,state:"",finished:false,attention:false}));
  const timeline=[...assignments,...targets,...events].sort((a,b)=>Date.parse(a.startsAt)-Date.parse(b.startsAt));
  const grouped=timeline.reduce<Record<string,typeof timeline>>((groups,item)=>{const key=new Date(item.startsAt).toLocaleDateString("en-US",{weekday:"long",month:"long",day:"numeric",year:"numeric"});(groups[key]??=[]).push(item);return groups;},{});
  const openNew=()=>{setEditingEvent(undefined);setEventError("");setTitle("");setKind("class");setCourseId("");setAssignmentId("");setStartsAt(localDateTime());setEndsAt(localDateTime(new Date(Date.now()+90000000).toISOString()));setNotes("");setShowEditor(true);};
  const openEdit=(id:string)=>{const item=(snapshot.events??[]).find(event=>event.id===id);if(!item)return;setEditingEvent(item);setEventError("");setTitle(item.title);setKind(item.kind);setCourseId(item.courseId??"");setAssignmentId(item.assignmentId??"");setStartsAt(localDateTime(item.startsAt));setEndsAt(localDateTime(item.endsAt));setNotes(item.notes);setShowEditor(true);};
  const closeEditor=()=>{setShowEditor(false);setEditingEvent(undefined);};
  const submit=(event:FormEvent<HTMLFormElement>)=>{event.preventDefault();const startTime=Date.parse(startsAt);const endTime=Date.parse(endsAt);if(!Number.isFinite(startTime)||!Number.isFinite(endTime)||endTime<=startTime){setEventError("Choose an end time later than the start time.");return;}const input:AcademicEventInput={title,kind,courseId:courseId||undefined,assignmentId:assignmentId||undefined,startsAt:new Date(startTime).toISOString(),endsAt:new Date(endTime).toISOString(),notes};if(editingEvent)onUpdateEvent(editingEvent.id,input);else onCreateEvent(input);closeEditor();};
  return <div className="content workspace-page">
    <div className="page-intro page-intro-row"><div><div className="eyebrow"><i/> TIME & MOMENTUM</div><h1>Calendar<em>.</em></h1><p>Assignment deadlines, class sessions, study blocks and personal reminders in one agenda.</p></div><button className="primary-action" onClick={openNew}><Plus size={15}/> Add event</button></div>
    {showEditor&&<form className="panel editor-panel" onSubmit={submit}><div className="panel-head"><div><span className="eyebrow">{editingEvent?"EDIT CALENDAR EVENT":"NEW CALENDAR EVENT"}</span><h3>{editingEvent?"Update agenda item":"Add to your agenda"}</h3></div><button type="button" className="icon-action" aria-label="Close event editor" onClick={closeEditor}><X size={17}/></button></div><div className="editor-grid"><label className="wide">Event title<input required maxLength={120} value={title} onChange={e=>setTitle(e.target.value)} placeholder="e.g. Biology lecture"/></label><label>Event type<select value={kind} onChange={e=>setKind(e.target.value as AcademicEventKind)}><option value="class">Class</option><option value="study">Study block</option><option value="reminder">Reminder</option><option value="personal">Personal</option></select></label><label>Course<select value={courseId} onChange={e=>{setCourseId(e.target.value);const linked=snapshot.assignments.find(a=>a.id===assignmentId);if(linked&&linked.courseId!==e.target.value)setAssignmentId("");}}><option value="">No course</option>{snapshot.courses.map(c=><option key={c.id} value={c.id}>{c.code}</option>)}</select></label><label>Starts<input required type="datetime-local" value={startsAt} onChange={e=>setStartsAt(e.target.value)}/></label><label>Ends<input required type="datetime-local" value={endsAt} onChange={e=>setEndsAt(e.target.value)}/></label><label className="wide">Related assignment<select value={assignmentId} onChange={e=>{setAssignmentId(e.target.value);const linked=snapshot.assignments.find(a=>a.id===e.target.value);if(linked)setCourseId(linked.courseId);}}><option value="">No linked assignment</option>{snapshot.assignments.map(a=><option key={a.id} value={a.id}>{a.title}</option>)}</select></label><label className="wide">Notes<textarea rows={2} value={notes} onChange={e=>setNotes(e.target.value)} placeholder="Bring materials, topics to review, etc."/></label></div><div className="editor-actions">{eventError&&<span className="form-error" role="alert">{eventError}</span>}<button type="button" className="quiet-action" onClick={closeEditor}>Cancel</button><button type="submit" className="primary-action"><Save size={14}/>{editingEvent?"Save changes":"Save event"}</button></div></form>}
    <div className="calendar-layout"><section className="panel calendar-list">{Object.entries(grouped).map(([day,items])=><div className="calendar-day" key={day}><div className="calendar-date">{day}</div>{items.map(item=><div className={"calendar-item"+(item.finished?" calendar-item-finished":"")} key={item.id}><i className={item.kind==="deadline"?(item.finished?"complete":item.attention?"overdue":""):item.kind==="target"?"target-dot":"event-dot"}/><span><b>{item.title}</b><small>{item.kind==="deadline"?"ASSIGNMENT DEADLINE":item.kind==="target"?"YOUR TARGET":item.kind.toUpperCase()} · {snapshot.courses.find(c=>c.id===item.courseId)?.code??"PERSONAL"} · <span className="origin-label">{originLabel(item.source)}</span>{item.kind==="deadline"?" · "+item.state+(item.finished?" ✓":""):""}</small>{item.notes&&<small>{item.notes}</small>}</span><span className="calendar-time">{new Date(item.startsAt).toLocaleTimeString("en-US",{hour:"numeric",minute:"2-digit"})}</span>{item.kind!=="deadline"&&item.kind!=="target"&&item.source==="northstar"&&<><button className="icon-action" aria-label={"Edit "+item.title} onClick={()=>openEdit(item.id)}><Pencil size={13}/></button><button className="icon-action" aria-label={"Delete "+item.title} onClick={()=>{if(window.confirm("Delete this calendar event?"))onDeleteEvent(item.id);}}><Trash2 size={13}/></button></>}</div>)}</div>)}{!timeline.length&&<div className="empty-state">No calendar items yet.</div>}</section><aside className="panel calendar-aside"><span className="eyebrow">AGENDA OVERVIEW</span><h3>{timeline.length} tracked items</h3><p>{assignments.length} assignment deadlines · {(snapshot.events??[]).length} class, study and personal events.</p><NavLink to="/assignments" className="text-link">Manage assignments <ArrowUpRight size={14}/></NavLink></aside></div>
  </div>;
}

function StudyLab({ snapshot, onCreate, onRate, onDelete }: { snapshot: AcademicSnapshot; onCreate:(input:StudyCardInput)=>void; onRate:(id:string,rating:StudyRating)=>void; onDelete:(id:string)=>void }) {
  const cards=snapshot.studyCards??[];
  const [index,setIndex]=useState(0);
  const [revealed,setRevealed]=useState(false);
  const [showEditor,setShowEditor]=useState(false);
  const [mode,setMode]=useState<"answer"|"learn"|"practice"|"review">("practice");
  const [courseId,setCourseId]=useState(snapshot.courses[0]?.id??"");
  const [guideCourseId,setGuideCourseId]=useState(snapshot.courses[0]?.id??"");
  const [prompt,setPrompt]=useState("");
  const [answer,setAnswer]=useState("");
  const guide=useMemo(()=>buildCourseStudyGuide(snapshot,guideCourseId),[snapshot,guideCourseId]);
  const exportGuide=()=>{if(!guide)return;const content=["NORTHSTAR STUDY GUIDE",guide.courseCode+" — "+guide.courseName,"Instructor: "+guide.instructor,"Course progress: "+guide.progress+"%","",...guide.sections.flatMap(section=>[section.title.toUpperCase(),...section.items.map(item=>"• "+item),""])].join("\n");const blob=new Blob([content],{type:"text/plain;charset=utf-8"});const url=URL.createObjectURL(blob);const anchor=document.createElement("a");anchor.href=url;anchor.download="northstar-study-guide-"+guide.courseCode.toLowerCase().replace(/[^a-z0-9]+/g,"-")+".txt";document.body.appendChild(anchor);anchor.click();anchor.remove();URL.revokeObjectURL(url);};
  const dueCount=cards.filter(item=>Date.parse(item.nextReviewAt)<=Date.now()).length;
  const courseCards=cards.filter(item=>item.courseId===courseId);
  const dueCourseCards=courseCards.filter(item=>Date.parse(item.nextReviewAt)<=Date.now());
  const practiceCards=dueCourseCards.length?dueCourseCards:courseCards;
  const card=practiceCards[Math.min(index,Math.max(0,practiceCards.length-1))];
  useEffect(()=>{if(index>=practiceCards.length)setIndex(Math.max(0,practiceCards.length-1));setRevealed(false);},[practiceCards.length,index,courseId]);
  const submit=(event:FormEvent<HTMLFormElement>)=>{event.preventDefault();onCreate({courseId,prompt,answer});setPrompt("");setAnswer("");setShowEditor(false);};
  const rate=(rating:StudyRating)=>{if(!card)return;onRate(card.id,rating);setRevealed(false);setIndex(current=>practiceCards.length?((current+1)%practiceCards.length):0);};
  return <div className="content workspace-page">
    <div className="page-intro page-intro-row"><div><div className="eyebrow"><i/> LEARNING & RETENTION</div><h1>Study Lab<em>.</em></h1><p>Learn from course materials, build flashcards and review concepts at your own pace. Study Lab does not create quizzes, timed tests or grades.</p></div>{mode==="review"&&<button className="primary-action" onClick={()=>setShowEditor(value=>!value)}><Plus size={15}/> Create flashcard</button>}</div>
    <div className="study-mode-tabs study-tabs" role="tablist" aria-label="Study Lab workspaces">
      <button role="tab" aria-selected={mode==="answer"} className={mode==="answer"?"active":""} onClick={()=>setMode("answer")}>Answer <span>{cards.length}</span></button>
      <button role="tab" aria-selected={mode==="learn"} className={mode==="learn"?"active":""} onClick={()=>setMode("learn")}>Learn <span>{(snapshot.resources??[]).length}</span></button>
      <button role="tab" aria-selected={mode==="practice"} className={mode==="practice"?"active":""} onClick={()=>setMode("practice")}>Practice <span>{dueCount}</span></button>
      <button role="tab" aria-selected={mode==="review"} className={mode==="review"?"active":""} onClick={()=>setMode("review")}>Review <span>{cards.length}</span></button>
    </div>
    {mode==="answer"?<section className="panel study-answer-workspace"><div className="panel-head"><div><span className="eyebrow">CONCEPT REFERENCE</span><h3>Flashcard answers</h3></div><span>{cards.length} concepts</span></div>{cards.map(item=><article className="answer-review-row" key={item.id}><b>{item.prompt}</b><p>{item.answer}</p><small>{snapshot.courses.find(course=>course.id===item.courseId)?.code??"COURSE"} · <span className="origin-label">{originLabel(item.source)}</span></small></article>)}{!cards.length&&<div className="empty-state">Create flashcards in Review to build your concept reference.</div>}</section>:mode==="learn"?<><section className="panel study-guide-panel"><div className="panel-head"><div><span className="eyebrow">STRUCTURED COURSE GUIDE</span><h3>{guide?guide.courseCode+" · "+guide.courseName:"Choose a course"}</h3></div><button className="primary-action" onClick={exportGuide} disabled={!guide}><Download size={14}/> Export guide</button></div><div className="study-guide-toolbar"><label>Course<select value={guideCourseId} onChange={event=>setGuideCourseId(event.target.value)}>{snapshot.courses.map(course=><option key={course.id} value={course.id}>{course.code} — {course.name}</option>)}</select></label><span>{guide?.progress??0}% course progress</span></div><p className="editor-hint">Compiled from this course’s saved flashcards, resources and open assignments. This is a deterministic local guide, not AI-generated instruction.</p><div className="study-guide-sections">{guide?.sections.map(section=><section key={section.title}><h4>{section.title}</h4><ul>{section.items.map((item,index)=><li key={index}>{item}</li>)}</ul></section>)}{guide?.sections.length===0&&<p className="empty-inline">Add course resources or flashcards to build this guide.</p>}</div></section><div className="study-learn-grid">{(snapshot.resources??[]).map(resource=><article className="panel learn-resource" key={resource.id}><span className="eyebrow">{snapshot.courses.find(course=>course.id===resource.courseId)?.code??"ACADEMIC RESOURCE"} · {resource.kind.toUpperCase()}</span><h3>{resource.title}</h3><p>{resource.description}</p>{resource.content&&<div className="learn-resource-content">{resource.content}</div>}{safeExternalUrl(resource.url)&&<a href={safeExternalUrl(resource.url)!} target="_blank" rel="noopener noreferrer">Open reference <ArrowUpRight size={13}/></a>}</article>)}{!(snapshot.resources??[]).length&&<div className="empty-state">Course resources will appear here as learning material is added.</div>}</div></>:mode==="practice"?<div className="study-layout"><section className="panel study-card-panel"><div className="study-card-top"><span className="eyebrow">SELF-GUIDED FLASHCARDS · {dueCount} DUE</span><span>{practiceCards.length?index+1:0} / {practiceCards.length}</span></div><div className="study-guide-toolbar"><label>Course<select value={courseId} onChange={event=>{setCourseId(event.target.value);setIndex(0);setRevealed(false);}}>{snapshot.courses.map(course=><option key={course.id} value={course.id}>{course.code} — {course.name}</option>)}</select></label><span>{dueCourseCards.length} due in this course</span></div>{card?<><div className="flashcard" onClick={()=>setRevealed(value=>!value)} role="button" tabIndex={0} onKeyDown={event=>{if(event.key==="Enter"||event.key===" "){event.preventDefault();setRevealed(value=>!value);}}}><span>{revealed?"ANSWER":"PROMPT"} · {snapshot.courses.find(course=>course.id===card.courseId)?.code} · <span className="origin-label">{originLabel(card.source)}</span></span><h2>{revealed?card.answer:card.prompt}</h2><small>{revealed?"Tap to return to prompt":"Tap to reveal answer"}</small></div><div className="study-rating"><span>How well did you recall it?</span><div><button onClick={()=>rate("again")} className="rating-again">Again</button><button onClick={()=>rate("hard")} className="rating-hard">Hard</button><button onClick={()=>rate("good")} className="rating-good">Good</button><button onClick={()=>rate("easy")} className="rating-easy">Easy</button></div></div><div className="study-controls"><button className="quiet-action" onClick={()=>{setIndex(Math.max(0,index-1));setRevealed(false);}} disabled={index===0}><ArrowLeft size={14}/> Previous</button><button className="quiet-action" onClick={()=>{if(window.confirm("Delete this flashcard from your local study deck?"))onDelete(card.id);}}><Trash2 size={13}/> Delete card</button><button className="quiet-action" onClick={()=>{setIndex(practiceCards.length?(index+1)%practiceCards.length:0);setRevealed(false);}}><ArrowRight size={14}/> Next</button></div><div className="study-schedule">Next review: {dateLabel(card.nextReviewAt)} · Interval: {card.intervalDays<1?"Less than a day":card.intervalDays+" days"} · Ease: {card.easeFactor.toFixed(2)}</div></>:<div className="empty-state"><BookOpenCheck size={22}/><b>No flashcards for this course yet.</b><span>Create a flashcard in Review to begin a self-guided study session.</span></div>}</section><aside className="panel study-aside"><BookOpenCheck size={22}/><h3>Remember more, deliberately.</h3><p>Reveal each answer and rate your recall. The spaced-repetition schedule adjusts the next review date. There are no timers, graded attempts or submissions.</p></aside></div>:<><div className="assignment-summary"><div><strong>{cards.length}</strong><span>Total flashcards</span></div><div><strong>{dueCount}</strong><span>Due for review</span></div><div><strong>{cards.reduce((sum,item)=>sum+item.repetitions,0)}</strong><span>Successful reviews</span></div></div>{showEditor&&<form className="panel editor-panel" onSubmit={submit}><div className="panel-head"><div><span className="eyebrow">NEW STUDY CARD</span><h3>Create a flashcard</h3></div><button type="button" className="icon-action" aria-label="Close flashcard editor" onClick={()=>setShowEditor(false)}><X size={17}/></button></div><div className="editor-grid"><label>Course<select value={courseId} onChange={event=>setCourseId(event.target.value)}>{snapshot.courses.map(course=><option key={course.id} value={course.id}>{course.code} — {course.name}</option>)}</select></label><label className="wide">Prompt<input required maxLength={240} value={prompt} onChange={event=>setPrompt(event.target.value)} placeholder="What do you want to remember?"/></label><label className="wide">Answer<textarea required rows={3} value={answer} onChange={event=>setAnswer(event.target.value)} placeholder="Write a clear answer or explanation…"/></label></div><div className="editor-actions"><button type="button" className="quiet-action" onClick={()=>setShowEditor(false)}>Cancel</button><button type="submit" className="primary-action"><Save size={14}/> Save flashcard</button></div></form>}<section className="panel study-review-list"><div className="panel-head"><div><span className="eyebrow">STUDY MATERIAL</span><h3>Your flashcards</h3></div><span>{cards.length} saved</span></div>{cards.map(item=><article className="detail-related" key={item.id}><div><b>{item.prompt}</b><small>{snapshot.courses.find(course=>course.id===item.courseId)?.code??"COURSE"} · Next review {dateLabel(item.nextReviewAt)}</small><p>{item.answer}</p></div><button className="icon-action danger-action" aria-label={"Delete flashcard "+item.prompt} onClick={()=>{if(window.confirm("Delete this flashcard from your local study deck?"))onDelete(item.id);}}><Trash2 size={13}/></button></article>)}{!cards.length&&<div className="empty-state">Your study deck is ready to grow. Create a flashcard to begin.</div>}</section></>}
  </div>;
}


function Gradebook({ snapshot, onCreate, onUpdate, onDelete }: { snapshot:AcademicSnapshot; onCreate:(input:GradeItemInput)=>void; onUpdate:(id:string,input:GradeItemInput)=>void; onDelete:(id:string)=>void }) {
  const [showEditor,setShowEditor]=useState(false);
  const [editing,setEditing]=useState<GradeItem|undefined>();
  const [courseId,setCourseId]=useState(snapshot.courses[0]?.id??"");
  const [assignmentId,setAssignmentId]=useState("");
  const [title,setTitle]=useState("");
  const [score,setScore]=useState("");
  const [pointsPossible,setPointsPossible]=useState("10");
  const [status,setStatus]=useState<GradeItemStatus>("pending");
  const [feedback,setFeedback]=useState("");
  const gradeItems=snapshot.gradeItems??[];
  const openNew=()=>{setEditing(undefined);setCourseId(snapshot.courses[0]?.id??"");setAssignmentId("");setTitle("");setScore("");setPointsPossible("10");setStatus("pending");setFeedback("");setShowEditor(true)};
  const openEdit=(item:GradeItem)=>{setEditing(item);setCourseId(item.courseId);setAssignmentId(item.assignmentId??"");setTitle(item.title);setScore(item.score===null?"":String(item.score));setPointsPossible(String(item.pointsPossible));setStatus(item.status);setFeedback(item.feedback??"");setShowEditor(true)};
  const submit=(event:FormEvent<HTMLFormElement>)=>{event.preventDefault();const input:GradeItemInput={courseId,assignmentId:assignmentId||undefined,title,score:status==="graded"?Number(score):null,pointsPossible:Number(pointsPossible),status,feedback:feedback||undefined};if(editing)onUpdate(editing.id,input);else onCreate(input);setShowEditor(false);};
  const fmt=(value:number|null)=>value===null?"—":value.toFixed(value%1?1:0);
  return <div className="content workspace-page">
    <div className="page-intro page-intro-row"><div><div className="eyebrow"><i/> PERFORMANCE OVERVIEW</div><h1>Gradebook<em>.</em></h1><p>Explicit score records only. Assignment status never implies a grade.</p></div><button className="primary-action" onClick={openNew}><Plus size={15}/> Add grade record</button></div>
    <div className="gradebook-grid">{snapshot.courses.map(course=>{const summary=selectGradeSummary(snapshot,course.id);return <article className="panel grade-card" key={course.id}><span className="eyebrow">{course.code}</span><h3>{course.name}</h3><strong>{summary.percentage===null?"—":`${summary.percentage}%`}<small> · {summary.items} graded items</small></strong><div className="bar"><i style={{width:summary.percentage===null?"0%":`${summary.percentage}%`}}/></div><p>{summary.earned} / {summary.possible} points · pending and missing items excluded</p></article>})}</div>
    {showEditor&&<form className="panel editor-panel" onSubmit={submit}><div className="panel-head"><div><span className="eyebrow">{editing?"EDIT GRADE RECORD":"NEW GRADE RECORD"}</span><h3>{editing?"Update score record":"Record a result"}</h3></div><button type="button" className="icon-action" aria-label="Close grade editor" onClick={()=>setShowEditor(false)}><X size={17}/></button></div><div className="editor-grid"><label>Course<select value={courseId} onChange={e=>{setCourseId(e.target.value);setAssignmentId("");}}>{snapshot.courses.map(c=><option key={c.id} value={c.id}>{c.code}</option>)}</select></label><label>Related assignment<select value={assignmentId} onChange={e=>setAssignmentId(e.target.value)}><option value="">Independent grade item</option>{snapshot.assignments.filter(a=>a.courseId===courseId).map(a=><option key={a.id} value={a.id}>{a.title}</option>)}</select></label><label className="wide">Grade item title<input required value={title} onChange={e=>setTitle(e.target.value)} placeholder="e.g. Midterm exam"/></label><label>Status<select value={status} onChange={e=>setStatus(e.target.value as GradeItemStatus)}><option value="pending">Pending</option><option value="graded">{GRADE_ITEM_STATUS_LABELS.graded}</option><option value="missing">Missing</option><option value="excused">Excused</option></select></label><label>Points possible<input required type="number" min="0.1" step="0.1" value={pointsPossible} onChange={e=>setPointsPossible(e.target.value)}/></label>{status==="graded"&&<label>Score earned<input required type="number" min="0" step="0.1" value={score} onChange={e=>setScore(e.target.value)}/></label>}<label className="wide">Feedback<textarea rows={2} value={feedback} onChange={e=>setFeedback(e.target.value)} placeholder="Instructor feedback or personal notes"/></label></div><div className="editor-actions"><button type="button" className="quiet-action" onClick={()=>setShowEditor(false)}>Cancel</button><button type="submit" className="primary-action"><Save size={14}/> Save grade</button></div></form>}
    <section className="panel assignment-panel"><div className="panel-head"><div><span className="eyebrow">GRADE RECORDS</span><h3>Course results</h3></div><span>{gradeItems.length} records</span></div><div className="grade-record-list">{gradeItems.map(item=><div className="grade-record" key={item.id}><span><b>{item.title}</b><small>{snapshot.courses.find(c=>c.id===item.courseId)?.code} · {(item.source==="canvas"&&item.status==="graded"?"Graded":GRADE_ITEM_STATUS_LABELS[item.status]).toUpperCase()} · <span className="origin-label">{originLabel(item.source)}</span>{item.feedback?` · ${item.feedback}`:""}</small></span><strong>{item.status==="graded"?fmt(item.score)+" / "+fmt(item.pointsPossible):GRADE_ITEM_STATUS_LABELS[item.status]}</strong>{item.source==="northstar"&&<div className="row-actions"><button className="icon-action" aria-label={`Edit ${item.title}`} onClick={()=>openEdit(item)}><Pencil size={13}/></button><button className="icon-action danger-action" aria-label={`Delete ${item.title}`} onClick={()=>{if(window.confirm("Delete this personal grade record?"))onDelete(item.id)}}><Trash2 size={13}/></button></div>}</div>)}{!gradeItems.length&&<div className="empty-state">No grade records have been added.</div>}</div><div className="list-footnote">Canvas records are official and read-only (hidden or unposted scores stay hidden). Demo and personal records are yours. Percentages are points-based summaries, not weighted course grades; the official course grade is on each Canvas course hub.</div></section>
  </div>;
}

function ResourceEditor({ courses, initial, onSave, onCancel }: { courses: AcademicSnapshot["courses"]; initial?: AcademicResource; onSave: (input: ResourceInput) => void; onCancel: () => void }) {
  const [courseId,setCourseId]=useState(initial?.courseId??courses[0]?.id??"");
  const [title,setTitle]=useState(initial?.title??"");
  const [kind,setKind]=useState<AcademicResourceKind>(initial?.kind??"note");
  const [description,setDescription]=useState(initial?.description??"");
  const [url,setUrl]=useState(initial?.url??"");
  const [content,setContent]=useState(initial?.content??"");
  const submit=(event:FormEvent<HTMLFormElement>)=>{event.preventDefault();onSave({courseId,title,kind,description,url,content})};
  return <form className="panel editor-panel" onSubmit={submit}>
    <div className="panel-head"><div><span className="eyebrow">{initial?"EDIT RESOURCE":"NEW RESOURCE"}</span><h3>{initial?"Update resource":"Add to your library"}</h3></div><button type="button" className="icon-action" aria-label="Close editor" onClick={onCancel}><X size={17}/></button></div>
    <div className="editor-grid">
      <label>Resource title<input required maxLength={120} value={title} onChange={e=>setTitle(e.target.value)} placeholder="e.g. Chapter notes"/></label>
      <label>Course<select value={courseId} onChange={e=>setCourseId(e.target.value)}>{courses.map(c=><option key={c.id} value={c.id}>{c.code} — {c.name}</option>)}</select></label>
      <label>Resource type<select value={kind} onChange={e=>setKind(e.target.value as AcademicResourceKind)}><option value="note">Personal note</option><option value="reference">Reference</option><option value="link">External link</option></select></label>
      <label>HTTPS URL<input type="url" required={kind==="link"} value={url} onChange={e=>setUrl(e.target.value)} placeholder="https://…"/></label>
      <label className="wide">Description<textarea rows={2} value={description} onChange={e=>setDescription(e.target.value)} placeholder="What is this resource useful for?"/></label>
      <label className="wide">Notes / content<textarea rows={5} value={content} onChange={e=>setContent(e.target.value)} placeholder="Add your notes or a short summary…"/></label>
    </div>
    <p className="editor-hint">External resources must use HTTPS. Resources are stored locally in this browser.</p>
    <div className="editor-actions"><button type="button" className="quiet-action" onClick={onCancel}>Cancel</button><button type="submit" className="primary-action"><Save size={14}/>{initial?"Save resource":"Add resource"}</button></div>
  </form>;
}
function Resources({ snapshot, onCreate, onUpdate, onDelete }: { snapshot: AcademicSnapshot; onCreate:(input:ResourceInput)=>void; onUpdate:(id:string,input:ResourceInput)=>void; onDelete:(id:string)=>void }) {
  const [query,setQuery]=useState("");
  const [course,setCourse]=useState("all");
  const [editor,setEditor]=useState<"new"|string|null>(null);
  const resources=snapshot.resources??[];
  const filtered=useMemo(()=>resources.filter(resource=>(course==="all"||resource.courseId===course)&&`${resource.title} ${resource.description} ${resource.content}`.toLowerCase().includes(query.toLowerCase())),[resources,course,query]);
  const editing=typeof editor==="string"?resources.find(resource=>resource.id===editor):undefined;
  const save=(input:ResourceInput)=>{if(editor==="new")onCreate(input);else if(typeof editor==="string")onUpdate(editor,input);setEditor(null)};
  return <div className="content workspace-page">
    <div className="page-intro page-intro-row"><div><div className="eyebrow"><i/> YOUR PERSONAL LIBRARY</div><h1>Resources<em>.</em></h1><p>Keep course notes, references and useful links connected to the work they support.</p></div><button className="primary-action" onClick={()=>setEditor("new")}><Plus size={15}/> Add resource</button></div>
    <div className="assignment-summary"><div><strong>{resources.length}</strong><span>Library items</span></div><div><strong>{resources.filter(r=>r.kind==="note").length}</strong><span>Personal notes</span></div><div><strong>{resources.filter(r=>r.kind==="link").length}</strong><span>External links</span></div></div>
    {editor&&<ResourceEditor key={editor} courses={snapshot.courses} initial={editing} onSave={save} onCancel={()=>setEditor(null)}/>}
    <section className="panel assignment-panel"><div className="assignment-toolbar"><label className="assignment-search"><Search size={16}/><input aria-label="Search resources" placeholder="Search your library…" value={query} onChange={e=>setQuery(e.target.value)}/></label><label className="filter-control"><select aria-label="Filter resources by course" value={course} onChange={e=>setCourse(e.target.value)}><option value="all">All courses</option>{snapshot.courses.map(c=><option key={c.id} value={c.id}>{c.code}</option>)}</select></label></div>
      <div className="resource-grid">{filtered.map(resource=><article className="panel resource-card" key={resource.id}><div className="resource-top"><span className="eyebrow">{snapshot.courses.find(c=>c.id===resource.courseId)?.code} · {resource.kind.toUpperCase()}</span><span className="resource-origin">{originLabel(resource.source)}</span></div><h3>{resource.title}</h3><p>{resource.description}</p>{resource.content&&<div className="resource-content">{resource.content}</div>}{safeExternalUrl(resource.url)&&<a className="text-link" href={safeExternalUrl(resource.url)!} target="_blank" rel="noopener noreferrer">{resource.source==="canvas"?"Open in Canvas":"Open external resource"} <ArrowUpRight size={13}/></a>}{resource.source!=="canvas"&&<div className="resource-actions"><button className="icon-action" aria-label={`Edit ${resource.title}`} onClick={()=>setEditor(resource.id)}><Pencil size={14}/></button><button className="icon-action danger-action" aria-label={`Delete ${resource.title}`} onClick={()=>{if(window.confirm(`Delete “${resource.title}” from your local library?`))onDelete(resource.id)}}><Trash2 size={14}/></button></div>}</article>)}{!filtered.length&&<div className="empty-state"><Library size={22}/><b>Your library is clear.</b><span>Add a note, reference or HTTPS link to get started.</span></div>}</div>
      <div className="list-footnote">Personal items are stored in this browser. Canvas pages, files and module links are read-only copies with their source; open them in Canvas for the original.</div>
    </section>
  </div>;
}


function ReviewCenter({ snapshot, onSaveDraft, onDeleteDraft }: { snapshot: AcademicSnapshot; onSaveDraft: (input: WritingDraftInput) => void; onDeleteDraft: (id: string) => void }) {
  const drafts = snapshot.writingDrafts ?? [];
  const [searchParams] = useSearchParams();
  const requestedAssignmentId = searchParams.get("assignmentId") ?? "";
  const [activeDraftId,setActiveDraftId] = useState<string | undefined>(drafts[0]?.id);
  const activeDraft = drafts.find(item => item.id === activeDraftId);
  const [draftTitle,setDraftTitle] = useState(activeDraft?.title ?? "Untitled draft");
  const [draft,setDraft] = useState(activeDraft?.body ?? "");
  const [assignmentId,setAssignmentId] = useState(activeDraft?.assignmentId ?? "");
  const [reviewed,setReviewed] = useState(false);
  const [saveMessage,setSaveMessage] = useState("");
  const [dirty,setDirty] = useState(false);
  useEffect(()=>{if(requestedAssignmentId&&snapshot.assignments.some(item=>item.id===requestedAssignmentId)){setActiveDraftId(undefined);setDraftTitle("Assignment draft");setDraft("");setAssignmentId(requestedAssignmentId);setReviewed(false);setDirty(false);setSaveMessage("New coursework draft · not saved yet");}},[requestedAssignmentId]);
  const analysis=useMemo(()=>{
    const words=draft.trim().split(/\s+/).filter(Boolean);
    const sentences=draft.split(/[.!?]+/).map(sentence=>sentence.trim()).filter(Boolean);
    const longSentences=sentences.filter(sentence=>sentence.split(/\s+/).length>32);
    const ignored=new Set(["about","after","again","also","been","being","could","does","each","from","have","into","just","more","most","other","over","same","should","some","such","than","that","their","there","these","they","this","those","through","under","very","what","when","where","which","while","with","would","your"]);
    const counts=new Map<string,number>();
    for(const word of words){const normalized=word.toLowerCase().replace(/[^a-z']/g,"");if(normalized.length>4&&!ignored.has(normalized))counts.set(normalized,(counts.get(normalized)??0)+1)}
    const repeated=[...counts.entries()].filter(([,count])=>count>=4).sort((a,b)=>b[1]-a[1]).slice(0,5);
    const citations=(draft.match(/\([A-Z][^)]*,\s*\d{4}\)|\[\d+\]/g)??[]).length;
    const flags:string[]=[];
    if(words.length<250)flags.push("Short draft: expand the reasoning and evidence where the assignment requires it.");
    if(longSentences.length)flags.push(longSentences.length+" sentence(s) exceed 32 words. Consider splitting complex ideas.");
    if(repeated.length)flags.push("Repeated terms: "+repeated.map(([word])=>word).join(", ")+". Check for unnecessary repetition.");
    if(citations===0)flags.push("No common author-date or numbered citation markers detected. Verify the required citation style manually.");
    return {wordCount:words.length,sentenceCount:sentences.length,averageSentence:sentences.length?Math.round(words.length/sentences.length):0,longSentences:longSentences.length,repeated,citations,flags};
  },[draft]);
  const signal=analysis.flags.length>=3?"Review recommended":analysis.flags.length?"A few checks":"Clear initial pass";
  const draftRisk=analysis.flags.length>=3?"High":analysis.flags.length?"Moderate":"Low";
  const newId=()=>"draft-"+(typeof crypto!=="undefined"&&"randomUUID" in crypto?crypto.randomUUID():Date.now()+"-"+Math.random().toString(36).slice(2));
  const beginNew=()=>{setActiveDraftId(newId());setDraftTitle("Untitled draft");setDraft("");setAssignmentId("");setReviewed(false);setDirty(false);setSaveMessage("New draft · not saved yet");};
  const openDraft=(id:string)=>{const selected=drafts.find(item=>item.id===id);if(!selected)return;setActiveDraftId(selected.id);setDraftTitle(selected.title);setDraft(selected.body);setAssignmentId(selected.assignmentId??"");setReviewed(false);setDirty(false);setSaveMessage("Saved "+dateLabel(selected.savedAt));};
  const save=()=>{const id=activeDraftId??newId();onSaveDraft({id,title:draftTitle,body:draft,assignmentId:assignmentId||undefined});setActiveDraftId(id);setDirty(false);setSaveMessage("Saved to this browser");};
  useEffect(()=>{if(!dirty||!draftTitle.trim()||!draft.trim())return;const timeout=window.setTimeout(()=>{const id=activeDraftId??newId();onSaveDraft({id,title:draftTitle,body:draft,assignmentId:assignmentId||undefined});setActiveDraftId(id);setDirty(false);setSaveMessage("Auto-saved to this browser");},900);return()=>window.clearTimeout(timeout);},[dirty,draftTitle,draft,assignmentId,activeDraftId,onSaveDraft]);
  const remove=()=>{if(!activeDraftId||!activeDraft)return;if(!window.confirm("Delete this saved writing draft from this browser?"))return;onDeleteDraft(activeDraftId);const next=drafts.find(item=>item.id!==activeDraftId);if(next)openDraft(next.id);else beginNew();setSaveMessage("Draft deleted");};
  return <div className="content workspace-page">
    <div className="page-intro page-intro-row"><div><div className="eyebrow"><i/> WRITING & QUALITY</div><h1>Review Center<em>.</em></h1><p>Keep working drafts in one place and run a private first-pass writing check before you submit or share.</p></div><button className="primary-action" onClick={beginNew}><Plus size={15}/> New draft</button></div>
    <div className="review-disclaimer">LOCAL ONLY · Drafts are saved in this browser’s storage. They are not encrypted, uploaded, AI-reviewed, plagiarism-checked, or source-verified.</div>
    <div className="review-layout">
      <section className="panel review-editor">
        <div className="panel-head"><div><span className="eyebrow">DRAFT WORKSPACE</span><h3>{draftTitle || "Untitled draft"}</h3></div><span className="draft-count">{analysis.wordCount} words</span></div>
        <div className="draft-metadata"><label>Draft title<input value={draftTitle} maxLength={120} onChange={event=>{setDraftTitle(event.target.value);setDirty(true);setSaveMessage("Unsaved changes");}} placeholder="Give this draft a name"/></label><label>Related assignment<select value={assignmentId} onChange={event=>{setAssignmentId(event.target.value);setDirty(true);setSaveMessage("Unsaved changes");}}><option value="">Independent writing</option>{snapshot.assignments.map(item=><option key={item.id} value={item.id}>{snapshot.courses.find(course=>course.id===item.courseId)?.code} · {item.title}</option>)}</select></label></div>
        <label className="review-label" htmlFor="northstar-draft">Your writing</label><textarea id="northstar-draft" rows={14} value={draft} onChange={event=>{setDraft(event.target.value);setDirty(true);setReviewed(false);setSaveMessage("Unsaved changes");}} placeholder="Write or paste your draft here. Save it to keep working across sessions."/>
        <div className="review-actions"><span>{saveMessage || "Not saved yet"}</span><div><button className="quiet-action" type="button" disabled={!activeDraftId||!activeDraft} onClick={remove}><Trash2 size={13}/> Delete</button><button className="primary-action" type="button" disabled={!draftTitle.trim()||!draft.trim()} onClick={save}><Save size={14}/> Save draft</button><button className="quiet-action" type="button" disabled={!draft.trim()} onClick={()=>setReviewed(true)}><ClipboardCheck size={14}/> Review</button></div></div>
      </section>
      <aside className="review-side">
        <section className="panel saved-drafts"><div className="panel-head"><div><span className="eyebrow">YOUR WRITING</span><h3>Saved drafts</h3></div><span>{drafts.length}</span></div>{drafts.length?drafts.map(item=><button key={item.id} className={"saved-draft"+(item.id===activeDraftId?" active":"")} onClick={()=>openDraft(item.id)}><span><b>{item.title}</b><small>{item.assignmentId?snapshot.assignments.find(a=>a.id===item.assignmentId)?.title??"Coursework draft":"Independent draft"}</small></span><small>{dateLabel(item.savedAt)}</small></button>):<div className="draft-empty">Saved writing will appear here. Drafts stay local to this browser.</div>}</section>
        <section className="panel review-summary"><span className="eyebrow">REVIEW SIGNAL</span><h3>{reviewed?signal:"Ready when you are"}</h3><p>{reviewed?"Use these checks as prompts for your own revision. They do not grade the draft.":"Run a local review to see structural signals and revision prompts."}</p><div className="draft-risk-row"><span>Draft-structure risk</span><b className={reviewed?"risk-"+draftRisk.toLowerCase():"risk-unchecked"}>{reviewed?draftRisk:"Not checked"}</b></div>{reviewed&&<><div className="review-metrics"><div><strong>{analysis.wordCount}</strong><small>Words</small></div><div><strong>{analysis.sentenceCount}</strong><small>Sentences</small></div><div><strong>{analysis.averageSentence}</strong><small>Avg. words / sentence</small></div></div><div className="review-flags">{analysis.flags.length?analysis.flags.map((flag,index)=><div key={index}><i/>{flag}</div>):<div><i/>No basic structure flags found. Continue with a substantive human review.</div>}</div></>}</section>
      </aside>
    </div>
  </div>;
}

function AssistantContextNote({ snapshot }: { snapshot: AcademicSnapshot }) {
  const index=useProjectionIndex();
  const items=buildAssistantContext(snapshot,index,{includeOfficialGrades:false,includePersonalNotes:false});
  const canvas=items.filter(item=>item.provenance==="canvas").length;
  return <div className="footnote">Assistant context contract: {items.length} permission-filtered items would be available ({canvas} from Canvas, each with source and freshness); official grades and personal notes are excluded unless you allow them. No model is called and nothing leaves this device.</div>;
}
function DashboardIntelligence({ snapshot }: { snapshot: AcademicSnapshot }) {
  const provider=useProvider();
  const index=useProjectionIndex();
  const now=Date.now();
  const workload=selectWorkload(snapshot,now,7);
  const changes=index.connected||provider.state.connection?selectRecentScheduleChanges(provider.state,now):[];
  const hours=Math.round(workload.days.reduce((sum,day)=>sum+day.minutes,0)/6)/10;
  return <><div className="activity"><i><Timer size={14}/></i><span><b>{hours} h of open work due in the next 7 days</b><small>{workload.assumedEstimates?workload.assumedEstimates+" item(s) use a 60-minute assumption · ":""}Estimate from your effort values · {workload.undated} undated</small></span><NavLink to="/assignments" aria-label="Open Assignments"><ChevronRight size={14}/></NavLink></div>
    {index.connected&&<div className="activity"><i><CalendarDays size={14}/></i><span><b>{changes.length} official schedule change{changes.length===1?"":"s"} in the last 14 days</b><small>{changes[0]?"Latest: "+changes[0].field+" changed "+new Date(changes[0].at).toLocaleDateString():"No due-date or title changes recorded by Canvas"}</small></span><NavLink to="/integrations/canvas" aria-label="Open Canvas status"><ChevronRight size={14}/></NavLink></div>}</>;
}
function DashboardSourceNote() {
  const index=useProjectionIndex();
  return <div className="footnote"><Sparkles size={13}/> {index.connected?(index.mode==="simulated"?"Simulated provider connected (not Canvas)":"Canvas connected · read-only")+" · last sync "+(index.lastSuccessfulSync?new Date(index.lastSuccessfulSync).toLocaleString():"not yet")+(index.openConflicts.length?" · "+index.openConflicts.length+" item(s) to review":"")+" · personal changes save in this browser only.":"Local demo workspace · Changes save in this browser only. No Canvas connection."}</div>;
}
function Settings({ snapshot, storedVersion, onRestored, onReset, onImport, theme, onThemeChange }: { snapshot:AcademicSnapshot; storedVersion:StoredSchemaVersion|null; onRestored:(snapshot:AcademicSnapshot)=>void; onReset:()=>void; onImport:(snapshot:AcademicSnapshot)=>void; theme:"midnight"|"light"; onThemeChange:(theme:"midnight"|"light")=>void }) {
  const [message,setMessage]=useState("");
  const exportBackup=()=>{
    // Defect D-502-D1 (found in 5.0.2): Settings received the merged view, so with Canvas connected the export failed
    // validation. It now receives the local workspace; the backup follows the stored format (v1 until the upgrade).
    const blob=new Blob([createAcademicBackup(snapshot,storedVersion===1?1:2)],{type:"application/json"});
    const url=URL.createObjectURL(blob);
    const anchor=document.createElement("a");
    anchor.href=url;
    anchor.download=`northstar-backup-${new Date().toISOString().slice(0,10)}.json`;
    document.body.appendChild(anchor);anchor.click();anchor.remove();URL.revokeObjectURL(url);
    setMessage("Backup exported. Local file attachments are excluded; download those separately from each assignment.");
  };
  const importBackup=async(event:ChangeEvent<HTMLInputElement>)=>{
    const file=event.target.files?.[0];
    if(!file)return;
    try{
      const restored=parseAcademicBackup(await file.text());
      if(!restored){setMessage("That file is not a valid NORTHSTAR academic backup.");return;}
      if(window.confirm("Restore this backup and replace the current local academic workspace?")){
        onImport(restored);setMessage("Backup restored in this browser.");
      }
    }catch{setMessage("The selected file could not be read.");}
    finally{event.target.value="";}
  };
  return <div className="content workspace-page"><div className="page-intro"><div className="eyebrow"><i/> PERSONALIZE & PROTECT</div><h1>Settings<em>.</em></h1><p>Manage this browser’s academic workspace and protect your local work.</p></div><div className="settings-grid">
    <section className="panel settings-panel theme-panel"><div><span className="eyebrow">APPEARANCE</span><b>Workspace theme</b><small>Midnight is the NORTHSTAR default. Your preference stays on this browser.</small></div><div className="theme-options" role="group" aria-label="Workspace theme"><button type="button" className={theme==="midnight"?"theme-choice active":"theme-choice"} aria-pressed={theme==="midnight"} onClick={()=>onThemeChange("midnight")}><span className="theme-swatch midnight-swatch"/>Midnight</button><button type="button" className={theme==="light"?"theme-choice active":"theme-choice"} aria-pressed={theme==="light"} onClick={()=>onThemeChange("light")}><span className="theme-swatch light-swatch"/>Light</button></div></section>
    <section className="panel settings-panel"><div><span className="eyebrow">INSTITUTION INTEGRATION</span><b>Canvas connection</b><small>Review the local adapter state and future connection safeguards. No institution account is connected.</small></div><NavLink className="quiet-action" to="/integrations/canvas">View Canvas status <ArrowUpRight size={13}/></NavLink></section>
    <section className="panel settings-panel"><div><span className="eyebrow">BACKUP & RECOVERY</span><b>Export your academic workspace</b><small>Download courses, assignments, calendar events, grade records, resources, flashcards and saved writing drafts as a validated JSON backup. Binary file attachments are excluded and must be downloaded separately from their assignment pages.</small></div><button className="primary-action" onClick={exportBackup}><Download size={14}/> Export backup</button></section>
    <section className="panel settings-panel"><div><span className="eyebrow">RESTORE</span><b>Restore from a NORTHSTAR backup</b><small>Import a previously exported backup. This replaces the current local workspace after confirmation.</small></div><label className="primary-action import-backup"><Upload size={14}/> Choose backup<input type="file" accept="application/json,.json" onChange={importBackup}/></label></section>
    <section className="panel settings-panel"><div><span className="eyebrow">DEMO DATA</span><b>Reset local demo data</b><small>Restore the original illustrative courses, assignments, calendar events, grade records, resources and study cards. Saved writing drafts are cleared.</small></div><button className="quiet-action" onClick={()=>{if(window.confirm("Reset this browser’s NORTHSTAR demo workspace? This replaces current local changes.")){onReset();setMessage("Demo workspace reset.");}}}><RotateCcw size={14}/> Reset demo workspace</button></section>
    <section className="panel settings-panel build-panel" aria-labelledby="build-identity-title"><div><span className="eyebrow">ABOUT THIS BUILD</span><b id="build-identity-title">NORTHSTAR {BUILD_INFO.version} · Development preview</b><small>This is a development preview of NORTHSTAR 5.0 work in progress. It is not the production NORTHSTAR site, and its data stays in this browser.</small></div><dl className="build-details"><dt>Version</dt><dd>{BUILD_INFO.version}</dd><dt>Channel</dt><dd>Development preview — not production</dd><dt>Commit</dt><dd>{BUILD_INFO.commit}</dd><dt>Branch</dt><dd>{BUILD_INFO.branch}</dd><dt>Working tree</dt><dd>{BUILD_INFO.dirty?"Uncommitted local changes":"Clean (matches the commit)"}</dd><dt>Built by</dt><dd>{BUILD_INFO.source}</dd><dt>Built at</dt><dd>{BUILD_INFO.builtAt}</dd></dl></section>
  <DataUpgradePanel snapshot={snapshot} storedVersion={storedVersion} onRestored={onRestored}/><WorkspaceArchivePanel onRestored={onRestored}/><StorageHealthPanel/></div>{message&&<div className="settings-message" role="status">{message}</div>}<div className="footnote">Local browser storage only · No cloud backup or synchronization is connected. Keep exported backup files private.</div></div>;
}

function AIWorkspace({ snapshot }: { snapshot:AcademicSnapshot }) {
  const [enabled,setEnabled]=useState(false);
  const [notifications,setNotifications]=useState<string[]>(["Simulation initialized · no provider connected"]);
  const [prepared,setPrepared]=useState("");
  const assistant=useMemo(()=>createSimulationAssistant(),[]);
  const context=summarizeAcademicContext(snapshot);
  const toggle=()=>{const next=!enabled;setEnabled(next);setNotifications(items=>[`Co-pilot simulation ${next?"enabled · standing by":"paused"}`,...items].slice(0,6));};
  const request=(action:AssistanceAction)=>{if(!enabled)return;const result=assistant.prepare(action,snapshot);setPrepared(result.label);setNotifications(items=>[result.message,...items].slice(0,6));};
  return <div className="content workspace-page">
    <div className="page-intro"><div className="eyebrow"><i/> INTELLIGENT ACADEMIC ASSISTANCE</div><h1>AI Workspace<em>.</em></h1><p>A future-ready co-pilot surface connected to your academic context, currently operating in simulation mode.</p></div>
    <div className="ai-demo-banner"><Sparkles size={16}/><span><b>SIMULATION ONLY</b><small>No AI provider, API key, model request, or external data transfer is connected. Actions below demonstrate the intended interface only.</small></span></div>
    <section className="panel copilot-panel"><div><span className="eyebrow">NORTHSTAR CO-PILOT</span><h3>{enabled?"Standing by":"Co-pilot is paused"}</h3><p>{enabled?"The demo interface is active. It can prepare simulated actions, but it cannot generate or execute AI work.":"Turn on the simulation to explore the future co-pilot controls."}</p></div><div className="copilot-toggle"><span className={enabled?"copilot-status on":"copilot-status"}><i/>{enabled?"STANDING BY":"OFF"}</span><button className={enabled?"quiet-action":"primary-action"} onClick={toggle}>{enabled?"Turn off":"Turn on"} <Power size={14}/></button></div></section>
    <div className="ai-workspace-grid"><section className="panel ai-actions"><div className="panel-head"><div><span className="eyebrow">SIMULATED ASSISTANCE</span><h3>Choose a starting point</h3></div><Sparkles size={17}/></div><button disabled={!enabled} onClick={()=>request("study-plan")}><span><b>Prepare a study plan</b><small>Illustrative outline based on current courses and deadlines</small></span><ArrowUpRight size={14}/></button><button disabled={!enabled} onClick={()=>request("priority-review")}><span><b>Review academic priorities</b><small>Demonstrate how urgent work could be surfaced</small></span><ArrowUpRight size={14}/></button><button disabled={!enabled} onClick={()=>request("course-summary")}><span><b>Summarize course context</b><small>Show the intended cross-workspace context entry point</small></span><ArrowUpRight size={14}/></button>{prepared&&<div className="ai-prepared"><span className="eyebrow">SIMULATION OUTPUT</span><b>{prepared}</b><p>This is a placeholder state, not generated advice. The live assistant service is not connected.</p></div>}</section>
    <section className="panel ai-context"><div className="panel-head"><div><span className="eyebrow">ACADEMIC CONTEXT</span><h3>What NORTHSTAR knows locally</h3></div><BookOpen size={17}/></div><div className="ai-context-stat"><b>{context.courses}</b><span>Courses</span></div><div className="ai-context-stat"><b>{context.assignments}</b><span>Assignments</span></div><div className="ai-context-stat"><b>{context.openAssignments}</b><span>Open assignments</span></div><div className="ai-context-stat"><b>{context.overdueAssignments}</b><span>Overdue / missing</span></div><div className="ai-context-stat"><b>{context.resources}</b><span>Resources</span></div><div className="ai-context-stat"><b>{context.studyCards}</b><span>Study cards</span></div><small>All context shown here remains in the local browser. Nothing is sent to an AI provider.</small></section>
    <section className="panel ai-notifications"><div className="panel-head"><div><span className="eyebrow">ACTIVITY</span><h3>Co-pilot notifications</h3></div><Bell size={16}/></div>{notifications.map((item,index)=><div className="ai-notification" key={index}><i/><span>{item}</span></div>)}</section></div>
    <AssistantContextNote snapshot={snapshot}/>
  </div>;
}

function Placeholder({ path, onReset }: { path: string; onReset: () => void }) {
  const page = pages[path] ?? { eyebrow: "PERSONALIZE", title: "Workspace", copy: "This workspace will be built on the shared NORTHSTAR academic foundation." };
  return <div className="content placeholder"><div className="eyebrow"><i/> {page.eyebrow}</div><h1>{page.title}<em>.</em></h1><p>{page.copy}</p><section className="panel coming"><Sparkles size={22}/><span><b>{path==="/ai"?"Provider connection is intentionally disabled.":"This workspace is taking shape."}</b><small>{path==="/ai"?"The UI is a safe placeholder. No AI provider, API key, or external service is connected.":"This area will be implemented incrementally using the approved NORTHSTAR architecture."}</small></span><em>IN DEVELOPMENT</em></section>{path==="/settings" && <section className="panel settings-panel"><div><b>Reset local demo data</b><small>Restore the original illustrative courses and assignment statuses in this browser.</small></div><button onClick={onReset}><RotateCcw size={14}/> Reset demo workspace</button></section>}</div>;
}
function Routed({ snapshot, local, storedVersion, onRestored, onStatus, onCreate, onUpdate, onDelete, onArtifactAttach, onArtifactDownload, onArtifactDelete, artifactMessage, onCourseCreate, onCourseUpdate, onResourceCreate, onResourceUpdate, onResourceDelete, onStudyCreate, onStudyRate, onStudyDelete, onDraftSave, onDraftDelete, onEventCreate, onEventUpdate, onEventDelete, onGradeCreate, onGradeUpdate, onGradeDelete, onImport, onReset, theme, onThemeChange }: { snapshot: AcademicSnapshot; local: AcademicSnapshot; storedVersion: StoredSchemaVersion|null; onRestored:(snapshot:AcademicSnapshot)=>void; onStatus: (id:string,status:PersonalAssignmentStatus)=>void; onCreate:(input:AssignmentSaveInput)=>void; onUpdate:(id:string,input:AssignmentSaveInput)=>void; onDelete:(id:string)=>void; onArtifactAttach:(assignmentId:string,file:File)=>void; onArtifactDownload:(id:string)=>void; onArtifactDelete:(id:string)=>void; artifactMessage:string; onCourseCreate:(input:CourseInput)=>void; onCourseUpdate:(id:string,input:CourseInput)=>void; onResourceCreate:(input:ResourceInput)=>void; onResourceUpdate:(id:string,input:ResourceInput)=>void; onResourceDelete:(id:string)=>void; onStudyCreate:(input:StudyCardInput)=>void; onStudyRate:(id:string,rating:StudyRating)=>void; onStudyDelete:(id:string)=>void; onDraftSave:(input:WritingDraftInput)=>void; onDraftDelete:(id:string)=>void; onEventCreate:(input:AcademicEventInput)=>void; onEventUpdate:(id:string,input:AcademicEventInput)=>void; onEventDelete:(id:string)=>void; onGradeCreate:(input:GradeItemInput)=>void; onGradeUpdate:(id:string,input:GradeItemInput)=>void; onGradeDelete:(id:string)=>void; onImport:(snapshot:AcademicSnapshot)=>void; onReset:()=>void; theme:"midnight"|"light"; onThemeChange:(theme:"midnight"|"light")=>void }) {
  const location = useLocation();
  // NS-UX-003: no transform at all when the user asks for reduced motion (see src/domain/route-transition.ts).
  const pageMotion = routeTransition(useReducedMotion() === true);
  const navigate = useNavigate();
  const [paletteOpen,setPaletteOpen] = useState(false);
  const [notificationsOpen,setNotificationsOpen] = useState(false);
  const dialogTriggerRef = useRef<HTMLElement | null>(null);
  const notificationCount = selectAcademicNotifications(snapshot).length;
  useEffect(()=>{
    const onKeyDown=(event:WindowEventMap["keydown"])=>{
      if((event.metaKey||event.ctrlKey)&&event.key.toLowerCase()==="k"){event.preventDefault();setPaletteOpen(true);setNotificationsOpen(false);}
      if(event.key==="Escape"){setPaletteOpen(false);setNotificationsOpen(false);}
    };
    window.addEventListener("keydown",onKeyDown);
    return ()=>window.removeEventListener("keydown",onKeyDown);
  },[]);
  useEffect(()=>{
    const isOpen=paletteOpen||notificationsOpen;
    if(!isOpen){dialogTriggerRef.current?.focus();return;}
    const dialog=document.querySelector<HTMLElement>(".command-palette, .notification-panel");
    if(!dialog)return;
    const getFocusable=()=>Array.from(dialog.querySelectorAll<HTMLElement>('a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])')).filter(element=>element.getClientRects().length>0);
    const initial=dialog.querySelector<HTMLElement>("[autofocus]")??getFocusable()[0];
    initial?.focus();
    const trapFocus=(event:KeyboardEvent)=>{
      if(event.key!=="Tab")return;
      const focusable=getFocusable();
      if(!focusable.length){event.preventDefault();return;}
      const first=focusable[0],last=focusable[focusable.length-1];
      if(event.shiftKey&&document.activeElement===first){event.preventDefault();last.focus();}
      else if(!event.shiftKey&&document.activeElement===last){event.preventDefault();first.focus();}
    };
    dialog.addEventListener("keydown",trapFocus);
    return ()=>dialog.removeEventListener("keydown",trapFocus);
  },[paletteOpen,notificationsOpen]);
  const go=(path:string)=>navigate(path);
  return <><Topbar pathname={location.pathname} onOpenPalette={()=>{dialogTriggerRef.current=document.activeElement as HTMLElement|null;setPaletteOpen(true);setNotificationsOpen(false);}} onToggleNotifications={()=>{dialogTriggerRef.current=document.activeElement as HTMLElement|null;setNotificationsOpen(value=>!value);setPaletteOpen(false);}} notificationCount={notificationCount}/>{paletteOpen&&<CommandPalette snapshot={snapshot} onClose={()=>setPaletteOpen(false)} onNavigate={go}/ >}{notificationsOpen&&<NotificationCenter snapshot={snapshot} onNavigate={go} onClose={()=>setNotificationsOpen(false)}/>}<MotionConfig reducedMotion="user"><AnimatePresence mode="wait"><motion.main id="main-content" tabIndex={-1} key={location.pathname} className="scroll" {...pageMotion}><Routes><Route path="/" element={<Dashboard snapshot={snapshot}/>}/><Route path="/assignments/:assignmentId" element={<AssignmentDetail snapshot={snapshot} onStatus={onStatus} onArtifactAttach={onArtifactAttach} onArtifactDownload={onArtifactDownload} onArtifactDelete={onArtifactDelete} artifactMessage={artifactMessage}/>}/><Route path="/assignments" element={<Assignments snapshot={snapshot} onStatus={onStatus} onCreate={onCreate} onUpdate={onUpdate} onDelete={onDelete}/>}/><Route path="/courses" element={<Courses snapshot={snapshot} onCreate={onCourseCreate} onUpdate={onCourseUpdate}/>}/><Route path="/courses/:courseId" element={<CourseDetail snapshot={snapshot}/>}/><Route path="/calendar" element={<Calendar snapshot={snapshot} onCreateEvent={onEventCreate} onUpdateEvent={onEventUpdate} onDeleteEvent={onEventDelete}/>}/><Route path="/study" element={<StudyLab snapshot={snapshot} onCreate={onStudyCreate} onRate={onStudyRate} onDelete={onStudyDelete}/>}/><Route path="/gradebook" element={<Gradebook snapshot={snapshot} onCreate={onGradeCreate} onUpdate={onGradeUpdate} onDelete={onGradeDelete}/>}/><Route path="/resources" element={<Resources snapshot={snapshot} onCreate={onResourceCreate} onUpdate={onResourceUpdate} onDelete={onResourceDelete}/>}/><Route path="/review" element={<ReviewCenter snapshot={snapshot} onSaveDraft={onDraftSave} onDeleteDraft={onDraftDelete}/>}/><Route path="/settings" element={<Settings snapshot={local} storedVersion={storedVersion} onRestored={onRestored} onReset={onReset} onImport={onImport} theme={theme} onThemeChange={onThemeChange}/>}/><Route path="/integrations/canvas" element={<CanvasConnectionPage index={useProjectionIndex()}/>}/><Route path="/ai" element={<AIWorkspace snapshot={snapshot}/>}/><Route path="*" element={<Placeholder path={location.pathname} onReset={onReset}/>}/></Routes></motion.main></AnimatePresence></MotionConfig></>;
}
export default function App() {
  const [initialLoad] = useState(() => loadAcademicSnapshotResult());
  const [snapshot, setSnapshot] = useState<AcademicSnapshot>(initialLoad.snapshot);
  const [unreadable, setUnreadable] = useState<{ reason: UnreadableReason } | null>(initialLoad.status === "unreadable" ? { reason: initialLoad.reason ?? "invalid-structure" } : null);
  const [recoveryMessage, setRecoveryMessage] = useState("");
  const [originalExported, setOriginalExported] = useState(false);
  const [theme,setTheme] = useState<"midnight"|"light">(()=>{try{return window.localStorage.getItem("northstar-theme")==="light"?"light":"midnight";}catch{return "midnight";}});
  useEffect(()=>{document.documentElement.dataset.theme=theme;try{window.localStorage.setItem("northstar-theme",theme);}catch{/* Theme remains active for this session. */}},[theme]);
  const [storageAvailable,setStorageAvailable] = useState(true);
  // O-2: the stored schema version decides what this device can persist (AssignmentState.tsx capabilities).
  const [storedVersion,setStoredVersion] = useState<StoredSchemaVersion|null>(initialLoad.storedVersion ?? null);
  const [saveIssue,setSaveIssue] = useState<Extract<SaveResult,{ok:false}>|null>(null);
  const [upgradeNotice,setUpgradeNotice] = useState<"migrated"|"migrated-without-copy"|null>(null);
  const gate = upgradeGate();
  // Exposed for the qualification journeys (and support): which O-2 gate this build runs with.
  useEffect(()=>{document.documentElement.dataset.o2Gate=gate.mode;},[gate.mode]);
  const capabilities = useMemo(() => ({ localV2: storedVersion === 2 || gate.open }), [storedVersion, gate.open]);
  const [artifactMessage,setArtifactMessage] = useState("");
  const [conflicts,setConflicts] = useState(() => loadAcademicConflicts());
  const [conflictBundleExported,setConflictBundleExported] = useState(false);
  const [conflictActionMessage,setConflictActionMessage] = useState("");
  const [remoteUpdateAvailable,setRemoteUpdateAvailable] = useState(false);
  const [reloadingAfterConflict,setReloadingAfterConflict] = useState(false);
  const [remoteNotice,setRemoteNotice] = useState("");
  // Typed internal events (NS-CAI-002): refs give the long-lived channel listener the current state.
  const snapshotRef = useRef(snapshot); snapshotRef.current = snapshot;
  const blockedRef = useRef(false); blockedRef.current = Boolean(unreadable) || conflicts.length > 0;
  const lastSavedJsonRef = useRef<string|null>(null);
  const lastSavedSnapshotRef = useRef<AcademicSnapshot|null>(null);
  const eventSourceRef = useRef<AcademicEventSource>("user-action");
  const consumerRef = useRef(createAcademicEventConsumer(initialLoad.snapshot.revision));
  const channelRef = useRef<BroadcastChannel|null>(null);
  useEffect(() => {
    const result = saveAcademicSnapshotResult(snapshot);
    const saved = result.ok;
    setStorageAvailable(saved || result.reason !== "write-failed");
    setSaveIssue(result.ok ? null : result);
    if (result.ok) {
      setStoredVersion(result.version);
      // BR-3 (decision D-502-02 pending; recommended default): the first save after the upgrade offers, but does not force, a backup of the original.
      if (result.upgrade === "migrated") setUpgradeNotice("migrated");
    }
    setConflicts(loadAcademicConflicts());
    // Announce only revisions that are now the saved workspace (not ones preserved as a conflict).
    if (!saved || !isPersistedSnapshot(snapshot)) return;
    const json = JSON.stringify(snapshot);
    if (lastSavedJsonRef.current !== null && lastSavedJsonRef.current !== json) {
      try { channelRef.current?.postMessage(createSnapshotSavedEvent(lastSavedSnapshotRef.current, snapshot, { source: eventSourceRef.current })); } catch { /* The storage event remains the fallback signal. */ }
    }
    eventSourceRef.current = "user-action";
    lastSavedJsonRef.current = json; lastSavedSnapshotRef.current = snapshot;
    consumerRef.current.observe(snapshot.revision);
  }, [snapshot]);
  useEffect(() => {
    if (typeof BroadcastChannel === "undefined") return;
    const channel = new BroadcastChannel(ACADEMIC_EVENT_CHANNEL);
    channelRef.current = channel;
    channel.onmessage = message => {
      const event = parseAcademicEvent(message.data);
      if (!event || consumerRef.current.accept(event) !== "apply") return;
      // Adopt the newer saved workspace only when this tab holds nothing unsaved and no recovery or conflict is open;
      // otherwise fall back to the explicit "Reload latest" prompt, and the conflict path decides.
      const current = snapshotRef.current;
      const clean = !blockedRef.current && lastSavedJsonRef.current === JSON.stringify(current);
      const loaded = loadAcademicSnapshotResult();
      if (clean && loaded.status === "loaded" && loaded.snapshot.revision > current.revision) {
        // Update the ref now: a storage event can arrive before React re-renders and must see the adopted snapshot.
        snapshotRef.current = loaded.snapshot;
        lastSavedJsonRef.current = JSON.stringify(loaded.snapshot); lastSavedSnapshotRef.current = loaded.snapshot;
        setSnapshot(loaded.snapshot); setRemoteUpdateAvailable(false);
        setRemoteNotice("Updated with changes saved in another NORTHSTAR tab.");
      } else if (!clean) setRemoteUpdateAvailable(true);
    };
    return () => { channel.close(); channelRef.current = null; };
  }, []);
  useEffect(() => { if (!remoteNotice) return; const timer = window.setTimeout(() => setRemoteNotice(""), 6000); return () => window.clearTimeout(timer); }, [remoteNotice]);
  useEffect(() => { setConflictBundleExported(false); setConflictActionMessage(""); }, [conflicts]);
  useEffect(() => {
    const onStorage = (event:StorageEvent) => {
      if(event.key===ACADEMIC_STORAGE_KEY && !isPersistedSnapshot(snapshotRef.current)) setRemoteUpdateAvailable(true);
      if(event.key===ACADEMIC_CONFLICTS_KEY) setConflicts(loadAcademicConflicts());
    };
    window.addEventListener("storage",onStorage);
    return ()=>window.removeEventListener("storage",onStorage);
  }, []);
  const provider = useProviderStore();
  const projection = useMemo(() => projectWorkspace(snapshot, provider.state), [snapshot, provider.state]);
  const handleStatus = (id: string, status: PersonalAssignmentStatus) => {
    // Canvas assignments: the planning status is a NORTHSTAR overlay; the official status is never touched.
    if (projection.index.assignments.has(id)) { void provider.saveOverlay("assignment", id, { personalStatus: status }, "Planning status"); return; }
    setSnapshot(current => updateAssignmentStatus(current,id,status));
  };
  const handleCourseCreate = (input:CourseInput) => setSnapshot(current => createCourse(current,input));
  const handleCourseUpdate = (id:string,input:CourseInput) => setSnapshot(current => updateCourse(current,id,input));
  const handleCreate = (input: AssignmentSaveInput) => setSnapshot(current => createAssignment(current,input));
  const handleUpdate = (id: string, input: AssignmentSaveInput) => setSnapshot(current => updateAssignment(current,id,input));
  /** Frees attachment bytes only after the change that dropped them is saved and nothing persisted still owns them (NSX-029). */
  const releaseBytes = async (ids:string[], doneMessage?:string) => {
    const outcome=await releaseArtifactBytes(ids,deleteAssignmentArtifactFile);
    if(outcome.failed.length)setArtifactMessage((doneMessage?doneMessage+" ":"")+"One or more local file bytes could not be cleared from IndexedDB; Settings can check for them later.");
    else if(doneMessage)setArtifactMessage(doneMessage);
  };
  const handleDelete = async (id: string) => {
    const attached=(snapshot.artifacts??[]).filter(item=>item.assignmentId===id).map(item=>item.id);
    const next=deleteAssignment(snapshot,id);
    if(next===snapshot)return;
    saveAcademicSnapshot(next);
    setSnapshot(next);
    await releaseBytes(attached);
  };
  const handleArtifactAttach = async (assignmentId:string,file:File) => {
    try{
      if(unreadable)throw new Error("Attachments are unavailable while your saved data cannot be loaded. Recover or restore your workspace first.");
      // Probe now: a session can start with storage already refusing writes, before any save has failed.
      if(!storageAvailable||!isAcademicStorageWritable()){setStorageAvailable(false);throw new Error("Browser storage is not saving changes, so the attachment was not stored.");}
      if(!snapshot.assignments.some(item=>item.id===assignmentId))throw new Error("This assignment is no longer available.");
      const stored=await saveAssignmentArtifactFile(file);
      const linked={...stored,assignmentId};
      if(addAssignmentArtifact(snapshot,linked)===snapshot){
        // Do not leave file bytes behind when the record that owns them was rejected.
        await deleteAssignmentArtifactFile(stored.id).catch(()=>undefined);
        throw new Error("The attachment could not be linked to this assignment, so the file was not kept.");
      }
      setSnapshot(current=>addAssignmentArtifact(current,linked));
      setArtifactMessage(file.name+" saved in this browser. It was not uploaded to Canvas.");
    }catch(error){setArtifactMessage(isQuotaError(error)?(error instanceof Error&&/Browser storage is too full/.test(error.message)?error.message:"Browser storage is full, so the file was not stored. Remove unused files in Settings › Storage health, or download a workspace archive first."):error instanceof Error?error.message:"The file could not be saved locally.");}
  };
  const handleArtifactDownload = async (id:string) => {
    try{
      const stored=await readAssignmentArtifactFile(id);
      if(!stored)throw new Error("The local file could not be found. It may have been cleared from browser storage.");
      const url=URL.createObjectURL(stored.blob);
      const anchor=document.createElement("a");anchor.href=url;anchor.download=stored.fileName;document.body.appendChild(anchor);anchor.click();anchor.remove();URL.revokeObjectURL(url);
      setArtifactMessage("Downloaded "+stored.fileName+" from local browser storage.");
    }catch(error){setArtifactMessage(error instanceof Error?error.message:"The file could not be downloaded.");}
  };
  const handleArtifactDelete = async (id:string) => {
    const next=deleteAssignmentArtifact(snapshot,id);
    if(next===snapshot){setArtifactMessage("The local file could not be removed.");return;}
    saveAcademicSnapshot(next);
    setSnapshot(next);
    await releaseBytes([id],"Local attachment removed.");
  };
  const handleResourceCreate = (input: ResourceInput) => setSnapshot(current => createResource(current,input));
  const handleResourceUpdate = (id: string,input: ResourceInput) => setSnapshot(current => updateResource(current,id,input));
  const handleResourceDelete = (id: string) => setSnapshot(current => deleteResource(current,id));
  const handleStudyCreate = (input: StudyCardInput) => setSnapshot(current => createStudyCard(current,input));
  const handleStudyRate = (id: string,rating: StudyRating) => setSnapshot(current => rateStudyCard(current,id,rating));
  const handleStudyDelete = (id: string) => setSnapshot(current => deleteStudyCard(current,id));
  const handleDraftSave = (input: WritingDraftInput) => setSnapshot(current => saveWritingDraft(current,input));
  const handleDraftDelete = (id: string) => setSnapshot(current => deleteWritingDraft(current,id));
  const handleEventCreate = (input:AcademicEventInput) => setSnapshot(current => createAcademicEvent(current,input));
  const handleEventUpdate = (id:string,input:AcademicEventInput) => setSnapshot(current => updateAcademicEvent(current,id,input));
  const handleEventDelete = (id:string) => setSnapshot(current => deleteAcademicEvent(current,id));
  const handleGradeCreate = (input:GradeItemInput) => setSnapshot(current => createGradeItem(current,input));
  const handleGradeUpdate = (id:string,input:GradeItemInput) => setSnapshot(current => updateGradeItem(current,id,input));
  const handleGradeDelete = (id:string) => setSnapshot(current => deleteGradeItem(current,id));
  const handleImport = async (restored:AcademicSnapshot) => {
    // Save first: attachment bytes are only cleared once the restored workspace is safely stored.
    if(!saveAcademicSnapshot(restored,true)){setArtifactMessage("The backup could not be saved, so nothing was changed. Browser storage may be full or blocked, or unreadable saved data could not be archived first.");return;}
    eventSourceRef.current="import"; setSnapshot(restored); setUnreadable(null); setRemoteUpdateAvailable(false);
    // Bytes still referenced by the restored workspace (a backup from this browser) or by recovery copies are kept.
    await releaseBytes((snapshot.artifacts??[]).map(item=>item.id),"Backup restored. Binary file attachments are not part of JSON backups.");
  };
  const handleReset = async () => {
    const fresh=resetAcademicSnapshot();
    if(!fresh){setArtifactMessage("The workspace could not be reset because browser storage rejected the change. Nothing was changed.");return;}
    eventSourceRef.current="reset"; setSnapshot(fresh); setUnreadable(null); setConflicts(loadAcademicConflicts()); setRemoteUpdateAvailable(false);
    await releaseBytes((snapshot.artifacts??[]).map(item=>item.id),"Demo workspace reset.");
  };
  const handleRecoveryDownload = () => {
    const raw=getUnreadableStoredData();
    if(raw===null){setRecoveryMessage("The original saved data is no longer present or can now be loaded. Try loading again.");return;}
    const url=URL.createObjectURL(new Blob([raw],{type:"application/json"}));
    const anchor=document.createElement("a");anchor.href=url;anchor.download="northstar-original-saved-data-"+new Date().toISOString().replace(/[:.]/g,"-")+".json";document.body.appendChild(anchor);anchor.click();anchor.remove();URL.revokeObjectURL(url);
    setOriginalExported(true);
    setRecoveryMessage("Download started. Keep that file safe before starting a fresh workspace.");
  };
  const handleRecoveryRetry = () => {
    const result=loadAcademicSnapshotResult();
    if(result.status==="unreadable"){setRecoveryMessage("The saved data still cannot be loaded. It has not been changed.");return;}
    setSnapshot(result.snapshot); setUnreadable(null); setRecoveryMessage(""); setOriginalExported(false);
  };
  const handleRecoveryStartFresh = () => {
    const confirmed=window.confirm("Start a fresh demo workspace? Your original saved data is kept in this browser's recovery store and nothing is deleted."+(originalExported?"":" If you can, download the original data first."));
    if(!confirmed)return;
    const fresh=startFreshAfterArchiving({allowWithoutArchive:originalExported});
    if(!fresh){setRecoveryMessage(originalExported?"A fresh workspace could not be saved. Your original data has not been changed.":"The original could not be copied to the recovery store (browser storage may be full), so nothing was replaced. Download the original data first, then try again.");return;}
    eventSourceRef.current="recovery"; setSnapshot(fresh); setUnreadable(null); setRecoveryMessage(""); setOriginalExported(false);
    setArtifactMessage(loadAcademicRecoveryEntries().length>0?"Fresh workspace started. Your original data was kept in this browser's recovery store.":"Fresh workspace started.");
  };
  const handleConflictDownload = () => {
    if(!conflicts.length)return;
    const manifest = (items:AcademicSnapshot["artifacts"]) => (items??[]).map(item=>({id:item.id,assignmentId:item.assignmentId,fileName:item.fileName,mimeType:item.mimeType,sizeBytes:item.sizeBytes,addedAt:item.addedAt}));
    const bundle={format:"northstar-academic-conflict",version:1,exportedAt:new Date().toISOString(),conflicts:conflicts.map(conflict=>({detectedAt:conflict.detectedAt,localBackup:JSON.parse(createAcademicBackup(conflict.localSnapshot)),savedBackup:JSON.parse(createAcademicBackup(conflict.persistedSnapshot)),attachmentManifest:{local:manifest(conflict.localSnapshot.artifacts),saved:manifest(conflict.persistedSnapshot.artifacts)}})),note:"Binary assignment attachments are stored separately in browser IndexedDB. This bundle includes attachment metadata only; separately download any required files before clearing conflicts."};
    const url=URL.createObjectURL(new Blob([JSON.stringify(bundle,null,2)],{type:"application/json"}));
    const anchor=document.createElement("a");anchor.href=url;anchor.download="northstar-conflict-"+new Date().toISOString().replace(/[:.]/g,"-")+".json";document.body.appendChild(anchor);anchor.click();anchor.remove();URL.revokeObjectURL(url);
    setConflictBundleExported(true);
    setConflictActionMessage("Bundle download started. Save it and separately download any listed attachments before clearing the conflict.");
  };
  const handleConflictResolve = () => {
    if(!conflicts.length||!conflictBundleExported)return;
    const confirmed=window.confirm("Have you saved the conflict bundle and separately downloaded any attachments you need? The JSON bundle does not contain attachment file bytes. NORTHSTAR will clear the conflict record and reload the latest saved workspace only after you confirm.");
    if(!confirmed){setConflictActionMessage("Conflict records remain preserved. Save the bundle and any needed attachments before confirming.");return;}
    if(!clearAllAcademicConflicts()){setConflictActionMessage("The conflict record could not be cleared. Both versions remain preserved; try again when browser storage is available.");return;}
    setConflicts([]);
    setReloadingAfterConflict(true);
    window.setTimeout(()=>window.location.reload(),900);
  };
  const handleReloadLatest = () => window.location.reload();
  /**
   * Spec 5.2.2: when browser storage has no room for the in-browser copy of the original, the user may download the exact
   * original instead and confirm; only then does the upgrade run without that copy (read-back and restore still apply).
   */
  const handleUpgradeWithoutCopy = () => {
    const raw = storedV1TextForExport();
    if (!raw) { setSaveIssue(null); return; }
    downloadText(raw, "northstar-original-before-upgrade-" + new Date().toISOString().replace(/[:.]/g, "-") + ".json");
    if (!window.confirm("Browser storage has no room to keep a copy of your original data, so NORTHSTAR downloaded it instead. Continue only after that file is saved. Upgrade your saved data now?")) return;
    const outcome = upgradeStoredWorkspace({ exportedOriginal: raw });
    if (outcome !== "migrated") { setArtifactMessage("The upgrade did not run (" + outcome + "). Your original saved data is unchanged."); return; }
    const result = saveAcademicSnapshotResult(snapshotRef.current);
    setSaveIssue(result.ok ? null : result);
    if (result.ok) { setStoredVersion(result.version); setUpgradeNotice("migrated-without-copy"); }
  };
  /** Rollback to an original copy (DataUpgradePanel): the stored text was replaced; adopt it as the saved state. */
  const handleRestored = (restored: AcademicSnapshot) => {
    eventSourceRef.current="import"; lastSavedJsonRef.current=JSON.stringify(restored); lastSavedSnapshotRef.current=restored;
    setSnapshot(restored); setStoredVersion(storedSchemaVersion()); setUpgradeNotice(null); setRemoteUpdateAvailable(false); setUnreadable(null);
  };
  // NSX-029 interrupted-operation recovery: a restore journal left by a closed tab or a crash.
  const [interruptedRestore,setInterruptedRestore] = useState<RestoreJournal|null>(null);
  useEffect(() => {
    const raw = readRestoreJournal();
    const journal = isRestoreJournal(raw) ? raw : null;
    const loaded = loadAcademicSnapshotResult();
    const state = classifyInterruptedRestore(journal, loaded.status === "loaded" ? loaded.snapshot : null);
    if (state.state === "completed") {
      // The workspace was restored; only the release of bytes the replaced workspace used was left to do (safe rule).
      const restoredIds = new Set((loaded.snapshot.artifacts ?? []).map(item => item.id));
      void releaseArtifactBytes(state.journal.previousIds.filter(id => !restoredIds.has(id)), deleteAssignmentArtifactFile).finally(() => clearRestoreJournal());
    } else if (state.state === "interrupted") setInterruptedRestore(state.journal);
  }, []);
  const resolveInterruptedRestore = async (remove: boolean) => {
    if (!interruptedRestore) return;
    if (remove) {
      if (!window.confirm("Remove the "+interruptedRestore.addedIds.length+" attachment file(s) copied by the interrupted restore? Files your workspace or a recovery copy uses are kept.")) return;
      const outcome = await releaseArtifactBytes(interruptedRestore.addedIds, deleteAssignmentArtifactFile);
      setArtifactMessage("Removed "+outcome.deleted.length+" unused copied file(s)"+(outcome.kept.length?"; kept "+outcome.kept.length+" still in use":"")+".");
    } else setArtifactMessage("The copied files were kept. Settings › Storage health lists any that no assignment uses.");
    clearRestoreJournal(); setInterruptedRestore(null);
  };
  return <WorkspaceCapabilitiesContext.Provider value={capabilities}><ProviderContext.Provider value={provider}><ProjectionIndexContext.Provider value={projection.index}><div className="app" data-theme={theme}><a className="skip-link" href="#main-content">Skip to main content</a><Sidebar snapshot={projection.view}/><div className="main">{gate.mode==="qualification-build"&&<div className="storage-warning qualification-banner" role="note"><b>Qualification build</b><span>The saved-data upgrade is enabled for automated tests without the owner's authorization. Do not use this build with real data.</span></div>}{gate.mode==="verification-closed"&&<div className="storage-warning qualification-banner" role="note"><b>Verification build</b><span>The saved-data upgrade is switched off in this build to verify the protections of a build that may not upgrade. Do not use this build with real data.</span></div>}{interruptedRestore&&<div className="storage-warning upgrade-notice" role="alert"><div><b>An archive restore was interrupted</b><span>Your workspace was not changed. {interruptedRestore.addedIds.length} attachment file(s) copied from the archive are not used by it.</span></div><button className="primary-action" onClick={()=>void resolveInterruptedRestore(true)}>Remove copied files</button><button className="quiet-action" onClick={()=>void resolveInterruptedRestore(false)}>Keep them</button></div>}{upgradeNotice==="migrated"&&<div className="storage-warning upgrade-notice" role="status"><div><b>Your saved data now uses the new format</b><span>NORTHSTAR kept an exact copy of the original in this browser (Settings › Saved data). You can also download a backup of the original now.</span></div><button className="primary-action" onClick={()=>{const entry=loadPremigrationEntries().slice(-1)[0];if(entry)downloadText(entry.raw,"northstar-original-before-upgrade-"+entry.archivedAt.replace(/[:.]/g,"-")+".json");}}>Download original</button><button className="quiet-action" onClick={()=>setUpgradeNotice(null)}>Dismiss</button></div>}{upgradeNotice==="migrated-without-copy"&&<div className="storage-warning upgrade-notice" role="status"><div><b>Your saved data now uses the new format</b><span>The original was saved as the download you confirmed (browser storage had no room for an in-browser copy). Keep that file: it is the way back.</span></div><button className="quiet-action" onClick={()=>setUpgradeNotice(null)}>Dismiss</button></div>}{unreadable&&<StorageRecoveryBanner reason={unreadable.reason} message={recoveryMessage} onDownload={handleRecoveryDownload} onRetry={handleRecoveryRetry} onStartFresh={handleRecoveryStartFresh}/>}{reloadingAfterConflict&&<div className="conflict-reload-overlay" role="status">Saved conflict bundle acknowledged. Reloading the latest saved workspace…</div>}{conflicts.length>0&&<div className="storage-warning conflict-warning" role="alert"><div><b>Concurrent academic edit preserved</b><span>Two tabs changed the same saved revision. Neither version was silently overwritten. Download both snapshots first. The bundle lists attachment metadata but excludes file bytes; separately download any attachments you need. Conflict records remain until you confirm that the bundle is saved.</span>{conflictActionMessage&&<span role="status">{conflictActionMessage}</span>}</div><button className="primary-action" onClick={handleConflictDownload}>Download both versions</button>{conflictBundleExported&&<button className="quiet-action" onClick={handleConflictResolve}>I've saved the bundle — reload latest saved copy</button>}</div>}{remoteNotice&&<div className="storage-warning remote-notice" role="status"><span>{remoteNotice}</span></div>}{remoteUpdateAvailable&&conflicts.length===0&&<div className="storage-warning" role="status"><span>Another NORTHSTAR tab saved newer academic data. Reload to use the latest saved workspace.</span><button className="quiet-action" onClick={handleReloadLatest}>Reload latest</button></div>}<Routed theme={theme} onThemeChange={setTheme} snapshot={projection.view} local={snapshot} storedVersion={storedVersion} onRestored={handleRestored} onStatus={handleStatus} onCreate={handleCreate} onArtifactAttach={handleArtifactAttach} onArtifactDownload={handleArtifactDownload} onArtifactDelete={handleArtifactDelete} artifactMessage={artifactMessage} onCourseCreate={handleCourseCreate} onCourseUpdate={handleCourseUpdate} onUpdate={handleUpdate} onDelete={handleDelete} onResourceCreate={handleResourceCreate} onResourceUpdate={handleResourceUpdate} onResourceDelete={handleResourceDelete} onStudyCreate={handleStudyCreate} onStudyRate={handleStudyRate} onStudyDelete={handleStudyDelete} onDraftSave={handleDraftSave} onDraftDelete={handleDraftDelete} onEventCreate={handleEventCreate} onEventUpdate={handleEventUpdate} onEventDelete={handleEventDelete} onGradeCreate={handleGradeCreate} onGradeUpdate={handleGradeUpdate} onGradeDelete={handleGradeDelete} onImport={handleImport} onReset={handleReset}/>{!storageAvailable&&!unreadable&&<div className="storage-warning" role="status">Browser storage is unavailable. Changes are kept for this session only.</div>}{saveIssue&&storageAvailable&&!unreadable&&(saveIssue.reason==="needs-upgrade"||saveIssue.reason==="upgrade-failed")&&<div className="storage-warning" role="alert">{saveIssue.reason==="needs-upgrade"?"This change needs the saved-data upgrade, which is not enabled on this device yet. Your saved data is unchanged; the change is kept for this session only.":"The saved-data upgrade could not finish ("+(saveIssue.upgrade??"unknown")+"). Your original saved data is unchanged and readable. The change is kept for this session only."}{saveIssue.reason==="upgrade-failed"&&saveIssue.upgrade==="archive-failed"&&<span> Browser storage has no room for a copy of the original. <button className="quiet-action" onClick={handleUpgradeWithoutCopy}>Download original and upgrade</button></span>}</div>}</div></div></ProjectionIndexContext.Provider></ProviderContext.Provider></WorkspaceCapabilitiesContext.Provider>;
}
