import type { AcademicSnapshot, AssignmentArtifact } from "./academic";
import { listAssignmentArtifactFiles, type StoredArtifactInfo } from "./assignment-artifact-storage";
import { ACADEMIC_CONFLICTS_KEY, ACADEMIC_PREMIGRATION_KEY, ACADEMIC_RECOVERY_KEY, loadAcademicSnapshotResult } from "./academic-repository";
import { ARCHIVED_WORKSPACES_KEY } from "./workspace-kind";

/**
 * Raw text of every store that may name an attachment besides the saved workspace: conflict copies, recovery copies and
 * (5.0.2) the pre-upgrade copies and (5.0.5) archived demo or personal workspaces. A file named in any of them is
 * protected, even when that text is unreadable here.
 */
export function readProtectedText(): string {
  return [ACADEMIC_CONFLICTS_KEY, ACADEMIC_RECOVERY_KEY, ACADEMIC_PREMIGRATION_KEY, ARCHIVED_WORKSPACES_KEY].map(key => window.localStorage.getItem(key) ?? "").join("\n");
}

/**
 * Attachment bytes live in IndexedDB; their metadata lives in the academic snapshot. The two can drift apart
 * (interrupted delete, a tab closed mid-attach, a restored backup). This module only reports the drift and
 * decides what is safe to offer for removal. It never deletes anything itself.
 */

/** A file newer than this may belong to another tab that has stored the bytes but not yet saved the metadata. */
export const ORPHAN_GRACE_MS = 10 * 60 * 1000;

export interface ArtifactAudit {
  /** Stored files nothing references, old enough, and not protected: eligible for explicit user-approved removal. */
  orphans: StoredArtifactInfo[];
  /** Unreferenced files added within the grace period; never offered for removal. */
  recent: StoredArtifactInfo[];
  /** Unreferenced here, but named in conflict copies, archived recovery data or a pre-upgrade copy; never offered for removal. */
  protectedByRecovery: StoredArtifactInfo[];
  /** Metadata in the workspace whose file bytes are not in browser storage. */
  missingBytes: AssignmentArtifact[];
  storedCount: number;
}

/**
 * Pure classification. `protectedText` is the raw text of the conflict store and the recovery store: any stored file
 * whose ID appears in it is protected, even if that text is unreadable by this version.
 */
export function auditArtifactFiles(stored: StoredArtifactInfo[], snapshot: AcademicSnapshot, protectedText: string, now: number): ArtifactAudit {
  const linked = new Set((snapshot.artifacts ?? []).map(item => item.id));
  const storedIds = new Set(stored.map(item => item.id));
  const audit: ArtifactAudit = { orphans: [], recent: [], protectedByRecovery: [], missingBytes: [], storedCount: stored.length };
  for (const file of stored) {
    if (linked.has(file.id)) continue;
    if (protectedText.includes(file.id)) { audit.protectedByRecovery.push(file); continue; }
    const added = Date.parse(file.addedAt);
    // An unknown or future timestamp is treated as recent: when in doubt, keep the file.
    if (!Number.isFinite(added) || now - added < ORPHAN_GRACE_MS) { audit.recent.push(file); continue; }
    audit.orphans.push(file);
  }
  audit.missingBytes = (snapshot.artifacts ?? []).filter(item => !storedIds.has(item.id));
  return audit;
}

export type ArtifactAuditResult =
  | { status: "ok"; audit: ArtifactAudit }
  | { status: "blocked"; reason: "unreadable-data" | "no-saved-workspace" | "storage-unavailable" | "files-unavailable" };

/**
 * Audits against the workspace as PERSISTED, not an in-memory copy. It refuses to run whenever the persisted
 * workspace is not trustworthy, because then nearly every stored file would look unlinked: unreadable data, a
 * browser with no saved workspace, or blocked storage.
 */
export async function auditStoredArtifacts(now: number = Date.now()): Promise<ArtifactAuditResult> {
  const loaded = loadAcademicSnapshotResult();
  if (loaded.status === "unreadable") return { status: "blocked", reason: "unreadable-data" };
  if (loaded.status === "seeded") return { status: "blocked", reason: "no-saved-workspace" };
  if (loaded.status !== "loaded") return { status: "blocked", reason: "storage-unavailable" };
  let stored: StoredArtifactInfo[];
  try {
    stored = await listAssignmentArtifactFiles();
  } catch {
    return { status: "blocked", reason: "files-unavailable" };
  }
  let protectedText = "";
  try {
    protectedText = readProtectedText();
  } catch {
    return { status: "blocked", reason: "storage-unavailable" };
  }
  return { status: "ok", audit: auditArtifactFiles(stored, loaded.snapshot, protectedText, now) };
}

export interface ReleaseDecision {
  release: string[];
  keep: string[];
}

/**
 * Pure rule for freeing attachment bytes after a delete, import or reset (NSX-029). A file's bytes may be released
 * only when the workspace as persisted is trustworthy, does not reference the file, and no conflict or recovery copy
 * names it. Anything uncertain is kept, so the worst outcome is an orphan the Settings check can find later.
 */
export function selectReleasableArtifactIds(candidateIds: string[], persisted: AcademicSnapshot | null, protectedText: string | null): ReleaseDecision {
  if (persisted === null || protectedText === null) return { release: [], keep: [...candidateIds] };
  const referenced = new Set((persisted.artifacts ?? []).map(item => item.id));
  const decision: ReleaseDecision = { release: [], keep: [] };
  for (const id of new Set(candidateIds)) (referenced.has(id) || protectedText.includes(id) ? decision.keep : decision.release).push(id);
  return decision;
}

export interface ReleaseOutcome {
  deleted: string[];
  kept: string[];
  failed: string[];
}

/** Call only after the change that dropped these references has been saved. Reads the persisted state itself. */
export async function releaseArtifactBytes(candidateIds: string[], remove: (id: string) => Promise<void>): Promise<ReleaseOutcome> {
  if (!candidateIds.length) return { deleted: [], kept: [], failed: [] };
  const loaded = loadAcademicSnapshotResult();
  let protectedText: string | null = null;
  try {
    protectedText = readProtectedText();
  } catch {
    protectedText = null;
  }
  const decision = selectReleasableArtifactIds(candidateIds, loaded.status === "loaded" ? loaded.snapshot : null, protectedText);
  const outcome: ReleaseOutcome = { deleted: [], kept: decision.keep, failed: [] };
  for (const id of decision.release) {
    try { await remove(id); outcome.deleted.push(id); } catch { outcome.failed.push(id); }
  }
  return outcome;
}
