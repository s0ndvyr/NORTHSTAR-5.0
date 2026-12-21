import { useMemo, useState, type ChangeEvent } from "react";
import { Upload } from "lucide-react";
import { localTimeZone } from "../../domain/timezone";
import { PERIOD_KIND_LABELS, PERIOD_KINDS, type PeriodKind, type ScheduleException, type SchedulePeriod, type SchoolSchedule } from "../../domain/school-schedule";
import {
  CSV_FIELDS, closuresFrom, datesWithPeriods, parseCsv, parseIcs, periodsFromDate, reviewAgainst, reviewExceptions, rowsToPeriods, suggestMapping,
  type CsvMapping, type ImportedEvent,
} from "../../domain/schedule-import";
import { newId } from "../personal/ids";

type Mode = "new-and-use" | "new-only" | "replace";
const MODE_LABELS: Record<Mode, string> = { "new-and-use": "Add as a new bell schedule and use it for this day", "new-only": "Add as a new bell schedule only", replace: "Replace this day’s current bell schedule" };
const FIELD_LABELS = { day: "Rotation day", name: "Name", start: "Start", end: "End", kind: "Kind", room: "Room", teacher: "Teacher" } as const;

/**
 * Schedule import (docs/5.0.7/SCHEDULE-ENGINE-5.0.7.md §Import): a file is parsed, previewed, mapped and corrected,
 * reviewed against what exists, and applied only on confirmation, into the page's unsaved draft. By default everything is
 * added as new; an existing bell schedule is replaced only when the student picks "Replace" for that day.
 */
