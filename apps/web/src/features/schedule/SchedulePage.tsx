import { lazy, Suspense, useMemo, useState } from "react";
import { NavLink } from "react-router-dom";
import { ArrowDown, ArrowUp, CalendarClock, Copy, Plus, Trash2 } from "lucide-react";
import "./schedule.css";
import { useAcademic } from "../academic-context";
import { useSchedule } from "../personal/PersonalProvider";
import { newId } from "../personal/ids";
import { addDays } from "../../domain/marking-periods";
import { localTimeZone } from "../../domain/timezone";
import { dateKeyOf } from "../../domain/timezone";
import {
  EXCEPTION_KIND_LABELS, EXCEPTION_KINDS, PERIOD_KIND_LABELS, PERIOD_KINDS, resolveDay, scheduleProblems, starterRotation,
  type BellTemplate, type ExceptionKind, type ResolvedDay, type SchedulePeriod, type SchoolSchedule,
} from "../../domain/school-schedule";

const ScheduleImport = lazy(() => import("./ScheduleImport").then(module => ({ default: module.ScheduleImport })));
const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const TABS = [["overview", "Overview"], ["rotation", "Rotation"], ["bells", "Bell schedules"], ["exceptions", "Exceptions"], ["import", "Import"]] as const;
type Tab = (typeof TABS)[number][0];
const dayLong = (date: string) => new Intl.DateTimeFormat("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" }).format(new Date(date + "T12:00:00Z"));
const clock = (time: string) => { const [h, m] = time.split(":").map(Number); return `${((h + 11) % 12) + 1}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`; };

/** Describes a resolved day in a few words (rotation day, bell schedule, or why there is no school). */
export function dayHeadline(day: ResolvedDay): string {
  if (!day.schoolDay) return day.reason === "weekend" ? "No school (weekend)" : day.reason === "not-configured" ? "Schedule not set up" : `No school · ${day.exceptions.find(e => e.kind === "closure" || e.kind === "holiday")?.label || (day.reason === "holiday" ? "Holiday" : "Closed")}`;
  const special = day.exceptions.find(e => e.templateId);
  return `${day.label ? day.label + " day" : "School day"}${special ? " · " + (special.label || EXCEPTION_KIND_LABELS[special.kind]) : ""}`;
}

/** The next school dates from a date (for previews and the week view). */
export function upcomingDays(schedule: SchoolSchedule, from: string, count: number): ResolvedDay[] {
  const days: ResolvedDay[] = [];
  for (let i = 0; i < 60 && days.length < count; i++) { const day = resolveDay(schedule, addDays(from, i)); if (day.reason !== "weekend") days.push(day); }
  return days;
}

