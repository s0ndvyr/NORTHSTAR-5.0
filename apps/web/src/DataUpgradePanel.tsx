import { useState } from "react";
import { Download, RotateCcw, Trash2 } from "lucide-react";
import type { AcademicSnapshot } from "./domain/academic";
import { LOSS_DESCRIPTIONS } from "./domain/academic-schema";
import { createAcademicBackup, createLossyV1Backup, loadPremigrationEntries, removePremigrationEntry, restorePremigrationEntry, type StoredSchemaVersion } from "./domain/academic-repository";
import { upgradeGate } from "./domain/data-upgrade-gate";

export function downloadText(text: string, fileName: string, type = "application/json"): void {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const anchor = document.createElement("a");
  anchor.href = url; anchor.download = fileName;
  document.body.appendChild(anchor); anchor.click(); anchor.remove();
  URL.revokeObjectURL(url);
}

const stamp = () => new Date().toISOString().replace(/[:.]/g, "-");

/**
 * Settings › Saved data (O-2, V1-TO-V2-MIGRATION-SPECIFICATION.md sections 7 and 8). Shows the stored format and the
 * authorization state, lists the exact pre-upgrade copies with Download / Restore / Remove (decision D-502-03 pending;
 * this is the recommended presentation), and offers the explicit older-version (v1) export with its losses stated.
 */
export function DataUpgradePanel({ snapshot, storedVersion, onRestored }: { snapshot: AcademicSnapshot; storedVersion: StoredSchemaVersion | null; onRestored: (snapshot: AcademicSnapshot) => void }) {
  const [entries, setEntries] = useState(() => loadPremigrationEntries());
  const [message, setMessage] = useState("");
  const gate = upgradeGate();
  const gateText = gate.mode === "owner-authorized" ? "Authorized by the owner (" + gate.authorization.reference + ")"
    : gate.mode === "qualification-build" ? "Enabled in this qualification build only (not an owner authorization)"
      : "Not enabled: waiting for the owner's written authorization (O-2)";
  const formatText = storedVersion === 2 ? "Version 2 (personal and official assignment states stored separately)"
    : storedVersion === 1 ? "Version 1 (readable by NORTHSTAR 5.0.1 and earlier)" : "Not saved in this browser";
  const exportCurrent = () => {
    downloadText(createAcademicBackup(snapshot, storedVersion === 1 ? 1 : 2), "northstar-backup-" + stamp() + ".json");
    setMessage("Backup download started (attachments are not included in a JSON backup).");
  };
  const exportV1 = () => {
    const result = createLossyV1Backup(snapshot);
    downloadText(result.text, "northstar-backup-version-1-" + stamp() + ".json");
    const personal = result.losses.filter(loss => loss.personalData);
    setMessage(personal.length
      ? "Version-1 backup downloaded. Not representable in version 1 (" + personal.length + "): " + [...new Set(personal.map(loss => LOSS_DESCRIPTIONS[loss.kind]))].join("; ") + "."
      : "Version-1 backup downloaded. No personal information was lost.");
  };
  const restore = (id: string) => {
    if (!window.confirm("Restore this original copy? It replaces your current saved data. Changes made after the upgrade are lost unless you export a backup first; the current data is also kept in this browser's recovery store.")) return;
    const restored = restorePremigrationEntry(id);
    if (!restored) { setMessage("The original copy could not be restored. Nothing was changed."); return; }
    onRestored(restored);
    setMessage("Original data restored." + (gate.open ? " It will be upgraded again on your next change." : ""));
  };
  const remove = (id: string) => {
    if (!window.confirm("Remove this original copy from this browser? This cannot be undone. Download it first if you may need it.")) return;
    setMessage(removePremigrationEntry(id) ? "Original copy removed." : "The original copy could not be removed.");
    setEntries(loadPremigrationEntries());
  };
  return <section className="panel settings-panel data-upgrade-panel" aria-labelledby="data-upgrade-title">
    <div>
      <span className="eyebrow">SAVED DATA</span>
      <b id="data-upgrade-title">Saved-data format and upgrade</b>
      <small>Format: {formatText}. Upgrade: {gateText}.</small>
      <small>The upgrade keeps an exact copy of your original data before writing anything, checks the result, and puts the original back if the check fails. Attachments are never touched.</small>
      {entries.length > 0 && <div className="premigration-list" aria-label="Original copies kept before the upgrade">
        {entries.map(entry => <div className="artifact-row" key={entry.id}><span><b>Original before upgrade</b><small>Kept {new Date(entry.archivedAt).toLocaleString()} · revision {entry.revision} · {(entry.raw.length / 1024).toFixed(1)} KB</small></span>
          <button className="icon-action" aria-label="Download original copy" onClick={() => downloadText(entry.raw, "northstar-original-before-upgrade-" + entry.archivedAt.replace(/[:.]/g, "-") + ".json")}><Download size={13}/></button>
          <button className="icon-action" aria-label="Restore original copy" onClick={() => restore(entry.id)}><RotateCcw size={13}/></button>
          <button className="icon-action danger-action" aria-label="Remove original copy" onClick={() => remove(entry.id)}><Trash2 size={13}/></button>
        </div>)}
      </div>}
      {message && <small role="status">{message}</small>}
    </div>
    <div className="data-upgrade-actions">
      <button className="quiet-action" onClick={exportCurrent}><Download size={14}/> Export backup</button>
      {storedVersion === 2 && <button className="quiet-action" onClick={exportV1}><Download size={14}/> Export for an older NORTHSTAR</button>}
    </div>
  </section>;
}
