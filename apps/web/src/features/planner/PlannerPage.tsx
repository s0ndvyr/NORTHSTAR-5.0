import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { NavLink } from "react-router-dom";
import { CalendarPlus, Check, Pause, Play, Plus, Square, Trash2 } from "lucide-react";
import "./planner.css";
import { useAcademic } from "../academic-context";
import { useAcademicPeriod } from "../academic-period";
import { usePlanner, useSchedule } from "../personal/PersonalProvider";
import { newId } from "../personal/ids";
import { countdown, useScheduleMoment, useTick } from "../personal/clock";
import { createAcademicEvent } from "../../domain/academic-repository";
import { agenda, minuteLabel, openBlocks, type AgendaItem, type BusyInterval } from "../../domain/day-plan";
import { orderTasks, taskProblems, type PlannerTask } from "../../domain/planner";
import { resolveDay, PERIOD_KIND_LABELS, type SchoolSchedule } from "../../domain/school-schedule";
import { dateKeyOf, localTimeZone, wallTime, wallTimeToInstant } from "../../domain/timezone";
import { isOpen } from "../../domain/coursework";
import { WorkloadSection } from "./WorkloadSection";

/**
 * 5.0.7 Planner (docs/5.0.7/PRODUCTIVITY-5.0.7.md): today's school day, due work, events and personal tasks in one
 * agenda; open time between commitments; quick capture; a focus timer. Personal tasks and notes live in the planner;
 * reminders, study sessions and personal events are calendar events, so the one calendar shows them. Nothing here marks
 * an assignment done, submitted or graded.
 */
