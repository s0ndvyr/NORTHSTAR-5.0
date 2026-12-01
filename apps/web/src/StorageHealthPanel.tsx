import { useCallback, useState } from "react";
import { loadAcademicRecoveryEntries, removeAcademicRecoveryEntry, type AcademicRecoveryEntry, type UnreadableReason } from "./domain/academic-repository";
import { auditStoredArtifacts, type ArtifactAuditResult } from "./domain/artifact-audit";
import { deleteAssignmentArtifactFile, readAssignmentArtifactFile } from "./domain/assignment-artifact-storage";

const REASON_LABEL: Record<UnreadableReason, string> = {
  "malformed-json": "Damaged or cut-off text",
  "unsupported-version": "Saved by a different version",
  "invalid-structure": "Unexpected structure",
};

const BLOCKED_MESSAGE: Record<Extract<ArtifactAuditResult, { status: "blocked" }>["reason"], string> = {
  "unreadable-data": "Your saved workspace could not be loaded, so attachment files cannot be checked safely. Nothing was changed.",
  "no-saved-workspace": "No saved workspace was found in this browser, so attachment files cannot be matched to assignments. Nothing was changed.",
  "storage-unavailable": "Browser storage is unavailable, so attachment files cannot be checked. Nothing was changed.",
  "files-unavailable": "Local attachment storage could not be read. Nothing was changed.",
};

function formatBytes(bytes: number): string {
  if (bytes < 1024) return bytes + " B";
  if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + " KB";
  return (bytes / (1024 * 1024)).toFixed(1) + " MB";
}

function download(text: string, fileName: string) {
  const url = URL.createObjectURL(new Blob([text], { type: "application/json" }));
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = fileName;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}

