import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactElement } from "react";
import { StatusFor } from "../features/StatusBadge";
import { NavLink, useSearchParams } from "react-router-dom";
import { AlertTriangle, ArrowUpRight, ChevronLeft, ChevronRight, Pencil, Plus, Repeat, Save, Trash2 } from "lucide-react";
import type { AcademicEvent, AcademicEventKind, AcademicSnapshot, EventActivity, EventRecurrence } from "../domain/academic";
import { createAcademicEvent, deleteAcademicEvent, editEventOccurrence, restoreEventOccurrence, skipEventOccurrence, updateAcademicEvent, type AcademicEventInput } from "../domain/academic-repository";
import {
  KIND_LABELS, buildCalendarItems, compactDay, compareItems, deadlinePressure, detectConflicts, itemsOnDate, layoutTimed, shiftAnchor, suggestSlot, viewRange,
  type CalendarItem, type CalendarView,
} from "../domain/calendar-model";
import { addDays, dateKeyOf, localTimeZone, parseDateKey, startOfDay, wallTime, wallTimeToInstant, weekdayOf, zonedParts } from "../domain/timezone";
import { courseState } from "../domain/course-lifecycle";
import { Sheet, originLabel, useSwipe, type LocalWorkspace } from "./shared";
import { useProvider } from "../provider/useProviderStore";
import { CALENDAR_CATEGORIES, categoryOf, matchesSearch, mergeSchoolItems, schoolCalendarItems, type SchoolLayer } from "../domain/calendar-school";
import { useSchedule } from "../features/personal/PersonalProvider";
import { useAcademicPeriod } from "../features/academic-period";
import "./calendar-507.css";

/**
 * Calendar (Phase 5.0.3; CALENDAR-DATA-AND-INTERACTION-SPECIFICATION.md). Five views over one item model
 * (calendar-model.ts). Assignment deadlines are projections of the assignment (never copies) and "YOUR TARGET" stays a
 * separate marker. Busy days never drop an item: the most important items show first, the rest are counted in a "+N"
 * control that opens the full day. Suggestions are proposals the student applies; nothing moves on its own.
 */
const VIEWS: Array<{ id: CalendarView; label: string }> = [
  { id: "day", label: "Day" }, { id: "week", label: "Week" }, { id: "month", label: "Month" }, { id: "semester", label: "Semester" }, { id: "agenda", label: "Agenda" },
];
const isView = (value: string | null): value is CalendarView => VIEWS.some(item => item.id === value);
const DATE_KEY = /^\d{4}-\d{2}-\d{2}$/;
const WEEKDAY_SHORT = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

type EditorState =
  | { mode: "new"; date: string }
  | { mode: "series"; event: AcademicEvent }
  | { mode: "occurrence"; event: AcademicEvent; item: CalendarItem }
  /** 5.0.4: a Canvas event, changed for you only (a NORTHSTAR overlay; Canvas is read-only). */
  | { mode: "adjust"; event: AcademicEvent };
const REMINDER_OPTIONS = [0, 5, 10, 15, 30, 60, 120, 1440, 2880, 10080];
const reminderLabel = (minutes: number) => minutes === 0 ? "At the start" : minutes < 60 ? minutes + " minutes before" : minutes < 1440 ? minutes / 60 + (minutes === 60 ? " hour" : " hours") + " before" : minutes / 1440 + (minutes === 1440 ? " day" : " days") + " before";
/** Where an item comes from, in words (5.0.7: school-layer items name the schedule or the marking periods they come from). */
const sourceText = (item: CalendarItem) => item.editPath === "schedule" ? "SCHOOL SCHEDULE" : item.editPath === "periods" ? "YOUR MARKING PERIODS" : originLabel(item.source);
const SCHOOL_EDIT: Partial<Record<CalendarItem["editPath"], { to: string; label: string }>> = {
  schedule: { to: "/schedule", label: "Edit in Schedule" }, periods: { to: "/settings#academic-calendar", label: "Edit marking periods" },
};
/** Who may delete: only your own events. Demo and Canvas events are edited (or adjusted), never deleted here. */
const canDelete = (item: CalendarItem) => item.editPath === "direct" && item.source === "northstar";

function formatTime(instant: number, timeZone: string): string {
  return new Intl.DateTimeFormat("en-US", { timeZone, hour: "numeric", minute: "2-digit" }).format(new Date(instant));
}
function formatDate(key: string, options: Intl.DateTimeFormatOptions = { weekday: "long", month: "long", day: "numeric", year: "numeric" }): string {
  const { year, month, day } = parseDateKey(key);
  return new Intl.DateTimeFormat("en-US", { timeZone: "UTC", ...options }).format(new Date(Date.UTC(year, month - 1, day, 12)));
}
/** "YYYY-MM-DDTHH:MM" wall time of an instant in a zone (the value of a datetime-local input). */
function toLocalInput(instant: number, timeZone: string): string {
  const parts = zonedParts(instant, timeZone);
  const pad = (value: number) => String(value).padStart(2, "0");
  return parts.year + "-" + pad(parts.month) + "-" + pad(parts.day) + "T" + pad(parts.hour) + ":" + pad(parts.minute);
}
function fromLocalInput(value: string, timeZone: string): number | null {
  const match = value.match(/^(\d{4}-\d{2}-\d{2})T(\d{2}):(\d{2})/);
  return match ? wallTimeToInstant(match[1], Number(match[2]), Number(match[3]), timeZone) : null;
}
function timeZones(extra: string[]): string[] {
  const supported = (Intl as unknown as { supportedValuesOf?: (key: string) => string[] }).supportedValuesOf?.("timeZone") ?? [];
  return [...new Set([...extra, "UTC", ...supported])].filter(Boolean);
}

function itemTime(item: CalendarItem, timeZone: string): string {
  if (item.allDay) return item.startDate && item.endDate && item.startDate !== item.endDate ? "All day · until " + formatDate(item.endDate, { month: "short", day: "numeric" }) : "All day";
  if (item.point) return (item.kind === "deadline" ? "Due " : item.kind === "target" ? "Target " : "") + formatTime(item.start, timeZone);
  return formatTime(item.start, timeZone) + " – " + formatTime(item.end, timeZone);
}
function dotClass(item: CalendarItem): string {
  if (item.kind === "deadline") return item.finished ? "complete" : item.attention ? "overdue" : "";
  if (item.kind === "target") return "target-dot";
  return "event-dot";
}

