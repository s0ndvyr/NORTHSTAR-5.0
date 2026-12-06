import { useState } from "react";
import { Download, FolderArchive } from "lucide-react";
import type { AcademicSnapshot } from "../domain/academic";
import { loadArchivedWorkspaces, restoreArchivedWorkspace, startPersonalWorkspace, workspaceKind, type ArchivedWorkspace, type SwitchOutcome } from "../domain/workspace-kind";

const KIND_LABEL = { demo: "Demo workspace", personal: "Personal workspace" } as const;
const FAILURE: Record<Exclude<SwitchOutcome, { ok: true }>["reason"], string> = {
  "archive-failed": "The current workspace could not be archived first (browser storage may be full or blocked), so nothing was changed.",
  "not-found": "That archived workspace is no longer available. Nothing was changed.",
  unreadable: "That archived workspace cannot be read by this version. Nothing was changed; you can still download it.",
  "write-failed": "The workspace could not be saved. Your previous workspace is archived and nothing was deleted.",
  "needs-upgrade": "Upgrade your saved data first (Settings › Data upgrade). Nothing was changed.",
  "upgrade-failed": "The saved data could not be upgraded. Nothing was changed.",
  "unreadable-stored-data": "Saved data that cannot be loaded is in the way; recover it first. Nothing was changed.",
  "conflict-not-preserved": "The change could not be saved safely. Nothing was changed.",
  "invalid-snapshot": "That workspace is not valid. Nothing was changed.",
  unavailable: "Browser storage is unavailable. Nothing was changed.",
};

/** Settings: which workspace is open, start an empty personal workspace (the demo is archived, never deleted), restore an archived one. */
export function WorkspaceKindPanel({ snapshot, onRestored }: { snapshot: AcademicSnapshot; onRestored: (snapshot: AcademicSnapshot) => void }) {
  const [archive, setArchive] = useState<ArchivedWorkspace[]>(() => loadArchivedWorkspaces());
  const [message, setMessage] = useState("");
  const kind = workspaceKind(snapshot);
  const finish = (outcome: SwitchOutcome, done: string) => {
    setArchive(loadArchivedWorkspaces());
    if (!outcome.ok) { setMessage(FAILURE[outcome.reason]); return; }
    onRestored(outcome.snapshot);
    setMessage(done);
  };
  const start = () => {
    if (!window.confirm("Start your personal workspace? The current " + KIND_LABEL[kind].toLowerCase() + " is archived in this browser (never deleted) and your personal workspace starts empty. No demo course, assignment, event, grade or study card is copied into it.")) return;
    finish(startPersonalWorkspace(snapshot), "Your personal workspace is open and empty. The previous workspace is archived below.");
  };
  const restore = (entry: ArchivedWorkspace) => {
    if (!window.confirm("Open this archived " + KIND_LABEL[entry.kind].toLowerCase() + "? The current workspace is archived first, so nothing is lost.")) return;
    finish(restoreArchivedWorkspace(entry.id, snapshot), KIND_LABEL[entry.kind] + " restored. The workspace you had open is archived below.");
  };
  const download = (entry: ArchivedWorkspace) => {
    const url = URL.createObjectURL(new Blob([entry.raw], { type: "application/json" }));
    const anchor = document.createElement("a");
    anchor.href = url; anchor.download = "northstar-archived-" + entry.kind + "-workspace-" + entry.archivedAt.replace(/[:.]/g, "-") + ".json";
    document.body.appendChild(anchor); anchor.click(); anchor.remove(); URL.revokeObjectURL(url);
  };
  return <section className="panel settings-panel workspace-kind-panel" aria-label="Workspace">
    <div><span className="eyebrow">WORKSPACE</span><b>Open now: {KIND_LABEL[kind]}</b><small>{kind === "demo" ? "Illustrative demo data. Start your personal workspace to keep your own courses apart from it: the demo is archived in this browser, never deleted, and nothing from it is copied over." : "Your own records only. Demo data is not mixed in. Add courses in Courses, or connect Canvas."}</small></div>
    {kind === "demo" && <button className="primary-action" onClick={start}><FolderArchive size={14}/> Start my personal workspace</button>}
    {archive.length > 0 && <ul aria-label="Archived workspaces">{archive.map(entry => <li key={entry.id}><span>{KIND_LABEL[entry.kind]} · archived {new Date(entry.archivedAt).toLocaleString()}</span><button className="quiet-action" onClick={() => restore(entry)}>Open</button><button className="quiet-action" aria-label={"Download archived " + KIND_LABEL[entry.kind].toLowerCase()} onClick={() => download(entry)}><Download size={13}/></button></li>)}</ul>}
    {message && <p role="status">{message}</p>}
  </section>;
}