/** Settings panel: archived copies of unreadable data, and a check for attachment files that drifted from the workspace. */
export function StorageHealthPanel() {
  const [entries, setEntries] = useState<AcademicRecoveryEntry[]>(() => loadAcademicRecoveryEntries());
  const [result, setResult] = useState<ArtifactAuditResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  const downloadEntry = useCallback((entry: AcademicRecoveryEntry) => {
    download(entry.raw, "northstar-recovery-copy-" + entry.archivedAt.replace(/[:.]/g, "-") + ".json");
    setMessage("Download started. The archived copy is still stored in this browser.");
  }, []);

  const removeEntry = useCallback((entry: AcademicRecoveryEntry) => {
    if (!window.confirm("Permanently remove this archived copy of your saved data? Download it first if you might need it.")) return;
    setMessage(removeAcademicRecoveryEntry(entry.id) ? "Archived copy removed." : "The archived copy could not be removed. It is still stored.");
    setEntries(loadAcademicRecoveryEntries());
  }, []);

  const check = useCallback(async () => {
    setBusy(true);
    try {
      const next = await auditStoredArtifacts();
      setResult(next);
      setMessage(next.status === "blocked" ? BLOCKED_MESSAGE[next.reason] : "");
    } finally {
      setBusy(false);
    }
  }, []);

  const removeUnlinked = useCallback(async () => {
    const orphanCount = result?.status === "ok" ? result.audit.orphans.length : 0;
    if (!orphanCount) return;
    if (!window.confirm("Permanently remove " + orphanCount + " stored file" + (orphanCount === 1 ? "" : "s") + " that no assignment uses? This cannot be undone.")) return;
    setBusy(true);
    try {
      // Re-check right before deleting: the earlier list may be out of date (another tab, a save in progress).
      const fresh = await auditStoredArtifacts();
      if (fresh.status !== "ok") { setResult(fresh); setMessage(BLOCKED_MESSAGE[fresh.reason]); return; }
      const outcomes = await Promise.allSettled(fresh.audit.orphans.map(file => deleteAssignmentArtifactFile(file.id)));
      const removed = outcomes.filter(outcome => outcome.status === "fulfilled").length;
      const after = await auditStoredArtifacts();
      setResult(after);
      setMessage("Removed " + removed + " of " + fresh.audit.orphans.length + " unlinked file" + (fresh.audit.orphans.length === 1 ? "" : "s") + ".");
    } finally {
      setBusy(false);
    }
  }, [result]);

  /** NSX-029 orphan recovery: an unlinked file can be saved before anyone decides to remove it. */
  const downloadOrphan = useCallback(async (id: string) => {
    try {
      const stored = await readAssignmentArtifactFile(id);
      if (!stored) { setMessage("That file is no longer stored."); return; }
      const url = URL.createObjectURL(stored.blob);
      const anchor = document.createElement("a");
      anchor.href = url; anchor.download = stored.fileName;
      document.body.appendChild(anchor); anchor.click(); anchor.remove();
      URL.revokeObjectURL(url);
      setMessage("Download started. The file is still stored in this browser.");
    } catch {
      setMessage("The file could not be read. Nothing was changed.");
    }
  }, []);

  const audit = result?.status === "ok" ? result.audit : null;
  const orphanBytes = audit ? audit.orphans.reduce((total, file) => total + file.sizeBytes, 0) : 0;

  return (
    <section className="panel settings-panel storage-health" aria-labelledby="storage-health-title">
      <div>
        <span className="eyebrow">STORAGE HEALTH</span>
        <b id="storage-health-title">Recovery copies and attachment files</b>
        <small>Nothing here is removed automatically. Anything permanent asks you to confirm first.</small>
      </div>

      <div className="storage-health-group">
        <h4>Archived copies of unreadable saved data</h4>
        {entries.length === 0 ? <p>No archived copies. A copy appears here only if NORTHSTAR ever has to set aside saved data it could not load.</p> : (
          <ul aria-label="Archived copies">
            {entries.map(entry => (
              <li key={entry.id}>
                <span>{new Date(entry.archivedAt).toLocaleString()} · {REASON_LABEL[entry.reason]} · {formatBytes(entry.raw.length)}</span>
                <span className="storage-health-actions">
                  <button type="button" className="quiet-action" onClick={() => downloadEntry(entry)} aria-label={"Download archived copy from " + entry.archivedAt}>Download</button>
                  <button type="button" className="quiet-action" onClick={() => removeEntry(entry)} aria-label={"Remove archived copy from " + entry.archivedAt}>Remove</button>
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="storage-health-group">
        <h4>Attachment files in this browser</h4>
        <button type="button" className="quiet-action" onClick={() => void check()} disabled={busy}>{busy ? "Checking…" : "Check attachment files"}</button>
        {audit && (
          <ul aria-label="Attachment check results">
            <li>{audit.storedCount} stored file{audit.storedCount === 1 ? "" : "s"}</li>
            <li>{audit.orphans.length} not used by any assignment ({formatBytes(orphanBytes)})</li>
            {audit.recent.length > 0 && <li>{audit.recent.length} added in the last 10 minutes; not eligible for removal yet</li>}
            {audit.protectedByRecovery.length > 0 && <li>{audit.protectedByRecovery.length} kept because a conflict copy or recovery copy refers to {audit.protectedByRecovery.length === 1 ? "it" : "them"}</li>}
            {audit.missingBytes.length > 0 && <li>{audit.missingBytes.length} attachment{audit.missingBytes.length === 1 ? "" : "s"} listed on assignments whose file is not stored here: {audit.missingBytes.map(item => item.fileName).join(", ")}</li>}
          </ul>
        )}
        {audit && audit.orphans.length > 0 && <ul aria-label="Files no assignment uses">{audit.orphans.map(file => <li key={file.id}><span>{file.fileName} · {formatBytes(file.sizeBytes)}</span><span className="storage-health-actions"><button type="button" className="quiet-action" onClick={() => void downloadOrphan(file.id)} aria-label={"Download unlinked file " + file.fileName}>Download</button></span></li>)}</ul>}
        {audit && audit.orphans.length > 0 && <button type="button" className="quiet-action" onClick={() => void removeUnlinked()} disabled={busy}>Remove {audit.orphans.length} unlinked file{audit.orphans.length === 1 ? "" : "s"}</button>}
      </div>
      {message && <p role="status" className="storage-health-message">{message}</p>}
    </section>
  );
}