export function SchedulePage() {
  const saved = useSchedule();
  const { view } = useAcademic();
  const [draft, setDraft] = useState<SchoolSchedule>(saved.document);
  const [tab, setTab] = useState<Tab>("overview");
  const [message, setMessage] = useState("");
  const today = dateKeyOf(Date.now(), saved.document.timeZone || localTimeZone());
  // Content only: a save gives the stored copy a new revision and time, which must not make the page look unsaved.
  const content = (doc: SchoolSchedule) => JSON.stringify({ ...doc, revision: 0, updatedAt: "" });
  const dirty = content(draft) !== content(saved.document);
  const problems = useMemo(() => scheduleProblems(draft), [draft]);
  const change = (next: (current: SchoolSchedule) => SchoolSchedule) => setDraft(current => next(current));
  const save = () => {
    if (problems.length) { setMessage("Fix the problems listed above before saving."); return; }
    setMessage(saved.update(() => draft) ? "Schedule saved on this device." : "");
  };
  const courses = view.courses.filter(course => course.visibility !== "hidden");
  const previewBefore = upcomingDays(saved.document, today, 10), previewAfter = upcomingDays(draft, today, 10);

  return <div className="content workspace-page schedule-page">
    <div className="page-intro page-intro-row"><div><div className="eyebrow"><i/> SCHOOL SCHEDULE</div><h1>Schedule<em>.</em></h1><p>Your A/B rotation, bell schedules and special days. It is yours: NORTHSTAR never sends it to Canvas and never guesses it.</p></div>
      <NavLink className="quiet-action" to="/planner"><CalendarClock size={14}/> Today’s plan</NavLink></div>
    {saved.message && <p className="editor-hint" role="status">{saved.message}</p>}
    <nav className="segmented schedule-tabs" aria-label="Schedule sections">{TABS.map(([id, label]) => <button key={id} type="button" className={tab === id ? "active" : ""} aria-current={tab === id ? "page" : undefined} onClick={() => setTab(id)}>{label}</button>)}</nav>

    {(dirty || problems.length > 0) && <section className="panel schedule-savebar" aria-label="Unsaved schedule changes">
      <div><b>{dirty ? "Unsaved changes" : "Problems in the saved schedule"}</b>{problems.length ? <ul className="schedule-problems">{problems.map(problem => <li key={problem}>{problem}</li>)}</ul> : <small>The next two weeks are previewed below as saved → with your changes.</small>}</div>
      {dirty && <span className="dash-row-actions"><button type="button" className="primary-action" onClick={save} disabled={problems.length > 0}>Save schedule</button><button type="button" className="quiet-action" onClick={() => { setDraft(saved.document); setMessage("Changes discarded."); }}>Discard</button></span>}
      {message && <p className="editor-hint" role="status">{message}</p>}
    </section>}

    {tab === "overview" && <Overview schedule={draft} today={today} onStart={() => { change(current => starterRotation(current, nextWeekday(today), 0, newId)); setTab("rotation"); }}/>}
    {tab === "rotation" && <RotationEditor schedule={draft} change={change} today={today}/>}
    {tab === "bells" && <BellEditor schedule={draft} change={change} courses={courses}/>}
    {tab === "exceptions" && <ExceptionsEditor schedule={draft} change={change} today={today}/>}
    {tab === "import" && <Suspense fallback={<p className="editor-hint">Loading the importer…</p>}><ScheduleImport schedule={draft} change={change} onDone={text => { setMessage(text); setTab("overview"); }}/></Suspense>}

    {dirty && <section className="panel schedule-preview" aria-label="Effect of your changes"><div className="panel-head"><div><span className="eyebrow">BEFORE SAVING</span><h3>The next two weeks</h3></div></div>
      <ol className="schedule-diff">{previewAfter.map((day, index) => { const before = previewBefore[index]; const changed = before && (dayHeadline(before) !== dayHeadline(day) || before.template?.id !== day.template?.id); return <li key={day.date} className={changed ? "is-changed" : ""}><b>{dayLong(day.date)}</b><span>{before ? dayHeadline(before) : "—"}</span><span aria-hidden="true">→</span><span>{dayHeadline(day)}{day.template ? " · " + day.template.name : ""}</span></li>; })}</ol></section>}
  </div>;
}

function nextWeekday(date: string): string { for (let i = 0; i < 7; i++) { const d = addDays(date, i); const w = new Date(d + "T12:00:00Z").getUTCDay(); if (w >= 1 && w <= 5) return d; } return date; }

function DayCard({ day, title }: { day: ResolvedDay; title: string }) {
  return <article className="panel schedule-day"><div className="panel-head"><div><span className="eyebrow">{title}</span><h3>{dayHeadline(day)}</h3></div>{day.label && <span className="ab-badge" aria-label={day.label + " day"}>{day.label}</span>}</div>
    {day.exceptions.length > 0 && <p className="editor-hint">{day.exceptions.map(e => e.label || EXCEPTION_KIND_LABELS[e.kind]).join(" · ")}</p>}
    {day.periods.length ? <ol className="schedule-periods">{day.periods.filter(p => p.kind !== "passing").map(p => <li key={p.id} className={"kind-" + p.kind}><time>{clock(p.start)}–{clock(p.end)}</time><b>{p.name || PERIOD_KIND_LABELS[p.kind]}</b><small>{[PERIOD_KIND_LABELS[p.kind], p.teacher, p.room].filter(Boolean).join(" · ")}</small></li>)}</ol>
      : <p className="dash-empty">{day.schoolDay ? (day.template ? "This bell schedule has no periods yet." : "No bell schedule is set for this day.") : "Nothing scheduled."}</p>}
  </article>;
}

