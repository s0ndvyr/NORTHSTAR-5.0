import { useMemo, useState, type FormEvent } from "react";
import { NavLink } from "react-router-dom";
import { Check, Plus } from "lucide-react";
import type { WidgetContext } from "../../domain/dashboard-data";
import { usePlanner, useSchedule } from "../../features/personal/PersonalProvider";
import { countdown, useScheduleMoment } from "../../features/personal/clock";
import { newId } from "../../features/personal/ids";
import { PERIOD_KIND_LABELS, resolveDay, type ResolvedDay, type ResolvedPeriod } from "../../domain/school-schedule";
import { addDays } from "../../domain/marking-periods";
import { minuteLabel } from "../../domain/day-plan";
import { forecast } from "../../domain/workload-forecast";
import { coursePicture } from "../../domain/grade-inputs";
import { orderTasks } from "../../domain/planner";
import { isOpen } from "../../domain/coursework";

/**
 * 5.0.7 dashboard cards (docs/5.0.7/DASHBOARD-5.0.7.md). They follow the Dashboard Studio contracts: a definition per
 * type, validated settings, one body each. Data comes from the same sources as the full screens (the school schedule,
 * the planner, the shared coursework classification, the projection index), so a card never shows a competing version.
 * Countdown cards tick on their own once a second; the grid itself is never re-rendered by time.
 */

const clockText = (seconds: number | null, withSeconds: boolean) => (seconds === null ? "—" : withSeconds ? countdown(seconds) : seconds >= 3600 ? `${Math.floor(seconds / 3600)} h ${Math.floor((seconds % 3600) / 60)} min` : `${Math.ceil(seconds / 60)} min`);
const periodLine = (p: ResolvedPeriod) => [PERIOD_KIND_LABELS[p.kind], p.teacher, p.room].filter(Boolean).join(" · ");
function NotSetUp() { return <p className="dash-empty">Set up your school schedule to see it here. <NavLink to="/schedule">Set it up</NavLink></p>; }
function NoSchool({ day }: { day: ResolvedDay }) { return <p className="dash-empty">{day.reason === "weekend" ? "No school today." : day.reason === "not-configured" ? "" : `No school today · ${day.exceptions[0]?.label || "closed"}.`}</p>; }

export function ClassNowCard({ config, nextOnly }: { config: Record<string, unknown>; nextOnly?: boolean }) {
  const { document } = useSchedule();
  const m = useScheduleMoment(document, config.seconds === false ? 30_000 : 1000);
  const seconds = config.seconds !== false;
  if (!document.rotation) return <NotSetUp/>;
  if (!m.day.schoolDay) return <NoSchool day={m.day}/>;
  const p = nextOnly ? m.next : m.current;
  if (!p) return m.next && !nextOnly ? <div className="w507-class"><span className="eyebrow">NEXT</span><b>{m.next.name || PERIOD_KIND_LABELS[m.next.kind]}</b><small>{minuteLabel(m.next.startMinutes)} · {periodLine(m.next)}</small><span className="w507-count">{clockText(m.untilNext, seconds)}</span></div>
    : <p className="dash-empty">{nextOnly ? "No more classes today." : "School is over for today."}</p>;
  const total = (p.endMinutes - p.startMinutes) * 60;
  const progress = nextOnly ? null : Math.min(1, Math.max(0, (m.secondOfDay - p.startMinutes * 60) / total));
  const index = m.day.periods.filter(x => x.kind === "class").findIndex(x => x.id === p.id);
  return <div className="w507-class">
    <span className="eyebrow">{nextOnly ? "NEXT" : "NOW"}{m.day.label ? ` · ${m.day.label} DAY` : ""}{p.kind === "class" && index >= 0 ? ` · PERIOD ${index + 1}` : ""}</span>
    <b>{p.courseId ? <NavLink to={`/courses/${p.courseId}/overview`}>{p.name || PERIOD_KIND_LABELS[p.kind]}</NavLink> : p.name || PERIOD_KIND_LABELS[p.kind]}</b>
    <small>{minuteLabel(p.startMinutes)}–{minuteLabel(p.endMinutes)} · {periodLine(p)}</small>
    {progress !== null && <span className="w507-bar" role="img" aria-label={`${Math.round(progress * 100)}% of this period done`}><i style={{ width: `${progress * 100}%` }}/></span>}
    <span className="w507-count">{clockText(nextOnly ? m.untilNext : m.untilCurrentEnds, seconds)}<small>{nextOnly ? "until it starts" : "left"}</small></span>
    {!nextOnly && m.next && <small className="w507-after">Then {m.next.name || PERIOD_KIND_LABELS[m.next.kind]} at {minuteLabel(m.next.startMinutes)}{m.next.room ? " · " + m.next.room : ""}</small>}
  </div>;
}