export function PlannerPage() {
  const { view, workspace } = useAcademic();
  const schedule = useSchedule();
  const planner = usePlanner();
  const period = useAcademicPeriod();
  const zone = schedule.document.timeZone || localTimeZone();
  const now = useTick(60_000);
  const today = dateKeyOf(now, zone);
  const day = useMemo(() => resolveDay(schedule.document, today), [schedule.document, today]);
  const events = useMemo(() => (view.events ?? []).filter(event => !event.allDay && dateKeyOf(Date.parse(event.startsAt), zone) === today), [view.events, today, zone]);
  const busy: BusyInterval[] = events.map(event => { const s = wallTime(Date.parse(event.startsAt), zone), e = wallTime(Date.parse(event.endsAt), zone); return { start: s.hour * 60 + s.minute, end: e.hour * 60 + e.minute, label: event.title }; });
  const nowMinute = (() => { const w = wallTime(now, zone); return w.hour * 60 + w.minute; })();
  const blocks = openBlocks(day, busy, Math.max(nowMinute, 6 * 60), 22 * 60, 25);
  const dueToday = period.coursework.filter(item => item.dueDate === today && isOpen(item));
  const tasks = orderTasks(planner.document.tasks);
  const todayTasks = tasks.filter(task => !task.done && task.kind === "task" && task.dueOn && task.dueOn <= today);
  const items: AgendaItem[] = agenda([
    ...day.periods.filter(p => p.kind !== "passing").map(p => ({ kind: "period" as const, minute: p.startMinutes, endMinute: p.endMinutes, title: p.name || PERIOD_KIND_LABELS[p.kind], detail: [PERIOD_KIND_LABELS[p.kind], p.room].filter(Boolean).join(" · "), id: "p-" + p.id, official: false, href: p.courseId ? `/courses/${p.courseId}/overview` : undefined })),
    ...events.map((event, i) => ({ kind: "event" as const, minute: busy[i].start, endMinute: busy[i].end, title: event.title, detail: event.source === "canvas" ? "Canvas event" : event.kind === "study" ? "Study session" : event.kind === "reminder" ? "Reminder" : "Personal event", id: "e-" + event.id, official: event.source === "canvas", href: event.assignmentId ? `/assignments/${event.assignmentId}` : undefined })),
    ...dueToday.map(item => ({ kind: "due" as const, minute: null, endMinute: null, title: item.assignment.title, detail: `Due today · ${item.course?.code ?? ""}`, id: "a-" + item.assignment.id, official: item.assignment.source === "canvas", href: `/assignments/${item.assignment.id}` })),
    ...todayTasks.map(task => ({ kind: "task" as const, minute: task.dueAt ? Number(task.dueAt.slice(0, 2)) * 60 + Number(task.dueAt.slice(3)) : null, endMinute: null, title: task.title, detail: task.dueOn < today ? "Task · from " + task.dueOn : "Task", id: "t-" + task.id, official: false })),
  ]);
  const [message, setMessage] = useState("");
  const studyIn = (block: { start: number; end: number }, assignmentId: string) => {
    const assignment = view.assignments.find(a => a.id === assignmentId);
    const end = Math.min(block.end, block.start + 45);
    const at = (minute: number) => new Date(wallTimeToInstant(today, Math.floor(minute / 60), minute % 60, zone)).toISOString();
    const ok = workspace.apply(snapshot => createAcademicEvent(snapshot, { title: assignment ? "Study: " + assignment.title : "Study session", kind: "study", startsAt: at(block.start), endsAt: at(end), notes: "", courseId: assignment?.courseId, assignmentId: assignment?.id }));
    setMessage(ok ? `Study session added ${minuteLabel(block.start)}–${minuteLabel(end)}. It is in your calendar; it does not change the assignment.` : "The study session could not be added.");
  };
  const upcoming = period.coursework.filter(item => isOpen(item) && item.scope === "current").sort((a, b) => (a.dueDate ?? "9999").localeCompare(b.dueDate ?? "9999")).slice(0, 12);

  return <div className="content workspace-page planner-page">
    <div className="page-intro page-intro-row"><div><div className="eyebrow"><i/> {new Intl.DateTimeFormat("en-US", { weekday: "long", month: "long", day: "numeric", timeZone: zone }).format(now).toUpperCase()}</div><h1>Today<em>.</em></h1><p>Your school day, what is due, your own tasks and the time in between, in one place.</p></div>
      <NavLink className="quiet-action" to="/schedule">School schedule</NavLink></div>
    <LiveSchool schedule={schedule.document}/>
    {(message || planner.message) && <p className="editor-hint" role="status">{message || planner.message}</p>}
    <div className="planner-grid">
      <section className="panel planner-agenda" aria-label="Today’s agenda"><div className="panel-head"><div><span className="eyebrow">AGENDA</span><h3>{day.schoolDay ? (day.label ? day.label + " day" : "School day") : day.reason === "not-configured" ? "Today" : "No school today"}</h3></div></div>
        {items.length ? <ol className="planner-timeline">{items.map(item => <li key={item.id} className={"is-" + item.kind + (item.minute !== null && item.endMinute !== null && nowMinute >= item.minute && nowMinute < item.endMinute ? " is-now" : "")}>
          <time>{item.minute === null ? "Today" : minuteLabel(item.minute)}</time>
          <span>{item.href ? <NavLink to={item.href}>{item.title}</NavLink> : <b>{item.title}</b>}<small>{item.detail}{item.official ? " · official" : ""}</small></span></li>)}</ol>
          : <p className="dash-empty">{day.reason === "not-configured" ? "Set up your school schedule to see your classes here." : "Nothing on your agenda today."}</p>}
        {day.reason === "not-configured" && <NavLink className="quiet-action" to="/schedule">Set up the school schedule</NavLink>}
      </section>
      <section className="panel planner-open" aria-label="Open time"><div className="panel-head"><div><span className="eyebrow">OPEN TIME</span><h3>Time you could use</h3></div></div>
        {blocks.length ? <ul className="planner-blocks">{blocks.map(block => <li key={block.start}><span><b>{minuteLabel(block.start)}–{minuteLabel(block.end)}</b><small>{block.label} · {block.minutes} min</small></span>
          <select aria-label={"Plan a study session at " + minuteLabel(block.start)} defaultValue="" onChange={event => { if (event.target.value) { studyIn(block, event.target.value); event.target.value = ""; } }}><option value="">Plan study…</option><option value="-">A general study session</option>{upcoming.map(item => <option key={item.assignment.id} value={item.assignment.id}>{item.assignment.title}</option>)}</select></li>)}</ul>
          : <p className="dash-empty">No open block of 25 minutes or more is left today.</p>}
        <p className="editor-hint">Found between your classes, events and commitments (from now until 10 PM). Nothing is booked until you choose.</p>
      </section>
      <WorkloadSection/>
      <QuickCapture today={today} zone={zone}/>
      <TaskList tasks={tasks} today={today}/>
      <FocusTimer upcoming={upcoming.map(item => ({ id: item.assignment.id, title: item.assignment.title, courseId: item.assignment.courseId }))}/>
    </div>
  </div>;
}

