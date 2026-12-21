import { useState } from "react";
import { useAcademic } from "../academic-context";
import { usePlanner } from "../personal/PersonalProvider";
import { useProjectionIndex } from "../../provider/useProviderStore";
import { coursePicture } from "../../domain/grade-inputs";
import { courseState } from "../../domain/course-lifecycle";
import "./grade-goals.css";

/**
 * 5.0.7 grade goals (docs/5.0.7/ACADEMIC-INTELLIGENCE-5.0.7.md §Grade goals). The official grade is Canvas's own current
 * score, shown exactly as reported. A target is the student's own setting (planner, never Canvas). Everything else is a
 * scenario from the points NORTHSTAR can see, always labelled, with its limits named.
 */
export function GradeGoalsSection() {
  const { view } = useAcademic();
  const index = useProjectionIndex();
  const planner = usePlanner();
  const courses = view.courses.filter(course => courseState(course).inActivePlanning);
  const [assumed, setAssumed] = useState<Record<string, number>>({});
  return <section className="panel grade-goals" id="goals" aria-labelledby="goals-title">
    <div className="panel-head"><div><span className="eyebrow">YOURS · SCENARIOS ARE ESTIMATES</span><h3 id="goals-title">Grade goals</h3></div></div>
    <p className="editor-hint">Your target stays in NORTHSTAR and is never sent to Canvas. The official grade is only what Canvas reports. Scenarios use the graded and remaining points NORTHSTAR can see.</p>
    <ul className="grade-goal-list">{courses.map(course => {
      const picture = coursePicture(view, index, course.id);
      const goal = planner.document.goals[course.id];
      const s = picture.scenario;
      const needed = goal && s ? s.needed(goal.target) : null;
      const what = assumed[course.id] ?? 85;
      return <li key={course.id} aria-label={course.name + " grade goal"}>
        <div className="grade-goal-head"><span><b>{course.code}</b><small>{course.name}</small></span>
          <span className="grade-goal-official"><small>Official (Canvas)</small><b>{picture.official ? (picture.official.grade ?? "") + (picture.official.score !== null ? ` ${picture.official.score}%` : "") : "Not available"}</b></span>
          <label className="grade-goal-target"><small>Your target</small><span><input type="number" min={0} max={100} step={1} inputMode="numeric" aria-label={`Target for ${course.code} (percent)`} value={goal?.target ?? ""} placeholder="—"
            onChange={event => { const value = event.target.value === "" ? null : Math.max(0, Math.min(100, Number(event.target.value))); planner.update(current => { const goals = { ...current.goals }; if (value === null || Number.isNaN(value)) delete goals[course.id]; else goals[course.id] = { target: value, note: goals[course.id]?.note ?? "", setAt: new Date().toISOString() }; return { ...current, goals }; }); }}/>%</span></label></div>
        {s ? <div className="grade-goal-scenario">
          <p><span className="grade-goal-tag">SCENARIO</span> {s.basis === "weighted" ? "Weighted by Canvas assignment groups." : "By points."} From graded work: <b>{s.computedNow === null ? "nothing graded yet" : `${s.computedNow.toFixed(1)}%`}</b>{picture.official?.score != null && s.computedNow !== null && Math.abs(picture.official.score - s.computedNow) > 0.5 ? " (differs from Canvas’s official figure, which takes precedence)" : ""}.</p>
          {goal && needed && <p>{"reason" in needed ? (needed.reason === "secured" ? `On the current graded work your ${goal.target}% target is already met.` : needed.reason === "unreachable" ? `Reaching ${goal.target}% would need more than 100% on the remaining points (≈${Math.round(needed.value ?? 0)}%).` : needed.reason === "no-remaining" ? "There are no remaining points NORTHSTAR can see." : "Not enough information.") : <>To reach <b>{goal.target}%</b> you would need about <b>{Math.round(needed.value)}%</b> on the remaining work.</>}</p>}
          <label className="grade-goal-whatif">If I average <input type="range" min={0} max={100} value={what} aria-label={`Assumed average on remaining work in ${course.code}`} onChange={event => setAssumed({ ...assumed, [course.id]: Number(event.target.value) })}/> <b>{what}%</b> on the rest → <b>{s.projected(what) === null ? "—" : `${s.projected(what)!.toFixed(1)}%`}</b></label>
          <small className="grade-goal-limits">{s.limits.join(" ")}</small>
        </div> : <p className="dash-empty">No graded or remaining points yet, so there is no scenario for this course.</p>}
      </li>;
    })}</ul>
  </section>;
}