/** `courseId` (5.0.6.1): the course workspace's Calendar tab — this course only, whatever its lifecycle. */
export function CalendarWorkspace({ view, workspace, courseId }: { view: AcademicSnapshot; workspace: LocalWorkspace; courseId?: string }) {
  const viewerTimeZone = useMemo(() => localTimeZone(), []);
  const [params, setParams] = useSearchParams();
  const today = dateKeyOf(Date.now(), viewerTimeZone);
  const calendarView: CalendarView = isView(params.get("view")) ? params.get("view") as CalendarView : "week";
  const anchor = DATE_KEY.test(params.get("date") ?? "") ? params.get("date")! : today;
  const courseFilter = courseId ?? params.get("course") ?? "";
  // Local state mirrors the URL so the control responds at once (the URL update is applied in a router transition).
  const [includeArchived, setIncludeArchived] = useState(Boolean(courseId) || params.get("archived") === "1");
  // 5.0.7: categories replace the three source checkboxes (hidden ones are kept in the URL), plus a search.
  const hidden = useMemo(() => new Set((params.get("hide") ?? "").split(",").filter(Boolean)), [params]);
  const [query, setQuery] = useState(params.get("q") ?? "");
  const schedule = useSchedule().document;
  const markingPeriods = useAcademicPeriod().calendar.periods;
  const [editor, setEditor] = useState<EditorState | null>(null);
  const [inspect, setInspect] = useState<{ date: string } | { itemKey: string } | null>(null);
  const [message, setMessage] = useState("");
  const update = (patch: Record<string, string | null>) => {
    const next = new URLSearchParams(params);
    for (const [key, value] of Object.entries(patch)) { if (value === null || value === "") next.delete(key); else next.set(key, value); }
    setParams(next, { replace: true });
  };
  const range = viewRange(calendarView, anchor, view.term, viewerTimeZone);
  const courseCode = (id?: string) => view.courses.find(course => course.id === id)?.code ?? "PERSONAL";
  const schoolDays = useMemo(() => calendarView === "agenda" ? Array.from({ length: 14 }, (_, index) => addDays(today, index)) : range.days, [calendarView, today, range.days.join()]); // eslint-disable-line react-hooks/exhaustive-deps
  const items = useMemo(() => {
    const own = buildCalendarItems(view, { viewerTimeZone, includeArchived, courseIds: courseFilter ? new Set([courseFilter]) : undefined });
    // Month and semester are overviews: they get the school-day banners, boundaries, tests and school events, not every
    // repeating class period (those are in the day and week views and the agenda).
    const layers = new Set<SchoolLayer>(calendarView === "semester" ? ["days", "periods"] : ["schedule", "days", "periods"]);
    const school = schoolCalendarItems({ schedule, markingPeriods, days: schoolDays, viewerTimeZone, layers, courseIds: courseFilter ? new Set([courseFilter]) : undefined,
      courseName: id => view.courses.find(course => course.id === id)?.name }).filter(item => calendarView !== "month" || (item.kind !== "class" && item.kind !== "period"));
    return mergeSchoolItems(own, school).filter(item => !hidden.has(categoryOf(item.kind)) && matchesSearch(item, query, courseCode));
  }, [view, viewerTimeZone, includeArchived, courseFilter, schedule, markingPeriods, schoolDays, calendarView, hidden, query]); // eslint-disable-line react-hooks/exhaustive-deps
  const rangeItems = useMemo(() => {
    if (calendarView === "agenda") return items;
    const start = startOfDay(range.start, viewerTimeZone), end = startOfDay(addDays(range.end, 1), viewerTimeZone);
    return items.filter(item => item.allDay && item.startDate && item.endDate ? item.endDate >= range.start && item.startDate <= range.end : item.start < end && (item.point ? item.start >= start : item.end > start));
  }, [items, calendarView, range.start, range.end, viewerTimeZone]);
  const eventOf = (item: CalendarItem) => (view.events ?? []).find(event => event.id === item.sourceId);
  const swipe = useSwipe(direction => update({ date: shiftAnchor(calendarView, anchor, direction) }));

  const applyCommand = (command: (snapshot: AcademicSnapshot) => AcademicSnapshot, success: string) => {
    if (workspace.apply(command)) { setMessage(success); return true; }
    setMessage("Not saved: check the dates and repeat settings.");
    return false;
  };
  const deleteItem = (item: CalendarItem) => {
    const event = eventOf(item);
    if (!event) return;
    if (item.series && item.occurrenceKey) {
      if (window.confirm("Skip this occurrence of “" + event.title + "” on " + formatDate(item.occurrenceKey) + "? You can restore it from the series editor.")) applyCommand(snapshot => skipEventOccurrence(snapshot, event.id, item.occurrenceKey!), "Occurrence skipped.");
      return;
    }
    if (window.confirm("Delete this calendar event?")) applyCommand(snapshot => deleteAcademicEvent(snapshot, event.id), "Event deleted.");
  };
  const deleteSeries = (event: AcademicEvent) => {
    if (window.confirm("Delete every occurrence of “" + event.title + "”? This removes the whole series.")) { applyCommand(snapshot => deleteAcademicEvent(snapshot, event.id), "Series deleted."); setInspect(null); }
  };
  const editItem = (item: CalendarItem, scope: "series" | "occurrence") => {
    const event = eventOf(item);
    if (!event) return;
    setInspect(null);
    if (item.editPath === "adjust") { setEditor({ mode: "adjust", event }); return; }
    setEditor(scope === "occurrence" && item.series ? { mode: "occurrence", event, item } : { mode: "series", event });
  };

  const inspected = inspect && "itemKey" in inspect ? items.find(item => item.key === inspect.itemKey) : null;
  const inspectedDay = inspect && "date" in inspect ? itemsOnDate(items, inspect.date, viewerTimeZone).sort(compareItems) : [];
  const conflicts = useMemo(() => detectConflicts(calendarView === "agenda" ? items.filter(item => item.end >= Date.now() && item.start <= Date.now() + 14 * 86_400_000) : rangeItems), [items, rangeItems, calendarView]);
  const pressure = useMemo(() => deadlinePressure(view, viewerTimeZone, includeArchived).filter(entry => calendarView === "agenda" || (entry.date >= range.start && entry.date <= range.end)), [view, viewerTimeZone, includeArchived, calendarView, range.start, range.end]);
  const title = calendarView === "day" ? formatDate(anchor) : calendarView === "week" ? formatDate(range.start, { month: "short", day: "numeric" }) + " – " + formatDate(range.end, { month: "short", day: "numeric", year: "numeric" })
    : calendarView === "month" ? formatDate(anchor, { month: "long", year: "numeric" }) : view.term.name;
  const periodName = calendarView === "day" ? "day" : calendarView === "week" ? "week" : "month";
  const archivedCount = view.courses.filter(course => !courseState(course).inActivePlanning).length;

  const itemCard = (item: CalendarItem, compact = false) => <button type="button" key={item.key} className={"cal-chip kind-" + item.kind + (item.finished ? " is-finished" : "") + (item.attention ? " is-attention" : "")}
    onClick={() => setInspect({ itemKey: item.key })} aria-label={KIND_LABELS[item.kind] + ": " + item.title + ", " + itemTime(item, viewerTimeZone) + ", " + (item.courseId ? courseCode(item.courseId) : sourceText(item).toLowerCase())}>
    <i aria-hidden="true"/>{!compact && <span className="cal-chip-time">{item.allDay ? "All day" : formatTime(item.start, viewerTimeZone)}</span>}<b>{item.title}</b>{item.series && <Repeat size={10} aria-hidden="true"/>}
  </button>;
  const moreButton = (date: string, count: number) => <button type="button" className="cal-more" onClick={() => setInspect({ date })} aria-label={"Show all " + count + " more items on " + formatDate(date)}>+{count} more</button>;

  const addEvent = <button className="primary-action" onClick={() => { setInspect(null); setEditor({ mode: "new", date: calendarView === "agenda" ? today : anchor }); }}><Plus size={15}/> Add event</button>;
  return <div className={courseId ? "calendar-workspace" : "content workspace-page calendar-workspace"}>
    {courseId ? <div className="course-tab-actions"><span className="editor-hint">Times are shown in {viewerTimeZone}.</span>{addEvent}</div>
      : <div className="page-intro page-intro-row"><div><div className="eyebrow"><i/> TIME & MOMENTUM</div><h1>Calendar<em>.</em></h1><p>Deadlines, classes, study blocks, office hours, exams and reminders together. Times are shown in {viewerTimeZone}.</p></div>{addEvent}</div>}
    {editor?.mode === "adjust" && <AdjustmentEditor key={editor.event.id + (editor.event.adjustment?.updatedAt ?? "")} event={editor.event} viewerTimeZone={viewerTimeZone}
      onDone={text => { setEditor(null); setMessage(text); }} onCancel={() => setEditor(null)}/>}
    {editor && editor.mode !== "adjust" && <EventEditor key={editor.mode + ("event" in editor ? editor.event.id + editor.event.updatedAt : "") + ("item" in editor ? editor.item.key : "")} state={editor} view={view} viewerTimeZone={viewerTimeZone}
      onCancel={() => setEditor(null)}
      onSave={(command, date) => { if (applyCommand(command, "Saved.")) { setEditor(null); if (date && calendarView !== "agenda") update({ date }); } }}
      onRestore={(event, key) => applyCommand(snapshot => restoreEventOccurrence(snapshot, event.id, key), "Occurrence restored.")}
      onDeleteSeries={deleteSeries}/>}
    <div className="cal-toolbar panel">
      <div className="cal-views" role="group" aria-label="Calendar view">{VIEWS.map(item => <button key={item.id} type="button" aria-pressed={calendarView === item.id} className={calendarView === item.id ? "active" : ""} onClick={() => update({ view: item.id })}>{item.label}</button>)}</div>
      {calendarView !== "agenda" && calendarView !== "semester" && <div className="cal-nav">
        <button type="button" className="icon-action" aria-label={"Previous " + periodName} onClick={() => update({ date: shiftAnchor(calendarView, anchor, -1) })}><ChevronLeft size={16}/></button>
        <button type="button" className="quiet-action" onClick={() => update({ date: null })}>Today</button>
        <button type="button" className="icon-action" aria-label={"Next " + periodName} onClick={() => update({ date: shiftAnchor(calendarView, anchor, 1) })}><ChevronRight size={16}/></button>
      </div>}
      <h2 className="cal-title" aria-live="polite">{title}</h2>
      <div className="cal-filters">
        {!courseId && <label className="filter-control"><select aria-label="Filter calendar by course" value={courseFilter} onChange={event => update({ course: event.target.value })}><option value="">All courses</option>{view.courses.filter(course => includeArchived || courseState(course).inActivePlanning).map(course => <option key={course.id} value={course.id}>{course.code}</option>)}</select></label>}
        <input type="search" className="cal-search" aria-label="Search the calendar" placeholder="Search" value={query} onChange={event => { setQuery(event.target.value); update({ q: event.target.value }); }}/>
        {archivedCount > 0 && !courseId && <label className="cal-check"><input type="checkbox" checked={includeArchived} onChange={event => { setIncludeArchived(event.target.checked); update({ archived: event.target.checked ? "1" : null }); }}/>Include archived and concluded courses ({archivedCount})</label>}
      </div>
      <div className="cal-categories" role="group" aria-label="Show categories">{CALENDAR_CATEGORIES.filter(category => !courseId || (category.id !== "school" && category.id !== "periods")).map(category => {
        const shown = !hidden.has(category.id);
        return <button key={category.id} type="button" className={"cal-category cat-" + category.id + (shown ? " is-on" : "")} aria-pressed={shown}
          onClick={() => { const next = new Set(hidden); if (shown) next.add(category.id); else next.delete(category.id); update({ hide: [...next].join(",") }); }}><i aria-hidden="true"/>{category.label}</button>;
      })}{hidden.size > 0 && <button type="button" className="link-button" onClick={() => update({ hide: null })}>Show all</button>}</div>
    </div>
    {message && <p className="editor-hint" role="status">{message}</p>}
    {schedule.rotation === null && !courseId && <p className="editor-hint cal-school-hint">Your classes, A/B days and days off appear here once your school schedule is set up. <NavLink to="/schedule">Set up your schedule</NavLink></p>}
    <div className="calendar-layout">
      <section className={"panel cal-surface cal-" + calendarView} aria-label={VIEWS.find(item => item.id === calendarView)!.label + " view"} {...swipe}>
        {calendarView === "agenda" ? <AgendaView items={items} today={today} timeZone={viewerTimeZone} courseCode={courseCode} onEdit={item => editItem(item, item.series ? "occurrence" : "series")} onDelete={deleteItem} onOpen={item => setInspect({ itemKey: item.key })}/>
          : calendarView === "month" ? <MonthView range={range} anchor={anchor} today={today} items={rangeItems} timeZone={viewerTimeZone} chip={itemCard} more={moreButton} onDay={date => update({ view: "day", date })}/>
            : calendarView === "semester" ? <SemesterView range={range} today={today} items={rangeItems} timeZone={viewerTimeZone} heavy={new Set(pressure.filter(entry => entry.kind === "heavy-day").map(entry => entry.date))} onDay={date => update({ view: "day", date })}/>
              : <TimeGrid days={range.days} today={today} items={rangeItems} timeZone={viewerTimeZone} maxColumns={calendarView === "day" ? 4 : 2} chip={itemCard} more={moreButton} onDay={date => update({ view: "day", date })}/>}
      </section>
      <aside className="panel calendar-aside" aria-label="Calendar insights">
        <span className="eyebrow">THIS {calendarView === "agenda" ? "FORTNIGHT" : calendarView.toUpperCase()}</span>
        <h3>{calendarView === "agenda" ? items.length + " tracked items" : rangeItems.length + " items"}</h3>
        <p>{rangeItems.filter(item => item.kind === "deadline").length} assignment deadlines · {rangeItems.filter(item => item.kind !== "deadline" && item.kind !== "target").length} class, study and personal events. Deadlines come from each assignment; editing the assignment updates them here.</p>
        <ConflictPanel conflicts={conflicts} pressure={pressure} items={items} timeZone={viewerTimeZone} workspace={workspace} onOpen={key => setInspect({ itemKey: key })} setMessage={setMessage}/>
        <NavLink to="/assignments" className="text-link">Manage assignments <ArrowUpRight size={14}/></NavLink>
      </aside>
    </div>
    {inspect && "date" in inspect && <Sheet eyebrow="FULL DAY" title={formatDate(inspect.date)} onClose={() => setInspect(null)}>
      <p className="editor-hint">{inspectedDay.length} item{inspectedDay.length === 1 ? "" : "s"}, most important first within each time.</p>
      <div className="cal-day-list">{inspectedDay.map(item => <ItemDetail key={item.key} item={item} timeZone={viewerTimeZone} view={view} onEdit={editItem} onDelete={deleteItem}/>)}</div>
      {!inspectedDay.length && <p className="empty-inline">Nothing on this day.</p>}
    </Sheet>}
    {inspected && <Sheet eyebrow={KIND_LABELS[inspected.kind].toUpperCase()} title={inspected.title} onClose={() => setInspect(null)}>
      <ItemDetail item={inspected} timeZone={viewerTimeZone} view={view} onEdit={editItem} onDelete={deleteItem} expanded/>
      <button type="button" className="quiet-action" onClick={() => setInspect({ date: inspected.allDay && inspected.startDate ? inspected.startDate : dateKeyOf(inspected.start, viewerTimeZone) })}>Show the whole day</button>
    </Sheet>}
  </div>;
}

