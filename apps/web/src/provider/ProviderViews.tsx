import { resolveAssignmentDestination, type AssignmentDestination } from "../domain/assignment-destination";
import { useState, type FormEvent, type ReactNode } from "react";
import { NavLink } from "react-router-dom";
import { AlertTriangle, ArrowLeft, ArrowUpRight, BookOpen, CloudOff, RefreshCw, ShieldCheck } from "lucide-react";
import { useDataSource, useProvider } from "./useProviderStore";
import { safeExternalUrl } from "../domain/external-links";
import { reconciliationLabel, type AssignmentProviderDetail, type CourseProviderDetail, type ProviderViewIndex } from "../domain/academic-projection";
import { CONTENT_COVERAGE, COVERAGE_LABELS } from "../domain/content-coverage";
import { disconnectMessage, type BffConnectionStatus, type DisconnectResult } from "../domain/bff-contract";
import { tokenConnectionSummary } from "../domain/token-connection-summary";
import { latestSuccessfulSync, type ConflictRecord, type Freshness, type OverlayPriority, type PersonalPlanningStatus, type SyncState } from "../domain/provider-store";

/**
 * Provider surfaces (NS-CAI-006, NS-CAI-008): every official value carries its source and freshness; NORTHSTAR-owned
 * values are labelled "Saved on this device". Copy never says that Canvas received a NORTHSTAR value, and the simulated
 * provider is labelled as such wherever it appears.
 */
const when = (value: string | null | undefined) => (value ? new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }).format(new Date(value)) : "—");
export const FRESHNESS_LABELS: Record<Freshness, string> = { current: "Current", aging: "Aging", stale: "Stale — not verified recently", unavailable: "No longer returned by Canvas", unknown: "Not yet synchronized" };
const SYNC_LABELS: Record<SyncState, string> = {
  unconfigured: "Not configured", idle: "Idle", queued: "Queued", running: "Synchronizing", partial: "Partly synchronized", succeeded: "Synchronized",
  "waiting-for-network": "Waiting for network", "waiting-for-auth": "Authorization needed", "permission-denied": "Not permitted", "rate-limited": "Rate limited — will retry",
  "retry-scheduled": "Retry scheduled", failed: "Failed", stale: "Stale", cancelled: "Cancelled",
};
const providerName = (index: Pick<ProviderViewIndex, "mode">) => (index.mode === "simulated" ? "Simulated provider" : "Canvas");

export function SourceNote({ index, id }: { index: ProviderViewIndex; id: string }) {
  const entity = index.entities.get(id);
  if (!entity) return null;
  const url = safeExternalUrl(entity.sourceUrl);
  return <small className={"source-note freshness-" + entity.freshness}>{providerName(index)} · {FRESHNESS_LABELS[entity.freshness]}{entity.refreshFailed ? " · last refresh did not complete" : ""} · observed {when(entity.observedAt)}{url && <> · <a href={url} target="_blank" rel="noopener noreferrer">Open in {providerName(index)}</a></>}</small>;
}

export function SyncStatusIndicator({ index }: { index: ProviderViewIndex }) {
  const provider = useProvider();
  const connection = provider.state.connection;
  if (!connection && !(provider.bridge?.available)) return null;
  const conflicts = index.openConflicts.length;
  const label = provider.syncing ? "Syncing…" : !provider.online ? "Offline · cached" : connection?.state === "needs-reauthorization" ? "Reauthorize" : connection?.state === "connected" ? (latestSuccessfulSync(provider.state) ? "Synced " + when(latestSuccessfulSync(provider.state)) : "Not synced yet") : "Canvas · not linked";
  return <NavLink className="sync-indicator" to="/integrations/canvas" aria-label={"Canvas sync: " + label + (conflicts ? ", " + conflicts + " to review" : "")}>{provider.online ? <RefreshCw size={12}/> : <CloudOff size={12}/>}<span>{connection?.mode === "simulated" ? "SIMULATED · " : ""}{label}</span>{conflicts > 0 && <b>{conflicts}</b>}</NavLink>;
}

function OverlayEditor({ detail, message, setMessage }: { detail: AssignmentProviderDetail; message: string; setMessage(value: string): void }) {
  const provider = useProvider();
  const overlay = detail.overlay;
  const [priority, setPriority] = useState<OverlayPriority>(overlay?.fields.priority ?? "normal");
  const [status, setStatus] = useState<PersonalPlanningStatus>(overlay?.fields.personalStatus ?? "not_started");
  const [estimate, setEstimate] = useState(String(overlay?.fields.estimatedMinutes ?? 0));
  const [target, setTarget] = useState(overlay?.fields.personalTargetAt ? overlay.fields.personalTargetAt.slice(0, 16) : "");
  const [notes, setNotes] = useState(overlay?.fields.personalNotes ?? "");
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const result = await provider.saveOverlay("assignment", detail.record.id, { priority, personalStatus: status, estimatedMinutes: Number(estimate) || 0, personalTargetAt: target ? new Date(target).toISOString() : null, personalNotes: notes }, "Personal plan for " + detail.record.fields.title);
    setMessage(result.message);
  };
  return <form className="panel editor-panel" onSubmit={submit} aria-label="Your personal plan">
    <div className="panel-head"><div><span className="eyebrow">NORTHSTAR · YOURS</span><h3>Your personal plan</h3></div><span className="origin-label">{overlay ? reconciliationLabel(overlay.reconciliation) : "Not saved yet"}</span></div>
    <div className="editor-grid">
      <label>Planning status<select value={status} onChange={event => setStatus(event.target.value as PersonalPlanningStatus)}><option value="not_started">Not started</option><option value="in_progress">In progress</option><option value="completed">Completed (marked by you)</option><option value="missing">Missing (my note)</option></select></label>
      <label>Priority<select value={priority} onChange={event => setPriority(event.target.value as OverlayPriority)}><option value="low">Low</option><option value="normal">Normal</option><option value="high">High</option><option value="urgent">Urgent</option></select></label>
      <label>Effort estimate (minutes)<input type="number" min="0" step="5" value={estimate} onChange={event => setEstimate(event.target.value)}/></label>
      <label>Personal target date<input type="datetime-local" value={target} onChange={event => setTarget(event.target.value)}/></label>
      <label className="wide">Personal notes<textarea rows={3} value={notes} onChange={event => setNotes(event.target.value)} placeholder="Only stored in NORTHSTAR on this device"/></label>
    </div>
    <div className="editor-actions">{message && <span className="editor-hint" role="status">{message}</span>}<button type="submit" className="primary-action">Save personal plan</button></div>
    <p className="editor-hint">Your plan is NORTHSTAR data. It is never sent to Canvas and never changes the official status, due date or grade. Marking work in progress or completed here does not submit anything: “Completed (marked by you)” means you finished your own work, and Canvas is still the only source of Submitted and Graded.</p>
  </form>;
}

