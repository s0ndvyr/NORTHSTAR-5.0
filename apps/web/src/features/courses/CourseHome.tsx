import { useMemo, useState } from "react";
import { NavLink } from "react-router-dom";
import { ArrowUpRight } from "lucide-react";
import "./course-home.css";
import type { AcademicCourse } from "../../domain/academic";
import { coursePicture } from "../../domain/grade-inputs";
import { minuteLabel } from "../../domain/day-plan";
import { courseMeetings } from "../../domain/school-schedule";
import { localTimeZone } from "../../domain/timezone";
import { useProjectionIndex } from "../../provider/useProviderStore";
import { useAcademic } from "../academic-context";
import { useAcademicPeriod } from "../academic-period";
import { usePlanner, useSchedule } from "../personal/PersonalProvider";

/**
 * 5.0.7 course homepage (§12): where the course sits in your A/B schedule, its official grade beside your goal, and what
 * has happened in it recently. Official values come from Canvas (or demo data) and say so; schedule, goal and activity
 * of your own are NORTHSTAR's. Nothing here writes to Canvas.
 */
export function CourseHome({ course }: { course: AcademicCourse }) {
  return <div className="course-home">
    <CourseSchedulePanel course={course}/>
    <CourseGradePanel course={course}/>
    <CourseActivityPanel course={course}/>
  </div>;
}

