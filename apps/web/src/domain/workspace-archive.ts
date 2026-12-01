import type { AcademicSnapshot, AssignmentArtifact } from "./academic";
import { snapshotFingerprint } from "./academic-schema";
import { buildZip, readZip, ZipFormatError } from "./zip-store";

/**
 * Workspace archive: the saved workspace together with its attachment bytes (NSX-029, Phase 5.0.2).
 *
 * Format: a standard uncompressed ZIP (zip-store.ts) holding
 * - manifest.json: format, version, the workspace's schema version, revision and SHA-256, and one row per attachment
 *   (identity, owner, metadata, SHA-256, entry path, or "missing" when the bytes were not in this browser);
 * - workspace.json: the EXACT stored workspace text (schema v1 or v2), so restoring never re-interprets it;
 * - attachments/<id>/<file name>: the bytes;
 * - README.txt: plain-language contents note.
 *
 * Cross-store protocol (localStorage workspace + IndexedDB bytes cannot share one transaction; moving the workspace
 * into IndexedDB would be a persisted-architecture change needing the owner's authorization, see
 * docs/5.0.2/ATTACHMENT-ARCHIVE-AND-RESTORE-DESIGN.md):
 *   validate everything -> check space -> write a restore journal -> add missing bytes (one IndexedDB transaction)
 *   -> save the workspace (forced, archive-first for unreadable data, O-2 gated) -> release bytes only the replaced
 *   workspace used (the NSX-029 ownership rule) -> clear the journal.
 * Every failure before the workspace save removes only the bytes this restore added; an interruption leaves a journal
 * that the next start reports, and copied-but-unused bytes are removed only after the user confirms.
 * Pure orchestration: every storage effect is an injected dependency.
 */
export const ARCHIVE_FORMAT = "northstar-workspace-archive";
export const ARCHIVE_VERSION = 1;
export const ARCHIVE_MIME = "application/zip";

export interface ArchiveAttachmentRow {
  id: string;
  assignmentId: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  addedAt: string;
  status: "included" | "missing";
  path: string | null;
  sha256: string | null;
}

export interface ArchiveManifest {
  format: typeof ARCHIVE_FORMAT;
  version: typeof ARCHIVE_VERSION;
  createdAt: string;
  appVersion: string;
  workspace: { path: "workspace.json"; schemaVersion: 1 | 2; revision: number; sha256: string; characters: number };
  attachments: ArchiveAttachmentRow[];
}

export interface StoredFile { bytes: Uint8Array; fileName: string; mimeType: string; sizeBytes: number; addedAt: string }

export interface ArchiveSourceDeps {
  /** The workspace AS STORED (never an unsaved in-memory copy). null when it cannot be trusted (unreadable, absent). */
  readStoredWorkspace(): { text: string; version: 1 | 2; snapshot: AcademicSnapshot } | null;
  readFile(id: string): Promise<StoredFile | null>;
  sha256(bytes: Uint8Array): Promise<string>;
  now(): Date;
  appVersion: string;
}

export type ArchiveCreation =
  | { ok: true; chunks: Uint8Array[]; manifest: ArchiveManifest; fileName: string; includedBytes: number }
  | { ok: false; reason: "no-saved-workspace" | "files-unavailable" };

const encoder = new TextEncoder();
const decoder = new TextDecoder("utf-8", { fatal: true });

