import { useEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent as ReactKeyboardEvent } from "react";
import { Navigate, NavLink, Route, Routes, useLocation, useNavigate, useParams } from "react-router-dom";
import { routeKey, routeTransition } from "./domain/route-transition";
import { useSegmentIndicator } from "./motion/motion-hooks";
import { Bell, BookOpen, CalendarDays, ClipboardCheck, CheckCircle2, ChevronRight, FileText, GraduationCap, LayoutDashboard, Library, Search, Settings2, Sparkles, Target, X } from "lucide-react";
import type { AcademicSnapshot, PersonalAssignmentStatus, StudyRating } from "./domain/academic";
import { isFinishedForPlanning } from "./domain/academic";
import { WorkspaceCapabilitiesContext } from "./AssignmentState";
import { BUILD_INFO, buildBadgeLabel } from "./domain/build-info";
import { searchWorkspaceResults, selectAcademicNotifications } from "./domain/workspace-intelligence";
import { AIWorkspace } from "./workspaces/AIWorkspace";
import { workspaceKind, type WorkspaceKind } from "./domain/workspace-kind";
import { deleteAssignmentArtifactFile, readAssignmentArtifactFile, saveAssignmentArtifactFile } from "./domain/assignment-artifact-storage";
import { projectWorkspace } from "./domain/academic-projection";
import { DataSourceContext, ProjectionIndexContext, ProviderContext, useDataSource, useProjectionIndex, useProviderStore } from "./provider/useProviderStore";
import { resolveDataSource, type DataSource } from "./domain/data-source";
import { CanvasConnectionPage, SyncStatusIndicator } from "./provider/ProviderViews";
import { saveAcademicSnapshotResult, storedV1TextForExport, upgradeStoredWorkspace, loadPremigrationEntries, readRestoreJournal, clearRestoreJournal, storedSchemaVersion, type SaveResult, type StoredSchemaVersion, ACADEMIC_STORAGE_KEY, ACADEMIC_CONFLICTS_KEY, loadAcademicConflicts, clearAllAcademicConflicts, createAcademicBackup, addAssignmentArtifact, deleteAssignmentArtifact, createGradeItem, createAssignment, createStudyCard, deleteGradeItem, deleteAssignment, deleteStudyCard, loadAcademicSnapshotResult, isPersistedSnapshot, isAcademicStorageWritable, getUnreadableStoredData, startFreshAfterArchiving, loadAcademicRecoveryEntries, resetAcademicSnapshot, saveAcademicSnapshot, updateAssignment, updateAssignmentStatus, updateGradeItem, rateStudyCard, saveWritingDraft, deleteWritingDraft, type UnreadableReason, type GradeItemInput, type StudyCardInput, type WritingDraftInput } from "./domain/academic-repository";
import { releaseArtifactBytes } from "./domain/artifact-audit";
import { ACADEMIC_EVENT_CHANNEL, createAcademicEventConsumer, createSnapshotSavedEvent, parseAcademicEvent, type AcademicEventSource } from "./domain/academic-events";
import { StorageRecoveryBanner } from "./StorageRecoveryBanner";
import { upgradeGate } from "./domain/data-upgrade-gate";
import { downloadText } from "./DataUpgradePanel";
import { DeveloperConsole } from "./diagnostics/DeveloperConsole";
import { DiagnosticErrorBoundary } from "./diagnostics/DiagnosticErrorBoundary";
import { recordDiagnosticEvent } from "./domain/diagnostic-hub";
import { classifyInterruptedRestore, isRestoreJournal, type RestoreJournal } from "./domain/workspace-archive";
import { isQuotaError } from "./domain/assignment-artifact-storage";
import { CalendarWorkspace } from "./workspaces/CalendarWorkspace";
import { DashboardStudio } from "./workspaces/dashboard/DashboardStudio";
import { ResourceLibraryWorkspace } from "./workspaces/ResourceLibraryWorkspace";
import { usePrefersReducedMotion, type LocalWorkspace } from "./workspaces/shared";
import { scopeToActiveCourses } from "./domain/course-lifecycle";
import { scopeToCurrentWork } from "./domain/coursework";
import { AcademicPeriodContext, useAcademicPeriodState } from "./features/academic-period";
import { StatusFor } from "./features/StatusBadge";
import { PeriodIndicator } from "./features/PeriodIndicator";
// 5.0.6.1: screens are features with a model hook and a view; the shell publishes state and actions once.
import { AcademicContext, useAcademic, type AcademicContextValue, type AssignmentSaveInput } from "./features/academic-context";
import { AppearanceProvider, useAppearance } from "./features/appearance/AppearanceProvider";
import { AssignmentDetailPage, AssignmentsPage } from "./features/assignments/AssignmentsView";
import { CoursesPage } from "./features/courses/CoursesPage";
import { CourseWorkspaceRoute } from "./features/courses/CourseWorkspace";
import { GradebookPage } from "./features/grades/Gradebook";
import { ReviewCenterPage } from "./features/review/ReviewCenter";
import { SettingsPage } from "./features/settings/SettingsPage";
import { StudyLabPage } from "./features/study/StudyLabView";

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
function Sidebar({ snapshot }: { snapshot: AcademicSnapshot }) {
  const outstanding = snapshot.assignments.filter(a => !isFinishedForPlanning(a)).length;
  const termStart = new Date(snapshot.term.startsAt).getTime();
  const termEnd = new Date(snapshot.term.endsAt).getTime();
  const semesterProgress = Number.isFinite(termStart) && Number.isFinite(termEnd) && termEnd > termStart ? Math.max(0,Math.min(100,Math.round((Date.now()-termStart)/(termEnd-termStart)*100))) : 0;
  // 5.0.6.6: one selection mark glides between navigation items (shared-layout motion; instant under reduced motion).
  const nav = useRef<HTMLElement>(null);
  useSegmentIndicator(nav, useLocation().pathname);
  return <aside className="sidebar">
    <NavLink to="/" className="brand"><span className="brand-mark"><i /></span><b>NORTHSTAR</b><small>{BUILD_INFO.version} • Preview</small></NavLink>
    <div className="side-label">WORKSPACE</div>
    <nav ref={nav} aria-label="Primary navigation">{links.filter(({ to }) => to !== "/settings").map(({ label, to, icon: Icon }) => <NavLink key={to} to={to} end={to === "/"} className={({ isActive }) => `nav-link${isActive ? " active" : ""}`}><Icon size={17}/><span>{label}</span>{label === "Assignments" && <small className="count">{outstanding}</small>}</NavLink>)}</nav>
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

/** 5.0.5.7: the label names the source of the records actually on screen (domain/data-source.ts), never a hardcoded flag. */
function DataSourceBadge({ kind }: { kind: WorkspaceKind }) {
  const source: DataSource | null = useDataSource();
  const label = source?.label ?? (kind==="demo"?"LOCAL DEMO DATA":"PERSONAL WORKSPACE");
  return <span className={"demo-state data-source-state source-"+(source?.kind??kind)} data-source-kind={source?.kind??kind} title={source?.detail} aria-label={"Data source: "+label+(source?" — "+source.detail:"")}><i/> {label}</span>;
}

function Topbar({ pathname, onOpenPalette, onToggleNotifications, notificationCount, kind }: { pathname: string; onOpenPalette:()=>void; onToggleNotifications:()=>void; notificationCount:number; kind:WorkspaceKind }) {
  const title = pathname.startsWith("/assignments/") ? "Assignment" : pathname.startsWith("/courses/") ? "Course" : pathname.startsWith("/settings/developer") ? "Developer Console" : pathname === "/" ? "Overview" : pathname.slice(1).replace(/^./, c => c.toUpperCase());
  return <header className="topbar"><div className="crumb">Workspace <span>/</span> <b>{title}</b></div><div className="top-actions"><PeriodIndicator/><ConnectivityIndicator/><SyncStatusIndicator index={useProjectionIndex()}/><DataSourceBadge kind={kind}/><span className="demo-state preview-state">{buildBadgeLabel(BUILD_INFO)}</span><button type="button" className="quick command-trigger" onClick={onOpenPalette} aria-label="Open command palette"><Search size={13}/> Search / Go <kbd>⌘ K</kbd></button><button type="button" className="notification-trigger" onClick={onToggleNotifications} aria-label={notificationCount?(`Open notifications, ${notificationCount} items`):"Open notifications"}><Bell size={15}/>{notificationCount>0&&<i>{notificationCount>9?"9+":notificationCount}</i>}</button></div></header>;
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
      <div className="palette-results" id="northstar-palette-results" role="listbox">{results.length?results.map((result,index)=>{const Icon=result.type==="WORKSPACE"?(links.find(item=>item.to===result.to)?.icon??Search):result.type==="COURSE"?GraduationCap:result.type==="ASSIGNMENT"?CheckCircle2:result.type==="EVENT"?CalendarDays:result.type==="RESOURCE"?Library:FileText;return <button type="button" role="option" aria-selected={index===activeIndex} id={"palette-"+result.id} className={index===activeIndex?"selected":""} key={result.id} onMouseEnter={()=>setActiveIndex(index)} onClick={()=>openResult(index)}><i><Icon size={15}/></i><span><b>{result.title}</b><small>{result.detail}</small></span>{result.type==="ASSIGNMENT"&&<StatusFor id={decodeURIComponent(result.to.slice("/assignments/".length))} compact/>}<em>{result.type}</em></button>}):<div className="palette-empty">No matching items. Try a course code, assignment title or workspace name.</div>}</div>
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

function Placeholder() {
  return <div className="content placeholder"><div className="eyebrow"><i/> PERSONALIZE</div><h1>Workspace<em>.</em></h1><p>This workspace will be built on the shared NORTHSTAR academic foundation.</p><section className="panel coming"><Sparkles size={22}/><span><b>This workspace is taking shape.</b><small>This area will be implemented incrementally using the approved NORTHSTAR architecture.</small></span><em>IN DEVELOPMENT</em></section></div>;
}
function Routed({ local }: { local: AcademicSnapshot }) {
  const { view: snapshot, activePlanning, workspace } = useAcademic();
  const location = useLocation();
  // NS-UX-003: no transform at all when the user asks for reduced motion (see src/domain/route-transition.ts).
  // 5.0.4: a CSS enter transition replaces framer-motion's AnimatePresence (bundle budget; and no second render of the new
  // route inside the leaving page, the cause of R-501-05). The values still come from routeTransition().
  const reduceMotion = usePrefersReducedMotion();
  const pageMotion = routeTransition(reduceMotion);
  const navigate = useNavigate();
  const [paletteOpen,setPaletteOpen] = useState(false);
  const [notificationsOpen,setNotificationsOpen] = useState(false);
  const dialogTriggerRef = useRef<HTMLElement | null>(null);
  const notificationCount = selectAcademicNotifications(activePlanning).length;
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
  return <><Topbar kind={workspaceKind(local)} pathname={location.pathname} onOpenPalette={()=>{dialogTriggerRef.current=document.activeElement as HTMLElement|null;setPaletteOpen(true);setNotificationsOpen(false);}} onToggleNotifications={()=>{dialogTriggerRef.current=document.activeElement as HTMLElement|null;setNotificationsOpen(value=>!value);setPaletteOpen(false);}} notificationCount={notificationCount}/>{paletteOpen&&<CommandPalette snapshot={snapshot} onClose={()=>setPaletteOpen(false)} onNavigate={go}/ >}{notificationsOpen&&<NotificationCenter snapshot={activePlanning} onNavigate={go} onClose={()=>setNotificationsOpen(false)}/>}<main id="main-content" tabIndex={-1} key={routeKey(location.pathname)} className="scroll route-enter" style={{"--route-from-y":(pageMotion.initial.y??0)+"px","--route-duration":pageMotion.transition.duration+"s"} as CSSProperties}><DiagnosticErrorBoundary area="screen" resetKey={location.pathname}><Routes><Route path="/" element={<DashboardStudio view={activePlanning} fullView={snapshot}/>}/><Route path="/assignments/:assignmentId" element={<AssignmentDetailPage/>}/><Route path="/assignments" element={<AssignmentsPage/>}/><Route path="/courses" element={<CoursesPage/>}/><Route path="/courses/:courseId" element={<CourseRedirect/>}/><Route path="/courses/:courseId/:tab" element={<CourseWorkspaceRoute/>}/><Route path="/calendar" element={<CalendarWorkspace view={snapshot} workspace={workspace}/>}/><Route path="/study" element={<StudyLabPage/>}/><Route path="/gradebook" element={<GradebookPage/>}/><Route path="/resources" element={<ResourceLibraryWorkspace view={snapshot} workspace={workspace}/>}/><Route path="/review" element={<ReviewCenterPage/>}/><Route path="/settings" element={<SettingsPage/>}/><Route path="/settings/developer" element={<DeveloperConsole/>}/><Route path="/integrations/canvas" element={<CanvasConnectionPage index={useProjectionIndex()}/>}/><Route path="/ai" element={<AIWorkspace snapshot={activePlanning}/>}/><Route path="*" element={<Placeholder/>}/></Routes></DiagnosticErrorBoundary></main></>;
}
/** /courses/:id (5.0.5.7 links, bookmarks) resolves to the course workspace's Overview. */
function CourseRedirect() {
  const { courseId } = useParams();
  return <Navigate replace to={"/courses/" + encodeURIComponent(courseId ?? "") + "/overview"}/>;
}

export default function App() {
  return <AppearanceProvider><AcademicApp/></AppearanceProvider>;
}

function AcademicApp() {
  const { theme } = useAppearance();
  const [initialLoad] = useState(() => loadAcademicSnapshotResult());
  const [snapshot, setSnapshot] = useState<AcademicSnapshot>(initialLoad.snapshot);
  const [unreadable, setUnreadable] = useState<{ reason: UnreadableReason } | null>(initialLoad.status === "unreadable" ? { reason: initialLoad.reason ?? "invalid-structure" } : null);
  const [recoveryMessage, setRecoveryMessage] = useState("");
  const [originalExported, setOriginalExported] = useState(false);
  const [storageAvailable,setStorageAvailable] = useState(true);
  // O-2: the stored schema version decides what this device can persist (AssignmentState.tsx capabilities).
  const [storedVersion,setStoredVersion] = useState<StoredSchemaVersion|null>(initialLoad.storedVersion ?? null);
  const [saveIssue,setSaveIssue] = useState<Extract<SaveResult,{ok:false}>|null>(null);
  // 5.0.5.7: storage problems are diagnostic events (the reason only, never the workspace).
  useEffect(()=>{ if(saveIssue) recordDiagnosticEvent({ severity:"error", subsystem:"storage", code:"storage.save-failed", outcome:"failure", recoveryKey:"storage:save", message:"The academic workspace could not be saved ("+saveIssue.reason+(saveIssue.upgrade?", "+saveIssue.upgrade:"")+")", context:{ reason:saveIssue.reason, upgrade:saveIssue.upgrade??null } }); },[saveIssue]);
  useEffect(()=>{ recordDiagnosticEvent(storageAvailable ? { severity:"debug", subsystem:"storage", code:"storage.available", outcome:"success", recoveryKey:"storage:available", message:"Browser storage is available" } : { severity:"error", subsystem:"storage", code:"storage.unavailable", outcome:"failure", recoveryKey:"storage:available", message:"Browser storage is unavailable: changes are kept for this session only" }); },[storageAvailable]);
  useEffect(()=>{ if(unreadable) recordDiagnosticEvent({ severity:"critical", subsystem:"storage", code:"storage.unreadable", outcome:"failure", message:"The saved academic workspace could not be read ("+unreadable.reason+"); nothing was overwritten", context:{ reason:unreadable.reason } }); },[unreadable]);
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
  const dataSource = useMemo(() => resolveDataSource({ localKind: workspaceKind(snapshot), provider: provider.state, online: provider.online, hidden: projection.index.localFilter }), [snapshot, provider.state, provider.online, projection.index.localFilter]);
  const handleStatus = (id: string, status: PersonalAssignmentStatus) => {
    // Canvas assignments: the planning status is a NORTHSTAR overlay; the official status is never touched.
    if (projection.index.assignments.has(id)) { void provider.saveOverlay("assignment", id, { personalStatus: status }, "Planning status"); return; }
    setSnapshot(current => updateAssignmentStatus(current,id,status));
  };
  // 5.0.6.3: one classification of all coursework; active planning = active courses AND current work (history excluded).
  const period = useAcademicPeriodState(projection.view, projection.index);
  const activePlanningView = useMemo(() => scopeToCurrentWork(scopeToActiveCourses(projection.view), period.byId), [projection.view, period.byId]);
  /** 5.0.3 workspaces: a repository command is checked against the current workspace, then applied (unchanged = rejected). */
  const localWorkspace: LocalWorkspace = { local: snapshot, apply: (command) => { if (command(snapshotRef.current) === snapshotRef.current) return false; setSnapshot(current => command(current)); return true; } };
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
  const handleStudyCreate = (input: StudyCardInput) => setSnapshot(current => createStudyCard(current,input));
  const handleStudyRate = (id: string,rating: StudyRating) => setSnapshot(current => rateStudyCard(current,id,rating));
  const handleStudyDelete = (id: string) => setSnapshot(current => deleteStudyCard(current,id));
  const handleDraftSave = (input: WritingDraftInput) => setSnapshot(current => saveWritingDraft(current,input));
  const handleDraftDelete = (id: string) => setSnapshot(current => deleteWritingDraft(current,id));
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
  const academic: AcademicContextValue = {
    view: projection.view, local: snapshot, activePlanning: activePlanningView, storedVersion, workspace: localWorkspace,
    actions: {
      setStatus: handleStatus, createAssignment: handleCreate, updateAssignment: handleUpdate, deleteAssignment: id => void handleDelete(id),
      attachArtifact: (assignmentId, file) => void handleArtifactAttach(assignmentId, file), downloadArtifact: id => void handleArtifactDownload(id), deleteArtifact: id => void handleArtifactDelete(id), artifactMessage,
      createStudyCard: handleStudyCreate, rateStudyCard: handleStudyRate, deleteStudyCard: handleStudyDelete, saveDraft: handleDraftSave, deleteDraft: handleDraftDelete,
      createGrade: handleGradeCreate, updateGrade: handleGradeUpdate, deleteGrade: handleGradeDelete, importBackup: restored => void handleImport(restored), resetDemo: () => void handleReset(), restored: handleRestored,
    },
  };
  return <WorkspaceCapabilitiesContext.Provider value={capabilities}><ProviderContext.Provider value={provider}><ProjectionIndexContext.Provider value={projection.index}><DataSourceContext.Provider value={dataSource}><AcademicPeriodContext.Provider value={period}><AcademicContext.Provider value={academic}><div className="app" data-theme={theme}><a className="skip-link" href="#main-content">Skip to main content</a><Sidebar snapshot={activePlanningView}/><div className="main">{gate.mode==="qualification-build"&&<div className="storage-warning qualification-banner" role="note"><b>Qualification build</b><span>The saved-data upgrade is enabled for automated tests without the owner's authorization. Do not use this build with real data.</span></div>}{gate.mode==="verification-closed"&&<div className="storage-warning qualification-banner" role="note"><b>Verification build</b><span>The saved-data upgrade is switched off in this build to verify the protections of a build that may not upgrade. Do not use this build with real data.</span></div>}{interruptedRestore&&<div className="storage-warning upgrade-notice" role="alert"><div><b>An archive restore was interrupted</b><span>Your workspace was not changed. {interruptedRestore.addedIds.length} attachment file(s) copied from the archive are not used by it.</span></div><button className="primary-action" onClick={()=>void resolveInterruptedRestore(true)}>Remove copied files</button><button className="quiet-action" onClick={()=>void resolveInterruptedRestore(false)}>Keep them</button></div>}{upgradeNotice==="migrated"&&<div className="storage-warning upgrade-notice" role="status"><div><b>Your saved data now uses the new format</b><span>NORTHSTAR kept an exact copy of the original in this browser (Settings › Saved data). You can also download a backup of the original now.</span></div><button className="primary-action" onClick={()=>{const entry=loadPremigrationEntries().slice(-1)[0];if(entry)downloadText(entry.raw,"northstar-original-before-upgrade-"+entry.archivedAt.replace(/[:.]/g,"-")+".json");}}>Download original</button><button className="quiet-action" onClick={()=>setUpgradeNotice(null)}>Dismiss</button></div>}{upgradeNotice==="migrated-without-copy"&&<div className="storage-warning upgrade-notice" role="status"><div><b>Your saved data now uses the new format</b><span>The original was saved as the download you confirmed (browser storage had no room for an in-browser copy). Keep that file: it is the way back.</span></div><button className="quiet-action" onClick={()=>setUpgradeNotice(null)}>Dismiss</button></div>}{unreadable&&<StorageRecoveryBanner reason={unreadable.reason} message={recoveryMessage} onDownload={handleRecoveryDownload} onRetry={handleRecoveryRetry} onStartFresh={handleRecoveryStartFresh}/>}{reloadingAfterConflict&&<div className="conflict-reload-overlay" role="status">Saved conflict bundle acknowledged. Reloading the latest saved workspace…</div>}{conflicts.length>0&&<div className="storage-warning conflict-warning" role="alert"><div><b>Concurrent academic edit preserved</b><span>Two tabs changed the same saved revision. Neither version was silently overwritten. Download both snapshots first. The bundle lists attachment metadata but excludes file bytes; separately download any attachments you need. Conflict records remain until you confirm that the bundle is saved.</span>{conflictActionMessage&&<span role="status">{conflictActionMessage}</span>}</div><button className="primary-action" onClick={handleConflictDownload}>Download both versions</button>{conflictBundleExported&&<button className="quiet-action" onClick={handleConflictResolve}>I've saved the bundle — reload latest saved copy</button>}</div>}{remoteNotice&&<div className="storage-warning remote-notice" role="status"><span>{remoteNotice}</span></div>}{remoteUpdateAvailable&&conflicts.length===0&&<div className="storage-warning" role="status"><span>Another NORTHSTAR tab saved newer academic data. Reload to use the latest saved workspace.</span><button className="quiet-action" onClick={handleReloadLatest}>Reload latest</button></div>}<Routed local={snapshot}/>{!storageAvailable&&!unreadable&&<div className="storage-warning" role="status">Browser storage is unavailable. Changes are kept for this session only.</div>}{saveIssue&&storageAvailable&&!unreadable&&(saveIssue.reason==="needs-upgrade"||saveIssue.reason==="upgrade-failed")&&<div className="storage-warning" role="alert">{saveIssue.reason==="needs-upgrade"?"This change needs the saved-data upgrade, which is not enabled on this device yet. Your saved data is unchanged; the change is kept for this session only.":"The saved-data upgrade could not finish ("+(saveIssue.upgrade??"unknown")+"). Your original saved data is unchanged and readable. The change is kept for this session only."}{saveIssue.reason==="upgrade-failed"&&saveIssue.upgrade==="archive-failed"&&<span> Browser storage has no room for a copy of the original. <button className="quiet-action" onClick={handleUpgradeWithoutCopy}>Download original and upgrade</button></span>}</div>}</div></div></AcademicContext.Provider></AcademicPeriodContext.Provider></DataSourceContext.Provider></ProjectionIndexContext.Provider></ProviderContext.Provider></WorkspaceCapabilitiesContext.Provider>;
}
