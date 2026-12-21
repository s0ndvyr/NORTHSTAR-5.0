import { useEffect, useState, type ChangeEvent } from "react";
import { loadAllWorldStyles } from "../appearance/world-styles";
import { NavLink } from "react-router-dom";
import { ArrowUpRight, Check, Download, RotateCcw, Upload } from "lucide-react";
import { WORLDS } from "../../domain/worlds";
import { BUILD_INFO } from "../../domain/build-info";
import { createAcademicBackup, parseAcademicBackup } from "../../domain/academic-repository";
import { workspaceKind } from "../../domain/workspace-kind";
import { DataUpgradePanel } from "../../DataUpgradePanel";
import { StorageHealthPanel } from "../../StorageHealthPanel";
import { WorkspaceArchivePanel } from "../../WorkspaceArchivePanel";
import { ServerStatusPanel } from "../../workspaces/ServerStatus";
import { WorkspaceKindPanel } from "../../workspaces/WorkspaceKindPanel";
import { useAcademic } from "../academic-context";
import { useAppearance } from "../appearance/AppearanceProvider";
import { AcademicCalendarPanel } from "./AcademicCalendarPanel";
import { PersonalBackupPanel } from "./PersonalBackupPanel";

/**
 * Settings (5.0.6.1 regrouping, D-2): the same panels as 5.0.5.7, now in five groups; 5.0.6.3 adds the Academic Calendar group. No capability was removed or
 * changed; only their order and grouping. Backups use the stored local workspace, never the merged view (D-502-D1).
 */
export const SETTINGS_GROUPS = [
  { id: "appearance", label: "Appearance and Worlds" },
  { id: "academic", label: "Academic Calendar" },
  { id: "dashboard", label: "Dashboard" },
  { id: "canvas-data", label: "Canvas and Data" },
  { id: "backup", label: "Backup and Recovery" },
  { id: "advanced", label: "Advanced" },
] as const;