/** A file name safe inside the archive: path separators and control characters replaced, length bounded. */
export function archiveFileName(name: string): string {
  // eslint-disable-next-line no-control-regex
  const cleaned = name.replace(/[\u0000-\u001f/\\:*?"<>|]/g, "_").replace(/^\.+/, "_").trim().slice(0, 120);
  return cleaned || "file";
}

export async function createWorkspaceArchive(deps: ArchiveSourceDeps): Promise<ArchiveCreation> {
  const stored = deps.readStoredWorkspace();
  if (!stored) return { ok: false, reason: "no-saved-workspace" };
  const created = deps.now();
  const workspaceBytes = encoder.encode(stored.text);
  const rows: ArchiveAttachmentRow[] = [];
  const entries: Array<{ name: string; bytes: Uint8Array; modified?: Date }> = [];
  let includedBytes = 0;
  for (const artifact of stored.snapshot.artifacts ?? []) {
    let file: StoredFile | null;
    try { file = await deps.readFile(artifact.id); } catch { return { ok: false, reason: "files-unavailable" }; }
    const base = { id: artifact.id, assignmentId: artifact.assignmentId, fileName: artifact.fileName, mimeType: artifact.mimeType, sizeBytes: artifact.sizeBytes, addedAt: artifact.addedAt };
    if (!file) { rows.push({ ...base, status: "missing", path: null, sha256: null }); continue; }
    const path = "attachments/" + artifact.id + "/" + archiveFileName(artifact.fileName);
    rows.push({ ...base, sizeBytes: file.bytes.length, status: "included", path, sha256: await deps.sha256(file.bytes) });
    entries.push({ name: path, bytes: file.bytes, modified: Number.isFinite(Date.parse(artifact.addedAt)) ? new Date(artifact.addedAt) : created });
    includedBytes += file.bytes.length;
  }
  const manifest: ArchiveManifest = {
    format: ARCHIVE_FORMAT, version: ARCHIVE_VERSION, createdAt: created.toISOString(), appVersion: deps.appVersion,
    workspace: { path: "workspace.json", schemaVersion: stored.version, revision: stored.snapshot.revision, sha256: await deps.sha256(workspaceBytes), characters: stored.text.length },
    attachments: rows,
  };
  const missing = rows.filter(row => row.status === "missing").length;
  const readme = [
    "NORTHSTAR workspace archive",
    "Created " + manifest.createdAt + " by NORTHSTAR " + deps.appVersion + ".",
    "",
    "workspace.json  Your saved courses, assignments, plans, notes, calendar, grades, resources, flashcards and drafts (format version " + stored.version + ").",
    "attachments/    " + (rows.length - missing) + " attachment file(s), one folder per attachment." + (missing ? " " + missing + " listed attachment(s) were not stored in the browser and are not included." : ""),
    "manifest.json   Contents list with a SHA-256 checksum for every file; NORTHSTAR checks them before restoring.",
    "",
    "Restore it in NORTHSTAR: Settings > Workspace archive > Restore archive. Keep this file private.",
  ].join("\n");
  const chunks = buildZip([
    { name: "manifest.json", bytes: encoder.encode(JSON.stringify(manifest, null, 2)), modified: created },
    { name: "README.txt", bytes: encoder.encode(readme), modified: created },
    { name: "workspace.json", bytes: workspaceBytes, modified: created },
    ...entries,
  ]);
  return { ok: true, chunks, manifest, includedBytes, fileName: "northstar-workspace-" + created.toISOString().replace(/[:.]/g, "-") + ".zip" };
}

// ---------------------------------------------------------------------------------------------------------------
// Inspection (read-only): everything is verified before anything is written.
// ---------------------------------------------------------------------------------------------------------------

export interface RestoreFile { row: ArchiveAttachmentRow; bytes: Uint8Array }

export type ArchiveInspection =
  | { ok: true; manifest: ArchiveManifest; workspaceText: string; snapshot: AcademicSnapshot; files: RestoreFile[]; missing: ArchiveAttachmentRow[]; totalBytes: number }
  | { ok: false; problems: string[] };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isRow(value: unknown): value is ArchiveAttachmentRow {
  return isRecord(value) && typeof value.id === "string" && value.id.length > 0 && typeof value.assignmentId === "string"
    && typeof value.fileName === "string" && typeof value.mimeType === "string" && typeof value.sizeBytes === "number" && value.sizeBytes >= 0
    && typeof value.addedAt === "string" && (value.status === "included" ? typeof value.path === "string" && typeof value.sha256 === "string" : value.status === "missing" && value.path === null && value.sha256 === null);
}

export async function inspectWorkspaceArchive(
  archive: Uint8Array,
  deps: { sha256(bytes: Uint8Array): Promise<string>; parseWorkspace(text: string): { snapshot: AcademicSnapshot } | null },
): Promise<ArchiveInspection> {
  let entries;
  try { entries = readZip(archive); } catch (error) { return { ok: false, problems: [error instanceof ZipFormatError ? error.message : "The file could not be read as an archive."] }; }
  const byName = new Map(entries.map(entry => [entry.name, entry.bytes]));
  const problems: string[] = [];
  let manifest: unknown;
  try { manifest = JSON.parse(decoder.decode(byName.get("manifest.json") ?? new Uint8Array())); } catch { return { ok: false, problems: ["This is not a NORTHSTAR workspace archive (no readable manifest)."] }; }
  if (!isRecord(manifest) || manifest.format !== ARCHIVE_FORMAT) return { ok: false, problems: ["This is not a NORTHSTAR workspace archive."] };
  if (manifest.version !== ARCHIVE_VERSION) return { ok: false, problems: ["This archive was made by a newer NORTHSTAR (archive version " + String(manifest.version) + ")."] };
  const workspace = manifest.workspace;
  const rows = manifest.attachments;
  if (!isRecord(workspace) || (workspace.schemaVersion !== 1 && workspace.schemaVersion !== 2) || typeof workspace.sha256 !== "string" || !Array.isArray(rows) || !rows.every(isRow)) {
    return { ok: false, problems: ["The archive's contents list is damaged."] };
  }
  const workspaceBytes = byName.get("workspace.json");
  if (!workspaceBytes) return { ok: false, problems: ["The archive has no workspace."] };
  if (await deps.sha256(workspaceBytes) !== workspace.sha256) return { ok: false, problems: ["The workspace in the archive is damaged (checksum mismatch)."] };
  let workspaceText: string;
  try { workspaceText = decoder.decode(workspaceBytes); } catch { return { ok: false, problems: ["The workspace in the archive is not valid text."] }; }
  const parsed = deps.parseWorkspace(workspaceText);
  if (!parsed) return { ok: false, problems: ["The workspace in the archive cannot be read by this version of NORTHSTAR."] };
  const files: RestoreFile[] = [];
  const allowed = new Set(["manifest.json", "workspace.json", "README.txt"]);
  const seen = new Set<string>();
  for (const row of rows) {
    if (seen.has(row.id)) { problems.push("Attachment listed twice: " + row.fileName); continue; }
    seen.add(row.id);
    if (row.status === "missing") continue;
    allowed.add(row.path!);
    const bytes = byName.get(row.path!);
    if (!bytes) { problems.push("Attachment missing from the archive: " + row.fileName); continue; }
    if (bytes.length !== row.sizeBytes || await deps.sha256(bytes) !== row.sha256) { problems.push("Attachment damaged (checksum mismatch): " + row.fileName); continue; }
    files.push({ row, bytes });
  }
  for (const name of byName.keys()) if (!allowed.has(name)) problems.push("Unexpected file in the archive: " + name);
  // Metadata consistency: the manifest and the workspace must describe exactly the same attachments.
  const metadata = new Map((parsed.snapshot.artifacts ?? []).map(item => [item.id, item]));
  for (const row of rows) {
    const item: AssignmentArtifact | undefined = metadata.get(row.id);
    if (!item || item.assignmentId !== row.assignmentId || item.fileName !== row.fileName) problems.push("Attachment does not match the workspace: " + row.fileName);
  }
  for (const id of metadata.keys()) if (!seen.has(id)) problems.push("The workspace lists an attachment the archive does not describe: " + metadata.get(id)!.fileName);
  if (problems.length) return { ok: false, problems };
  return { ok: true, manifest: manifest as unknown as ArchiveManifest, workspaceText, snapshot: parsed.snapshot, files, missing: rows.filter(row => row.status === "missing"), totalBytes: files.reduce((total, file) => total + file.bytes.length, 0) };
}

// ---------------------------------------------------------------------------------------------------------------
// Restore with a journal (cross-store failure handling and interrupted-operation recovery)
// ---------------------------------------------------------------------------------------------------------------

export interface RestoreJournal {
  id: string;
  startedAt: string;
  phase: "writing-files" | "saving-workspace";
  /** Bytes this restore adds (absent before it started); the only bytes a failed or interrupted restore may remove. */
  addedIds: string[];
  /** Attachments the replaced workspace used; released after a successful restore only if nothing else uses them. */
  previousIds: string[];
  /** snapshotFingerprint of the workspace being restored: tells "completed" from "interrupted" at the next start. */
  expected: string;
}

export interface RestoreRecord { id: string; bytes: Uint8Array; fileName: string; mimeType: string; sizeBytes: number; addedAt: string }

export interface RestoreDeps {
  estimate(): Promise<{ quota: number; usage: number } | null>;
  /** SHA-256 of the stored bytes for this id, or null when no bytes are stored. */
  existingSha256(id: string): Promise<string | null>;
  putFiles(records: RestoreRecord[]): Promise<void>;
  writeJournal(journal: RestoreJournal): boolean;
  clearJournal(): boolean;
  /** Forced save of the restored workspace; returns false (with a reason) when it was not stored. */
  saveWorkspace(snapshot: AcademicSnapshot): { ok: true } | { ok: false; reason: string };
  previousArtifactIds(): string[];
  /** The NSX-029 release rule (artifact-audit releaseArtifactBytes): frees only unreferenced, unprotected bytes. */
  releaseBytes(ids: string[]): Promise<{ deleted: string[]; kept: string[]; failed: string[] }>;
  newId(): string;
  now(): Date;
}

export type RestoreOutcome =
  | { status: "restored"; added: number; reused: number; released: number; missing: number }
  | { status: "refused"; reason: "insufficient-space" | "identity-conflict" | "journal-unavailable"; detail: string }
  | { status: "failed"; reason: "files-not-stored" | "workspace-not-saved"; detail: string; cleanedUp: boolean };

/** Space needed: the bytes to add plus the workspace text (localStorage stores UTF-16), with a 10% margin. */
export function requiredSpace(inspection: Extract<ArchiveInspection, { ok: true }>, addBytes: number): number {
  return Math.ceil((addBytes + inspection.workspaceText.length * 2) * 1.1);
}

export async function restoreWorkspaceArchive(inspection: Extract<ArchiveInspection, { ok: true }>, deps: RestoreDeps): Promise<RestoreOutcome> {
  const toAdd: RestoreFile[] = [];
  let reused = 0;
  for (const file of inspection.files) {
    const existing = await deps.existingSha256(file.row.id);
    if (existing === null) toAdd.push(file);
    else if (existing === file.row.sha256) reused += 1;
    // Attachment bytes are immutable per id; different bytes under the same id mean something is wrong: change nothing.
    else return { status: "refused", reason: "identity-conflict", detail: "This browser already holds different content for “" + file.row.fileName + "”. Nothing was changed." };
  }
  const addBytes = toAdd.reduce((total, file) => total + file.bytes.length, 0);
  const estimate = await deps.estimate().catch(() => null);
  const needed = requiredSpace(inspection, addBytes);
  if (estimate && estimate.quota - estimate.usage < needed) {
    return { status: "refused", reason: "insufficient-space", detail: "This restore needs about " + Math.ceil(needed / 1048576) + " MB of browser storage; about " + Math.max(0, Math.floor((estimate.quota - estimate.usage) / 1048576)) + " MB is available. Nothing was changed." };
  }
  const journal: RestoreJournal = {
    id: "restore-" + deps.newId(), startedAt: deps.now().toISOString(), phase: "writing-files",
    addedIds: toAdd.map(file => file.row.id), previousIds: deps.previousArtifactIds(), expected: snapshotFingerprint(inspection.snapshot),
  };
  if (!deps.writeJournal(journal)) return { status: "refused", reason: "journal-unavailable", detail: "Browser storage did not accept the restore record, so nothing was changed." };
  try {
    if (toAdd.length) await deps.putFiles(toAdd.map(file => ({ id: file.row.id, bytes: file.bytes, fileName: file.row.fileName, mimeType: file.row.mimeType, sizeBytes: file.bytes.length, addedAt: file.row.addedAt })));
  } catch (error) {
    const cleanup = await deps.releaseBytes(journal.addedIds).catch(() => null);
    const cleanedUp = cleanup !== null && cleanup.failed.length === 0;
    if (cleanedUp) deps.clearJournal();
    return { status: "failed", reason: "files-not-stored", cleanedUp, detail: (error instanceof Error && error.name === "QuotaExceededError" ? "Browser storage is full. " : "") + "The attachment files could not be stored, so your workspace was not changed." };
  }
  if (!deps.writeJournal({ ...journal, phase: "saving-workspace" })) {
    // Keep the first journal: it still lists the added bytes, so an interruption is still recoverable.
  }
  const saved = deps.saveWorkspace(inspection.snapshot);
  if (!saved.ok) {
    // The workspace was not replaced: the added bytes are unused (unless the current workspace was missing them).
    const cleanup = await deps.releaseBytes(journal.addedIds).catch(() => null);
    const cleanedUp = cleanup !== null && cleanup.failed.length === 0;
    if (cleanedUp) deps.clearJournal();
    return { status: "failed", reason: "workspace-not-saved", cleanedUp, detail: saved.reason };
  }
  const restoredIds = new Set((inspection.snapshot.artifacts ?? []).map(item => item.id));
  const released = await deps.releaseBytes(journal.previousIds.filter(id => !restoredIds.has(id))).catch(() => ({ deleted: [], kept: [], failed: [] }));
  deps.clearJournal();
  return { status: "restored", added: toAdd.length, reused, released: released.deleted.length, missing: inspection.missing.length };
}

export type InterruptedRestore =
  | { state: "none" }
  /** The workspace was restored but the journal was not cleared: finishing only releases the replaced workspace's bytes. */
  | { state: "completed"; journal: RestoreJournal }
  /** The workspace was NOT replaced; the bytes the restore added are unused until the user decides. */
  | { state: "interrupted"; journal: RestoreJournal };

export function classifyInterruptedRestore(journal: RestoreJournal | null, persisted: AcademicSnapshot | null): InterruptedRestore {
  if (!journal) return { state: "none" };
  return persisted && snapshotFingerprint(persisted) === journal.expected ? { state: "completed", journal } : { state: "interrupted", journal };
}

export function isRestoreJournal(value: unknown): value is RestoreJournal {
  return isRecord(value) && typeof value.id === "string" && typeof value.startedAt === "string" && (value.phase === "writing-files" || value.phase === "saving-workspace")
    && Array.isArray(value.addedIds) && value.addedIds.every(id => typeof id === "string") && Array.isArray(value.previousIds) && value.previousIds.every(id => typeof id === "string")
    && typeof value.expected === "string";
}
