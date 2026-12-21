import { useState, type ChangeEvent } from "react";
import { Download, Upload } from "lucide-react";
import { BUILD_INFO } from "../../domain/build-info";
import { createPersonalBackup, readPersonalBackup, type PersonalBackupReading } from "../../domain/personal-backup";
import { usePlanner, useSchedule } from "../personal/PersonalProvider";
import "./personal-backup.css";

/** 5.0.7: export and restore the school schedule and planner (NORTHSTAR-owned; separate from the academic workspace). */
export function PersonalBackupPanel() {
  const schedule = useSchedule();
  const planner = usePlanner();
  const [pending, setPending] = useState<Extract<PersonalBackupReading, { ok: true }> | null>(null);
  const [message, setMessage] = useState("");
  const exportFile = () => {
    const now = new Date();
    const blob = new Blob([createPersonalBackup(schedule.document, planner.document, BUILD_INFO.version, now)], { type: "application/json" });
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob); link.download = "northstar-schedule-and-planner-" + now.toISOString().slice(0, 10) + ".json"; link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
    setMessage("Schedule and planner exported. Keep the file private.");
  };
  const choose = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]; event.target.value = "";
    if (!file) return;
    const read = readPersonalBackup(await file.text());
    if (!read.ok) { setPending(null); setMessage("Not restored: " + read.reason); return; }
    setPending(read); setMessage("");
  };
  const restore = () => {
    if (!pending) return;
    const okSchedule = schedule.update(current => ({ ...pending.schedule, revision: current.revision }));
    const okPlanner = okSchedule && planner.update(current => ({ ...pending.planner, revision: current.revision }));
    setMessage(okSchedule && okPlanner ? "Schedule and planner restored in this browser." : "Not fully restored: " + (schedule.message || planner.message || "storage refused the change") + (okSchedule ? " The schedule was restored; the planner was not." : ""));
    setPending(null);
  };
  const s = pending?.summary;
  return <section className="panel settings-panel" aria-labelledby="personal-backup-title"><div><span className="eyebrow">SCHEDULE & PLANNER</span><b id="personal-backup-title">Back up your schedule and planner</b>
    <small>Your A/B rotation, bell schedules, days off, tasks, notes, grade targets, effort estimates and focus log, as one JSON file. Study sessions and reminders are calendar events and travel with the academic workspace backup. No Canvas data or tokens are included.</small></div>
    <div className="dash-row-actions"><button type="button" className="quiet-action" onClick={exportFile}><Download size={14}/> Export schedule and planner</button>
      <label className="quiet-action import-backup"><Upload size={14}/> Restore from file<input type="file" accept="application/json,.json" onChange={choose}/></label></div>
    {s && <div className="personal-backup-review" role="group" aria-label="Backup to restore">
      <p>From {s.createdAt ? new Date(s.createdAt).toLocaleString("en-US", { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" }) : "an unknown date"}{s.appVersion ? ` (NORTHSTAR ${s.appVersion})` : ""}: {s.rotationDays.length ? s.rotationDays.join("/") + " rotation" : "no rotation"}, {s.bellSchedules} bell schedule{s.bellSchedules === 1 ? "" : "s"} with {s.periods} periods, {s.exceptions} day{s.exceptions === 1 ? "" : "s"} off or special; {s.tasks} task{s.tasks === 1 ? "" : "s"}, {s.notes} note{s.notes === 1 ? "" : "s"}, {s.goals} grade target{s.goals === 1 ? "" : "s"}, {s.efforts} effort estimate{s.efforts === 1 ? "" : "s"}, {s.focusSessions} focus session{s.focusSessions === 1 ? "" : "s"}.</p>
      {pending!.problems.length > 0 && <p className="editor-hint">Notes from the check: {pending!.problems.join(" ")}</p>}
      <p className="editor-hint">Restoring replaces your current schedule and planner in this browser. Export them first if you may want them back.</p>
      <span className="dash-row-actions"><button type="button" className="primary-action" onClick={restore}>Replace with this backup</button><button type="button" className="quiet-action" onClick={() => setPending(null)}>Cancel</button></span>
    </div>}
    {message && <p className="editor-hint" role="status">{message}</p>}
  </section>;
}