function LiveSchool({ schedule }: { schedule: SchoolSchedule }) {
  const moment = useScheduleMoment(schedule);
  if (!moment.day.schoolDay) return null;
  return <section className="panel planner-live" aria-label="School right now" aria-live="off">
    {moment.current ? <div><span className="eyebrow">NOW</span><b>{moment.current.name || PERIOD_KIND_LABELS[moment.current.kind]}</b><small>{[moment.current.teacher, moment.current.room].filter(Boolean).join(" · ")}</small><span className="planner-count">{countdown(moment.untilCurrentEnds)}<small>left</small></span></div>
      : <div><span className="eyebrow">NOW</span><b>{moment.next ? "Between periods" : "School is over for today"}</b></div>}
    {moment.next && <div><span className="eyebrow">NEXT</span><b>{moment.next.name || PERIOD_KIND_LABELS[moment.next.kind]}</b><small>{minuteLabel(moment.next.startMinutes)}{moment.next.room ? " · " + moment.next.room : ""}</small><span className="planner-count">{countdown(moment.untilNext)}</span></div>}
    {moment.untilLunch !== null && <div><span className="eyebrow">LUNCH IN</span><span className="planner-count">{countdown(moment.untilLunch)}</span></div>}
    {moment.untilDismissal !== null && <div><span className="eyebrow">DISMISSAL IN</span><span className="planner-count">{countdown(moment.untilDismissal)}</span></div>}
    {moment.dayProgress !== null && <div className="planner-progress" role="img" aria-label={`${Math.round(moment.dayProgress * 100)}% through the school day`}><i style={{ width: `${moment.dayProgress * 100}%` }}/></div>}
  </section>;
}