export function SchoolTodayCard({ ctx, config }: { ctx: WidgetContext; config: Record<string, unknown> }) {
  const { document } = useSchedule();
  const m = useScheduleMoment(document, 30_000);
  if (!document.rotation) return <NotSetUp/>;
  if (!m.day.schoolDay) return <NoSchool day={m.day}/>;
  const periods = m.day.periods.filter(p => config.passing === true || p.kind !== "passing");
  return <div className="w507-today"><span className="eyebrow">{m.day.label ? m.day.label + " DAY" : "TODAY"}{m.day.template ? " · " + m.day.template.name.toUpperCase() : ""}</span>
    <ol>{periods.map(p => <li key={p.id} className={(m.current?.id === p.id ? "is-now " : "") + (m.secondOfDay >= p.endMinutes * 60 ? "is-past " : "") + "kind-" + p.kind}><time>{minuteLabel(p.startMinutes)}</time><span><b>{p.name || PERIOD_KIND_LABELS[p.kind]}</b><small>{periodLine(p)}</small></span></li>)}</ol>
    {ctx && null}</div>;
}

export function TimetableCard({ config }: { config: Record<string, unknown> }) {
  const { document } = useSchedule();
  const today = useScheduleMoment(document, 60_000).day.date;
  const count = typeof config.days === "number" ? config.days : 5;
  const days = useMemo(() => { const out: ResolvedDay[] = []; for (let i = 0; i < 40 && out.length < count; i++) { const d = resolveDay(document, addDays(today, i)); if (d.reason !== "weekend") out.push(d); } return out; }, [document, today, count]);
  if (!document.rotation) return <NotSetUp/>;
  return <div className="w507-timetable" style={{ gridTemplateColumns: `repeat(${days.length}, minmax(0, 1fr))` }}>{days.map(d => <section key={d.date} className={d.date === today ? "is-today" : ""}>
    <header><small>{new Intl.DateTimeFormat("en-US", { weekday: "short", day: "numeric", timeZone: "UTC" }).format(new Date(d.date + "T12:00:00Z"))}</small><b>{d.schoolDay ? d.label ?? "—" : "Off"}</b></header>
    {d.schoolDay ? <ol>{d.periods.filter(p => p.kind !== "passing").map(p => <li key={p.id} className={"kind-" + p.kind}><time>{minuteLabel(p.startMinutes)}</time>{p.name || PERIOD_KIND_LABELS[p.kind]}</li>)}</ol> : <p className="dash-empty">{d.exceptions[0]?.label || "No school"}</p>}
  </section>)}</div>;
}

export function AbDayCard() {
  const { document } = useSchedule();
  const m = useScheduleMoment(document, 60_000);
  if (!document.rotation) return <NotSetUp/>;
  let next: ResolvedDay | null = null;
  for (let i = 1; i < 30 && !next; i++) { const d = resolveDay(document, addDays(m.day.date, i)); if (d.schoolDay) next = d; }
  return <div className="w507-ab"><span className="w507-ab-letter" aria-label={m.day.schoolDay && m.day.label ? `Today is ${m.day.label} day` : "No school today"}>{m.day.schoolDay ? m.day.label ?? "—" : "—"}</span>
    <span><b>{m.day.schoolDay ? (m.day.label ? `${m.day.label} day` : "School day") : "No school today"}</b><small>{m.day.exceptions.map(e => e.label).filter(Boolean).join(" · ") || m.day.template?.name || ""}</small>
    {next && <small>Next school day: {new Intl.DateTimeFormat("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" }).format(new Date(next.date + "T12:00:00Z"))} · {next.label ? next.label + " day" : ""}</small>}</span></div>;
}

export function SchoolCountdownCard({ config }: { config: Record<string, unknown> }) {
  const { document } = useSchedule();
  const seconds = config.seconds !== false;
  const m = useScheduleMoment(document, seconds ? 1000 : 30_000);
  if (!document.rotation) return <NotSetUp/>;
  if (!m.day.schoolDay) return <NoSchool day={m.day}/>;
  const target = config.target === "next" ? { label: m.next ? `until ${m.next.name || PERIOD_KIND_LABELS[m.next.kind]}` : "No more classes today", value: m.untilNext } : config.target === "lunch" ? { label: "until lunch", value: m.untilLunch } : { label: "until dismissal", value: m.untilDismissal };
  return <div className="w507-countdown"><span className="w507-count w507-count-big">{target.value === null ? "—" : clockText(target.value, seconds)}</span><small>{target.value === null ? (config.target === "lunch" ? "No lunch left today" : config.target === "dismissal" ? "School is over for today" : target.label) : target.label}</small></div>;
}