function AgendaView({ items, today, timeZone, courseCode, onEdit, onDelete, onOpen }: { items: CalendarItem[]; today: string; timeZone: string; courseCode: (id?: string) => string; onEdit: (item: CalendarItem) => void; onDelete: (item: CalendarItem) => void; onOpen: (item: CalendarItem) => void }) {
  const grouped = new Map<string, CalendarItem[]>();
  for (const item of items) { const key = item.allDay && item.startDate ? item.startDate : dateKeyOf(item.start, timeZone); grouped.set(key, [...(grouped.get(key) ?? []), item]); }
  const days = [...grouped.keys()].sort();
  return <div className="calendar-list">{days.map(day => <div className={"calendar-day" + (day === today ? " is-today" : "")} key={day} id={"agenda-" + day}>
    <div className="calendar-date">{formatDate(day)}{day === today ? " · Today" : ""}</div>
    {grouped.get(day)!.map(item => <div className={"calendar-item" + (item.finished ? " calendar-item-finished" : "")} key={item.key}>
      <i className={dotClass(item)}/>
      <span><b><button type="button" className="link-button" onClick={() => onOpen(item)}>{item.title}</button></b><small>{KIND_LABELS[item.kind].toUpperCase()}{item.courseId || item.editPath !== "schedule" && item.editPath !== "periods" ? " · " + courseCode(item.courseId) : ""} · <span className="origin-label">{sourceText(item)}</span>{item.kind === "deadline" ? " · " + item.stateText + (item.finished ? " ✓" : "") : ""}{item.series ? " · Repeats" + (item.overridden ? " (changed for this date)" : "") : ""}{item.invalidRange ? " · ends before it starts in Canvas" : ""}{item.adjusted ? " · your adjustment" + (item.adjustmentOutdated ? " (Canvas changed since)" : "") : ""}</small>{item.notes && <small>{item.notes}</small>}</span>
      {item.kind === "deadline" && <StatusFor id={item.assignmentId} compact/>}<span className="calendar-time">{itemTime(item, timeZone)}</span>
      {item.editPath === "assignment" && item.assignmentId && <NavLink className="icon-action" aria-label={"Edit " + item.title + " through its assignment"} to={"/assignments/" + item.assignmentId}><Pencil size={13}/></NavLink>}
      {SCHOOL_EDIT[item.editPath] && <NavLink className="icon-action" aria-label={SCHOOL_EDIT[item.editPath]!.label + ": " + item.title} to={SCHOOL_EDIT[item.editPath]!.to}><Pencil size={13}/></NavLink>}
      {(item.editPath === "direct" || item.editPath === "adjust") && <button className="icon-action" aria-label={(item.editPath === "adjust" ? "Adjust " : "Edit ") + item.title} onClick={() => onEdit(item)}><Pencil size={13}/></button>}
      {(canDelete(item) || (item.series && item.editPath === "direct")) && <button className="icon-action" aria-label={(item.series ? "Skip " : "Delete ") + item.title} onClick={() => onDelete(item)}><Trash2 size={13}/></button>}
    </div>)}
  </div>)}{!items.length && <div className="empty-state">No calendar items yet.</div>}</div>;
}