/** Where the work happens (assignment-destination.ts): the real destination first, the plain provider link beside it. */
function WorkDestination({ destination, name, fallback }: { destination: AssignmentDestination; name: string; fallback: string | null }) {
  return <div className="work-destination" aria-label="Where to do this work">
    <span className="eyebrow">WHERE TO DO THIS WORK</span>
    <div className="data-upgrade-actions">
      {destination.url ? <a className="primary-action" href={destination.url} target="_blank" rel="noopener noreferrer">{destination.label} <ArrowUpRight size={13}/></a> : <b>{destination.label}</b>}
      {destination.providerLink && <a className="text-link" href={destination.providerLink} target="_blank" rel="noopener noreferrer">Open in {name} <ArrowUpRight size={12}/></a>}
      {!destination.url && !destination.providerLink && fallback && <a className="text-link" href={fallback} target="_blank" rel="noopener noreferrer">Open in {name} <ArrowUpRight size={12}/></a>}
    </div>
    <p className="editor-hint">{destination.note}</p>
  </div>;
}

export function AssignmentOfficialPanel({ index, id }: { index: ProviderViewIndex; id: string }) {
  const [message, setMessage] = useState("");
  const detail = index.assignments.get(id);
  if (!detail) return null;
  const fields = detail.record.fields;
  const submission = detail.submission?.fields ?? null;
  const name = providerName(index);
  const url = safeExternalUrl(detail.record.externalRef.sourceUrl);
  const official = submission ? (submission.excused ? "Excused" : submission.workflowState === "graded" ? "Graded" : submission.workflowState === "submitted" || submission.workflowState === "pending_review" ? "Submitted" : "Not submitted") : "Not visible";
  const rubricPoints = (criterionId: string) => submission?.rubricAssessment.find(entry => entry.criterionId === criterionId);
  const changes = detail.history.filter(entry => entry.kind !== "created").slice(-5).reverse();
  return <>
    <section className="panel provider-panel" aria-label={"Official " + name + " record"}>
      <div className="panel-head"><div><span className="eyebrow">OFFICIAL · {name.toUpperCase()} · READ-ONLY</span><h3>{name} record</h3></div><SourceNote index={index} id={id}/></div>
      {detail.record.lifecycle !== "active" && <p className="form-error" role="alert">{name} no longer returns this assignment. Your personal plan and notes are kept.</p>}
      <div className="assignment-detail-facts">
        <div><span>Official status</span><b>{official}</b><small>{submission?.submittedAt ? "Submitted " + when(submission.submittedAt) : "No submission recorded by " + name}</small></div>
        <div><span>Official score</span><b>{submission?.score !== null && submission?.score !== undefined ? submission.score + (fields.pointsPossible !== null ? " / " + fields.pointsPossible : "") : "—"}</b><small>{submission?.workflowState === "graded" && submission.score === null ? "Score not visible to you yet" : submission?.gradedAt ? "Graded " + when(submission.gradedAt) : "Not graded"}</small></div>
        <div><span>Flags</span><b>{[submission?.late && "Late", submission?.missing && "Missing", submission?.excused && "Excused"].filter(Boolean).join(" · ") || "None"}</b><small>Recorded by {name}</small></div>
        <div><span>Availability</span><b>{fields.lockedForUser ? "Locked" : "Open"}</b><small>{fields.unlockAt ? "Opens " + when(fields.unlockAt) : fields.lockAt ? "Closes " + when(fields.lockAt) : "No window set"}</small></div>
      </div>
      {fields.lockExplanation && <p className="editor-hint">{fields.lockExplanation}</p>}
      <p className="editor-hint">Group: {detail.group ? detail.group.fields.name + (detail.group.fields.groupWeight !== null ? " (" + detail.group.fields.groupWeight + "% of the course grade, per " + name + ")" : "") : "—"} · Submission method: {fields.submissionTypes.join(", ").replaceAll("_", " ") || "not stated"}</p>
      <WorkDestination destination={resolveAssignmentDestination(fields, name)} name={name} fallback={url}/>
      {submission && submission.comments.length > 0 && <div><span className="eyebrow">INSTRUCTOR FEEDBACK</span>{submission.comments.map((comment, position) => <div className="detail-related" key={position}><div><b>{comment.authorName ?? "Instructor"}</b><small>{when(comment.createdAt)}</small><p>{comment.text}</p></div></div>)}</div>}
      {fields.rubric && fields.rubric.length > 0 && <div><span className="eyebrow">RUBRIC</span>{fields.rubric.map(criterion => { const assessed = rubricPoints(criterion.id); return <div className="detail-related" key={criterion.id}><div><b>{criterion.description}</b><small>{assessed?.points !== null && assessed?.points !== undefined ? assessed.points + " / " : ""}{criterion.points ?? "—"} pts{assessed?.comments ? " · " + assessed.comments : ""}</small></div></div>; })}</div>}
      {(fields.descriptionLinks.length > 0 || detail.moduleContext.length > 0) && <div><span className="eyebrow">MATERIALS</span>{detail.moduleContext.map(context => <p className="editor-hint" key={context.module}>In module “{context.module}”</p>)}{fields.descriptionLinks.map(link => <p key={link.url}><a className="text-link" href={link.url} target="_blank" rel="noopener noreferrer">{link.label} <ArrowUpRight size={12}/></a></p>)}</div>}
      {changes.length > 0 && <div><span className="eyebrow">OFFICIAL CHANGES</span>{changes.map((entry, position) => <p className="editor-hint" key={position}>{when(entry.at)} · {entry.kind === "changed" ? "Changed: " + entry.fields.join(", ") + Object.entries(entry.detail).map(([field, change]) => field === "dueAt" ? " (due " + when(String(change.from)) + " → " + when(String(change.to)) + ")" : "").join("") : entry.kind}</p>)}</div>}
    </section>
    <OverlayEditor key={detail.overlay?.revision ?? 0} detail={detail} message={message} setMessage={setMessage}/>
  </>;
}

