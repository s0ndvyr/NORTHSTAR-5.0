import type { AcademicSnapshot, AssignmentArtifact } from "./academic";
import { listAssignmentArtifactFiles, type StoredArtifactInfo } from "./assignment-artifact-storage";
import { ACADEMIC_CONFLICTS_KEY, ACADEMIC_RECOVERY_KEY, loadAcademicSnapshotResult } from "./academic-repository";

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
  /** Unreferenced here, but named in conflict copies or archived recovery data; never offered for removal. */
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
    protectedText = (window.localStorage.getItem(ACADEMIC_CONFLICTS_KEY) ?? "") + "\n" + (window.localStorage.getItem(ACADEMIC_RECOVERY_KEY) ?? "");
  } catch {
    return { status: "blocked", reason: "storage-unavailable" };
  }
  return { status: "ok", audit: auditArtifactFiles(stored, loaded.snapshot, protectedText, now) };
}
