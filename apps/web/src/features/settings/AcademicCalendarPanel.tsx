import { useEffect, useMemo, useRef, useState } from "react";
import { useLocation } from "react-router-dom";
import { CalendarRange, Plus, Save, Trash2 } from "lucide-react";
import { calendarProblems, LIMITS, periodsFromTerms, suggestPeriods, type MarkingPeriod, type PeriodPattern } from "../../domain/marking-periods";
import { formatLocalDate } from "../../domain/coursework";
import { useAcademicPeriod } from "../academic-period";

/**
 * Settings › Academic calendar (5.0.6.3 §3). The student enters, imports or accepts a suggestion for their marking
 * periods, checks every date, and saves. NORTHSTAR never saves dates the student has not seen: suggestions and Canvas
 * terms only fill the editor. Saving never changes coursework or Canvas; it only changes how work is grouped and counted.
 */
const SAVE_MESSAGES: Record<string, string> = {
  "newer-elsewhere": "Another NORTHSTAR tab saved newer periods; they are shown now. Check them and make your change again.",
  future: "These periods were saved by a newer NORTHSTAR and cannot be changed here.",
  unavailable: "Browser storage is not available, so the periods could not be saved.",
  "write-failed": "The periods could not be saved (browser storage refused the change). Nothing was changed.",
};

