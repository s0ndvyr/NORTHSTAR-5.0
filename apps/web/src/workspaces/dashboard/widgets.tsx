import { Count } from "../../motion/Count";
import { Component, type ReactNode } from "react";
import { NavLink } from "react-router-dom";
import { ArrowUpRight, Check } from "lucide-react";
import type { RecordSource } from "../../domain/academic";
import { KIND_LABELS, type CalendarItem } from "../../domain/calendar-model";
import {
  SOURCE_LABELS, countdownTarget, courseRows, courseworkStatus, missingWork, periodWork, customMetric, deadlineChart, deadlineList, examReadiness, findCourse, gradeRows,
  milestoneRows, monthDays, priorityQueue, progressSummary, reminderItems, resourceRows, scheduleItems, statusBreakdown, studyQueue,
  termProgress, upcomingWork, weekDays, workloadSummary, type WidgetContext,
} from "../../domain/dashboard-data";
import type { ListItem } from "../../domain/dashboard-widgets";
import { safeExternalUrl } from "../../domain/external-links";
import { ServicesCard } from "./ServicesCard";
import { DeviceCard } from "./DeviceCard";
import { AbDayCard, ClassNowCard, DailyPlanCard, FocusCard, GradeGoalsCard, SchoolCountdownCard, SchoolProgressCard, SchoolTodayCard, TasksCard, TimetableCard, WorkloadForecastCard } from "./widgets-507";
import { formatLocalDate } from "../../domain/coursework";
import { StatusBadge } from "../../features/StatusBadge";

/** What every widget body receives. `update` changes this instance's own settings (personal widgets only). */
export interface WidgetBodyProps { ctx: WidgetContext; config: Record<string, unknown>; showSources: boolean; update: (config: Record<string, unknown>) => void }