function Overview({ schedule, today, onStart }: { schedule: SchoolSchedule; today: string; onStart: () => void }) {
  const [check, setCheck] = useState(today);
  if (!schedule.rotation) return <section className="panel schedule-empty"><span className="eyebrow">NOT SET UP</span><h3>Set up your rotation</h3>
    <p>Tell NORTHSTAR one date and whether it is an A or B day; every other date is counted from it over school days. Closures pause the rotation. You can also import an .ics or .csv schedule.</p>
    <button type="button" className="primary-action" onClick={onStart}><Plus size={14}/> Start an A/B rotation</button></section>;
  const week = upcomingDays(schedule, today, 10);
  return <div className="schedule-overview">
    <DayCard day={resolveDay(schedule, today)} title="TODAY"/>
    <section className="panel"><div className="panel-head"><div><span className="eyebrow">CHECK A DATE</span><h3>Any day of the year</h3></div><input type="date" aria-label="Date to check" value={check} onChange={event => event.target.value && setCheck(event.target.value)}/></div>
      <DayCard day={resolveDay(schedule, check)} title={dayLong(check).toUpperCase()}/></section>
    <section className="panel schedule-week" aria-label="The next two weeks"><div className="panel-head"><div><span className="eyebrow">ROTATION</span><h3>The next two weeks</h3></div></div>
      <ol className="schedule-strip">{week.map(day => <li key={day.date} className={day.schoolDay ? "" : "is-off"}><small>{dayLong(day.date)}</small><b>{day.schoolDay ? day.label ?? "—" : "Off"}</b><span>{day.schoolDay ? day.template?.name ?? "No bell schedule" : dayHeadline(day).replace("No school · ", "")}</span></li>)}</ol></section>
  </div>;
}

function RotationEditor({ schedule, change, today }: { schedule: SchoolSchedule; change: (fn: (s: SchoolSchedule) => SchoolSchedule) => void; today: string }) {
  const rotation = schedule.rotation;
  if (!rotation) return <section className="panel schedule-empty"><h3>No rotation yet</h3><button type="button" className="primary-action" onClick={() => change(current => starterRotation(current, nextWeekday(today), 0, newId))}><Plus size={14}/> Start an A/B rotation</button></section>;
  const set = (next: Partial<typeof rotation>) => change(current => ({ ...current, rotation: { ...current.rotation!, ...next } }));
  return <div className="schedule-columns">
    <section className="panel"><div className="panel-head"><div><span className="eyebrow">ANCHOR</span><h3>Which day is it?</h3></div></div>
      <p className="editor-hint">Pick a school date and say which rotation day it is. Every other date is counted from the nearest anchor over school days; closures pause the count. Add another anchor when the school restarts the rotation (earlier dates are not changed).</p>
      {rotation.anchors.map((anchor, index) => <div className="schedule-row" key={index}>
        <label>Date<input type="date" value={anchor.date} onChange={event => set({ anchors: rotation.anchors.map((a, i) => i === index ? { ...a, date: event.target.value } : a) })}/></label>
        <label>Is a<select value={anchor.day} onChange={event => set({ anchors: rotation.anchors.map((a, i) => i === index ? { ...a, day: Number(event.target.value) } : a) })}>{rotation.dayLabels.map((label, i) => <option key={i} value={i}>{label} day</option>)}</select></label>
        {rotation.anchors.length > 1 && <button type="button" className="icon-action" aria-label={"Remove the anchor on " + anchor.date} onClick={() => set({ anchors: rotation.anchors.filter((_, i) => i !== index) })}><Trash2 size={14}/></button>}
      </div>)}
      <button type="button" className="quiet-action" onClick={() => set({ anchors: [...rotation.anchors, { date: nextWeekday(today), day: 0 }] })}><Plus size={14}/> Restart the rotation on a date</button>
    </section>
    <section className="panel"><div className="panel-head"><div><span className="eyebrow">DAYS</span><h3>Rotation days and bell schedules</h3></div></div>
      {rotation.dayLabels.map((label, index) => <div className="schedule-row" key={index}>
        <label>Day name<input value={label} maxLength={12} onChange={event => set({ dayLabels: rotation.dayLabels.map((l, i) => i === index ? event.target.value : l) })}/></label>
        <label>Bell schedule<select value={schedule.dayTemplates[index] ?? ""} onChange={event => change(current => ({ ...current, dayTemplates: current.rotation!.dayLabels.map((_, i) => i === index ? event.target.value : current.dayTemplates[i] ?? "") }))}><option value="">None yet</option>{schedule.templates.map(template => <option key={template.id} value={template.id}>{template.name || "Untitled"}</option>)}</select></label>
        {rotation.dayLabels.length > 1 && <button type="button" className="icon-action" aria-label={"Remove " + label + " day"} onClick={() => change(current => ({ ...current, rotation: { ...current.rotation!, dayLabels: rotation.dayLabels.filter((_, i) => i !== index), anchors: rotation.anchors.map(a => ({ ...a, day: Math.min(a.day, rotation.dayLabels.length - 2) })) }, dayTemplates: current.dayTemplates.filter((_, i) => i !== index) }))}><Trash2 size={14}/></button>}
      </div>)}
      {rotation.dayLabels.length < 10 && <button type="button" className="quiet-action" onClick={() => change(current => ({ ...current, rotation: { ...current.rotation!, dayLabels: [...rotation.dayLabels, String.fromCharCode(65 + rotation.dayLabels.length)] }, dayTemplates: [...current.dayTemplates, ""] }))}><Plus size={14}/> Add a rotation day</button>}
      <fieldset className="schedule-weekdays"><legend>School meets on</legend>{WEEKDAYS.map((name, day) => <label key={day}><input type="checkbox" checked={rotation.schoolWeekdays.includes(day)} onChange={event => set({ schoolWeekdays: event.target.checked ? [...rotation.schoolWeekdays, day].sort() : rotation.schoolWeekdays.filter(d => d !== day) })}/>{name}</label>)}</fieldset>
      <label className="schedule-zone">School time zone<input value={schedule.timeZone} placeholder={localTimeZone() + " (this device)"} onChange={event => change(current => ({ ...current, timeZone: event.target.value.trim() }))}/><small>Leave empty to use this device’s time zone. Periods keep their clock times through daylight-saving changes.</small></label>
    </section>
  </div>;
}