const HOUR = 3_600_000;
function TimeGrid({ days, today, items, timeZone, maxColumns, chip, more, onDay }: { days: string[]; today: string; items: CalendarItem[]; timeZone: string; maxColumns: number; chip: (item: CalendarItem, compact?: boolean) => ReactElement; more: (date: string, count: number) => ReactElement; onDay: (date: string) => void }) {
  const timed = items.filter(item => !item.allDay && !item.point);
  let first = 7, last = 22;
  for (const item of timed) {
    const startHour = wallTime(item.start, timeZone).hour;
    const end = wallTime(Math.max(item.start, item.end - 1), timeZone);
    if (dateKeyOf(item.start, timeZone) === dateKeyOf(item.end - 1, timeZone)) { first = Math.min(first, startHour); last = Math.max(last, end.hour + 1); }
    else { first = 0; last = 24; }
  }
  const hours = Array.from({ length: last - first }, (_, index) => first + index);
  const label = (hour: number) => (hour % 12 || 12) + (hour < 12 ? " AM" : " PM");
  return <div className="cal-grid" style={{ gridTemplateColumns: "56px repeat(" + days.length + ", minmax(0, 1fr))" }}>
    <div className="cal-corner"/>
    {days.map(day => <button type="button" key={day} className={"cal-day-head" + (day === today ? " is-today" : "")} onClick={() => onDay(day)} aria-label={"Open " + formatDate(day)}>
      <span>{WEEKDAY_SHORT[weekdayOf(day)]}</span><b>{parseDateKey(day).day}</b></button>)}
    <div className="cal-allday-label">All day<br/>& due</div>
    {days.map(day => {
      const strip = itemsOnDate(items, day, timeZone).filter(item => item.allDay || item.point);
      const { visible, more: rest } = compactDay(strip, days.length === 1 ? 8 : 3);
      return <div className="cal-allday" key={day}>{visible.map(item => chip(item, days.length > 1))}{rest.length > 0 && more(day, rest.length)}</div>;
    })}
    <div className="cal-hours">{hours.map(hour => <span key={hour}>{label(hour)}</span>)}</div>
    {days.map(day => {
      const windowStart = wallTimeToInstant(day, first, 0, timeZone);
      const windowEnd = last === 24 ? startOfDay(addDays(day, 1), timeZone) : wallTimeToInstant(day, last, 0, timeZone);
      const { placed, overflow } = layoutTimed(itemsOnDate(timed, day, timeZone), windowStart, windowEnd, maxColumns);
      const nowLine = day === today && Date.now() >= windowStart && Date.now() < windowEnd ? (Date.now() - windowStart) / (windowEnd - windowStart) : null;
      return <div className={"cal-column" + (day === today ? " is-today" : "")} key={day} style={{ height: hours.length * 48 }}>
        {hours.map(hour => <i key={hour} className="cal-hour-line" aria-hidden="true"/>)}
        {nowLine !== null && <i className="cal-now" style={{ top: nowLine * 100 + "%" }} aria-hidden="true"/>}
        {placed.map(entry => <div key={entry.item.key} className="cal-block-slot" style={{ top: entry.top * 100 + "%", height: "max(" + entry.height * 100 + "%, 22px)", left: entry.column / entry.columns * 100 + "%", width: 100 / entry.columns + "%" }}>{chip(entry.item)}</div>)}
        {overflow.map(chunk => <div key={"more-" + chunk.start} className="cal-block-slot cal-overflow" style={{ top: chunk.top * 100 + "%", height: "max(" + chunk.height * 100 + "%, 22px)", right: 0, width: 100 / (maxColumns) + "%" }}>{more(day, chunk.items.length)}</div>)}
      </div>;
    })}
  </div>;
}

function MonthView({ range, anchor, today, items, timeZone, chip, more, onDay }: { range: { days: string[] }; anchor: string; today: string; items: CalendarItem[]; timeZone: string; chip: (item: CalendarItem, compact?: boolean) => ReactElement; more: (date: string, count: number) => ReactElement; onDay: (date: string) => void }) {
  const month = anchor.slice(0, 7);
  return <div className="cal-month" role="grid" aria-label={formatDate(anchor, { month: "long", year: "numeric" })}>
    <div className="cal-month-head" role="row">{WEEKDAY_SHORT.map(day => <span key={day} role="columnheader">{day}</span>)}</div>
    {Array.from({ length: range.days.length / 7 }, (_, week) => <div className="cal-month-row" role="row" key={week}>{range.days.slice(week * 7, week * 7 + 7).map(day => {
      const dayItems = itemsOnDate(items, day, timeZone);
      const { visible, more: rest } = compactDay(dayItems, 3);
      return <div role="gridcell" key={day} className={"cal-month-cell" + (day.slice(0, 7) !== month ? " is-outside" : "") + (day === today ? " is-today" : "")}>
        <button type="button" className="cal-date-button" onClick={() => onDay(day)} aria-label={formatDate(day) + ": " + dayItems.length + " item" + (dayItems.length === 1 ? "" : "s")}>{parseDateKey(day).day}</button>
        {visible.map(item => chip(item, true))}{rest.length > 0 && more(day, rest.length)}
      </div>;
    })}</div>)}
  </div>;
}