const str = (value: unknown, fallback = "") => (typeof value === "string" ? value : fallback);
const num = (value: unknown, fallback: number) => (typeof value === "number" ? value : fallback);
const fmtTime = (at: number, tz: string) => new Intl.DateTimeFormat("en-US", { timeZone: tz, hour: "numeric", minute: "2-digit" }).format(at);
const fmtDay = (at: number, tz: string) => new Intl.DateTimeFormat("en-US", { timeZone: tz, weekday: "short", month: "short", day: "numeric" }).format(at);
const fmtKey = (key: string, options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("en-US", { timeZone: "UTC", ...options }).format(Date.UTC(+key.slice(0, 4), +key.slice(5, 7) - 1, +key.slice(8, 10), 12));
function relative(at: number, now: number): string {
  const minutes = Math.round((at - now) / 60_000);
  if (Math.abs(minutes) < 60) return minutes >= 0 ? "in " + minutes + " min" : Math.abs(minutes) + " min ago";
  const hours = Math.round(minutes / 60);
  if (Math.abs(hours) < 36) return hours >= 0 ? "in " + hours + " h" : Math.abs(hours) + " h ago";
  const days = Math.round(hours / 24);
  return days >= 0 ? "in " + days + " days" : Math.abs(days) + " days ago";
}
const Source = ({ source, show }: { source: RecordSource | "term" | "yours"; show: boolean }) => show ? <span className={"dash-src src-" + source}>{source === "term" ? "Term" : source === "yours" ? "Yours" : SOURCE_LABELS[source]}</span> : null;
/** The shared status badge for a dashboard row, from the classification the card already has (5.0.6.4). */
function RowStatus({ ctx, id, fallback = null }: { ctx: WidgetContext; id: string | undefined; fallback?: ReactNode }) {
  const item = id ? ctx.coursework?.find(entry => entry.assignment.id === id) : undefined;
  return item ? <StatusBadge item={item} compact/> : <>{fallback}</>;
}
const Empty = ({ children }: { children: ReactNode }) => <p className="dash-empty">{children}</p>;
const More = ({ shown, total, to }: { shown: number; total: number; to: string }) => total > shown ? <NavLink className="dash-more" to={to}>+{total - shown} more <ArrowUpRight size={12}/></NavLink> : null;

function Ring({ percent, label }: { percent: number | null; label: string }) {
  const value = percent ?? 0;
  return <div className="dash-ring" role="img" aria-label={percent === null ? label + ": no coursework yet" : label + ": " + percent + "%"}>
    <svg viewBox="0 0 36 36" aria-hidden="true"><circle className="dash-ring-track" cx="18" cy="18" r="15.5"/>{percent !== null && <circle className="dash-ring-value" cx="18" cy="18" r="15.5" strokeDasharray={(value * 0.974).toFixed(1) + " 100"}/>}</svg>
    <b>{percent === null ? "—" : percent + "%"}</b>
  </div>;
}
function ItemRow({ item, ctx, showSources }: { item: CalendarItem; ctx: WidgetContext; showSources: boolean }) {
  const code = ctx.fullView.courses.find(course => course.id === item.courseId)?.code;
  return <li className={"dash-row kind-" + item.kind + (item.attention ? " is-attention" : "")}>
    <i aria-hidden="true"/>
    <span><small>{fmtDay(item.start, ctx.timeZone)} · {item.allDay ? "All day" : (item.kind === "deadline" ? "Due " : "") + fmtTime(item.start, ctx.timeZone)}</small><b>{item.title}</b><small>{KIND_LABELS[item.kind]}{code ? " · " + code : ""}{item.adjusted ? " · your adjustment" : ""}</small></span>
    {item.kind === "deadline" && <RowStatus ctx={ctx} id={item.assignmentId}/>}<Source source={item.source} show={showSources}/>
  </li>;
}

// ---- Bodies -----------------------------------------------------------------------------------------------------------
const bodies: Record<string, (props: WidgetBodyProps) => ReactNode> = {
  "course-overview": ({ ctx, config }) => {
    const rows = courseRows(ctx, config.scope === "all" ? "all" : "active");
    if (!rows.length) return <Empty>No courses yet. <NavLink to="/courses">Add a course</NavLink></Empty>;
    return <ul className="dash-list">{rows.map(row => <li key={row.id} className="dash-course"><span><b>{row.code}{row.label ? " · " + row.label : ""}</b><small>{row.name}{row.state ? " · " + row.state : ""}</small></span>
      {config.showProgress !== false && <span className="dash-bar" aria-label={row.total ? row.progress + "% derived progress" : "No coursework yet"}><i style={{ width: (row.total ? row.progress : 0) + "%" }}/></span>}
      <small className="dash-num">{row.total ? row.open + " open" : "—"}</small></li>)}</ul>;
  },
  "course-progress": ({ ctx, config }) => {
    const course = str(config.course, "all");
    const summary = progressSummary(ctx, course);
    const label = course === "all" ? "Overall progress" : (findCourse(ctx, course)?.code ?? "Course unavailable");
    return <div className="dash-progress"><Ring percent={summary.percent} label={label}/><div><b>{label}</b><small>{summary.total ? summary.finished + " of " + summary.total + " finished for planning" : "No coursework yet"}</small><small className="dash-fine">Derived from assignments; not a grade.</small></div></div>;
  },
  "course-info": ({ ctx, config, showSources }) => {
    const course = findCourse(ctx, str(config.course));
    if (!course) return <Empty>{str(config.course) ? "This course is not available right now (it may be removed or not synced). Your setting is kept." : "Choose a course in this widget's settings."}</Empty>;
    const next = deadlineList({ ...ctx, view: ctx.fullView }, course.id, 1)[0];
    return <div className="dash-course-card"><b>{course.code} · {course.name}</b><small>{course.instructor}</small>{course.personalLabel && <small>Your label: {course.personalLabel}</small>}{course.personalGoals && <p>{course.personalGoals}</p>}
      <small>{next ? "Next: " + next.title + " · " + fmtDay(next.start, ctx.timeZone) : "No upcoming deadline"}</small><span className="dash-row-end"><Source source={course.source ?? "demo"} show={showSources}/><NavLink to={"/courses/" + course.id}>Course hub <ArrowUpRight size={12}/></NavLink></span></div>;
  },
  grades: ({ ctx, config }) => {
    const rows = gradeRows(ctx, str(config.course, "all"));
    if (!rows.length) return <Empty>No courses to show.</Empty>;
    return <ul className="dash-list">{rows.map(row => <li key={row.id} className="dash-course"><span><b>{row.code}</b><small>{row.items ? row.earned + " / " + row.possible + " recorded points" : "No scored items"}</small></span>
      <b className="dash-num">{row.recorded === null ? "—" : row.recorded + "%"}</b>{row.canvas && <small className="dash-official">{row.official ? "Canvas: " + row.official : "Canvas grade not visible"}</small>}</li>)}
      <li className="dash-fine">Recorded points exclude pending and missing items; they are not the official course grade.</li></ul>;
  },
  workload: ({ ctx, config }) => {
    const summary = workloadSummary(ctx, num(config.days, 7));
    const max = Math.max(60, ...summary.days.map(day => day.minutes));
    return <div className="dash-chart"><div className="dash-bars" role="img" aria-label={"Estimated minutes per day: " + summary.days.map(day => fmtKey(day.date, { weekday: "short" }) + " " + day.minutes).join(", ")}>
      {summary.days.map(day => <span key={day.date}><i style={{ height: Math.round(day.minutes / max * 100) + "%" }}/><small>{fmtKey(day.date, { weekday: "narrow" })}</small></span>)}</div>
      <small>{Math.round(summary.totalMinutes / 60 * 10) / 10} h estimated{summary.assumedEstimates ? " · " + summary.assumedEstimates + " without your estimate (default used)" : ""}{summary.overdue ? " · " + summary.overdue + " overdue" : ""}</small></div>;
  },
  "coursework-status": ({ ctx }) => {
    const status = courseworkStatus(ctx);
    return <div className="dash-stats">
      <div className="stat"><span>SUBMITTED / GRADED</span><b><Count value={status.providerDone}/></b><small>{status.completedByYou ? status.completedByYou + " more completed by you · not confirmed as submitted" : "Of " + status.total + " tracked items"}</small></div>
      {status.missing === null ? <div className="stat"><span>NEEDS ATTENTION</span><b><Count value={status.attention}/></b><small>Overdue or missing</small></div>
        : <><div className="stat"><span>MISSING</span><b><Count value={status.missing}/></b><small>Flagged by Canvas or marked by you</small></div><div className="stat"><span>OVERDUE</span><b><Count value={status.overdue ?? 0}/></b><small>Past due · not confirmed missing</small></div></>}
      <div className="stat"><span>UPCOMING WORK</span><b><Count value={status.upcoming}/></b><small>Still on your list</small></div>
    </div>;
  },
  "missing-work": ({ ctx, config, showSources }) => {
    const data = missingWork(ctx, str(config.scope, "period"), str(config.course, "all"), num(config.limit, 5));
    return <>
      <div className="dash-stats dash-stats-tight">
        <div className="stat"><span>MISSING</span><b><Count value={data.missing}/></b><small>{data.confirmedByCanvas} flagged by Canvas</small></div>
        <div className="stat"><span>OVERDUE</span><b><Count value={data.overdue}/></b><small>Not confirmed missing</small></div>
        <div className="stat"><span>AWAITING GRADE</span><b><Count value={data.awaitingGrade}/></b><small>Submitted · not missing</small></div>
      </div>
      <p className="dash-fine">{data.label}{data.courses.length ? " · " + data.courses.map(row => (row.course?.code ?? "Course") + " " + row.total).join(" · ") : ""}</p>
      {data.items.length ? <ul className="dash-list">{data.items.map(item => <li key={item.assignment.id} className={"dash-row" + (item.status === "missing" ? " is-attention" : "")}><i aria-hidden="true"/>
        <span><small>{item.dueDate ? "Due " + formatLocalDate(item.dueDate, "short") : "No due date"} · {findCourse(ctx, item.assignment.courseId)?.code ?? "Course"}</small><NavLink to={"/assignments/" + encodeURIComponent(item.assignment.id)}><b>{item.assignment.title}</b></NavLink></span><StatusBadge item={item} compact/>
        <Source source={item.assignment.source} show={showSources}/></li>)}</ul>
        : <Empty>Nothing missing or overdue in {data.label === "Current work" ? "your current work" : data.label}.</Empty>}
      <More shown={data.items.length} total={data.total} to="/assignments?view=attention"/>
    </>;
  },
  "marking-period": ({ ctx }) => {
    const period = ctx.period;
    if (!period?.configured) return <Empty>No marking periods yet. <NavLink to="/settings#academic-calendar">Add your school's periods in Settings</NavLink> — NORTHSTAR never guesses them.</Empty>;
    const current = period.current;
    const next = period.next ? <p className="dash-fine">Next: {period.next.name} starts {formatLocalDate(period.next.startsOn, "short")}{period.daysUntilNext !== null ? " · in " + period.daysUntilNext + (period.daysUntilNext === 1 ? " day" : " days") : ""}</p> : null;
    if (!current) return <><p className="dash-period-name">Between marking periods</p>{next ?? <p className="dash-fine">No later period is set up.</p>}</>;
    const percent = Math.round((period.progress ?? 0) * 100);
    const work = periodWork(ctx);
    return <>
      <p className="dash-period-name">{current.name}</p>
      <p className="dash-fine">{formatLocalDate(current.startsOn, "short")} – {formatLocalDate(current.endsOn, "short")}</p>
      <div className="dash-bar dash-period-bar" role="progressbar" aria-label={current.name + " progress"} aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent}><i style={{ width: percent + "%" }}/></div>
      <p className="dash-fine"><b>{period.daysRemaining}</b> {period.daysRemaining === 1 ? "day" : "days"} left, including today · {percent}% through</p>
      {work && <p className="dash-fine dash-period-work">{work.total ? <><b>{work.finished}</b> of {work.total} finished · <NavLink to="/assignments?view=missing">{work.missing} missing</NavLink> · {work.overdue} overdue · {work.open} still to do</> : "No dated work in this period yet."}</p>}
      {next}
    </>;
  },
  schedule: ({ ctx, config, showSources }) => {
    const { items, total } = scheduleItems(ctx, str(config.range, "two-days"), config.deadlines !== false, num(config.limit, 5));
    if (!items.length) return <Empty>Nothing scheduled {config.range === "today" ? "for the rest of today" : config.range === "week" ? "in the next 7 days" : "today or tomorrow"}.</Empty>;
    return <><ul className="dash-list">{items.map(item => <ItemRow key={item.key} item={item} ctx={ctx} showSources={showSources}/>)}</ul><More shown={items.length} total={total} to="/calendar?view=agenda"/></>;
  },
  week: ({ ctx, config }) => <div className="dash-week">{weekDays(ctx, str(config.course, "all")).map((day, index) => <div key={day.date} className={index === 0 ? "is-today" : ""}>
    <span><b>{fmtKey(day.date, { weekday: "short" })}</b><small>{fmtKey(day.date, { day: "numeric" })}</small></span>
    <ul>{day.items.slice(0, 3).map(item => <li key={item.key} className={"kind-" + item.kind}>{item.title}</li>)}</ul>{day.items.length > 3 && <small className="dash-more-count">+{day.items.length - 3}</small>}
  </div>)}</div>,
  month: ({ ctx }) => {
    const month = monthDays(ctx);
    return <div className="dash-month"><b>{fmtKey(month.month + "-01", { month: "long", year: "numeric" })}</b><div role="grid" aria-label="This month">{["S", "M", "T", "W", "T", "F", "S"].map((day, index) => <span key={index} className="dash-month-head" aria-hidden="true">{day}</span>)}
      {month.days.map(day => <NavLink key={day.date} to={"/calendar?view=day&date=" + day.date} role="gridcell" className={(day.inMonth ? "" : "is-out ") + (day.date === month.today ? "is-today" : "")} aria-label={fmtKey(day.date, { month: "long", day: "numeric" }) + ": " + day.count + " item" + (day.count === 1 ? "" : "s")}>
        {+day.date.slice(8)}{day.count > 0 && <i className={day.exams ? "dot-exam" : day.deadlines ? "dot-deadline" : "dot-event"} aria-hidden="true"/>}</NavLink>)}</div></div>;
  },
  deadlines: ({ ctx, config, showSources }) => {
    const rows = deadlineList(ctx, str(config.course, "all"), num(config.limit, 6));
    if (!rows.length) return <Empty>No upcoming deadlines.</Empty>;
    return <ul className="dash-list">{rows.map(item => <ItemRow key={item.key} item={item} ctx={ctx} showSources={showSources}/>)}</ul>;
  },
  priorities: ({ ctx, config }) => {
    const rows = priorityQueue(ctx, str(config.course, "all"), num(config.limit, 5));
    if (!rows.length) return <Empty>No open work. You are all caught up.</Empty>;
    return <ul className="dash-list">{rows.map(row => <li key={row.id} className={"dash-row flag-" + row.flag}><i aria-hidden="true"/><span><b><NavLink to={"/assignments/" + row.id}>{row.title}</NavLink></b><small>{row.courseCode} · {row.dueAt ? "Due " + fmtDay(Date.parse(row.dueAt), ctx.timeZone) : "No official due date"} · {row.state}</small></span>
      <RowStatus ctx={ctx} id={row.id} fallback={<em className={"dash-flag flag-" + row.flag}>{{ missing: "MISSING", overdue: "OVERDUE", today: "DUE TODAY", high: "HIGH", next: "UP NEXT" }[row.flag]}</em>}/></li>)}</ul>;
  },
  "upcoming-work": ({ ctx, config, showSources }) => {
    const rows = upcomingWork(ctx, str(config.course, "all"), num(config.limit, 6));
    if (!rows.length) return <Empty>No open assignments.</Empty>;
    return <ul className="dash-list">{rows.map(row => <li key={row.id} className={"dash-row flag-" + row.flag}><i aria-hidden="true"/><span><b><NavLink to={"/assignments/" + row.id}>{row.title}</NavLink></b><small>{row.courseCode} · {row.dueAt ? relative(Date.parse(row.dueAt), ctx.now) : "No official due date"}{row.targetAt ? " · your target " + fmtDay(Date.parse(row.targetAt), ctx.timeZone) : ""}</small></span><RowStatus ctx={ctx} id={row.id}/><Source source={row.source} show={showSources}/></li>)}</ul>;
  },
  checklist: ({ config, update }) => {
    const items = (Array.isArray(config.items) ? config.items : []) as ListItem[];
    if (!items.length) return <Empty>Add items in this widget's settings.</Empty>;
    const done = items.filter(item => item.done).length;
    return <><small className="dash-fine">{done} of {items.length} done · personal, not a Canvas assignment</small><ul className="dash-checklist">{items.map(item => <li key={item.id}>
      <button type="button" role="checkbox" aria-checked={item.done === true} className={item.done ? "is-done" : ""} onClick={() => update({ items: items.map(entry => entry.id === item.id ? { ...entry, done: !entry.done } : entry) })}><span aria-hidden="true">{item.done && <Check size={12}/>}</span>{item.text}</button></li>)}</ul></>;
  },
  "study-queue": ({ ctx, config }) => {
    const queue = studyQueue(ctx, str(config.course, "all"), num(config.limit, 4));
    return <div className="dash-metric"><b>{queue.due}</b><small>{queue.total ? "of " + queue.total + " study items due for review" : "No study items yet"}</small>
      {queue.next.length > 0 && <ul className="dash-mini">{queue.next.map(card => <li key={card.id}>{card.prompt}</li>)}</ul>}<NavLink to="/study">Open Study Lab <ArrowUpRight size={12}/></NavLink></div>;
  },
  "progress-chart": ({ ctx }) => {
    const rows = courseRows(ctx, "active");
    if (!rows.length) return <Empty>No active courses.</Empty>;
    return <ul className="dash-hbars">{rows.map(row => <li key={row.id}><span>{row.code}</span><span className="dash-bar"><i style={{ width: (row.total ? row.progress : 0) + "%" }}/></span><b>{row.total ? row.progress + "%" : "—"}</b></li>)}<li className="dash-fine">Derived from assignments; not a grade.</li></ul>;
  },
  "deadline-chart": ({ ctx, config }) => {
    const days = deadlineChart(ctx, Number(config.days) || 7, str(config.course, "all"));
    const max = Math.max(1, ...days.map(day => day.deadlines + day.events));
    return <div className="dash-chart"><div className="dash-bars stacked" role="img" aria-label={"Deadlines and events per day: " + days.map(day => fmtKey(day.date, { month: "short", day: "numeric" }) + " " + day.deadlines + " deadlines, " + day.events + " events").join("; ")}>
      {days.map(day => <span key={day.date}><i className="bar-events" style={{ height: day.events / max * 100 + "%" }}/><i className="bar-deadlines" style={{ height: day.deadlines / max * 100 + "%" }}/><small>{days.length > 7 ? fmtKey(day.date, { day: "numeric" }) : fmtKey(day.date, { weekday: "short" })}</small></span>)}</div>
      <small className="dash-legend"><i className="bar-deadlines"/> Deadlines <i className="bar-events"/> Events</small></div>;
  },
  "status-ring": ({ ctx, config }) => {
    const status = statusBreakdown(ctx, str(config.course, "all"));
    const percent = status.total ? Math.round(status.finished / status.total * 100) : null;
    return <div className="dash-progress"><Ring percent={percent} label="Finished"/><div><small>{status.finished} finished</small><small>{status.attention} need attention</small><small>{status.open} open</small></div></div>;
  },
  note: ({ config }) => str(config.text).trim() ? <p className="dash-note">{str(config.text)}</p> : <Empty>Write a note in this widget's settings.</Empty>,
  message: ({ config }) => <p className={"dash-message tone-" + str(config.tone, "calm")}>{str(config.text) || "Add a message in this widget's settings."}</p>,
  "custom-list": ({ config }) => {
    const items = (Array.isArray(config.items) ? config.items : []) as ListItem[];
    if (!items.length) return <Empty>Add items in this widget's settings.</Empty>;
    return <ul className="dash-mini">{items.map(item => <li key={item.id}>{item.url && safeExternalUrl(item.url) ? <a href={safeExternalUrl(item.url)!} target="_blank" rel="noopener noreferrer">{item.text} <ArrowUpRight size={11}/></a> : item.text}</li>)}</ul>;
  },
  resources: ({ ctx, config, showSources }) => {
    const list = resourceRows(ctx, str(config.course, "all"), num(config.limit, 6));
    if (!list.rows.length) return <Empty>No resources for this selection.</Empty>;
    return <><ul className="dash-list">{list.rows.map(row => <li key={row.id} className="dash-row"><span><b>{row.title}</b><small>{row.courseCode} · {row.type}</small></span><Source source={row.source} show={showSources}/></li>)}</ul><More shown={list.rows.length} total={list.total} to="/resources"/></>;
  },
  reminders: ({ ctx, config, showSources }) => {
    const rows = reminderItems(ctx, num(config.limit, 4));
    if (!rows.length) return <Empty>No reminders right now.</Empty>;
    return <ul className="dash-list">{rows.map(({ item, due }) => <li key={item.key} className={"dash-row" + (due ? " is-attention" : "")}><span><b>{item.title}</b><small>{due ? "Starts " + relative(item.start, ctx.now) : fmtDay(item.start, ctx.timeZone) + " · " + fmtTime(item.start, ctx.timeZone)}</small></span><Source source={item.source} show={showSources}/></li>)}</ul>;
  },
  "quick-links": ({ ctx }) => {
    const canvas = ctx.view.courses.flatMap(course => { const url = safeExternalUrl(ctx.index.courses.get(course.id)?.record.fields.htmlUrl ?? null); return url ? [{ id: course.id, code: course.code, url }] : []; });
    return <ul className="dash-links">{[["Calendar", "/calendar"], ["Resources", "/resources"], ["Study Lab", "/study"], ["Gradebook", "/gradebook"]].map(([label, to]) => <li key={to}><NavLink to={to}>{label}<ArrowUpRight size={12}/></NavLink></li>)}
      {canvas.slice(0, 4).map(link => <li key={link.id}><a href={link.url} target="_blank" rel="noopener noreferrer">{link.code} in Canvas<ArrowUpRight size={12}/></a></li>)}</ul>;
  },
  countdown: ({ ctx, config, showSources }) => {
    const target = countdownTarget(ctx, config);
    if (!target) return <Empty>{config.target === "custom" ? "Choose a date in this widget's settings." : config.target === "next-exam" ? "No upcoming exam. Mark an event as Exam in the calendar." : "Nothing to count down to."}</Empty>;
    const days = Math.max(0, Math.floor((target.at - ctx.now) / 86_400_000));
    const hours = Math.max(0, Math.floor((target.at - ctx.now) % 86_400_000 / 3_600_000));
    return <div className="dash-countdown"><b>{days}</b><span>{days === 1 ? "day" : "days"}{days < 2 ? " " + hours + " h" : ""}</span><small>{target.label}{target.courseCode ? " · " + target.courseCode : ""}</small><small>{fmtDay(target.at, ctx.timeZone)}{target.allDay ? "" : " · " + fmtTime(target.at, ctx.timeZone)}</small><Source source={target.source} show={showSources}/></div>;
  },
  milestones: ({ ctx, config }) => {
    const rows = milestoneRows(ctx, num(config.limit, 5));
    if (!rows.length) return <Empty>No upcoming milestones.</Empty>;
    return <ul className="dash-list">{rows.map(row => <li key={row.key} className="dash-row"><span><b>{row.label}</b><small>{row.detail} · {fmtDay(row.at, ctx.timeZone)} · {relative(row.at, ctx.now)}</small></span></li>)}</ul>;
  },
  today: ({ ctx }) => {
    const term = termProgress(ctx);
    return <div className="dash-today"><b>{new Intl.DateTimeFormat("en-US", { timeZone: ctx.timeZone, weekday: "long" }).format(ctx.now)}</b><span>{new Intl.DateTimeFormat("en-US", { timeZone: ctx.timeZone, month: "long", day: "numeric" }).format(ctx.now)}</span>
      <small>{term.name}{term.percent === null ? "" : " · " + term.percent + "% through"}</small>{term.percent !== null && <span className="dash-bar"><i style={{ width: term.percent + "%" }}/></span>}<small className="dash-fine">{ctx.timeZone}</small></div>;
  },
  "custom-metric": ({ ctx, config }) => {
    const metric = customMetric(ctx, config);
    if (config.display === "list") return metric.rows.length ? <ul className="dash-mini">{metric.rows.slice(0, 6).map((row, index) => <li key={index}>{row}</li>)}{metric.rows.length > 6 && <li>+{metric.rows.length - 6} more</li>}</ul> : <Empty>Nothing matches.</Empty>;
    return <div className="dash-metric"><b>{metric.value}</b><small>{({ "open-work": "open assignments", attention: "need attention", deadlines: "deadlines", events: "events", "study-due": "study items due", resources: "resources" } as Record<string, string>)[str(config.source)] ?? "items"}{config.source === "deadlines" || config.source === "events" ? " in " + ({ "1": "today", "7": "7 days", "14": "14 days", "30": "30 days" } as Record<string, string>)[str(config.window, "7")] : ""}</small></div>;
  },
  services: ({ ctx }) => <ServicesCard ctx={ctx}/>,
  device: () => <DeviceCard/>,
  "class-now": ({ config }) => <ClassNowCard config={config}/>,
  "class-next": ({ config }) => <ClassNowCard config={config} nextOnly/>,
  "school-today": ({ ctx, config }) => <SchoolTodayCard ctx={ctx} config={config}/>,
  timetable: ({ config }) => <TimetableCard config={config}/>,
  "ab-day": () => <AbDayCard/>,
  "school-countdown": ({ config }) => <SchoolCountdownCard config={config}/>,
  "school-progress": () => <SchoolProgressCard/>,
  "daily-plan": ({ ctx }) => <DailyPlanCard ctx={ctx}/>,
  "planner-tasks": ({ config }) => <TasksCard config={config}/>,
  "focus-today": () => <FocusCard/>,
  "workload-forecast": ({ ctx, config }) => <WorkloadForecastCard ctx={ctx} config={config}/>,
  "grade-goals": ({ ctx }) => <GradeGoalsCard ctx={ctx}/>,
  "exam-prep": ({ ctx, config, showSources }) => {
    const exams = examReadiness(ctx, num(config.limit, 3));
    if (!exams.length) return <Empty>No upcoming exams. In the calendar, set an event's type to Exam to track it here.</Empty>;
    return <ul className="dash-list">{exams.map(exam => <li key={exam.key} className="dash-exam"><span><b>{exam.title}</b><small>{exam.courseCode ?? "No course"} · {fmtDay(exam.at, ctx.timeZone)} · {relative(exam.at, ctx.now)}</small></span>
      <span className="dash-exam-ready"><span className="dash-bar"><i style={{ width: (exam.cards ? Math.round(exam.reviewed / exam.cards * 100) : 0) + "%" }}/></span><small>{exam.cards ? exam.reviewed + " of " + exam.cards + " study items reviewed" : "No study items for this course"}</small></span><Source source={exam.source} show={showSources}/></li>)}</ul>;
  },
};

export function WidgetBody(props: WidgetBodyProps & { type: string }) {
  const render = bodies[props.type];
  // Source labels follow the dashboard preference, and a widget may switch its own off.
  return render ? <>{render({ ...props, showSources: props.showSources && props.config.showSources !== false })}</> : null;
}
export const hasRenderer = (type: string) => type in bodies;

/** One failing widget never takes the dashboard down: it shows its own error and the rest keep working. */
export class WidgetBoundary extends Component<{ children: ReactNode; name: string; resetKey: string }, { failed: boolean; key: string }> {
  state = { failed: false, key: this.props.resetKey };
  static getDerivedStateFromError() { return { failed: true }; }
  static getDerivedStateFromProps(props: { resetKey: string }, state: { failed: boolean; key: string }) { return props.resetKey !== state.key ? { failed: false, key: props.resetKey } : null; }
  render() {
    return this.state.failed ? <div className="dash-error" role="status"><b>{this.props.name} could not be shown.</b><small>Its data may be incomplete. The rest of your dashboard and your layout are unaffected.</small><button type="button" className="quiet-action" onClick={() => this.setState({ failed: false })}>Try again</button></div> : this.props.children;
  }
}