const CAPTURE_KINDS = [["task", "Task"], ["note", "Note"], ["reminder", "Reminder"], ["event", "Event"]] as const;
function QuickCapture({ today, zone }: { today: string; zone: string }) {
  const { workspace } = useAcademic();
  const planner = usePlanner();
  const [kind, setKind] = useState<(typeof CAPTURE_KINDS)[number][0]>("task");
  const [title, setTitle] = useState(""); const [date, setDate] = useState(today); const [time, setTime] = useState("");
  const [result, setResult] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (kind === "task" || kind === "note") {
      const problems = taskProblems({ title, dueOn: kind === "task" ? date : "", dueAt: kind === "task" ? time : "" });
      if (problems.length) { setResult(problems.join(" ")); return; }
      const task: PlannerTask = { id: newId("task"), kind, title: title.trim(), notes: "", dueOn: kind === "task" ? date : "", dueAt: kind === "task" ? time : "", done: false, createdAt: new Date().toISOString() };
      if (planner.update(current => ({ ...current, tasks: [...current.tasks, task] }))) { setResult(kind === "task" ? "Task added." : "Note saved."); setTitle(""); }
    } else {
      if (!title.trim() || !date) { setResult("Give it a title and a date."); return; }
      const [h, m] = (time || "09:00").split(":").map(Number);
      const start = wallTimeToInstant(date, h, m, zone);
      const ok = workspace.apply(snapshot => createAcademicEvent(snapshot, { title: title.trim(), kind: kind === "reminder" ? "reminder" : "personal", startsAt: new Date(start).toISOString(), endsAt: new Date(start + (kind === "reminder" ? 15 : 60) * 60_000).toISOString(), notes: "" }));
      setResult(ok ? (kind === "reminder" ? "Reminder added to your calendar." : "Event added to your calendar.") : "It could not be added.");
      if (ok) setTitle("");
    }
    input.current?.focus();
  };
  return <section className="panel planner-capture" aria-label="Quick capture"><div className="panel-head"><div><span className="eyebrow">QUICK CAPTURE</span><h3>Write it down</h3></div></div>
    <form onSubmit={submit}>
      <div className="segmented" role="group" aria-label="What to capture">{CAPTURE_KINDS.map(([id, label]) => <button key={id} type="button" className={kind === id ? "active" : ""} aria-pressed={kind === id} onClick={() => setKind(id)}>{label}</button>)}</div>
      <input ref={input} aria-label="Title" placeholder={kind === "note" ? "A quick note" : kind === "task" ? "Something to do" : kind === "reminder" ? "Remind me to…" : "What’s happening"} value={title} onChange={event => setTitle(event.target.value)} maxLength={160}/>
      {kind !== "note" && <div className="planner-when"><input type="date" aria-label="Date" value={date} onChange={event => setDate(event.target.value)}/><input type="time" aria-label="Time (optional)" value={time} onChange={event => setTime(event.target.value)}/></div>}
      <button type="submit" className="primary-action"><Plus size={14}/> Add</button>
      {result && <p className="editor-hint" role="status">{result}</p>}
      {kind === "reminder" && <p className="editor-hint">Reminders appear in your calendar and on this page. A web app cannot promise a notification when NORTHSTAR is closed.</p>}
    </form>
  </section>;
}

function TaskList({ tasks, today }: { tasks: PlannerTask[]; today: string }) {
  const planner = usePlanner();
  const [showDone, setShowDone] = useState(false);
  const shown = tasks.filter(task => showDone || !task.done);
  const toggle = (task: PlannerTask) => planner.update(current => ({ ...current, tasks: current.tasks.map(t => t.id === task.id ? { ...t, done: !t.done, doneAt: t.done ? undefined : new Date().toISOString() } : t) }));
  return <section className="panel planner-tasks" aria-label="Tasks and notes"><div className="panel-head"><div><span className="eyebrow">YOURS</span><h3>Tasks and notes</h3></div><label className="planner-done-toggle"><input type="checkbox" checked={showDone} onChange={event => setShowDone(event.target.checked)}/> Show done</label></div>
    {shown.length ? <ul className="planner-task-list">{shown.map(task => <li key={task.id} className={(task.done ? "is-done " : "") + (task.kind === "task" && task.dueOn && task.dueOn < today && !task.done ? "is-late" : "")}>
      {task.kind === "task" ? <button type="button" className="planner-check" aria-pressed={task.done} aria-label={(task.done ? "Mark not done: " : "Mark done: ") + task.title} onClick={() => toggle(task)}>{task.done && <Check size={13}/>}</button> : <span className="planner-note-dot" aria-hidden="true"/>}
      <span><b>{task.title}</b><small>{task.kind === "note" ? "Note" : task.dueOn ? (task.dueOn < today && !task.done ? "Was due " : "Due ") + task.dueOn + (task.dueAt ? " " + task.dueAt : "") : "No date"}</small></span>
      <button type="button" className="icon-action danger-action" aria-label={"Delete " + task.title} onClick={() => planner.update(current => ({ ...current, tasks: current.tasks.filter(t => t.id !== task.id) }))}><Trash2 size={13}/></button></li>)}</ul>
      : <p className="dash-empty">No tasks. Use Quick capture to add one.</p>}
    <p className="editor-hint">Personal tasks are yours alone: completing one never marks a Canvas assignment done or submitted.</p>
  </section>;
}