function PageBody({ detail, page }: { detail: CourseProviderDetail; page: CourseProviderDetail["pages"][number] }) {
  const provider = useProvider();
  const [status, setStatus] = useState("");
  const fields = page.fields;
  const stale = fields.bodyText !== null && fields.bodyVersion !== (fields.providerUpdatedAt ?? "unversioned");
  return <article className="detail-related"><div><b>{fields.title}</b><small>Updated {when(fields.providerUpdatedAt)}{fields.lockedForUser ? " · locked in Canvas" : ""}{stale ? " · cached copy is older than Canvas" : ""}</small>
    {fields.bodyText !== null ? <p className="learn-resource-content">{fields.bodyText || "This page has no text content."}</p> : null}
    {fields.bodyLinks.map(link => <p key={link.url}><a className="text-link" href={link.url} target="_blank" rel="noopener noreferrer">{link.label} <ArrowUpRight size={12}/></a></p>)}
    <div className="editor-actions">{!fields.lockedForUser && <button type="button" className="quiet-action" onClick={async () => { setStatus("Reading…"); const result = await provider.readPage(detail.record.externalRef.externalId, fields.slug); setStatus(result === "succeeded" ? "Saved for offline reading" : SYNC_LABELS[result as SyncState] ?? "Could not read the page"); }}>{fields.bodyText === null ? "Read page" : "Refresh page"}</button>}{safeExternalUrl(fields.htmlUrl) && <a className="text-link" href={safeExternalUrl(fields.htmlUrl)!} target="_blank" rel="noopener noreferrer">Open in Canvas <ArrowUpRight size={12}/></a>}{status && <span className="editor-hint" role="status">{status}</span>}</div>
  </div></article>;
}

function CourseOverlayEditor({ detail, message, setMessage }: { detail: CourseProviderDetail; message: string; setMessage(value: string): void }) {
  const provider = useProvider();
  const [label, setLabel] = useState(detail.overlay?.fields.personalLabel ?? "");
  const [color, setColor] = useState(detail.overlay?.fields.color ?? "blue");
  return <form className="panel editor-panel" aria-label="Your course settings" onSubmit={async event => { event.preventDefault(); setMessage((await provider.saveOverlay("course", detail.record.id, { personalLabel: label, color }, "Course label")).message); }}>
    <div className="panel-head"><div><span className="eyebrow">NORTHSTAR · YOURS</span><h3>Personal label and colour</h3></div></div>
    <div className="editor-grid"><label>Personal label<input maxLength={120} value={label} onChange={event => setLabel(event.target.value)} placeholder="Shown next to the official name"/></label><label>Colour<select value={color} onChange={event => setColor(event.target.value)}>{["blue", "violet", "teal", "amber", "rose", "slate"].map(value => <option key={value} value={value}>{value}</option>)}</select></label></div>
    <div className="editor-actions">{message && <span className="editor-hint" role="status">{message}</span>}<button type="submit" className="primary-action">Save</button></div>
  </form>;
}