function BellEditor({ schedule, change, courses }: { schedule: SchoolSchedule; change: (fn: (s: SchoolSchedule) => SchoolSchedule) => void; courses: { id: string; code: string; name: string; instructor: string }[] }) {
  const setTemplate = (id: string, next: (t: BellTemplate) => BellTemplate) => change(current => ({ ...current, templates: current.templates.map(t => t.id === id ? next(t) : t) }));
  const setPeriod = (template: BellTemplate, index: number, patch: Partial<SchedulePeriod>) => setTemplate(template.id, t => ({ ...t, periods: t.periods.map((p, i) => i === index ? { ...p, ...patch } : p) }));
  const move = (template: BellTemplate, index: number, delta: number) => setTemplate(template.id, t => { const periods = [...t.periods]; const [item] = periods.splice(index, 1); periods.splice(index + delta, 0, item); return { ...t, periods }; });
  const usedBy = (id: string) => (schedule.rotation?.dayLabels ?? []).filter((_, i) => schedule.dayTemplates[i] === id).concat(schedule.exceptions.filter(e => e.templateId === id).map(e => e.label || EXCEPTION_KIND_LABELS[e.kind]));
  return <div className="schedule-bells">
    {schedule.templates.map(template => <section className="panel schedule-template" key={template.id} aria-label={"Bell schedule " + template.name}>
      <div className="panel-head"><label className="schedule-template-name">Bell schedule<input value={template.name} maxLength={80} onChange={event => setTemplate(template.id, t => ({ ...t, name: event.target.value }))}/></label>
        <span className="dash-row-actions"><button type="button" className="quiet-action" onClick={() => change(current => ({ ...current, templates: [...current.templates, { id: newId("tpl"), name: template.name + " (copy)", periods: template.periods.map(p => ({ ...p, id: newId("p") })) }] }))}><Copy size={14}/> Duplicate</button>
          <button type="button" className="icon-action danger-action" aria-label={"Delete " + template.name} disabled={usedBy(template.id).length > 0} title={usedBy(template.id).length ? "Used by " + usedBy(template.id).join(", ") : "Delete"} onClick={() => change(current => ({ ...current, templates: current.templates.filter(t => t.id !== template.id) }))}><Trash2 size={14}/></button></span></div>
      {usedBy(template.id).length > 0 && <p className="editor-hint">Used by: {usedBy(template.id).join(", ")}</p>}
      <div className="schedule-period-list">{template.periods.map((period, index) => <div className={"schedule-period-row kind-" + period.kind} key={period.id} role="group" aria-label={(period.name || PERIOD_KIND_LABELS[period.kind]) + " " + period.start}>
        <select aria-label="Kind" value={period.kind} onChange={event => setPeriod(template, index, { kind: event.target.value as SchedulePeriod["kind"] })}>{PERIOD_KINDS.map(kind => <option key={kind} value={kind}>{PERIOD_KIND_LABELS[kind]}</option>)}</select>
        <input aria-label="Name" placeholder={PERIOD_KIND_LABELS[period.kind]} value={period.name} onChange={event => setPeriod(template, index, { name: event.target.value })}/>
        <input aria-label="Start" type="time" value={period.start} onChange={event => setPeriod(template, index, { start: event.target.value })}/>
        <input aria-label="End" type="time" value={period.end} onChange={event => setPeriod(template, index, { end: event.target.value })}/>
        {period.kind === "class" && <select aria-label="Course" value={period.courseId ?? ""} onChange={event => { const course = courses.find(c => c.id === event.target.value); setPeriod(template, index, { courseId: event.target.value || undefined, name: period.name || course?.name || "", teacher: period.teacher || course?.instructor || undefined }); }}><option value="">No course</option>{courses.map(course => <option key={course.id} value={course.id}>{course.code} {course.name}</option>)}</select>}
        <input aria-label="Teacher" placeholder="Teacher" value={period.teacher ?? ""} onChange={event => setPeriod(template, index, { teacher: event.target.value || undefined })}/>
        <input aria-label="Room" placeholder="Room" value={period.room ?? ""} onChange={event => setPeriod(template, index, { room: event.target.value || undefined })}/>
        <span className="schedule-row-tools"><button type="button" className="icon-action" aria-label="Move up" disabled={index === 0} onClick={() => move(template, index, -1)}><ArrowUp size={13}/></button><button type="button" className="icon-action" aria-label="Move down" disabled={index === template.periods.length - 1} onClick={() => move(template, index, 1)}><ArrowDown size={13}/></button><button type="button" className="icon-action danger-action" aria-label={"Remove " + (period.name || PERIOD_KIND_LABELS[period.kind])} onClick={() => setTemplate(template.id, t => ({ ...t, periods: t.periods.filter((_, i) => i !== index) }))}><Trash2 size={13}/></button></span>
      </div>)}</div>
      <span className="dash-row-actions">{(["class", "lunch", "win", "passing", "study-hall"] as const).map(kind => <button key={kind} type="button" className="quiet-action" onClick={() => setTemplate(template.id, t => { const last = [...t.periods].sort((a, b) => a.end.localeCompare(b.end)).at(-1); const start = last?.end ?? "08:00"; const [h, m] = start.split(":").map(Number); const endMinutes = Math.min(23 * 60 + 59, h * 60 + m + (kind === "passing" ? 5 : kind === "lunch" ? 30 : 50)); return { ...t, periods: [...t.periods, { id: newId("p"), kind, name: kind === "class" ? "" : PERIOD_KIND_LABELS[kind], start, end: `${String(Math.floor(endMinutes / 60)).padStart(2, "0")}:${String(endMinutes % 60).padStart(2, "0")}` }] }; })}><Plus size={13}/> {PERIOD_KIND_LABELS[kind]}</button>)}</span>
    </section>)}
    <button type="button" className="quiet-action" onClick={() => change(current => ({ ...current, templates: [...current.templates, { id: newId("tpl"), name: "New bell schedule", periods: [] }] }))}><Plus size={14}/> New bell schedule (special day, delay, early dismissal…)</button>
  </div>;
}