function SemesterView({ range, today, items, timeZone, heavy, onDay }: { range: { days: string[] }; today: string; items: CalendarItem[]; timeZone: string; heavy: Set<string>; onDay: (date: string) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  // Open on the current week (the term can be months long); no smooth scrolling, so reduced-motion users get no animation.
  useEffect(() => { ref.current?.querySelector(".cal-semester-cell.is-today")?.scrollIntoView({ block: "center" }); }, []);
  return <div ref={ref} className="cal-semester" role="grid" aria-label="Semester overview">
    <div className="cal-month-head" role="row"><span role="columnheader">Week of</span>{WEEKDAY_SHORT.map(day => <span key={day} role="columnheader">{day}</span>)}</div>
    {Array.from({ length: Math.ceil(range.days.length / 7) }, (_, week) => {
      const days = range.days.slice(week * 7, week * 7 + 7);
      return <div className="cal-semester-row" role="row" key={week}><span role="rowheader" className="cal-week-label">{formatDate(days[0], { month: "short", day: "numeric" })}</span>{days.map(day => {
        const dayItems = itemsOnDate(items, day, timeZone);
        const deadlines = dayItems.filter(item => item.kind === "deadline" && !item.finished).length;
        const exams = dayItems.filter(item => item.kind === "exam").length;
        const other = dayItems.length - deadlines - exams;
        return <button type="button" role="gridcell" key={day} className={"cal-semester-cell" + (day === today ? " is-today" : "") + (heavy.has(day) ? " is-heavy" : "")} onClick={() => onDay(day)}
          aria-label={formatDate(day) + ": " + deadlines + " open deadline" + (deadlines === 1 ? "" : "s") + ", " + exams + " exam" + (exams === 1 ? "" : "s") + ", " + other + " other item" + (other === 1 ? "" : "s") + (heavy.has(day) ? ", heavy deadline day" : "")}>
          <span>{parseDateKey(day).day}</span>{deadlines > 0 && <b className="sem-deadlines">{deadlines}</b>}{exams > 0 && <b className="sem-exams">{exams}</b>}{other > 0 && <i className="sem-other">{other}</i>}
        </button>;
      })}</div>;
    })}
    <p className="editor-hint cal-legend"><b className="sem-deadlines">n</b> open deadlines · <b className="sem-exams">n</b> exams · <i className="sem-other">n</i> other items · outlined days have three or more deadlines.</p>
  </div>;
}

function ItemDetail({ item, timeZone, view, onEdit, onDelete, expanded = false }: { item: CalendarItem; timeZone: string; view: AcademicSnapshot; onEdit: (item: CalendarItem, scope: "series" | "occurrence") => void; onDelete: (item: CalendarItem) => void; expanded?: boolean }) {
  const course = view.courses.find(entry => entry.id === item.courseId);
  const event = (view.events ?? []).find(entry => entry.id === item.sourceId);
  const eventZone = event?.timeZone && event.timeZone !== timeZone ? event.timeZone : null;
  return <article className={"cal-detail kind-" + item.kind + (item.finished ? " is-finished" : "")}>
    <div className="cal-detail-head"><i aria-hidden="true"/><div><b>{item.title}</b><small>{KIND_LABELS[item.kind]} · {course?.code ?? (SCHOOL_EDIT[item.editPath] ? item.stateText : "Personal")} · <span className="origin-label">{sourceText(item)}</span>{item.source === "canvas" ? (item.adjusted ? " · adjusted for you" : " · read-only in Canvas") : ""}</small></div></div>
    <p className="cal-detail-time">{itemTime(item, timeZone)}{!item.allDay && !item.point && dateKeyOf(item.start, timeZone) !== dateKeyOf(item.end - 1, timeZone) ? " (ends the next day or later)" : ""}{eventZone && !item.allDay ? " · " + formatTime(item.start, eventZone) + " in " + eventZone : ""}</p>
    {item.kind === "deadline" && <StatusFor id={item.assignmentId}/>}
    {item.kind === "deadline" && <p className="editor-hint">Official due date from the assignment · {item.stateText}{item.finished ? " ✓" : ""}. A personal target, if any, is shown separately as “Your target”. {item.source === "canvas" ? "Canvas sets the official due date; open the assignment to set your own target date and notes." : "Open the assignment to change its due date, target and notes."}</p>}
    {item.kind === "target" && <p className="editor-hint">Your own planning target. The official due date is unchanged.</p>}
    {item.editPath === "schedule" && <p className="editor-hint">From your school schedule{course ? " · " + course.name : ""}. Change periods, rotation days and days off in Schedule; nothing here is sent to Canvas.</p>}
    {item.editPath === "periods" && <p className="editor-hint">A marking-period date you set in Settings.</p>}
    {item.series && <p className="editor-hint"><Repeat size={11}/> Part of a repeating series{item.overridden ? "; this date was changed on its own" : ""}.</p>}
    {item.invalidRange && <p className="editor-hint">Canvas lists an end time before the start; it is shown at its start time and not corrected.</p>}
    {event?.location && <p className="editor-hint">Location: {event.location}</p>}
    {typeof event?.reminderMinutes === "number" && <p className="editor-hint">Reminder: {reminderLabel(event.reminderMinutes)}</p>}
    {event?.adjustment && <AdjustmentSummary event={event} timeZone={timeZone}/>}
    {(expanded || item.notes) && item.notes && <p className="cal-detail-notes">{item.notes}</p>}
    <div className="editor-actions">
      {item.assignmentId && <NavLink className="text-link" to={"/assignments/" + item.assignmentId}>{item.editPath === "assignment" ? "Edit through the assignment" : "Open assignment"} <ArrowUpRight size={12}/></NavLink>}
      {SCHOOL_EDIT[item.editPath] && <NavLink className="text-link" to={SCHOOL_EDIT[item.editPath]!.to}>{SCHOOL_EDIT[item.editPath]!.label} <ArrowUpRight size={12}/></NavLink>}
      {item.editPath === "adjust" && <button type="button" className="quiet-action" onClick={() => onEdit(item, "series")} aria-label={"Adjust " + item.title}><Pencil size={13}/> {item.adjusted ? "Change your adjustment" : "Adjust for me"}</button>}
      {item.editPath === "direct" && !item.series && <button type="button" className="quiet-action" onClick={() => onEdit(item, "series")} aria-label={"Edit " + item.title}><Pencil size={13}/> Edit</button>}
      {item.editPath === "direct" && item.series && <><button type="button" className="quiet-action" onClick={() => onEdit(item, "occurrence")}>Edit this date</button><button type="button" className="quiet-action" onClick={() => onEdit(item, "series")}>Edit series</button></>}
      {(canDelete(item) || (item.series && item.editPath === "direct")) && <button type="button" className="quiet-action" onClick={() => onDelete(item)}><Trash2 size={13}/> {item.series ? "Skip this date" : "Delete"}</button>}
    </div>
  </article>;
}

function ConflictPanel({ conflicts, pressure, items, timeZone, workspace, onOpen, setMessage }: { conflicts: ReturnType<typeof detectConflicts>; pressure: ReturnType<typeof deadlinePressure>; items: CalendarItem[]; timeZone: string; workspace: LocalWorkspace; onOpen: (key: string) => void; setMessage: (value: string) => void }) {
  const [proposal, setProposal] = useState<{ key: string; start: number } | null>(null);
  if (!conflicts.length && !pressure.length) return <p className="cal-clear">No overlaps or deadline pile-ups in this range.</p>;
  const movable = (conflict: (typeof conflicts)[number]) => conflict.items.filter(item => !item.readOnly && !item.point && !item.allDay).sort((a, b) => b.priority - a.priority)[0];
  const apply = (item: CalendarItem, start: number) => {
    const end = start + (item.end - item.start);
    const ok = workspace.apply(snapshot => item.series && item.occurrenceKey
      ? editEventOccurrence(snapshot, item.sourceId, item.occurrenceKey, { startsAt: new Date(start).toISOString(), endsAt: new Date(end).toISOString() })
      : updateAcademicEvent(snapshot, item.sourceId, { startsAt: new Date(start).toISOString(), endsAt: new Date(end).toISOString() }));
    setMessage(ok ? "Moved “" + item.title + "” to " + formatTime(start, timeZone) + "." : "Not moved.");
    setProposal(null);
  };
  return <div className="cal-conflicts" aria-label="Conflicts and deadline pressure" role="region">
    {conflicts.map((conflict, index) => {
      const candidate = movable(conflict);
      const open = proposal && candidate && proposal.key === candidate.key;
      return <div className="cal-conflict" key={conflict.kind + index}>
        <AlertTriangle size={13} aria-hidden="true"/><span><b>{conflict.kind === "invalid-range" ? "Canvas data issue" : conflict.kind === "study-over-fixed" ? "Study overlaps a fixed commitment" : conflict.kind === "personal-vs-provider" ? "Overlaps a Canvas event" : "Overlap"}</b><small>{conflict.message}</small>
          <span className="cal-conflict-actions">{conflict.items.map(item => <button key={item.key} type="button" className="link-button" onClick={() => onOpen(item.key)}>{item.title}</button>)}
            {candidate && !open && <button type="button" className="quiet-action" onClick={() => { const start = suggestSlot(candidate, items, timeZone); if (start === null) setMessage("No free slot of the same length that day between 8 AM and 10 PM."); else setProposal({ key: candidate.key, start }); }}>Suggest a time</button>}
            {open && <span className="cal-proposal" role="status">Move “{candidate.title}” to {formatTime(proposal.start, timeZone)}? <button type="button" className="primary-action" onClick={() => apply(candidate, proposal.start)}>Move it</button><button type="button" className="quiet-action" onClick={() => setProposal(null)}>Keep as is</button></span>}
          </span></span>
      </div>;
    })}
    {pressure.map(entry => <div className="cal-conflict is-pressure" key={entry.kind + entry.date + entry.assignmentIds.join()}><AlertTriangle size={13} aria-hidden="true"/><span><b>{entry.kind === "heavy-day" ? "Heavy deadline day · " + formatDate(entry.date, { weekday: "short", month: "short", day: "numeric" }) : "Target after due date"}</b><small>{entry.message}.</small></span></div>)}
  </div>;
}

const TYPE_OPTIONS: Array<{ value: string; label: string; kind: AcademicEventKind; activity?: EventActivity }> = [
  { value: "class", label: "Class", kind: "class" }, { value: "office-hours", label: "Office hours", kind: "class", activity: "office-hours" },
  { value: "exam", label: "Exam", kind: "class", activity: "exam" }, { value: "study", label: "Study block", kind: "study" },
  { value: "reminder", label: "Reminder", kind: "reminder" }, { value: "personal", label: "Personal", kind: "personal" },
];

function EventEditor({ state, view, viewerTimeZone, onSave, onCancel, onRestore, onDeleteSeries }: { state: EditorState; view: AcademicSnapshot; viewerTimeZone: string; onSave: (command: (snapshot: AcademicSnapshot) => AcademicSnapshot, date?: string) => void; onCancel: () => void; onRestore: (event: AcademicEvent, key: string) => void; onDeleteSeries: (event: AcademicEvent) => void }) {
  const event = state.mode === "new" ? undefined : state.event;
  const occurrence = state.mode === "occurrence" ? state.item : undefined;
  const [timeZone, setTimeZone] = useState(event?.timeZone ?? viewerTimeZone);
  const defaultStart = useMemo(() => {
    const date = state.mode === "new" ? state.date : dateKeyOf(Date.now(), viewerTimeZone);
    const hour = Math.min(20, zonedParts(Date.now(), viewerTimeZone).hour + 1);
    return wallTimeToInstant(date === dateKeyOf(Date.now(), viewerTimeZone) ? addDays(date, 1) : date, hour, 0, viewerTimeZone);
  }, [state, viewerTimeZone]);
  const initialStart = occurrence ? occurrence.start : event ? Date.parse(event.startsAt) : defaultStart;
  const initialEnd = occurrence ? occurrence.end : event ? Date.parse(event.endsAt) : defaultStart + HOUR;
  const [title, setTitle] = useState(occurrence?.title ?? event?.title ?? "");
  const [type, setType] = useState<string>(event ? (event.activity ?? event.kind) : "class");
  const [courseId, setCourseId] = useState(event?.courseId ?? "");
  const [assignmentId, setAssignmentId] = useState(event?.assignmentId ?? "");
  const [startsAt, setStartsAt] = useState(toLocalInput(initialStart, timeZone));
  const [endsAt, setEndsAt] = useState(toLocalInput(initialEnd, timeZone));
  const [allDay, setAllDay] = useState(Boolean(event?.allDay));
  const [startDate, setStartDate] = useState(event?.startDate ?? dateKeyOf(initialStart, timeZone));
  const [endDate, setEndDate] = useState(event?.endDate ?? dateKeyOf(initialStart, timeZone));
  const [notes, setNotes] = useState(occurrence?.notes ?? event?.notes ?? "");
  const [location, setLocation] = useState(event?.location ?? "");
  const [reminder, setReminder] = useState(typeof event?.reminderMinutes === "number" ? String(event.reminderMinutes) : "");
  const [frequency, setFrequency] = useState<"" | EventRecurrence["frequency"]>(event?.recurrence?.frequency ?? "");
  const [interval, setInterval] = useState(String(event?.recurrence?.interval ?? 1));
  const [weekdays, setWeekdays] = useState<number[]>(event?.recurrence?.byWeekday ?? [weekdayOf(dateKeyOf(initialStart, timeZone))]);
  const [endMode, setEndMode] = useState<"until" | "count">(event?.recurrence?.count !== undefined ? "count" : "until");
  const [until, setUntil] = useState(event?.recurrence?.until ?? dateKeyOf(Date.parse(view.term.endsAt), viewerTimeZone));
  const [count, setCount] = useState(String(event?.recurrence?.count ?? 10));
  const [error, setError] = useState("");
  // Changing the zone keeps the entered wall-clock times (what a student means when they correct the zone).
  const changeZone = (next: string) => setTimeZone(next);
  const submit = (formEvent: FormEvent<HTMLFormElement>) => {
    formEvent.preventDefault();
    setError("");
    if (occurrence && event) {
      const start = fromLocalInput(startsAt, timeZone), end = fromLocalInput(endsAt, timeZone);
      if (start === null || end === null || end <= start) { setError("Choose an end time later than the start time."); return; }
      onSave(snapshot => editEventOccurrence(snapshot, event.id, occurrence.occurrenceKey!, { startsAt: new Date(start).toISOString(), endsAt: new Date(end).toISOString(), title, notes }), dateKeyOf(start, viewerTimeZone));
      return;
    }
    const option = TYPE_OPTIONS.find(item => item.value === type) ?? TYPE_OPTIONS[0];
    let start: number | null, end: number | null;
    if (allDay) {
      if (!startDate || !endDate || endDate < startDate) { setError("Choose an end date on or after the start date."); return; }
      start = startOfDay(startDate, timeZone); end = startOfDay(addDays(endDate, 1), timeZone);
    } else {
      start = fromLocalInput(startsAt, timeZone); end = fromLocalInput(endsAt, timeZone);
      if (start === null || end === null || end <= start) { setError("Choose an end time later than the start time."); return; }
    }
    let recurrence: EventRecurrence | undefined;
    if (frequency) {
      const every = Number(interval);
      if (!Number.isInteger(every) || every < 1 || every > 12) { setError("Repeat every 1 to 12 periods."); return; }
      if (frequency === "weekly" && !weekdays.length) { setError("Choose at least one day of the week."); return; }
      const firstDate = allDay ? startDate : dateKeyOf(start, timeZone);
      if (endMode === "until" && (!until || until < firstDate)) { setError("The repeat must end on or after the first date."); return; }
      const times = Number(count);
      if (endMode === "count" && (!Number.isInteger(times) || times < 1 || times > 400)) { setError("Repeat between 1 and 400 times."); return; }
      recurrence = { frequency, interval: every, ...(frequency === "weekly" ? { byWeekday: [...weekdays].sort((a, b) => a - b) } : {}), ...(endMode === "until" ? { until } : { count: times }) };
    }
    const input: AcademicEventInput = {
      title, kind: option.kind, courseId: courseId || undefined, assignmentId: assignmentId || undefined, notes,
      startsAt: new Date(start).toISOString(), endsAt: new Date(end).toISOString(), timeZone,
      allDay: allDay || undefined, startDate: allDay ? startDate : undefined, endDate: allDay ? endDate : undefined, activity: option.activity, recurrence,
      location: location.trim() || undefined, reminderMinutes: reminder === "" ? undefined : Number(reminder),
    };
    const date = allDay ? startDate : dateKeyOf(start, viewerTimeZone);
    if (event) onSave(snapshot => updateAcademicEvent(snapshot, event.id, input), date);
    else onSave(snapshot => createAcademicEvent(snapshot, input), date);
  };
  const zones = useMemo(() => timeZones([viewerTimeZone, event?.timeZone ?? ""]), [viewerTimeZone, event?.timeZone]);
  const courses = view.courses.filter(course => courseState(course).inActivePlanning || course.id === event?.courseId);
  return <form className="panel editor-panel event-editor" onSubmit={submit} aria-label="Event editor">
    <div className="panel-head"><div><span className="eyebrow">{occurrence ? "EDIT ONE DATE OF A SERIES" : event ? "EDIT CALENDAR EVENT" : "NEW CALENDAR EVENT"}</span><h3>{occurrence ? "Change only " + formatDate(occurrence.occurrenceKey!) : event ? (event.recurrence ? "Update the whole series" : "Update agenda item") : "Add to your calendar"}</h3></div><button type="button" className="icon-action" aria-label="Close event editor" onClick={onCancel}>×</button></div>
    <div className="editor-grid">
      <label className="wide">Event title<input required maxLength={120} value={title} onChange={item => setTitle(item.target.value)} placeholder="e.g. Biology lecture"/></label>
      {!occurrence && <><label>Event type<select value={type} onChange={item => setType(item.target.value)}>{TYPE_OPTIONS.map(item => <option key={item.value} value={item.value}>{item.label}</option>)}</select></label>
        <label>Course<select value={courseId} onChange={item => { setCourseId(item.target.value); const linked = view.assignments.find(entry => entry.id === assignmentId); if (linked && linked.courseId !== item.target.value) setAssignmentId(""); }}><option value="">No course</option>{courses.map(course => <option key={course.id} value={course.id}>{course.code}</option>)}</select></label>
        <label className="cal-check wide"><input type="checkbox" checked={allDay} onChange={item => setAllDay(item.target.checked)}/>All day</label></>}
      {allDay && !occurrence ? <><label>Start date<input required type="date" value={startDate} onChange={item => { setStartDate(item.target.value); if (endDate < item.target.value) setEndDate(item.target.value); }}/></label><label>End date<input required type="date" value={endDate} min={startDate} onChange={item => setEndDate(item.target.value)}/></label></>
        : <><label>Starts<input required type="datetime-local" value={startsAt} onChange={item => { const previous = durationOf(startsAt, endsAt, timeZone); setStartsAt(item.target.value); const next = fromLocalInput(item.target.value, timeZone); if (next !== null && previous) setEndsAt(toLocalInput(next + previous * 60_000, timeZone)); }}/></label><label>Ends<input required type="datetime-local" value={endsAt} onChange={item => setEndsAt(item.target.value)}/></label>
          <DurationField startsAt={startsAt} endsAt={endsAt} timeZone={timeZone} onEnds={setEndsAt}/></>}
      {!occurrence && <label>Time zone<select value={timeZone} onChange={item => changeZone(item.target.value)}>{zones.map(zone => <option key={zone} value={zone}>{zone}</option>)}</select></label>}
      {!occurrence && <label>Repeats<select value={frequency} onChange={item => setFrequency(item.target.value as typeof frequency)}><option value="">Does not repeat</option><option value="daily">Daily</option><option value="weekly">Weekly</option><option value="monthly">Monthly (same date)</option></select></label>}
      {frequency && !occurrence && <>
        <label>Every<input type="number" min={1} max={12} value={interval} onChange={item => setInterval(item.target.value)} aria-describedby="repeat-unit"/><small id="repeat-unit">{frequency === "daily" ? "day(s)" : frequency === "weekly" ? "week(s)" : "month(s)"}</small></label>
        {frequency === "weekly" && <fieldset className="wide cal-weekdays"><legend>On days</legend>{WEEKDAY_SHORT.map((day, index) => <label key={day} className="cal-check"><input type="checkbox" checked={weekdays.includes(index)} onChange={item => setWeekdays(current => item.target.checked ? [...current, index] : current.filter(value => value !== index))}/>{day}</label>)}</fieldset>}
        <label>Repeat ends<select value={endMode} onChange={item => setEndMode(item.target.value as "until" | "count")}><option value="until">On a date</option><option value="count">After a number of times</option></select></label>
        {endMode === "until" ? <label>Repeat until<input type="date" value={until} onChange={item => setUntil(item.target.value)}/></label> : <label>Number of times<input type="number" min={1} max={400} value={count} onChange={item => setCount(item.target.value)}/></label>}
      </>}
      {!occurrence && <label className="wide">Related assignment<select value={assignmentId} onChange={item => { setAssignmentId(item.target.value); const linked = view.assignments.find(entry => entry.id === item.target.value); if (linked) setCourseId(linked.courseId); }}><option value="">No linked assignment</option>{view.assignments.filter(item => !courseId || item.courseId === courseId).map(item => <option key={item.id} value={item.id}>{item.title}</option>)}</select></label>}
      {!occurrence && <><label>Location<input maxLength={200} value={location} onChange={item => setLocation(item.target.value)} placeholder="e.g. Science Hall 204"/></label>
        <ReminderField value={reminder} onChange={setReminder}/></>}
      <label className="wide">Notes<textarea rows={2} value={notes} onChange={item => setNotes(item.target.value)} placeholder="Bring materials, topics to review, etc."/></label>
    </div>
    {timeZone !== viewerTimeZone && !occurrence && <p className="editor-hint">Times are entered in {timeZone}; the calendar shows them in {viewerTimeZone}.</p>}
    {event?.recurrence && !occurrence && (event.exceptions?.length ?? 0) > 0 && <div className="editor-hint cal-skipped">Skipped dates: {event.exceptions!.map(key => <button key={key} type="button" className="quiet-action" onClick={() => onRestore(event, key)}>Restore {formatDate(key, { month: "short", day: "numeric" })}</button>)}</div>}
    {event?.recurrence && !occurrence && <p className="editor-hint">Changes here apply to every date of the series. Dates you changed on their own keep their own times{frequency ? "" : "; removing the repeat also removes them"}.</p>}
    <div className="editor-actions">{error && <span className="form-error" role="alert">{error}</span>}
      {event?.recurrence && !occurrence && <button type="button" className="quiet-action danger-action" onClick={() => onDeleteSeries(event)}><Trash2 size={13}/> Delete series</button>}
      <button type="button" className="quiet-action" onClick={onCancel}>Cancel</button><button type="submit" className="primary-action"><Save size={14}/>{occurrence ? "Save this date" : event ? "Save changes" : "Save event"}</button></div>
  </form>;
}

/** Duration (minutes) tied to the start and end inputs: changing it moves the end. */
function durationOf(startsAt: string, endsAt: string, timeZone: string): number | null {
  const start = fromLocalInput(startsAt, timeZone), end = fromLocalInput(endsAt, timeZone);
  return start !== null && end !== null && end > start ? Math.round((end - start) / 60_000) : null;
}
function DurationField({ startsAt, endsAt, timeZone, onEnds }: { startsAt: string; endsAt: string; timeZone: string; onEnds: (value: string) => void }) {
  const minutes = durationOf(startsAt, endsAt, timeZone);
  return <label>Duration (minutes)<input type="number" min={5} max={1440} step={5} value={minutes ?? ""} onChange={item => {
    const next = Math.round(Number(item.target.value));
    const start = fromLocalInput(startsAt, timeZone);
    if (start !== null && Number.isFinite(next) && next >= 1 && next <= 1440) onEnds(toLocalInput(start + next * 60_000, timeZone));
  }}/></label>;
}
function ReminderField({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  const options = value !== "" && !REMINDER_OPTIONS.includes(Number(value)) ? [...REMINDER_OPTIONS, Number(value)].sort((a, b) => a - b) : REMINDER_OPTIONS;
  return <label>Reminder<select value={value} onChange={item => onChange(item.target.value)}><option value="">No reminder</option>{options.map(minutes => <option key={minutes} value={String(minutes)}>{reminderLabel(minutes)}</option>)}</select></label>;
}

/** What Canvas says next to what you changed (shown wherever an adjusted Canvas event is opened). */
function AdjustmentSummary({ event, timeZone }: { event: AcademicEvent; timeZone: string }) {
  const adjustment = event.adjustment!;
  const when = (iso: string) => new Intl.DateTimeFormat("en-US", { timeZone, weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }).format(Date.parse(iso));
  const rows: Array<[string, string, string]> = [];
  if (adjustment.fields.includes("title")) rows.push(["Title", event.title, adjustment.official.title]);
  if (adjustment.fields.includes("startsAt") || adjustment.fields.includes("endsAt")) rows.push(["Time", when(event.startsAt) + " – " + when(event.endsAt), when(adjustment.official.startsAt) + " – " + when(adjustment.official.endsAt)]);
  if (adjustment.fields.includes("location")) rows.push(["Location", event.location ?? "", adjustment.official.location || "None"]);
  if (adjustment.fields.includes("notes")) rows.push(["Notes", event.notes, adjustment.official.notes || "None"]);
  return <div className={"cal-adjustment" + (adjustment.canvasChangedSince ? " is-outdated" : "")} role="note">
    <b>Your adjustment (only in NORTHSTAR; Canvas is unchanged)</b>
    {adjustment.canvasChangedSince && <p>Canvas changed this event after you adjusted it. Your values are still shown; compare them below and keep yours or use Canvas’s values.</p>}
    {rows.length > 0 && <dl>{rows.map(([label, yours, official]) => <div key={label}><dt>{label}</dt><dd>Yours: {yours}</dd><dd>Canvas: {official}</dd></div>)}</dl>}
  </div>;
}

/**
 * Canvas events are read-only for NORTHSTAR (the Canvas connection only reads; changing an official Canvas event would
 * need a Canvas write capability the owner has not authorized). A personal adjustment changes what NORTHSTAR shows you:
 * it is stored as a NORTHSTAR overlay, survives refreshes, keeps Canvas's values beside it, and can be cleared.
 */
function AdjustmentEditor({ event, viewerTimeZone, onDone, onCancel }: { event: AcademicEvent; viewerTimeZone: string; onDone: (message: string) => void; onCancel: () => void }) {
  const provider = useProvider();
  const official = event.adjustment?.official ?? { title: event.title, startsAt: event.startsAt, endsAt: event.endsAt, location: event.location, notes: event.notes };
  const [title, setTitle] = useState(event.title);
  const [startsAt, setStartsAt] = useState(toLocalInput(Date.parse(event.startsAt), viewerTimeZone));
  const [endsAt, setEndsAt] = useState(toLocalInput(Date.parse(event.endsAt), viewerTimeZone));
  const [location, setLocation] = useState(event.location ?? "");
  const [notes, setNotes] = useState(event.notes);
  const [reminder, setReminder] = useState(typeof event.reminderMinutes === "number" ? String(event.reminderMinutes) : "");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const save = async (patch: Record<string, unknown>) => {
    setBusy(true);
    const result = await provider.saveOverlay("calendar-event", event.id, patch, "Calendar event adjustment");
    setBusy(false);
    if (result.ok) onDone(result.message); else setError(result.message);
  };
  const submit = (formEvent: FormEvent<HTMLFormElement>) => {
    formEvent.preventDefault();
    setError("");
    const start = fromLocalInput(startsAt, viewerTimeZone), end = fromLocalInput(endsAt, viewerTimeZone);
    if (start === null || end === null || end <= start) { setError("Choose an end time later than the start time."); return; }
    if (!title.trim()) { setError("Give the event a title (or use Canvas’s values)."); return; }
    // A value equal to Canvas's is not an adjustment: it is cleared, so Canvas's later changes show through.
    const startIso = new Date(start).toISOString(), endIso = new Date(end).toISOString();
    void save({
      eventTitle: title.trim() === official.title ? null : title.trim(),
      eventStartsAt: start === Date.parse(official.startsAt) ? null : startIso,
      eventEndsAt: end === Date.parse(official.endsAt) ? null : endIso,
      eventLocation: location.trim() === (official.location ?? "") ? null : location.trim(),
      personalNotes: notes === official.notes ? "" : notes,
      reminderMinutes: reminder === "" ? null : Number(reminder),
    });
  };
  return <form className="panel editor-panel event-editor" onSubmit={submit} aria-label="Adjust Canvas event">
    <div className="panel-head"><div><span className="eyebrow">CANVAS EVENT · PERSONAL ADJUSTMENT</span><h3>{official.title}</h3></div><button type="button" className="icon-action" aria-label="Close event editor" onClick={onCancel}>×</button></div>
    <p className="editor-hint cal-adjust-note">NORTHSTAR reads Canvas but cannot change Canvas events (no Canvas write access is authorized). What you change here is a personal adjustment: it changes how this event appears in NORTHSTAR on this device, Canvas and your instructor see no change, and Canvas’s own values stay available below. A Canvas refresh never removes it.</p>
    {event.adjustment?.canvasChangedSince && <p className="form-error" role="status">Canvas changed this event after your adjustment. Check Canvas’s current values below before saving.</p>}
    <div className="editor-grid">
      <label className="wide">Title<input maxLength={120} value={title} onChange={item => setTitle(item.target.value)}/><small>Canvas: {official.title}</small></label>
      <label>Starts<input required type="datetime-local" value={startsAt} onChange={item => { const previous = durationOf(startsAt, endsAt, viewerTimeZone); setStartsAt(item.target.value); const next = fromLocalInput(item.target.value, viewerTimeZone); if (next !== null && previous) setEndsAt(toLocalInput(next + previous * 60_000, viewerTimeZone)); }}/><small>Canvas: {toLocalInput(Date.parse(official.startsAt), viewerTimeZone).replace("T", " ")}</small></label>
      <label>Ends<input required type="datetime-local" value={endsAt} onChange={item => setEndsAt(item.target.value)}/><small>Canvas: {toLocalInput(Date.parse(official.endsAt), viewerTimeZone).replace("T", " ")}</small></label>
      <DurationField startsAt={startsAt} endsAt={endsAt} timeZone={viewerTimeZone} onEnds={setEndsAt}/>
      <label>Location<input maxLength={200} value={location} onChange={item => setLocation(item.target.value)}/><small>Canvas: {official.location || "none"}</small></label>
      <ReminderField value={reminder} onChange={setReminder}/>
      <label className="wide">Notes (yours)<textarea rows={2} maxLength={20000} value={notes} onChange={item => setNotes(item.target.value)}/></label>
    </div>
    <div className="editor-actions">{error && <span className="form-error" role="alert">{error}</span>}
      {event.adjustment && <button type="button" className="quiet-action" disabled={busy} onClick={() => void save({ eventTitle: null, eventStartsAt: null, eventEndsAt: null, eventLocation: null, personalNotes: "", reminderMinutes: null })}>Use Canvas values</button>}
      <button type="button" className="quiet-action" onClick={onCancel}>Cancel</button><button type="submit" className="primary-action" disabled={busy}><Save size={14}/> Save adjustment</button></div>
  </form>;
}