export function AcademicCalendarPanel() {
  const period = useAcademicPeriod();
  const { calendar, resolved } = period;
  const [yearName, setYearName] = useState(calendar.yearName);
  const [rows, setRows] = useState<MarkingPeriod[]>(calendar.periods);
  const [message, setMessage] = useState("");
  const [pattern, setPattern] = useState<PeriodPattern>("quarters");
  const [yearStart, setYearStart] = useState("");
  const [yearEnd, setYearEnd] = useState("");
  const panel = useRef<HTMLElement>(null);
  const location = useLocation();
  // Another tab (or a save here) changed the stored calendar: show it.
  useEffect(() => { setYearName(calendar.yearName); setRows(calendar.periods); }, [calendar]);
  useEffect(() => { if (location.hash === "#academic-calendar") panel.current?.scrollIntoView({ block: "start" }); }, [location.hash]);

  const problems = useMemo(() => calendarProblems(rows), [rows]);
  const dirty = yearName !== calendar.yearName || JSON.stringify(rows) !== JSON.stringify(calendar.periods);
  const readOnly = period.loadStatus === "future";
  const update = (index: number, patch: Partial<MarkingPeriod>) => setRows(current => current.map((row, at) => at === index ? { ...row, ...patch } : row));
  const replaceRows = (next: MarkingPeriod[], note: string) => {
    if (rows.length && !window.confirm("Replace the periods in the editor? Nothing is saved until you choose Save periods.")) return;
    setRows(next); setMessage(note);
  };
  const usedIds = new Set(rows.map(row => row.id));
  const addRow = () => {
    let n = rows.length + 1; while (usedIds.has("mp-" + n)) n += 1;
    setRows([...rows, { id: "mp-" + n, name: "Marking Period " + (rows.length + 1), startsOn: "", endsOn: "" }]);
  };
  const save = () => {
    const result = period.save({ ...calendar, yearName: yearName.trim().slice(0, LIMITS.name), periods: rows.map(row => ({ ...row, name: row.name.trim() })), source: rows.every(row => row.id.startsWith("term-")) && rows.length ? "canvas-terms" : "owner" });
    setMessage(result.ok ? "Marking periods saved. Every page now uses them." : SAVE_MESSAGES[result.reason]);
  };
  const clear = () => {
    if (!window.confirm("Remove all marking periods? Your coursework is not changed; NORTHSTAR goes back to using your current term.")) return;
    const result = period.save({ ...calendar, periods: [] });
    setMessage(result.ok ? "Marking periods removed." : SAVE_MESSAGES[result.reason]);
  };
  const datedTerms = period.canvasTerms.filter(term => term.startsAt && term.endsAt);

  return <section ref={panel} id="academic-calendar" className="panel settings-panel academic-calendar-panel" aria-labelledby="academic-calendar-title">
    <div><span className="eyebrow">YOUR SCHOOL'S CALENDAR</span><b id="academic-calendar-title">Marking periods</b>
      <small>Your school's marking periods, semesters or terms. NORTHSTAR uses them to decide what is current, to count missing work per period and to show your progress. Enter the dates from your school's calendar; NORTHSTAR never invents them and never changes Canvas.</small>
      <p className="calendar-status" role="status">{!resolved.configured ? "Not set up yet — current work is based on your current term." : resolved.current ? `Now: ${resolved.current.name}, until ${formatLocalDate(resolved.current.endsOn, "short")} (${resolved.daysRemaining} days left).` : resolved.next ? `Between periods. ${resolved.next.name} starts ${formatLocalDate(resolved.next.startsOn, "short")}.` : "All saved periods have ended. Add the new year's periods."}</p>
      {period.problems.map(problem => <p key={problem} className="calendar-problem" role="alert">{problem}</p>)}
    </div>
    <fieldset className="calendar-editor" disabled={readOnly}>
      <label>School year name (optional)<input value={yearName} maxLength={LIMITS.name} onChange={event => setYearName(event.target.value)} placeholder="e.g. 2026–2027"/></label>
      <ol className="period-rows">{rows.map((row, index) => <li key={row.id} className="period-row">
        <label>Period {index + 1} name<input value={row.name} maxLength={LIMITS.name} onChange={event => update(index, { name: event.target.value })}/></label>
        <label>Starts<input type="date" aria-label={`Period ${index + 1} starts`} value={row.startsOn} onChange={event => update(index, { startsOn: event.target.value })}/></label>
        <label>Ends<input type="date" aria-label={`Period ${index + 1} ends`} value={row.endsOn} onChange={event => update(index, { endsOn: event.target.value })}/></label>
        <button type="button" className="icon-action" aria-label={`Remove period ${index + 1}`} onClick={() => setRows(rows.filter((_, at) => at !== index))}><Trash2 size={14}/></button>
      </li>)}</ol>
      {rows.length < LIMITS.periods && <button type="button" className="quiet-action" onClick={addRow}><Plus size={13}/> Add period</button>}
      <details className="calendar-helpers"><summary>Start from a suggestion or from Canvas</summary>
        <div className="calendar-suggest">
          <label>First day of school<input type="date" value={yearStart} onChange={event => setYearStart(event.target.value)}/></label>
          <label>Last day of school<input type="date" value={yearEnd} onChange={event => setYearEnd(event.target.value)}/></label>
          <label>Split into<select value={pattern} onChange={event => setPattern(event.target.value as PeriodPattern)}><option value="quarters">4 marking periods</option><option value="trimesters">3 trimesters</option><option value="semesters">2 semesters</option></select></label>
          <button type="button" className="quiet-action" disabled={!yearStart || !yearEnd || yearEnd <= yearStart} onClick={() => replaceRows(suggestPeriods(pattern, yearStart, yearEnd), "Suggested equal periods filled in. Schools rarely split evenly: check every date against your school calendar before saving.")}><CalendarRange size={13}/> Fill in a suggestion</button>
        </div>
        {datedTerms.length > 0 ? <button type="button" className="quiet-action" onClick={() => replaceRows(periodsFromTerms(datedTerms, period.timeZone).slice(0, LIMITS.periods), "Canvas term dates filled in. Check them before saving; Canvas terms are often longer than marking periods.")}>Use Canvas terms ({datedTerms.length})</button>
          : <small className="field-hint">Canvas has not provided term dates for your courses.</small>}
      </details>
      {problems.length > 0 && rows.length > 0 && <ul className="calendar-problems" aria-label="Problems to fix before saving">{problems.map(problem => <li key={problem}>{problem}</li>)}</ul>}
      <div className="editor-actions">
        {calendar.periods.length > 0 && <button type="button" className="quiet-action" onClick={clear}>Remove all periods</button>}
        {dirty && <button type="button" className="quiet-action" onClick={() => { setYearName(calendar.yearName); setRows(calendar.periods); setMessage(""); }}>Discard changes</button>}
        <button type="button" className="primary-action" disabled={!dirty || problems.length > 0} onClick={save}><Save size={14}/> Save periods</button>
      </div>
    </fieldset>
    {message && <p className="calendar-message" role="status">{message}</p>}
  </section>;
}