export function CourseContentPanel({ index, id }: { index: ProviderViewIndex; id: string }) {
  const [message, setMessage] = useState("");
  const detail = index.courses.get(id);
  if (!detail) return null;
  const name = providerName(index);
  const enrollment = detail.enrollment?.fields;
  const scope = (key: string) => { const checkpoint = detail.scopes[key]; return checkpoint ? SYNC_LABELS[checkpoint.status] + (checkpoint.lastSuccessAt ? " · " + when(checkpoint.lastSuccessAt) : "") : "Not read yet"; };
  return <>
    <section className="panel provider-panel" aria-label={"Official " + name + " course"}>
      <div className="panel-head"><div><span className="eyebrow">OFFICIAL · {name.toUpperCase()} · READ-ONLY</span><h3>{detail.record.lifecycle === "archived" ? "Concluded course (archived history)" : detail.record.lifecycle === "unavailable" ? "No longer returned by " + name : "Course record"}</h3></div><SourceNote index={index} id={id}/></div>
      {detail.overlay?.fields.personalLabel && <p className="editor-hint">Your label: {detail.overlay.fields.personalLabel}</p>}
      <div className="assignment-detail-facts">
        <div><span>Term</span><b>{detail.term?.fields.name ?? "—"}</b><small>{detail.term ? when(detail.term.fields.startAt) + " – " + when(detail.term.fields.endAt) : ""}</small></div>
        <div><span>Enrollment</span><b>{enrollment ? enrollment.enrollmentType.replace("Enrollment", "") : "—"}</b><small>{enrollment?.enrollmentState ?? ""}</small></div>
        <div><span>Official course grade</span><b>{enrollment?.currentGrade ?? (enrollment?.currentScore !== null && enrollment?.currentScore !== undefined ? enrollment.currentScore + "%" : "Not visible")}</b><small>{enrollment?.currentScore !== null && enrollment?.currentScore !== undefined ? "Current score " + enrollment.currentScore + "% per " + name : "Hidden or not posted"}</small></div>
        <div><span>Assignment groups</span><b>{detail.groups.length}</b><small>{detail.groups.map(group => group.fields.name + (group.fields.groupWeight !== null ? " " + group.fields.groupWeight + "%" : "")).join(" · ") || "—"}</small></div>
      </div>
    </section>
    <section className="panel provider-panel" aria-label="Course content">
      <div className="panel-head"><div><span className="eyebrow">COURSE CONTENT · {name.toUpperCase()}</span><h3>Modules</h3></div><small>{scope("modules")}</small></div>
      {detail.modules.map(entry => <div key={entry.module.id}><b>{entry.module.fields.name}</b><small> · {entry.module.fields.state ?? "state unknown"}{entry.module.fields.unlockAt ? " · unlocks " + when(entry.module.fields.unlockAt) : ""}</small>
        {entry.items.map(({ item, coverage }) => <div className="priority" key={item.id} style={{ paddingLeft: 12 + item.fields.indent * 12 }}><i className={coverage.support === "full" ? "next" : "today"}/><span><b>{item.fields.title}</b><small>{item.fields.itemType === "Unknown" ? item.fields.rawType : item.fields.itemType} · {COVERAGE_LABELS[coverage.support]}{coverage.support !== "full" ? " — " + coverage.note : ""}</small></span>{(safeExternalUrl(item.fields.externalUrl) ?? safeExternalUrl(item.fields.htmlUrl)) && <a className="text-link" href={(safeExternalUrl(item.fields.externalUrl) ?? safeExternalUrl(item.fields.htmlUrl))!} target="_blank" rel="noopener noreferrer">Open <ArrowUpRight size={12}/></a>}</div>)}
      </div>)}
      {!detail.modules.length && <p className="empty-inline">No modules returned.</p>}
      <div className="panel-head"><h3>Pages</h3><small>{scope("pages")}</small></div>
      {detail.pages.map(page => <PageBody key={page.id} detail={detail} page={page}/>)}
      {!detail.pages.length && <p className="empty-inline">No pages returned.</p>}
      <div className="panel-head"><h3>Files</h3><small>{scope("files")}</small></div>
      {detail.scopes.files?.status === "permission-denied" && <p className="editor-hint">This course does not let NORTHSTAR list its files. Open the course in {name} to find them.</p>}
      {detail.files.map(file => <div className="priority" key={file.id}><i className="next"/><span><b>{file.fields.displayName}</b><small>{file.fields.contentType ?? "unknown type"} · updated {when(file.fields.providerUpdatedAt)}{file.fields.lockedForUser ? " · locked" : ""}</small></span>{safeExternalUrl(file.fields.htmlUrl) && <a className="text-link" href={safeExternalUrl(file.fields.htmlUrl)!} target="_blank" rel="noopener noreferrer">Open in {name} <ArrowUpRight size={12}/></a>}</div>)}
      <p className="editor-hint">Announcements and discussions are not retrieved; open the course in {name} for them. Embedded media is not shown.</p>
    </section>
    <CourseOverlayEditor key={detail.overlay?.revision ?? 0} detail={detail} message={message} setMessage={setMessage}/>
  </>;
}

const CHOICE_LABELS = { "keep-saved": "Keep the saved value", "use-mine": "Use the other value", acknowledge: "Acknowledge (keep everything)", "clear-overlay": "Remove my personal data for it" } as const;

export function ConflictReview({ conflicts }: { conflicts: ConflictRecord[] }) {
  const provider = useProvider();
  const [message, setMessage] = useState("");
  return <section className="panel" aria-label="Conflicts and notices">
    <div className="panel-head"><div><span className="eyebrow">NEVER SILENTLY OVERWRITTEN</span><h3>Conflicts and notices</h3></div><span>{conflicts.length} to review</span></div>
    {conflicts.map(conflict => <div className="detail-related" key={conflict.id}><div><b><AlertTriangle size={12}/> {conflict.summary}</b><small>{conflict.kind.replaceAll("-", " ")} · {conflict.fieldPath ?? conflict.entityType} · detected {when(conflict.detectedAt)}</small>
      {(conflict.localValue !== null || conflict.providerValue !== null) && <p>{conflict.kind === "overlay-concurrent-edit" ? "Saved: " + String(conflict.providerValue) + " · Other: " + String(conflict.localValue) : conflict.kind === "official-change-after-plan" ? "Your target: " + when(String(conflict.localValue)) + " · Official due: " + when(String(conflict.providerValue)) : "State: " + String(conflict.providerValue)}</p>}
      <div className="editor-actions">{conflict.allowedChoices.map(choice => <button type="button" key={choice} className={choice === "clear-overlay" ? "quiet-action danger-action" : "quiet-action"} onClick={async () => { if (choice === "clear-overlay" && !window.confirm("Remove your personal notes and plan for this record?")) return; setMessage((await provider.resolve(conflict.id, choice)).message); }}>{CHOICE_LABELS[choice]}</button>)}</div>
    </div></div>)}
    {!conflicts.length && <p className="empty-inline">Nothing needs your review.</p>}
    {message && <p className="editor-hint" role="status">{message}</p>}
  </section>;
}

function download(name: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: "application/json" }));
  const anchor = document.createElement("a"); anchor.href = url; anchor.download = name; document.body.appendChild(anchor); anchor.click(); anchor.remove(); URL.revokeObjectURL(url);
}

