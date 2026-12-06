import type { AcademicSnapshot } from "./academic";
import { readStoredWorkspace, saveAcademicSnapshotResult, parseStoredSnapshot, serializeSnapshot, type SaveResult } from "./academic-repository";

/**
 * Demo and personal workspaces (Addendum §10, 5.0.5).
 *
 * - The kind is derived, not stored: a workspace whose term is demo data is the demo workspace; any other is personal.
 *   No schema change, no migration of existing data.
 * - "Start my personal workspace" ARCHIVES the stored workspace text byte for byte (never deletes it), then saves an
 *   EMPTY personal workspace. Demo records are never copied into it.
 * - Restoring an archived workspace first archives the current one, so switching never loses anything.
 * - Archived entries are never removed automatically. Files they name stay protected from cleanup (artifact-audit.ts).
 */
export const ARCHIVED_WORKSPACES_KEY = "northstar-5-archived-workspaces-v1";

export type WorkspaceKind = "demo" | "personal";
export interface ArchivedWorkspace { id: string; archivedAt: string; kind: WorkspaceKind; raw: string }

export function workspaceKind(snapshot: AcademicSnapshot): WorkspaceKind {
  return snapshot.term.source === "demo" ? "demo" : "personal";
}

/** An empty personal workspace: one personal term (today to a year from now) and no records at all. */
export function emptyPersonalWorkspace(now: Date, revision: number): AcademicSnapshot {
  const day = now.toISOString().slice(0, 10);
  const end = new Date(now.getTime() + 365 * 86_400_000).toISOString().slice(0, 10);
  return {
    schemaVersion: 2, revision,
    term: { id: "personal-term", name: "My workspace", startsAt: day + "T00:00:00", endsAt: end + "T23:59:59", source: "northstar" },
    courses: [], assignments: [], resources: [], studyCards: [], writingDrafts: [], events: [], gradeItems: [], artifacts: [],
  };
}

const isEntry = (value: unknown): value is ArchivedWorkspace => {
  const entry = value as Partial<ArchivedWorkspace> | null;
  return typeof entry === "object" && entry !== null && typeof entry.id === "string" && typeof entry.archivedAt === "string"
    && (entry.kind === "demo" || entry.kind === "personal") && typeof entry.raw === "string";
};

/** Archived workspaces; null when the archive exists but cannot be read (then nothing is written over it). */
function readArchive(): ArchivedWorkspace[] | null {
  try {
    const text = window.localStorage.getItem(ARCHIVED_WORKSPACES_KEY);
    if (text === null) return [];
    const value: unknown = JSON.parse(text);
    return Array.isArray(value) ? value.filter(isEntry) : null;
  } catch {
    return null;
  }
}

export function loadArchivedWorkspaces(): ArchivedWorkspace[] {
  return readArchive() ?? [];
}

/** Adds the current workspace (its exact stored text) to the archive. False when that could not be done safely. */
function archiveCurrent(current: AcademicSnapshot, now: Date): boolean {
  const entries = readArchive();
  if (!entries) return false;
  const stored = readStoredWorkspace();
  const serialized = stored ? null : serializeSnapshot(current, 2);
  const raw = stored ? stored.text : serialized!.storable ? serialized!.text : null;
  if (raw === null) return false;
  if (entries.some(entry => entry.raw === raw)) return true;
  const kind = workspaceKind(stored ? stored.snapshot : current);
  try {
    window.localStorage.setItem(ARCHIVED_WORKSPACES_KEY, JSON.stringify([...entries, { id: "workspace-" + now.getTime().toString(36) + "-" + Math.random().toString(36).slice(2, 8), archivedAt: now.toISOString(), kind, raw }]));
    return true;
  } catch {
    return false;
  }
}

export type SwitchOutcome = { ok: true; snapshot: AcademicSnapshot } | { ok: false; reason: "archive-failed" | "not-found" | "unreadable" | Exclude<SaveResult, { ok: true }>["reason"] };

/** Archives the current workspace, then saves an empty personal workspace. Nothing is replaced unless the archive succeeded. */
export function startPersonalWorkspace(current: AcademicSnapshot, now = new Date()): SwitchOutcome {
  if (!archiveCurrent(current, now)) return { ok: false, reason: "archive-failed" };
  const fresh = emptyPersonalWorkspace(now, current.revision + 1);
  const saved = saveAcademicSnapshotResult(fresh, true);
  return saved.ok ? { ok: true, snapshot: fresh } : { ok: false, reason: saved.reason };
}

/** Archives the current workspace, then restores an archived one. The archived entry itself is kept. */
export function restoreArchivedWorkspace(id: string, current: AcademicSnapshot, now = new Date()): SwitchOutcome {
  const entry = loadArchivedWorkspaces().find(item => item.id === id);
  if (!entry) return { ok: false, reason: "not-found" };
  const parsed = parseStoredSnapshot(entry.raw);
  if (!parsed) return { ok: false, reason: "unreadable" };
  if (!archiveCurrent(current, now)) return { ok: false, reason: "archive-failed" };
  // A newer revision than anything another tab may still hold, so a stale tab's save becomes a preserved conflict.
  const restored = { ...parsed.snapshot, revision: Math.max(parsed.snapshot.revision, current.revision) + 1 };
  const saved = saveAcademicSnapshotResult(restored, true);
  return saved.ok ? { ok: true, snapshot: restored } : { ok: false, reason: saved.reason };
}