export function SchoolProgressCard() {
  const { document } = useSchedule();
  const m = useScheduleMoment(document, 30_000);
  if (!document.rotation) return <NotSetUp/>;
  if (!m.day.schoolDay) return <NoSchool day={m.day}/>;
  const pct = m.dayProgress === null ? (m.untilDismissal === null && m.day.periods.length ? 100 : 0) : Math.round(m.dayProgress * 100);
  const r = 34, c = 2 * Math.PI * r;
  return <div className="w507-progress"><svg viewBox="0 0 80 80" role="img" aria-label={`${pct}% of the school day done`}><circle cx="40" cy="40" r={r} className="w507-ring-track"/><circle cx="40" cy="40" r={r} className="w507-ring" strokeDasharray={`${(pct / 100) * c} ${c}`} transform="rotate(-90 40 40)"/></svg>
    <span><b>{pct}%</b><small>{m.untilDismissal !== null ? `${clockText(m.untilDismissal, false)} until dismissal` : m.dayProgress === null && pct === 0 ? "School has not started" : "School is over"}</small></span></div>;
}

export function DailyPlanCard({ ctx }: { ctx: WidgetContext }) {
  const { document } = useSchedule();
  const planner = usePlanner();
  const m = useScheduleMoment(document, 60_000);
  const today = m.day.date;
  const due = (ctx.coursework ?? []).filter(item => item.dueDate === today && isOpen(item));
  const tasks = orderTasks(planner.document.tasks).filter(t => !t.done && t.kind === "task" && t.dueOn && t.dueOn <= today);
  const upcoming = m.day.periods.filter(p => p.kind !== "passing" && p.endMinutes * 60 > m.secondOfDay).slice(0, 4);
  return <div className="w507-plan">
    {document.rotation && m.day.schoolDay ? <ul>{upcoming.map(p => <li key={p.id} className={m.current?.id === p.id ? "is-now" : ""}><time>{minuteLabel(p.startMinutes)}</time>{p.name || PERIOD_KIND_LABELS[p.kind]}</li>)}{!upcoming.length && <li>School is over for today.</li>}</ul> : <p className="dash-empty">{document.rotation ? "No school today." : "No school schedule yet."}</p>}
    <p className="w507-plan-line"><b>{due.length}</b> due today{due.length ? ": " + due.slice(0, 2).map(i => i.assignment.title).join(", ") + (due.length > 2 ? "…" : "") : ""}</p>
    <p className="w507-plan-line"><b>{tasks.length}</b> task{tasks.length === 1 ? "" : "s"} for today{tasks.some(t => t.dueOn < today) ? " (some late)" : ""}</p>
    <NavLink className="dash-more" to="/planner">Open today’s plan</NavLink></div>;
}

export function TasksCard({ config }: { config: Record<string, unknown> }) {
  const planner = usePlanner();
  const [title, setTitle] = useState("");
  const limit = typeof config.limit === "number" ? config.limit : 6;
  const today = new Date().toLocaleDateString("en-CA");
  const open = orderTasks(planner.document.tasks).filter(t => !t.done && t.kind === "task").slice(0, limit);
  const add = (event: FormEvent) => { event.preventDefault(); if (!title.trim()) return; if (planner.update(current => ({ ...current, tasks: [...current.tasks, { id: newId("task"), kind: "task", title: title.trim().slice(0, 160), notes: "", dueOn: "", dueAt: "", done: false, createdAt: new Date().toISOString() }] }))) setTitle(""); };
  return <div className="w507-tasks">
    {open.length ? <ul>{open.map(t => <li key={t.id} className={t.dueOn && t.dueOn < today ? "is-late" : ""}><button type="button" className="planner-check" aria-label={"Mark done: " + t.title} onClick={() => planner.update(current => ({ ...current, tasks: current.tasks.map(x => x.id === t.id ? { ...x, done: true, doneAt: new Date().toISOString() } : x) }))}><Check size={12}/></button><span>{t.title}{t.dueOn && <small>{t.dueOn < today ? "was due " : "due "}{t.dueOn}</small>}</span></li>)}</ul> : <p className="dash-empty">No open tasks.</p>}
    <form onSubmit={add} className="w507-add"><input aria-label="New task" placeholder="Add a task" value={title} onChange={event => setTitle(event.target.value)} maxLength={160}/><button type="submit" className="icon-action" aria-label="Add task"><Plus size={14}/></button></form>
  </div>;
}

