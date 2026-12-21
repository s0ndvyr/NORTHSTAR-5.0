import { useState } from "react";
import { NavLink } from "react-router-dom";
import { useWorkload } from "../personal/useWorkload";
import { usePlanner } from "../personal/PersonalProvider";
import { EFFORTS, type Effort } from "../../domain/planner";
import type { ForecastRange } from "../../domain/workload-forecast";

const EFFORT_SHORT: Record<Effort, string> = { light: "Light", moderate: "Moderate", heavy: "Heavy" };
const dayName = (date: string, options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("en-US", { ...options, timeZone: "UTC" }).format(new Date(date + "T12:00:00Z"));
const LEVEL_TEXT = { free: "Nothing due", light: "Light", busy: "Busy", heavy: "Heavy" } as const;

/**
 * 5.0.7 workload forecast (§7): ranges from today to the rest of the marking period, a day-by-day heat strip and the work
 * behind each day, with your effort estimate on each item. Missing and overdue work is outstanding now and is never
 * spread across future days. Effort estimates are yours, stored in NORTHSTAR, and never sent to Canvas.
 */
export function WorkloadSection() {
  const f = useWorkload();
  const planner = usePlanner();
  const [rangeId, setRangeId] = useState<ForecastRange["id"]>("7");
  const range = f.ranges.find(r => r.id === rangeId) ?? f.ranges[2];
  const days = f.days.filter(d => d.date <= range.to);
  const [picked, setPicked] = useState<string | null>(null);
  const shown = days.find(d => d.date === picked) ?? range.busiest ?? null;
  const setEffort = (id: string, value: Effort) => planner.update(current => {
    const next = { ...current.effort };
    if (next[id] === value) delete next[id]; else next[id] = value;
    return { ...current, effort: next };
  });
  return <section className="panel planner-workload" aria-labelledby="workload-title"><div className="panel-head"><div><span className="eyebrow">WORKLOAD · YOUR ESTIMATES</span><h3 id="workload-title">What’s coming</h3></div>
    <span className="segmented" role="group" aria-label="Forecast range">{f.ranges.map(r => <button key={r.id} type="button" className={r.id === range.id ? "active" : ""} aria-pressed={r.id === range.id} onClick={() => { setRangeId(r.id); setPicked(null); }}>{r.id === "period" ? "Marking period" : r.label.replace("Next ", "")}</button>)}</span></div>
    <p className="planner-workload-sum"><b>{range.due}</b> due {range.label.toLowerCase()}{range.busiest ? <> · busiest <b>{dayName(range.busiest.date, { weekday: "short", month: "short", day: "numeric" })}</b></> : null}
      {(f.missingNow > 0 || f.overdueNow > 0) && <> · outstanding now: <NavLink to="/assignments?view=missing">{f.missingNow} missing</NavLink>, {f.overdueNow} overdue</>}</p>
    <div className={"planner-heat" + (days.length > 14 ? " is-long" : "")} role="group" aria-label="Days in this range">{days.map(d => <button key={d.date} type="button" className={"lvl-" + d.level + (shown?.date === d.date ? " is-picked" : "")} aria-pressed={shown?.date === d.date}
      aria-label={`${dayName(d.date, { weekday: "long", month: "long", day: "numeric" })}: ${d.due.length} due${d.exams.length ? `, ${d.exams.length} test${d.exams.length > 1 ? "s" : ""}` : ""}, ${LEVEL_TEXT[d.level].toLowerCase()}`}
      onClick={() => setPicked(d.date)}><small>{dayName(d.date, { weekday: "narrow" })}</small><b>{Number(d.date.slice(8))}</b>{d.due.length + d.exams.length > 0 && <i>{d.due.length + d.exams.length}</i>}</button>)}</div>
    {shown ? <div className="planner-workload-day"><h4>{dayName(shown.date, { weekday: "long", month: "short", day: "numeric" })} · {LEVEL_TEXT[shown.level]}</h4>
      {shown.exams.map(exam => <p key={exam.title} className="planner-workload-exam"><b>Test</b> {exam.title}</p>)}
      {shown.due.length ? <ul>{shown.due.map(item => { const value = planner.document.effort[item.assignment.id]; return <li key={item.assignment.id}>
        <span><NavLink to={`/assignments/${item.assignment.id}`}>{item.assignment.title}</NavLink><small>{item.course?.code ?? ""}{item.assignment.source === "canvas" ? " · due date from Canvas" : ""}</small></span>
        <span className="segmented effort-mini" role="group" aria-label={`Your effort estimate for ${item.assignment.title}`}>{EFFORTS.map(e => <button key={e} type="button" className={value === e ? "active" : ""} aria-pressed={value === e} onClick={() => setEffort(item.assignment.id, e)}>{EFFORT_SHORT[e]}</button>)}</span>
      </li>; })}</ul> : !shown.exams.length && <p className="dash-empty">Nothing due this day.</p>}</div>
      : <p className="dash-empty">Nothing due {range.label.toLowerCase()}.</p>}
    {range.byCourse.length > 0 && <ul className="planner-workload-courses" aria-label="By course">{range.byCourse.map(c => <li key={c.courseId}><span>{c.name}</span><i style={{ width: `${Math.min(100, (c.load / Math.max(1, range.byCourse[0].load)) * 100)}%` }}/><small>{c.due} due</small></li>)}</ul>}
    <p className="editor-hint">Each item counts by your estimate (light 1, moderate 2, heavy 3; not rated counts as light{f.unratedTotal ? `, ${f.unratedTotal} not rated yet` : ""}); a test counts 3. A count of what is due, not a prediction. Missing and overdue work is listed separately.</p>
  </section>;
}