const FOCUS_PRESETS = [15, 25, 45];
function FocusTimer({ upcoming }: { upcoming: { id: string; title: string; courseId: string }[] }) {
  const planner = usePlanner();
  const [minutes, setMinutes] = useState(25);
  const [target, setTarget] = useState("");
  const [run, setRun] = useState<{ startedAt: number; pausedMs: number; pausedAt: number | null } | null>(null);
  const now = useTick(run && run.pausedAt === null ? 1000 : 60_000);
  const elapsed = run ? Math.floor(((run.pausedAt ?? now) - run.startedAt - run.pausedMs) / 1000) : 0;
  const left = Math.max(0, minutes * 60 - elapsed);
  const finish = (complete: boolean) => {
    if (!run) return;
    const focused = Math.round(elapsed / 60);
    const assignment = upcoming.find(a => a.id === target);
    if (focused > 0) planner.update(current => ({ ...current, focus: [...current.focus, { id: newId("focus"), label: assignment?.title ?? "Focus session", assignmentId: assignment?.id, courseId: assignment?.courseId, startedAt: new Date(run.startedAt).toISOString(), minutes: focused }] }));
    setRun(null);
    if (complete && typeof navigator !== "undefined" && "vibrate" in navigator) navigator.vibrate?.(200);
  };
  useEffect(() => { if (run && run.pausedAt === null && left === 0) finish(true); }, [left]); // eslint-disable-line react-hooks/exhaustive-deps
  const todayMinutes = planner.document.focus.filter(session => new Date(session.startedAt).toDateString() === new Date().toDateString()).reduce((n, s) => n + s.minutes, 0);
  return <section className="panel planner-focus" aria-label="Focus timer"><div className="panel-head"><div><span className="eyebrow">FOCUS</span><h3>Focus timer</h3></div><small className="editor-hint">{todayMinutes} min today</small></div>
    <div className="planner-focus-clock" role="timer" aria-live="off" aria-label={`${Math.floor(left / 60)} minutes ${left % 60} seconds left`}>{countdown(left)}</div>
    {!run ? <>
      <div className="segmented" role="group" aria-label="Length">{FOCUS_PRESETS.map(m => <button key={m} type="button" className={minutes === m ? "active" : ""} aria-pressed={minutes === m} onClick={() => setMinutes(m)}>{m} min</button>)}</div>
      <select aria-label="What are you focusing on?" value={target} onChange={event => setTarget(event.target.value)}><option value="">Anything (no assignment)</option>{upcoming.map(a => <option key={a.id} value={a.id}>{a.title}</option>)}</select>
      <button type="button" className="primary-action" onClick={() => setRun({ startedAt: Date.now(), pausedMs: 0, pausedAt: null })}><Play size={14}/> Start</button>
    </> : <span className="dash-row-actions">
      {run.pausedAt === null ? <button type="button" className="quiet-action" onClick={() => setRun({ ...run, pausedAt: Date.now() })}><Pause size={14}/> Pause</button> : <button type="button" className="quiet-action" onClick={() => setRun({ ...run, pausedMs: run.pausedMs + Date.now() - run.pausedAt!, pausedAt: null })}><Play size={14}/> Resume</button>}
      <button type="button" className="quiet-action" onClick={() => finish(false)}><Square size={14}/> End</button></span>}
    <p className="editor-hint">A focus session is a personal log. It never marks an assignment done or submitted. {target && <NavLink to={`/assignments/${target}`}><CalendarPlus size={12}/> Open the assignment</NavLink>}</p>
  </section>;
}
