import { useState, type ChangeEvent } from "react";
import { Archive, Upload } from "lucide-react";
import type { AcademicSnapshot } from "./domain/academic";
import { clearRestoreJournal, parseStoredSnapshot, readStoredWorkspace, saveAcademicSnapshotResult, writeRestoreJournal } from "./domain/academic-repository";
import { releaseArtifactBytes } from "./domain/artifact-audit";
import { deleteAssignmentArtifactFile, estimateBrowserStorage, putAssignmentArtifactRecords, readAssignmentArtifactBytes } from "./domain/assignment-artifact-storage";
import { BUILD_INFO } from "./domain/build-info";
import { sha256Hex } from "./domain/digest";
import { ARCHIVE_MIME, createWorkspaceArchive, inspectWorkspaceArchive, restoreWorkspaceArchive, type ArchiveInspection } from "./domain/workspace-archive";

const newId = () => (typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : Date.now() + "-" + Math.random().toString(36).slice(2));
const megabytes = (bytes: number) => (bytes / 1048576).toFixed(bytes >= 1048576 ? 1 : 2) + " MB";

const SAVE_REASON: Record<string, string> = {
  "needs-upgrade": "The archive holds information this device can store only after the saved-data upgrade (Settings › Saved data). Nothing was changed.",
  "unreadable-stored-data": "Your current saved data could not be set aside safely first. Nothing was changed.",
  "write-failed": "Browser storage did not accept the restored workspace. Nothing was changed.",
};

/**
 * Settings › Workspace archive (NSX-029): one file with the workspace and every attachment's bytes, and a verified,
 * journaled restore. Everything is checked before anything is written, and nothing is replaced without confirmation.
 */
export function WorkspaceArchivePanel({ onRestored }: { onRestored: (snapshot: AcademicSnapshot) => void }) {
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [pending, setPending] = useState<Extract<ArchiveInspection, { ok: true }> | null>(null);

  const exportArchive = async () => {
    setBusy(true); setMessage("");
    try {
      const result = await createWorkspaceArchive({ readStoredWorkspace, readFile: readAssignmentArtifactBytes, sha256: sha256Hex, now: () => new Date(), appVersion: BUILD_INFO.version });
      if (!result.ok) { setMessage(result.reason === "no-saved-workspace" ? "There is no readable saved workspace in this browser to archive." : "Attachment storage could not be read, so no archive was made."); return; }
      const url = URL.createObjectURL(new Blob(result.chunks as BlobPart[], { type: ARCHIVE_MIME }));
      const anchor = document.createElement("a");
      anchor.href = url; anchor.download = result.fileName;
      document.body.appendChild(anchor); anchor.click(); anchor.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
      const included = result.manifest.attachments.filter(row => row.status === "included").length;
      const missing = result.manifest.attachments.length - included;
      setMessage("Archive download started: workspace and " + included + " attachment file" + (included === 1 ? "" : "s") + " (" + megabytes(result.includedBytes) + ")." + (missing ? " " + missing + " listed attachment" + (missing === 1 ? " was" : "s were") + " not stored in this browser and could not be included." : ""));
    } catch {
      setMessage("The archive could not be created. Nothing was changed.");
    } finally {
      setBusy(false);
    }
  };

  const chooseArchive = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setBusy(true); setMessage(""); setPending(null);
    try {
      const inspection = await inspectWorkspaceArchive(new Uint8Array(await file.arrayBuffer()), { sha256: sha256Hex, parseWorkspace: parseStoredSnapshot });
      if (!inspection.ok) { setMessage("This archive was not restored: " + inspection.problems.slice(0, 3).join(" ") + (inspection.problems.length > 3 ? " (" + (inspection.problems.length - 3) + " more)" : "")); return; }
      setPending(inspection);
    } catch {
      setMessage("The selected file could not be read.");
    } finally {
      setBusy(false);
    }
  };

  const confirmRestore = async () => {
    if (!pending) return;
    setBusy(true);
    try {
      const outcome = await restoreWorkspaceArchive(pending, {
        estimate: estimateBrowserStorage,
        existingSha256: async id => { const stored = await readAssignmentArtifactBytes(id); return stored ? sha256Hex(stored.bytes) : null; },
        putFiles: putAssignmentArtifactRecords,
        writeJournal: writeRestoreJournal,
        clearJournal: clearRestoreJournal,
        saveWorkspace: snapshot => { const result = saveAcademicSnapshotResult(snapshot, true); return result.ok ? { ok: true } : { ok: false, reason: SAVE_REASON[result.reason] ?? "The restored workspace could not be saved. Nothing was changed." }; },
        previousArtifactIds: () => (readStoredWorkspace()?.snapshot.artifacts ?? []).map(item => item.id),
        releaseBytes: ids => releaseArtifactBytes(ids, deleteAssignmentArtifactFile),
        newId, now: () => new Date(),
      });
      if (outcome.status === "restored") {
        onRestored(pending.snapshot);
        setMessage("Archive restored: workspace and " + (outcome.added + outcome.reused) + " attachment file" + (outcome.added + outcome.reused === 1 ? "" : "s") + "." + (outcome.missing ? " " + outcome.missing + " attachment" + (outcome.missing === 1 ? " was" : "s were") + " not in the archive." : ""));
      } else {
        setMessage(outcome.detail + (outcome.status === "failed" && !outcome.cleanedUp ? " Some copied files could not be cleared; Settings › Storage health can remove them after you confirm." : ""));
      }
      setPending(null);
    } finally {
      setBusy(false);
    }
  };

  return <section className="panel settings-panel workspace-archive-panel" aria-labelledby="workspace-archive-title">
    <div>
      <span className="eyebrow">WORKSPACE ARCHIVE</span>
      <b id="workspace-archive-title">Archive everything, including attachment files</b>
      <small>One .zip file with your saved workspace and the bytes of every attachment, each with a checksum. You can open it in the Files app. Restoring checks every file first and replaces this browser's workspace only after you confirm.</small>
      {pending && <div className="archive-confirm" role="group" aria-label="Confirm archive restore">
        <small>Ready to restore: workspace revision {pending.manifest.workspace.revision} from {new Date(pending.manifest.createdAt).toLocaleString()}, {pending.files.length} attachment file{pending.files.length === 1 ? "" : "s"} ({megabytes(pending.totalBytes)}){pending.missing.length ? ", " + pending.missing.length + " listed without bytes" : ""}. Your current workspace will be replaced; its attachment files are removed only if nothing else still uses them.</small>
        <div className="data-upgrade-actions"><button className="primary-action" disabled={busy} onClick={() => void confirmRestore()}>Restore this archive</button><button className="quiet-action" disabled={busy} onClick={() => setPending(null)}>Cancel</button></div>
      </div>}
      {message && <small role="status">{message}</small>}
    </div>
    <div className="data-upgrade-actions">
      <button className="primary-action" disabled={busy} onClick={() => void exportArchive()}><Archive size={14}/> Download archive</button>
      <label className="quiet-action import-backup"><Upload size={14}/> Restore archive<input type="file" accept=".zip,application/zip" disabled={busy} onChange={event => void chooseArchive(event)}/></label>
    </div>
  </section>;
}