export function FocusCard() {
  const { document } = usePlanner();
  const day = new Date().toDateString(), weekAgo = Date.now() - 7 * 86_400_000;
  const today = document.focus.filter(s => new Date(s.startedAt).toDateString() === day).reduce((n, s) => n + s.minutes, 0);
  const week = document.focus.filter(s => Date.parse(s.startedAt) >= weekAgo).reduce((n, s) => n + s.minutes, 0);
  return <div className="w507-focus"><span className="w507-count">{today}<small>min today</small></span><small>{week} min in the last 7 days</small><NavLink className="dash-more" to="/planner">Start a focus session</NavLink></div>;
}

export function WorkloadForecastCard({ ctx, config }: { ctx: WidgetContext; config: Record<string, unknown> }) {
  const { document } = usePlanner();
  const today = ctx.period?.today ?? new Date().toLocaleDateString("en-CA");
  const exams = (ctx.view.events ?? []).filter(e => e.activity === "exam").map(e => ({ date: e.startDate ?? new Date(e.startsAt).toLocaleDateString("en-CA"), title: e.title, courseId: e.courseId }));
  const f = useMemo(() => forecast(ctx.coursework ?? [], exams, document.effort, today, ctx.period?.current?.endsOn ?? null), [ctx.coursework, exams.length, document.effort, today, ctx.period]); // eslint-disable-line react-hooks/exhaustive-deps
  const range = f.ranges.find(r => r.id === config.range) ?? f.ranges.find(r => r.id === "14")!;
  const days = f.days.filter(d => d.date <= range.to);
  return <div className="w507-forecast">
    <div className="w507-heat" role="img" aria-label={`Workload ${range.label.toLowerCase()}: ${range.due} due`}>{days.map(d => <span key={d.date} className={"lvl-" + d.level} title={`${d.date}: ${d.due.length} due${d.exams.length ? ", exam" : ""}`}><small>{new Intl.DateTimeFormat("en-US", { weekday: "narrow", timeZone: "UTC" }).format(new Date(d.date + "T12:00:00Z"))}</small></span>)}</div>
    <p className="w507-plan-line"><b>{range.due}</b> due {range.label.toLowerCase()}{range.busiest ? ` · busiest ${new Intl.DateTimeFormat("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" }).format(new Date(range.busiest.date + "T12:00:00Z"))}` : ""}</p>
    {(f.missingNow > 0 || f.overdueNow > 0) && <p className="w507-plan-line">Outstanding now: <b>{f.missingNow}</b> missing · <b>{f.overdueNow}</b> overdue</p>}
    {range.byCourse.length > 0 && <ul className="w507-courses">{range.byCourse.slice(0, 4).map(c => <li key={c.courseId}><span>{c.name}</span><i style={{ width: `${Math.min(100, (c.load / Math.max(1, range.byCourse[0].load)) * 100)}%` }}/></li>)}</ul>}
    <small className="w507-note">A count weighted by your effort estimates{f.unratedTotal ? ` (${f.unratedTotal} not rated count as light)` : ""}; not a prediction.</small>
  </div>;
}

export function GradeGoalsCard({ ctx }: { ctx: WidgetContext }) {
  const { document } = usePlanner();
  const courses = ctx.view.courses.filter(c => c.visibility !== "hidden" && c.visibility !== "archived");
  const rows = courses.map(course => { const picture = coursePicture(ctx.view, ctx.index, course.id); const goal = document.goals[course.id]; const needed = goal && picture.scenario ? picture.scenario.needed(goal.target) : null; return { course, picture, goal, needed }; });
  if (!rows.some(r => r.goal)) return <p className="dash-empty">No grade targets yet. Set them in the Gradebook. <NavLink to="/gradebook#goals">Set targets</NavLink></p>;
  return <ul className="w507-goals">{rows.filter(r => r.goal).map(({ course, picture, goal, needed }) => <li key={course.id}>
    <span><b>{course.code}</b><small>{course.name}</small></span>
    <span><small>Canvas</small><b>{picture.official ? picture.official.grade ?? `${picture.official.score}%` : "—"}</b></span>
    <span><small>Target</small><b>{goal!.target}%</b></span>
    <span className="w507-scenario"><small>Scenario</small>{needed === null ? "Not enough data" : "value" in needed && !("reason" in needed) ? `≈${Math.round(needed.value)}% needed on the rest` : needed.reason === "secured" ? "Reached on current work" : needed.reason === "unreachable" ? "Out of reach on remaining points" : needed.reason === "no-remaining" ? "No remaining points" : "Not enough data"}</span>
  </li>)}</ul>;
}