function ExceptionsEditor({ schedule, change, today }: { schedule: SchoolSchedule; change: (fn: (s: SchoolSchedule) => SchoolSchedule) => void; today: string }) {
  const [kind, setKind] = useState<ExceptionKind>("closure");
  const needsTemplate = kind === "special" || kind === "delayed-opening" || kind === "early-dismissal" || kind === "assembly";
  const [form, setForm] = useState({ label: "", startsOn: today, endsOn: today, templateId: "", day: 0, counts: false });
  const sorted = [...schedule.exceptions].sort((a, b) => a.startsOn.localeCompare(b.startsOn));
  const add = () => change(current => ({ ...current, exceptions: [...current.exceptions, { id: newId("exc"), kind, label: form.label.trim() || EXCEPTION_KIND_LABELS[kind], startsOn: form.startsOn, endsOn: form.endsOn < form.startsOn ? form.startsOn : form.endsOn, templateId: needsTemplate ? form.templateId : undefined, day: kind === "set-day" ? form.day : undefined, countsInRotation: kind === "closure" || kind === "holiday" ? (form.counts ? true : undefined) : undefined }] }));
  return <div className="schedule-columns">
    <section className="panel"><div className="panel-head"><div><span className="eyebrow">ADD</span><h3>A special day or closure</h3></div></div>
      <div className="schedule-form">
        <label>Kind<select value={kind} onChange={event => setKind(event.target.value as ExceptionKind)}>{EXCEPTION_KINDS.map(k => <option key={k} value={k}>{EXCEPTION_KIND_LABELS[k]}</option>)}</select></label>
        <label>Name<input value={form.label} placeholder={EXCEPTION_KIND_LABELS[kind]} onChange={event => setForm({ ...form, label: event.target.value })}/></label>
        <label>From<input type="date" value={form.startsOn} onChange={event => setForm({ ...form, startsOn: event.target.value })}/></label>
        <label>To<input type="date" value={form.endsOn} onChange={event => setForm({ ...form, endsOn: event.target.value })}/></label>
        {needsTemplate && <label>Bell schedule<select value={form.templateId} onChange={event => setForm({ ...form, templateId: event.target.value })}><option value="">Choose…</option>{schedule.templates.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}</select></label>}
        {kind === "set-day" && schedule.rotation && <label>Is a<select value={form.day} onChange={event => setForm({ ...form, day: Number(event.target.value) })}>{schedule.rotation.dayLabels.map((l, i) => <option key={i} value={i}>{l} day</option>)}</select></label>}
        {(kind === "closure" || kind === "holiday") && <label className="schedule-check"><input type="checkbox" checked={form.counts} onChange={event => setForm({ ...form, counts: event.target.checked })}/>These days still use up a rotation day</label>}
      </div>
      <p className="editor-hint">{kind === "closure" || kind === "holiday" ? "By default a closure pauses the rotation: the next school day continues where it left off." : kind === "set-day" ? "Changes only these dates; the dates after continue from the normal rotation." : "Uses the chosen bell schedule on these dates only; the rotation day still counts."}</p>
      <button type="button" className="primary-action" onClick={add} disabled={needsTemplate && !form.templateId}><Plus size={14}/> Add</button>
    </section>
    <section className="panel"><div className="panel-head"><div><span className="eyebrow">{sorted.length} SAVED</span><h3>Special days</h3></div></div>
      {sorted.length ? <ul className="schedule-exceptions">{sorted.map(e => <li key={e.id}><span><b>{e.label || EXCEPTION_KIND_LABELS[e.kind]}</b><small>{EXCEPTION_KIND_LABELS[e.kind]} · {e.startsOn === e.endsOn ? dayLong(e.startsOn) : dayLong(e.startsOn) + " – " + dayLong(e.endsOn)}{e.templateId ? " · " + (schedule.templates.find(t => t.id === e.templateId)?.name ?? "missing bell schedule") : ""}{e.kind === "set-day" && schedule.rotation ? " · " + schedule.rotation.dayLabels[e.day ?? 0] + " day" : ""}</small></span>
        <button type="button" className="icon-action danger-action" aria-label={"Remove " + (e.label || EXCEPTION_KIND_LABELS[e.kind])} onClick={() => change(current => ({ ...current, exceptions: current.exceptions.filter(x => x.id !== e.id) }))}><Trash2 size={13}/></button></li>)}</ul>
        : <p className="dash-empty">No special days yet. Add holidays, closures, delayed openings or assembly days.</p>}
    </section>
  </div>;
}