export function ScheduleImport({ schedule, change, onDone }: { schedule: SchoolSchedule; change: (fn: (s: SchoolSchedule) => SchoolSchedule) => void; onDone: (message: string) => void }) {
  const zone = schedule.timeZone || localTimeZone();
  const [file, setFile] = useState<{ name: string; kind: "ics" | "csv"; text: string } | null>(null);
  const [problems, setProblems] = useState<string[]>([]);
  const labels = schedule.rotation?.dayLabels ?? ["A", "B"];
  // ICS state
  const ics = useMemo(() => (file?.kind === "ics" ? parseIcs(file.text, zone) : null), [file, zone]);
  const [dateFor, setDateFor] = useState<string[]>([]);
  const [closurePick, setClosurePick] = useState<Record<string, boolean>>({});
  // CSV state
  const csv = useMemo(() => (file?.kind === "csv" ? parseCsv(file.text) : null), [file]);
  const [mapping, setMapping] = useState<CsvMapping>({});
  // Shared: per rotation day, the proposed periods (editable kinds) and how to apply them
  const [kinds, setKinds] = useState<Record<string, PeriodKind>>({});
  const [modes, setModes] = useState<Mode[]>([]);

  const onFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const chosen = event.target.files?.[0];
    if (!chosen) return;
    const text = await chosen.text().catch(() => null);
    if (text === null) { setProblems(["The file could not be read."]); return; }
    const kind = /\.ics$/i.test(chosen.name) || /BEGIN:VCALENDAR/i.test(text) ? "ics" : "csv";
    setFile({ name: chosen.name, kind, text }); setKinds({}); setModes(labels.map(() => "new-and-use")); setClosurePick({});
    if (kind === "csv") { const parsed = parseCsv(text); setMapping(suggestMapping(parsed.header)); setProblems(parsed.problems); }
    else { const parsed = parseIcs(text, zone); const dates = datesWithPeriods(parsed.events); setDateFor(labels.map((_, i) => dates[i]?.date ?? "")); setProblems(parsed.problems); }
  };

  const ids = useMemo(() => { let n = 0; return (prefix: string) => `${prefix}-import-${++n}`; }, [file, mapping]);
  const csvResults = useMemo(() => (csv ? rowsToPeriods(csv.rows, mapping, ids) : []), [csv, mapping, ids]);
  const proposed: SchedulePeriod[][] = useMemo(() => labels.map((label, i) => {
    if (ics) return dateFor[i] ? periodsFromDate(ics.events as ImportedEvent[], dateFor[i], ids) : [];
    if (csv) return csvResults.filter(r => r.period && (mapping.day === undefined ? i === 0 : r.day.trim().toLowerCase() === label.trim().toLowerCase())).map(r => r.period!);
    return [];
  }).map(periods => periods.map(p => ({ ...p, kind: kinds[p.name + p.start] ?? p.kind }))), [labels, ics, csv, dateFor, csvResults, mapping.day, ids, kinds]);
  const existingFor = (i: number) => schedule.templates.find(t => t.id === schedule.dayTemplates[i]) ?? null;
  const closures = useMemo(() => (ics ? reviewExceptions(closuresFrom(ics.events, ids), schedule.exceptions) : []), [ics, schedule.exceptions, ids]);
  const picked: ScheduleException[] = closures.filter(c => closurePick[c.exception.startsOn + c.exception.label] && !c.duplicate).map(c => ({ ...c.exception, id: newId("exc") }));
  const unmatchedCsv = csv ? csvResults.filter(r => r.period && mapping.day !== undefined && !labels.some(l => l.trim().toLowerCase() === r.day.trim().toLowerCase())).length : 0;
  const totalPeriods = proposed.reduce((n, list) => n + list.length, 0);

  const apply = () => {
    change(current => {
      let next = current;
      if (!next.rotation) next = { ...next, rotation: { dayLabels: labels, anchors: [], schoolWeekdays: [1, 2, 3, 4, 5], weekdayRule: null }, dayTemplates: labels.map(() => "") };
      labels.forEach((label, i) => {
        const periods = proposed[i].map(p => ({ ...p, id: newId("p") }));
        if (!periods.length) return;
        const mode = modes[i] ?? "new-and-use";
        const existing = next.templates.find(t => t.id === next.dayTemplates[i]);
        if (mode === "replace" && existing) { next = { ...next, templates: next.templates.map(t => t.id === existing.id ? { ...t, periods } : t) }; return; }
        const template = { id: newId("tpl"), name: `${label} day (imported)`, periods };
        next = { ...next, templates: [...next.templates, template], dayTemplates: mode === "new-only" ? next.dayTemplates : next.rotation!.dayLabels.map((_, k) => k === i ? template.id : next.dayTemplates[k] ?? "") };
      });
      return { ...next, exceptions: [...next.exceptions, ...picked] };
    });
    onDone(`Imported ${totalPeriods} period${totalPeriods === 1 ? "" : "s"}${picked.length ? ` and ${picked.length} day${picked.length === 1 ? "" : "s"} off` : ""} into your draft. Review it, set the anchor if needed, then Save.`);
  };

  return <section className="panel schedule-import" aria-label="Import a schedule">
    <div className="panel-head"><div><span className="eyebrow">IMPORT</span><h3>From an .ics calendar or a .csv table</h3></div>
      <label className="quiet-action schedule-file"><Upload size={14}/> Choose a file<input type="file" accept=".ics,.csv,text/calendar,text/csv,.txt" onChange={onFile}/></label></div>
    <p className="editor-hint">Nothing changes until you confirm, and then only your unsaved draft changes. Existing bell schedules are kept unless you choose to replace one. Times are read in {zone}.</p>
    {file && <p className="editor-hint"><b>{file.name}</b> · {file.kind === "ics" ? `${ics?.events.length ?? 0} events` : `${csv?.rows.length ?? 0} rows`}</p>}
    {problems.length > 0 && <ul className="schedule-problems">{problems.map(p => <li key={p}>{p}</li>)}</ul>}

    {csv && csv.header.length > 0 && <fieldset className="schedule-mapping"><legend>Columns</legend>{CSV_FIELDS.map(field => <label key={field}>{FIELD_LABELS[field]}<select value={mapping[field] ?? ""} onChange={event => setMapping({ ...mapping, [field]: event.target.value === "" ? undefined : Number(event.target.value) })}><option value="">Not in the file</option>{csv.header.map((h, i) => <option key={i} value={i}>{h || `Column ${i + 1}`}</option>)}</select></label>)}</fieldset>}
    {csv && csvResults.some(r => r.problems.length) && <details className="schedule-rowproblems" open><summary>{csvResults.filter(r => r.problems.length).length} row(s) will not be imported</summary><ul>{csvResults.filter(r => r.problems.length).map(r => <li key={r.row}>Row {r.row}: {r.problems.join(" ")}</li>)}</ul></details>}
    {unmatchedCsv > 0 && <p className="editor-hint">{unmatchedCsv} row(s) name a rotation day that is not {labels.join(" or ")}: add that day under Rotation first, or correct the file.</p>}

    {file && labels.map((label, i) => {
      const review = reviewAgainst(proposed[i], existingFor(i));
      return <div className="schedule-import-day" key={label + i}>
        <div className="schedule-row"><b className="ab-badge">{label}</b>
          {ics && <label>Copy the periods of<select value={dateFor[i] ?? ""} onChange={event => setDateFor(dateFor.map((d, k) => k === i ? event.target.value : d))}><option value="">Nothing</option>{datesWithPeriods(ics.events).map(d => <option key={d.date} value={d.date}>{d.date} ({d.count})</option>)}</select></label>}
          <label>Apply<select value={modes[i] ?? "new-and-use"} onChange={event => setModes(labels.map((_, k) => k === i ? event.target.value as Mode : modes[k] ?? "new-and-use"))}>{(Object.keys(MODE_LABELS) as Mode[]).filter(m => m !== "replace" || existingFor(i)).map(m => <option key={m} value={m}>{MODE_LABELS[m]}</option>)}</select></label></div>
        {review.length ? <ol className="schedule-import-preview">{review.map(({ period, status, with: other }) => <li key={period.id} className={"is-" + status}><time>{period.start}–{period.end}</time><b>{period.name}</b>
          <select aria-label={"Kind of " + period.name} value={period.kind} onChange={event => setKinds({ ...kinds, [period.name + period.start]: event.target.value as PeriodKind })}>{PERIOD_KINDS.map(k => <option key={k} value={k}>{PERIOD_KIND_LABELS[k]}</option>)}</select>
          <small>{status === "duplicate" ? "Already in your " + label + "-day schedule" : status === "conflict" ? "Overlaps “" + (other?.name || "") + "” in your current " + label + "-day schedule" : period.room ? "Room " + period.room : "New"}</small></li>)}</ol>
          : <p className="dash-empty">Nothing to import for {label} day.</p>}
      </div>;
    })}

    {closures.length > 0 && <fieldset className="schedule-closures"><legend>All-day events: add as days off?</legend>{closures.map(({ exception, duplicate }) => <label key={exception.startsOn + exception.label} className={duplicate ? "is-duplicate" : ""}><input type="checkbox" disabled={duplicate} checked={Boolean(closurePick[exception.startsOn + exception.label])} onChange={event => setClosurePick({ ...closurePick, [exception.startsOn + exception.label]: event.target.checked })}/>{exception.label} · {exception.startsOn}{exception.endsOn !== exception.startsOn ? " – " + exception.endsOn : ""}{duplicate ? " (already a special day)" : ""}</label>)}</fieldset>}

    {file && <div className="schedule-import-confirm"><p><b>Will be added:</b> {totalPeriods} period{totalPeriods === 1 ? "" : "s"} in {proposed.filter(p => p.length).length} bell schedule{proposed.filter(p => p.length).length === 1 ? "" : "s"}{picked.length ? `, ${picked.length} day${picked.length === 1 ? "" : "s"} off` : ""}.{modes.some((m, i) => m === "replace" && proposed[i].length && existingFor(i)) ? " Replaced: " + labels.filter((_, i) => modes[i] === "replace" && proposed[i].length && existingFor(i)).map(l => l + "-day bell schedule").join(", ") + "." : " Nothing is replaced."}</p>
      <button type="button" className="primary-action" disabled={!totalPeriods && !picked.length} onClick={apply}>Add to my draft</button></div>}
  </section>;
}