function DeviceDataPanel({ orphaned }: { orphaned: number }) {
  const provider = useProvider();
  const [message, setMessage] = useState("");
  const [preview, setPreview] = useState<ReturnType<typeof provider.previewRestore> | null>(null);
  const [downloaded, setDownloaded] = useState(false);
  const stamp = () => new Date().toISOString().replace(/[:.]/g, "-");
  const mb = (bytes: number) => (bytes / 1_048_576).toFixed(1) + " MB";
  const unreadable = provider.storageProblem === "unreadable";
  const personal = Object.keys(provider.state.overlays).length;
  return <section className="panel" aria-label="Data on this device"><span className="eyebrow">ON THIS DEVICE</span><h3>Data on this device</h3>
    <p className="editor-hint">{provider.durable ? "Stored in this browser (IndexedDB)." : "This browser offers no durable storage: data lasts for this session only."}{provider.storage ? " Site storage used: " + mb(provider.storage.usage) + (provider.storage.quota ? " of about " + mb(provider.storage.quota) : "") + (provider.storage.persisted ? " · protected from automatic eviction" : " · the browser may evict it under storage pressure") + "." : ""}</p>
    {orphaned > 0 && <p className="editor-hint">{orphaned} personal plan{orphaned === 1 ? "" : "s"} for Canvas items {orphaned === 1 ? "is" : "are"} kept on this device without their Canvas records; {orphaned === 1 ? "it reattaches" : "they reattach"} when you connect again.</p>}
    {unreadable ? <div className="editor-actions">
      <button type="button" className="primary-action" onClick={async () => { const raw = await provider.readUnreadableData(); if (!raw) { setMessage("No stored Canvas data could be read from this device."); return; } download("northstar-provider-store-" + stamp() + ".json", raw); const report = provider.inspectRaw(raw); setDownloaded(true); setMessage("Download started. It contains " + report.recordCount + " Canvas record(s) and " + report.overlayCount + " personal plan(s)" + (report.problems.length ? " · " + report.problems.join("; ") : " · format recognised") + ". The original stays on this device."); }}>Download stored Canvas data</button>
      {downloaded && <button type="button" className="quiet-action danger-action" onClick={async () => { if (!window.confirm("Replace the unreadable Canvas store with a new, empty one? Keep the downloaded file: it is the only copy of that data.")) return; setMessage((await provider.startNewProviderStore()) ? "A new Canvas store was started. Your downloaded copy is unchanged." : "The new store could not be started; nothing was changed."); }}>Start a new Canvas store</button>}
    </div> : <div className="editor-actions">
      <button type="button" className="quiet-action" onClick={() => { download("northstar-canvas-personal-data-" + stamp() + ".json", provider.exportPersonal()); setMessage("Export started: your personal plans and notes for Canvas items (no Canvas content, grades or credentials)."); }}>Export my plans and notes</button>
      <label className="quiet-action">Restore from export<input type="file" accept="application/json" hidden onChange={async event => { const file = event.target.files?.[0]; event.target.value = ""; if (!file) return; const result = provider.previewRestore(await file.text()); setPreview(result); setMessage(result.ok ? "Ready to restore: " + result.matched + " item(s) match current Canvas records (" + result.changes + " would change), " + result.unmatched + " not found" + (result.tenantMismatch ? " · exported from a different Canvas tenant" : "") + "." : "Not restored: " + result.reason); }}/></label>
      {preview?.ok && <button type="button" className="primary-action" onClick={async () => { const ok = await provider.applyRestore(preview); setPreview(null); setMessage(ok ? "Restored. Values that differ from what you saved since are kept for review in Conflicts." : "The restore could not be saved; nothing was changed."); }}>Apply restore</button>}
      <button type="button" className="quiet-action" onClick={() => { const report = provider.verifyIntegrity(); setMessage(report.ok ? "Integrity check passed (" + report.checked + " records)." : "Integrity check found " + report.problems.length + " problem(s): " + report.problems.slice(0, 3).join("; ")); }}>Verify data integrity</button>
      {personal > 0 && <button type="button" className="quiet-action danger-action" onClick={async () => { if (!window.confirm("Delete your " + personal + " personal plan(s) and notes for Canvas items from this device? This cannot be undone; export them first if you may need them.")) return; setMessage((await provider.removePersonalCanvasData()) ? "Your personal plans for Canvas items were deleted." : "Nothing was deleted: this device could not store the change."); }}>Delete my plans for Canvas items</button>}
    </div>}
    {message && <p className="editor-hint" role="status">{message}</p>}
  </section>;
}

/** 5.0.5.7: which records the workspaces show and why (domain/data-source.ts): the same decision as the topbar label. */
function DataSourcePanel() {
  const source = useDataSource();
  if (!source) return null;
  const { hidden, coverage } = source;
  return <section className="panel" aria-label="Data shown in NORTHSTAR" data-source-kind={source.kind}>
    <span className="eyebrow">DATA SHOWN IN NORTHSTAR</span><h3>{source.label}</h3>
    <p className="editor-hint">{source.detail}</p>
    {source.hidesLocalDemo && <p className="editor-hint">{hidden.hiddenDemoRecords > 0 ? hidden.hiddenDemoRecords + " demo record" + (hidden.hiddenDemoRecords === 1 ? " is" : "s are") + " hidden from every workspace while " + (source.providerName ?? "Canvas") + " records are shown. They are still stored in this browser (Settings › Workspace keeps or archives them); nothing was deleted." : "No demo records are mixed in."}{hidden.hiddenPersonalRecords > 0 ? " " + hidden.hiddenPersonalRecords + " of your own record" + (hidden.hiddenPersonalRecords === 1 ? " belongs" : "s belong") + " to a demo course and " + (hidden.hiddenPersonalRecords === 1 ? "is" : "are") + " hidden with it, also still stored." : ""}</p>}
    {coverage.total > 0 && <p className="editor-hint" data-coverage={coverage.succeeded + "/" + coverage.total}>Scopes read: {coverage.succeeded} of {coverage.total}{coverage.restricted ? " · not shared by " + (source.providerName ?? "Canvas") + ": " + coverage.restricted : ""}{coverage.failed ? " · not read this time: " + coverage.failed : ""}{coverage.pending ? " · in progress: " + coverage.pending : ""}. Areas a course does not share never block the rest, and no demo record fills them in.</p>}
  </section>;
}