export function useSettingsModel() {
  const { local: snapshot, storedVersion, actions } = useAcademic();
  const [message, setMessage] = useState("");
  const exportBackup = () => {
    const blob = new Blob([createAcademicBackup(snapshot, storedVersion === 1 ? 1 : 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url; anchor.download = `northstar-backup-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(anchor); anchor.click(); anchor.remove(); URL.revokeObjectURL(url);
    setMessage("Backup exported. Local file attachments are excluded; download those separately from each assignment.");
  };
  const importBackup = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    try {
      const restored = parseAcademicBackup(await file.text());
      if (!restored) { setMessage("That file is not a valid NORTHSTAR academic backup."); return; }
      if (window.confirm("Restore this backup and replace the current local academic workspace?")) { actions.importBackup(restored); setMessage("Backup restored in this browser."); }
    } catch { setMessage("The selected file could not be read."); }
    finally { event.target.value = ""; }
  };
  const resetDemo = () => { if (window.confirm("Reset this browser’s NORTHSTAR demo workspace? This replaces current local changes.")) { actions.resetDemo(); setMessage("Demo workspace reset."); } };
  return { snapshot, storedVersion, message, exportBackup, importBackup, resetDemo, isDemo: workspaceKind(snapshot) === "demo", restored: actions.restored };
}

const Group = ({ id, label, children }: { id: string; label: string; children: React.ReactNode }) =>
  <section className="settings-group" id={"settings-" + id} aria-labelledby={"settings-" + id + "-title"}><h2 className="eyebrow" id={"settings-" + id + "-title"}>{label.toUpperCase()}</h2><div className="settings-grid">{children}</div></section>;

export function SettingsPage() {
  const m = useSettingsModel();
  const appearance = useAppearance();
  const theme = appearance.theme;
  // The world gallery renders every world live, so it needs every world's stylesheet (fetched once, then cached).
  useEffect(() => { void loadAllWorldStyles(); }, []);
  return <div className="content workspace-page"><div className="page-intro"><div className="eyebrow"><i/> PERSONALIZE & PROTECT</div><h1>Settings<em>.</em></h1><p>Manage this browser’s academic workspace and protect your local work.</p></div>
    <nav className="segmented settings-nav" aria-label="Settings sections">{SETTINGS_GROUPS.map(group => <a key={group.id} href={"#settings-" + group.id}>{group.label}</a>)}</nav>
    <Group id="appearance" label="Appearance and Worlds">
      <section className="panel settings-panel world-panel"><div><span className="eyebrow">THEME WORLDS</span><b>Workspace theme</b><small>Each world is its own NORTHSTAR: colour, light, navigation, cards and type. Your courses, work and dashboard layouts are the same in every world. Your choice stays on this browser.</small></div><div className="world-grid" role="group" aria-label="Workspace theme">{WORLDS.map(world => <button type="button" key={world.id} className={"world-card" + (theme === world.id ? " active" : "")} aria-pressed={theme === world.id} aria-label={world.name} onClick={event => { const box = event.currentTarget.getBoundingClientRect(); appearance.setTheme(world.id, event.clientX || event.clientY ? { x: event.clientX, y: event.clientY } : { x: box.left + box.width / 2, y: box.top + box.height / 2 }); }}><span className="world-preview" data-theme={world.id} aria-hidden="true"><i className="wp-rail"/><i className="wp-card"><b/><b/><em/></i><i className="wp-card wp-card-2"><b/><em/></i></span><span className="world-name">{world.name}{theme === world.id && <Check size={14} aria-hidden="true"/>}</span><small>{world.tagline}</small></button>)}</div></section>
      <section className="panel settings-panel"><div><span className="eyebrow">COURSES</span><b>Course order, pins, colours and icons</b><small>Pin courses and arrange their order on the Courses page; choose a course’s colour and icon in its workspace (Overview). These are your NORTHSTAR preferences and are never sent to Canvas.</small>{appearance.message&&<small role="status">{appearance.message}</small>}</div><NavLink className="quiet-action" to="/courses">Open Courses <ArrowUpRight size={13}/></NavLink></section>
    </Group>
    <Group id="academic" label="Academic Calendar">
      <AcademicCalendarPanel/>
    </Group>
    <Group id="dashboard" label="Dashboard">
      <section className="panel settings-panel"><div><span className="eyebrow">DASHBOARD STUDIO</span><b>Layouts, cards and display</b><small>Saved layouts, starter layouts, Reset to Default and card options are managed on the Overview with Customize and Layouts.</small></div><NavLink className="quiet-action" to="/">Open Overview <ArrowUpRight size={13}/></NavLink></section>
    </Group>
    <Group id="canvas-data" label="Canvas and Data">
      <ServerStatusPanel/>
      <section className="panel settings-panel"><div><span className="eyebrow">INSTITUTION INTEGRATION</span><b>Canvas connection</b><small>Review the local adapter state and future connection safeguards. No institution account is connected.</small></div><NavLink className="quiet-action" to="/integrations/canvas">View Canvas status <ArrowUpRight size={13}/></NavLink></section>
      <WorkspaceKindPanel snapshot={m.snapshot} onRestored={m.restored}/>
      <DataUpgradePanel snapshot={m.snapshot} storedVersion={m.storedVersion} onRestored={m.restored}/>
    </Group>
    <Group id="backup" label="Backup and Recovery">
      <section className="panel settings-panel"><div><span className="eyebrow">BACKUP & RECOVERY</span><b>Export your academic workspace</b><small>Download courses, assignments, calendar events, grade records, resources, flashcards and saved writing drafts as a validated JSON backup. Binary file attachments are excluded and must be downloaded separately from their assignment pages.</small></div><button className="primary-action" onClick={m.exportBackup}><Download size={14}/> Export backup</button></section>
      <section className="panel settings-panel"><div><span className="eyebrow">RESTORE</span><b>Restore from a NORTHSTAR backup</b><small>Import a previously exported backup. This replaces the current local workspace after confirmation.</small></div><label className="primary-action import-backup"><Upload size={14}/> Choose backup<input type="file" accept="application/json,.json" onChange={m.importBackup}/></label></section>
      {m.isDemo&&<section className="panel settings-panel"><div><span className="eyebrow">DEMO DATA</span><b>Reset local demo data</b><small>Restore the original illustrative courses, assignments, calendar events, grade records, resources and study cards. Saved writing drafts are cleared.</small></div><button className="quiet-action" onClick={m.resetDemo}><RotateCcw size={14}/> Reset demo workspace</button></section>}
      <PersonalBackupPanel/>
      <WorkspaceArchivePanel onRestored={m.restored}/>
      <StorageHealthPanel/>
    </Group>
    <Group id="advanced" label="Advanced">
      <section className="panel settings-panel advanced-panel" aria-labelledby="advanced-settings-title"><div><span className="eyebrow">ADVANCED</span><b id="advanced-settings-title">Developer Console</b><small>System health, the diagnostic event history, the Canvas connection inspector, errors, diagnostic settings and a sanitized report to copy. It never shows your Canvas token, keys or course content.</small></div><NavLink className="primary-action" to="/settings/developer">Open Developer Console <ArrowUpRight size={13}/></NavLink></section>
      <section className="panel settings-panel build-panel" aria-labelledby="build-identity-title"><div><span className="eyebrow">ABOUT THIS BUILD</span><b id="build-identity-title">NORTHSTAR {BUILD_INFO.version} · Development preview</b><small>This is a development preview of NORTHSTAR 5.0 work in progress. It is not the production NORTHSTAR site, and its data stays in this browser.</small></div><dl className="build-details"><dt>Version</dt><dd>{BUILD_INFO.version}</dd><dt>Channel</dt><dd>Development preview — not production</dd><dt>Commit</dt><dd>{BUILD_INFO.commit}</dd><dt>Branch</dt><dd>{BUILD_INFO.branch}</dd><dt>Working tree</dt><dd>{BUILD_INFO.dirty?"Uncommitted local changes":"Clean (matches the commit)"}</dd><dt>Built by</dt><dd>{BUILD_INFO.source}</dd><dt>Built at</dt><dd>{BUILD_INFO.builtAt}</dd></dl></section>
    </Group>
    {m.message&&<div className="settings-message" role="status">{m.message}</div>}<div className="footnote">Local browser storage only · No cloud backup or synchronization is connected. Keep exported backup files private.</div></div>;
}