const dateText = (instant: number, options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("en-US", options).format(new Date(instant));

function CourseSchedulePanel({ course }: { course: AcademicCourse }) {
  const { document: schedule } = useSchedule();
  const period = useAcademicPeriod();
  const { byDay, next } = useMemo(() => courseMeetings(schedule, course.id, period.resolved.today, period.now, schedule.timeZone || localTimeZone()), [schedule, course.id, period.resolved.today, period.now]);
  return <section className="panel course-home-schedule" aria-labelledby="course-schedule-title"><div className="panel-head"><div><span className="eyebrow">YOUR SCHOOL SCHEDULE</span><h3 id="course-schedule-title">When it meets</h3></div><NavLink to="/schedule">Schedule <ArrowUpRight size={13}/></NavLink></div>
    {byDay.length ? <ul className="course-meetings">{byDay.map(entry => entry.periods.map(p => <li key={entry.label + p.id}><b>{entry.label} day</b><span>{minuteLabel(Number(p.start.slice(0, 2)) * 60 + Number(p.start.slice(3)))}–{minuteLabel(Number(p.end.slice(0, 2)) * 60 + Number(p.end.slice(3)))}</span><small>{[p.name, p.room ? "Room " + p.room : "", p.teacher || course.instructor].filter(Boolean).join(" · ")}</small></li>))}</ul>
      : <p className="empty-inline">{schedule.rotation ? "This course is not in your bell schedules yet." : "Your school schedule is not set up yet."} <NavLink to="/schedule">{schedule.rotation ? "Add it to a period" : "Set it up"}</NavLink></p>}
    {next && <p className="course-next-meeting">Next class: <b>{dateText(next.start, { weekday: "long", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}</b>{next.label ? ` · ${next.label} day` : ""}{next.room ? ` · Room ${next.room}` : ""}</p>}
  </section>;
}

function CourseGradePanel({ course }: { course: AcademicCourse }) {
  const { view } = useAcademic();
  const index = useProjectionIndex();
  const { document: planner } = usePlanner();
  const picture = useMemo(() => coursePicture(view, index, course.id), [view, index, course.id]);
  const goal = planner.goals[course.id];
  const needed = goal && picture.scenario ? picture.scenario.needed(goal.target) : null;
  const neededText = !goal ? null : !needed ? "Not enough graded and remaining work to estimate." : !("reason" in needed) ? `About ${Math.round(needed.value)}% needed on the remaining work.`
    : needed.reason === "secured" ? "Reached on current work, if the rest is not lower." : needed.reason === "unreachable" ? "Out of reach on the remaining points." : needed.reason === "no-remaining" ? "No remaining work is listed." : "Not enough data to estimate.";
  const official = picture.official ? picture.official.grade ?? (picture.official.score !== null ? picture.official.score + "%" : null) : null;
  return <section className="panel course-home-grade" aria-labelledby="course-grade-title"><div className="panel-head"><div><span className="eyebrow">GRADE · OFFICIAL AND YOURS</span><h3 id="course-grade-title">Where you stand</h3></div><NavLink to={`/courses/${encodeURIComponent(course.id)}/grades`}>Grades <ArrowUpRight size={13}/></NavLink></div>
    <div className="course-grade-row"><span><small>{course.source === "demo" ? "Official (demo data)" : "Official (Canvas)"}</small><b>{official ?? "Not available"}</b></span><span><small>Your target</small><b>{goal ? goal.target + "%" : "—"}</b></span>
      {picture.scenario && <span><small>From graded work <em className="grade-goal-tag">ESTIMATE</em></small><b>{picture.scenario.computedNow !== null ? Math.round(picture.scenario.computedNow * 10) / 10 + "%" : "—"}</b></span>}</div>
    {neededText && <p className="editor-hint"><em className="grade-goal-tag">SCENARIO</em> {neededText}</p>}
    {!goal && <NavLink className="text-link" to="/gradebook#goals">Set a target in the Gradebook</NavLink>}
  </section>;
}

type Activity = { at: number; who: "official" | "yours"; source: "canvas" | "demo" | "northstar"; text: string; href?: string };
const SOURCE_TAG = { canvas: "CANVAS", demo: "DEMO", northstar: "YOURS" } as const;

function CourseActivityPanel({ course }: { course: AcademicCourse }) {
  const { view } = useAcademic();
  const period = useAcademicPeriod();
  const { document: planner } = usePlanner();
  const [who, setWho] = useState<"all" | "official" | "yours">("all");
  const [order, setOrder] = useState<"newest" | "oldest">("newest");
  const all = useMemo(() => {
    const since = period.now - 60 * 86_400_000;
    const list: Activity[] = [];
    const official: Pick<Activity, "who" | "source"> = course.source === "canvas" || course.source === "demo" ? { who: "official", source: course.source } : { who: "yours", source: "northstar" };
    for (const item of period.coursework.filter(entry => entry.assignment.courseId === course.id)) {
      const href = `/assignments/${item.assignment.id}`;
      if (item.facts.dueChange) list.push({ at: Date.parse(item.facts.dueChange.at), ...official, text: `Due date changed: ${item.assignment.title}`, href });
      else if (item.facts.updatedAt && course.source === "canvas") list.push({ at: Date.parse(item.facts.updatedAt), ...official, text: `Updated in Canvas: ${item.assignment.title}`, href });
      if (item.facts.submittedAt) list.push({ at: Date.parse(item.facts.submittedAt), ...official, text: `Submitted: ${item.assignment.title}`, href });
    }
    for (const grade of (view.gradeItems ?? []).filter(g => g.courseId === course.id && g.gradedAt && g.status === "graded")) {
      list.push({ at: Date.parse(grade.gradedAt!), who: grade.source === "northstar" ? "yours" : "official", source: grade.source, text: `Graded: ${grade.title}${grade.score !== null ? ` · ${grade.score}/${grade.pointsPossible}` : ""}`, href: grade.assignmentId ? `/assignments/${grade.assignmentId}` : undefined });
    }
    const courseOf = (assignmentId?: string) => assignmentId ? view.assignments.find(a => a.id === assignmentId)?.courseId : undefined;
    for (const task of planner.tasks.filter(t => t.courseId === course.id || courseOf(t.assignmentId) === course.id)) {
      list.push({ at: Date.parse(task.createdAt), who: "yours", source: "northstar", text: `${task.kind === "note" ? "Note" : "Task"} added: ${task.title}` });
      if (task.done && task.doneAt) list.push({ at: Date.parse(task.doneAt), who: "yours", source: "northstar", text: `Task done: ${task.title}` });
    }
    for (const focus of planner.focus.filter(f => f.courseId === course.id || courseOf(f.assignmentId) === course.id)) list.push({ at: Date.parse(focus.startedAt), who: "yours", source: "northstar", text: `Focused ${focus.minutes} min${focus.label ? `: ${focus.label}` : ""}` });
    for (const event of (view.events ?? []).filter(e => e.kind === "study" && e.courseId === course.id && Date.parse(e.startsAt) <= period.now)) list.push({ at: Date.parse(event.startsAt), who: "yours", source: "northstar", text: `Study session: ${event.title}` });
    return list.filter(entry => Number.isFinite(entry.at) && entry.at >= since && entry.at <= period.now + 60_000);
  }, [period.coursework, period.now, view.gradeItems, view.assignments, view.events, planner.tasks, planner.focus, course.id, course.source]);
  const shown = all.filter(entry => who === "all" || entry.who === who).sort((a, b) => order === "newest" ? b.at - a.at : a.at - b.at).slice(0, 15);
  return <section className="panel course-home-activity" aria-labelledby="course-activity-title"><div className="panel-head"><div><span className="eyebrow">LAST 60 DAYS</span><h3 id="course-activity-title">Activity</h3></div>
    <span className="course-activity-controls"><span className="segmented" role="group" aria-label="Show activity from">{(["all", "official", "yours"] as const).map(id => <button key={id} type="button" className={who === id ? "active" : ""} aria-pressed={who === id} onClick={() => setWho(id)}>{id === "all" ? "All" : id === "official" ? "Official" : "Yours"}</button>)}</span>
      <label className="filter-control"><select aria-label="Order activity" value={order} onChange={event => setOrder(event.target.value as "newest" | "oldest")}><option value="newest">Newest first</option><option value="oldest">Oldest first</option></select></label></span></div>
    {shown.length ? <ol className="course-activity">{shown.map((entry, i) => <li key={i} className={"by-" + entry.source}><time dateTime={new Date(entry.at).toISOString()}>{dateText(entry.at, { month: "short", day: "numeric" })}</time><span>{entry.href ? <NavLink to={entry.href}>{entry.text}</NavLink> : entry.text}</span><small>{SOURCE_TAG[entry.source]}</small></li>)}</ol>
      : <p className="empty-inline">No activity in the last 60 days{who !== "all" ? " from " + (who === "official" ? "official records" : "you") : ""}.</p>}
  </section>;
}