export function CanvasConnectionPage({ index }: { index: ProviderViewIndex }) {
  const provider = useProvider();
  const { state, bridge } = provider;
  const connection = state.connection;
  const status = bridge?.available ? bridge.status : null;
  const simulated = status?.mode === "simulated" || connection?.mode === "simulated";
  const connected = connection?.state === "connected" && status?.state === "connected";
  const name = simulated ? "Simulated provider" : "Canvas";
  /** 5.0.5.4: this server connects with the owner's personal token (D-5054-01), not the institution's OAuth key. */
  const tokenMode = status?.authMode === "personal-token";
  const [disconnectResult, setDisconnectResult] = useState<DisconnectResult | null>(null);
  const disconnect = async (removeCachedData: boolean) => setDisconnectResult(await provider.disconnect(removeCachedData));
  const disconnectNote = disconnectResult ? disconnectMessage(disconnectResult, name) : null;
  const params = new URLSearchParams(typeof window === "undefined" ? "" : window.location.search);
  const notice = { connected: "Authorization complete. The first read-only synchronization has started.", denied: "Authorization was declined. Nothing was connected.", error: "Authorization did not complete. Nothing was connected.", "gate-closed": "Canvas authorization is gated (NSX-027). Nothing was requested from Canvas.", "owner-sign-in": "Sign in to this NORTHSTAR server first. Nothing was requested from Canvas.", unavailable: "Canvas is not configured on this NORTHSTAR server. Nothing was requested from Canvas." }[params.get("canvas") ?? ""] ?? "";
  const checkpoints = Object.values(state.checkpoints).sort((a, b) => a.scopeKey.localeCompare(b.scopeKey));
  const runs = [...state.runs].reverse().slice(0, 5);
  const pending = state.operations.filter(operation => operation.state === "pending-reconciliation");
  return <div className="content workspace-page">
    <div className="page-intro"><NavLink className="text-link" to="/settings"><ArrowLeft size={13}/> Settings</NavLink><div className="eyebrow"><i/> INSTITUTION INTEGRATION</div><h1>Canvas<em>.</em></h1><p>Read-only academic data from Canvas, with source, freshness and conflicts visible. NORTHSTAR is an independent organizer, not part of Canvas.</p></div>
    {notice && !provider.storageProblem && <p className="editor-hint" role="status">{notice}</p>}
    {simulated && <div className="ai-demo-banner"><ShieldCheck size={16}/><span><b>SIMULATED PROVIDER — NOT CANVAS</b><small>Deterministic test data for development. It is not your institution, and no real Canvas account is contacted.</small></span></div>}
    {!connected ? <div className="ai-demo-banner"><BookOpen size={16}/><span><b>NOT CONNECTED</b><small>No Canvas URL, credentials or provider operations are configured for this browser. {bridge && !bridge.available && bridge.reason === "owner-sign-in" ? "This NORTHSTAR server is protected: its owner signs in below before any Canvas feature is available." : bridge && !bridge.available && bridge.reason === "not-configured" ? (bridge.message ?? "Canvas is not configured on this NORTHSTAR server.") + " No request was made to Canvas." : !bridge?.available ? "This build has no NORTHSTAR bridge, so this page does not contact Canvas." : provider.storageProblem ? "Connecting is paused until the stored Canvas data below has been recovered." : status?.gate.open ? (tokenMode ? "Connect below with a personal access token from " + name + "." : "Connecting opens " + name + " to authorize read-only access.") : status?.gate.reason}</small></span></div> : null}
    <section className="panel canvas-status-panel">
      <div className="canvas-status-head"><div><span className="eyebrow">CONNECTION STATUS</span><h3>{connected ? "Connected · " + (connection?.tenantScope ?? "") : connection?.state === "needs-reauthorization" ? "Authorization expired or revoked" : bridge === null ? "Checking status" : "Not configured"}</h3><p>{connected ? (connection?.userName ? "Signed in as " + connection.userName + ". " : "") + "Last successful sync " + when(latestSuccessfulSync(state)) + "." : connection ? "Cached " + name + " data stays readable and is marked stale. Your personal data is kept." : "No institution data has been requested."}</p></div><span className="canvas-status-pill"><i/> {connected ? (simulated ? "SIMULATED" : "CONNECTED") : "NOT CONFIGURED"}</span></div>
      <div className="canvas-capabilities"><div><b>Course reads</b><span>{connected ? "Enabled (read-only)" : "Unavailable"}</span></div><div><b>Assignment reads</b><span>{connected ? "Enabled (read-only)" : "Unavailable"}</span></div><div><b>Grade reads</b><span>{connected ? "Enabled when visible to you" : "Unavailable"}</span></div><div><b>Provider write operations</b><span>Excluded from current 5.0 scope</span></div></div>
      <div className="editor-actions">
        {!tokenMode && !connected && !provider.storageProblem && bridge?.available && status?.gate.open && <button className="primary-action" onClick={provider.connect}>{connection?.state === "needs-reauthorization" ? "Reauthorize " + name : "Connect " + name}</button>}
        {connected && <button className="primary-action" disabled={Boolean(provider.syncing)} onClick={() => void provider.refresh("manual")}><RefreshCw size={13}/> {provider.syncing ? "Synchronizing… " + provider.syncing.pagesRead + " pages" : "Refresh now"}</button>}
        {connected && <label className="filter-control">Automatic refresh<select aria-label="Automatic refresh" value={state.settings.autoRefreshMinutes} onChange={event => void provider.setSettings({ autoRefreshMinutes: Number(event.target.value) as 0 | 15 | 30 | 60 | 180 })}><option value={0}>Manual only</option><option value={15}>When opened, if older than 15 min</option><option value={30}>When opened, if older than 30 min</option><option value={60}>When opened, if older than 1 hour</option><option value={180}>When opened, if older than 3 hours</option></select></label>}
        <span className="editor-hint">{!provider.online ? "You are offline: cached data is shown and refreshes wait for the network." : bridge === null ? "Checking the local bridge…" : bridge.available ? "Bridge available · " + (status?.mode === "simulated" ? "simulated mode" : "Canvas mode") : bridge.reason === "owner-sign-in" ? "NORTHSTAR server · owner sign-in required" : bridge.reason === "not-configured" ? "NORTHSTAR server · Canvas not configured" : "No bridge in this build · no network request to Canvas was made"}</span>
        {provider.serverOwner?.authenticated && <button className="quiet-action" onClick={() => void provider.ownerLogout()}>Sign out of this server</button>}
      </div>
      {provider.storageMessage && <p className="form-error" role="alert">{provider.storageMessage}</p>}
    </section>
    {provider.serverOwner && !provider.serverOwner.authenticated && <ServerSignIn configured={provider.serverOwner.configured}/>}
    {tokenMode && status && !provider.storageProblem && <PersonalTokenPanel status={status} name={name} simulated={simulated}/>}
    {provider.storageProblem && <DeviceDataPanel orphaned={0}/>}
    {connection && <ConflictReview conflicts={index.openConflicts}/>}
    {connection && <section className="panel" aria-label="Synchronization detail"><div className="panel-head"><div><span className="eyebrow">SYNCHRONIZATION</span><h3>Scopes and recent runs</h3></div><span>{pending.length} personal edits pending a check</span></div>
      {runs.map(run => <p className="editor-hint" key={run.id}>{when(run.startedAt)} · {run.trigger} · <b>{SYNC_LABELS[run.status]}</b> · {run.scopesSucceeded}/{run.scopesTotal} scopes · {run.pagesRead} pages · {run.recordsAccepted} records{run.recordsRejected ? " · " + run.recordsRejected + " rejected" : ""}</p>)}
      <details><summary>All scopes ({checkpoints.length})</summary>{checkpoints.map(checkpoint => <p className="editor-hint" key={checkpoint.scopeKey}>{checkpoint.scopeKey} · {SYNC_LABELS[checkpoint.status]}{checkpoint.partial ? " · partial, resumable" : ""}{checkpoint.lastSuccessAt ? " · last success " + when(checkpoint.lastSuccessAt) : ""}{checkpoint.retryAt ? " · retry after " + when(checkpoint.retryAt) : ""}</p>)}</details>
      {pending.map(operation => <p className="editor-hint" key={operation.operationId}>Saved on this device · pending check: {operation.description}</p>)}
    </section>}
    <DataSourcePanel/>
    <section className="panel" aria-label="Content coverage"><span className="eyebrow">WHAT NORTHSTAR SHOWS</span><h3>Content coverage</h3>{CONTENT_COVERAGE.map(row => <p className="editor-hint" key={row.contentType}><b>{row.contentType}</b> · {COVERAGE_LABELS[row.support]} — {row.note}</p>)}</section>
    <section className="panel canvas-boundary-panel"><span className="eyebrow">INTEGRATION SAFEGUARDS</span><h3>How the connection is protected</h3><ul><li>Canvas operations run through the server-side NORTHSTAR bridge; your browser never keeps a Canvas token{tokenMode ? " (a personal token you enter goes once to this server, which stores it encrypted, and the field is cleared)" : ""}.</li><li>Only read-only requests on an exact allowlist are possible; native quizzes, assignment submissions, discussions and document editing stay with Canvas.</li><li>Official records and your personal data are stored separately; a refresh never overwrites your notes or plans, and conflicts are kept for your review.</li><li>Real Canvas access stays closed until the written authorization required by NSX-027 is recorded.</li></ul></section>
    {!provider.storageProblem && (connection || Object.keys(state.overlays).length > 0 || Object.keys(state.records).length > 0) && <DeviceDataPanel orphaned={index.orphanedOverlays.length}/>}
    {(connection || Object.keys(state.records).length > 0) && <section className="panel"><span className="eyebrow">DISCONNECT</span><h3>Disconnect {name}</h3><p className="editor-hint">Disconnecting asks {name} to revoke NORTHSTAR's access and tells you whether {name} confirmed it. Your personal notes, plans, drafts and flashcards are always kept.</p><div className="editor-actions"><button className="quiet-action" onClick={() => void disconnect(false)}>Disconnect and keep cached data</button><button className="quiet-action danger-action" onClick={() => { if (window.confirm("Disconnect and remove cached " + name + " records from this device? Your personal notes and plans are kept.")) void disconnect(true); }}>Disconnect and remove cached records</button><button className="quiet-action danger-action" onClick={() => { if (window.confirm("Remove all " + name + " data from this device? Official " + name + " records, sync history and the connection are removed. Your personal plans and notes for " + name + " items are kept and reattach if you connect again.")) void provider.removeAllProviderData(); }}>Remove all {name} data</button></div></section>}
    {disconnectNote && <p className={"editor-hint disconnect-result" + (disconnectNote.tone === "action" ? " storage-warning" : "")} role="status" data-testid="disconnect-result">{disconnectNote.text}</p>}
  </div>;
}

/** Owner sign-in on the 5.0.5 NORTHSTAR server (Worker). Shown only where the server has owner sign-in. */
function ServerSignIn({ configured }: { configured: boolean }) {
  const provider = useProvider();
  const [passphrase, setPassphrase] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!passphrase || busy) return;
    setBusy(true);
    const result = await provider.ownerLogin(passphrase);
    setBusy(false);
    setPassphrase("");
    setMessage(result.ok ? "" : result.message);
  };
  return <section className="panel" aria-label="Server sign-in"><span className="eyebrow">NORTHSTAR SERVER</span><h3>Owner sign-in</h3>
    {configured ? <form className="editor-actions" onSubmit={event => void submit(event)}>
      <label className="filter-control">Owner passphrase<input type="password" autoComplete="current-password" value={passphrase} maxLength={512} onChange={event => setPassphrase(event.target.value)}/></label>
      <button className="primary-action" type="submit" disabled={busy || !passphrase}>{busy ? "Signing in…" : "Sign in"}</button>
    </form> : <p className="editor-hint">Owner sign-in is not configured on this server, so its Canvas and AI features stay closed.</p>}
    {message ? <p className="form-error" role="alert">{message}</p> : provider.signInNotice && <p className="form-error" role="alert" data-testid="sign-in-notice">{provider.signInNotice}</p>}
    <p className="editor-hint">Your passphrase is sent only to this NORTHSTAR server and is never stored in the browser. Everything kept on this device works without signing in.</p>
  </section>;
}

const TOKEN_STATE = { active: "Encrypted on the server; accepted at last use", invalid: "Refused by Canvas; erased from the server", unreadable: "Cannot be decrypted; not used" } as const;

/**
 * 5.0.5.4 connection center for personal-token mode (owner decision D-5054-01). The token is in this component's state
 * only while typed: on submit it is copied for the single request and the field is cleared at once. It is never written
 * to storage, the URL or logs, and the server never returns it. A save that needs a fresh sign-in signs the owner out
 * with the reason, which the sign-in panel shows while it asks for the passphrase again (Stage D, J118).
 */
function PersonalTokenPanel({ status, name, simulated }: { status: BffConnectionStatus; name: string; simulated: boolean }) {
  const provider = useProvider();
  const credential = status.credential ?? null;
  const host = status.tenantScope ?? "";
  const [institution, setInstitution] = useState(host);
  const [token, setToken] = useState("");
  const [replacing, setReplacing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<[boolean, string] | null>(null);
  const connected = status.state === "connected";
  // 5.0.5.5 encryption preflight, reported by the server before any token is entered. An older server omits it.
  const encryption = status.encryption ?? null;
  const encryptionBlocked = encryption !== null && !encryption.ready;
  // 5.0.5.6: profile availability and the synchronization state, each resource judged on its own Canvas answer.
  const summary = tokenConnectionSummary({ credentialState: credential?.state ?? null, connected, profile: credential?.profile, syncing: provider.syncing, runs: provider.state.runs, checkpoints: Object.values(provider.state.checkpoints) });
  const olderKey = encryption?.ready && credential?.keyGeneration != null && encryption.keyGeneration !== null && credential.keyGeneration < encryption.keyGeneration;
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (busy || !token || encryptionBlocked) return;
    const value = token;
    setToken("");
    setBusy(true);
    const result = await provider.connectToken(institution, value);
    setBusy(false);
    if (result.ok) setReplacing(false);
    // A save needs a recent sign-in: sign out with the reason, which the sign-in panel shows (this panel is hidden then).
    if (!result.ok && result.errorClass === "reauthentication-required") return provider.ownerLogout(result.message + " Then paste the token again; it was not kept.");
    setMessage(result.ok ? [true, "Checked with " + name + " and saved encrypted on this server. Synchronizing." + (result.status.credential?.profile === "unavailable" ? " " + name + " does not share your profile with this token, so no name is shown." : "")] : [false, result.message]);
  };
  const field = (label: string, input: ReactNode) => <label className="filter-control">{label}{input}</label>;
  const plain = { autoComplete: "off", autoCapitalize: "off", autoCorrect: "off", spellCheck: false } as const;
  return <section className="panel" aria-label="Personal access token" data-testid="token-panel"><span className="eyebrow">PERSONAL ACCESS TOKEN</span>
    <h3>{connected ? "Connected with your personal token" : credential?.state === "invalid" ? "Your token stopped working" : credential?.state === "unreadable" ? "Your saved token cannot be used" : "Connect with a personal access token"}</h3>
    {encryption && <p className={encryption.ready ? "editor-hint" : "form-error"} role={encryption.ready ? undefined : "alert"} data-testid="encryption-status">{encryption.ready
      ? "Encryption ready · AES-256-GCM self-test passed on this server · key generation " + encryption.keyGeneration + (encryption.previousKey ? " (previous generation still configured for rotation)" : "")
      : "Encryption is not ready on this server, so no token can be saved. Do not create a Canvas token yet; the owner re-runs the approved deployment (recovery guide) and reloads this page."}</p>}
    {olderKey && <p className="editor-hint" data-testid="token-key-note">Your saved token is still encrypted with key generation {credential!.keyGeneration}. It is re-encrypted with generation {encryption!.keyGeneration} on the next synchronization.</p>}
    {summary.profileUnavailable && <p className="editor-hint" data-testid="token-profile">Profile unavailable · {name} accepted this token but does not let it read your profile, so NORTHSTAR shows no name. Courses and the other resources it may read synchronize normally.</p>}
    {summary.sync && <p className={summary.sync.kind === "authentication-rejected" ? "form-error" : "editor-hint"} role="status" data-testid="token-sync" data-kind={summary.sync.kind}>{summary.sync.text}{summary.sync.at ? " Last run " + when(summary.sync.at) + "." : ""}</p>}
    {credential && <p className="editor-hint" data-testid="token-status">{TOKEN_STATE[credential.state]} · saved {when(credential.savedAt)} · last checked {when(credential.validatedAt)}{credential.state !== "active" ? ". Paste a new token below; cached data and your notes are kept." : ""}</p>}
    {provider.serverOwner && !provider.serverOwner.authenticated ? <p className="editor-hint">Sign in to this server above first.</p> : !connected || replacing ? <form className="token-form" onSubmit={event => void submit(event)} autoComplete="off">
      {field("Canvas address", <input type="text" inputMode="url" {...plain} value={institution} maxLength={255} onChange={event => setInstitution(event.target.value)}/>)}
      {field("Personal access token", <input type="password" {...plain} value={token} maxLength={256} onChange={event => setToken(event.target.value)} data-testid="token-input"/>)}
      <div className="editor-actions"><button className="primary-action" type="submit" disabled={busy || !token || !institution || encryptionBlocked}>{busy ? "Checking…" : connected ? "Replace token" : "Check and save token"}</button></div>
    </form> : <button className="quiet-action" onClick={() => { setReplacing(true); setMessage(null); }}>Replace token</button>}
    {message && <p className={message[0] ? "editor-hint" : "form-error"} role={message[0] ? "status" : "alert"} data-testid="token-message">{message[1]}</p>}
    {message && !message[0] && <p className="editor-hint" data-testid="token-inspector-link">See each step of this check (status, what answered, timing): <NavLink to="/settings/developer?section=connections&from=canvas">Developer Console › Connection Inspector</NavLink>. It never shows the token.</p>}
    <details className="token-help"><summary>Creating a token, and how it is protected</summary><ul className="editor-hint">
      <li>{simulated ? "Simulated provider: use the synthetic development token from the documentation." : "In " + name + ": Account › Settings › Approved Integrations › New Access Token. Paste it only here, never in a chat, email, GitHub or a file."}</li>
      <li>It is sent once to this server, checked with {name}, and stored encrypted (AES-256-GCM) with a key only the server holds; only {host || "the configured address"} receives it. Never shown again, logged or given to AI.</li>
      <li>A personal token can do whatever your account can; NORTHSTAR makes only the read-only requests listed above.</li>
      <li>Disconnecting deletes it from NORTHSTAR; also delete it in {name} to revoke it.</li>
    </ul></details>
  </section>;
}
