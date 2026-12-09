import type { ProviderResource } from "./canvas-resources";
import type { SyncCheckpoint, SyncRun, SyncState } from "./provider-store";

/**
 * NORTHSTAR 5.0.5.6: the honest, one-line state of a personal-token connection on the Canvas page. It distinguishes
 * "authentication rejected", "connected, profile unavailable", "synchronizing", "connected, some resources not
 * permitted" and "fully synchronized". Each Canvas resource is judged on its own answer: a resource Canvas does not
 * permit (403) is named, and never makes the permitted ones look failed.
 */
export type TokenSyncSummaryKind = "authentication-rejected" | "syncing" | "waiting-for-first-sync" | "not-permitted" | "synchronized" | "attention";

export interface TokenConnectionSummary {
  /** Canvas accepted the token but did not share the profile (no name is shown; nothing is invented). */
  profileUnavailable: boolean;
  sync: { kind: TokenSyncSummaryKind; text: string; at: string | null } | null;
}

export interface TokenSummaryInput {
  credentialState: "active" | "invalid" | "unreadable" | null;
  connected: boolean;
  profile: "available" | "unavailable" | undefined;
  syncing: { pagesRead: number } | null;
  runs: readonly SyncRun[];
  checkpoints: readonly SyncCheckpoint[];
}

const RESOURCE_LABELS: Record<ProviderResource, string> = {
  profile: "your profile", courses: "courses", enrollments: "enrollments and grades", "assignment-groups": "assignment groups",
  assignments: "assignments", submissions: "submission status and feedback", modules: "modules", "module-items": "module items",
  pages: "pages", "page-body": "page contents", files: "files", "calendar-events": "calendar events",
};

/** States in which a scope's last read did not complete for a reason other than Canvas's permission. */
const UNFINISHED: ReadonlySet<SyncState> = new Set(["failed", "retry-scheduled", "rate-limited", "waiting-for-network", "waiting-for-auth", "partial", "cancelled", "stale"]);

const RUN_TEXT: Partial<Record<SyncState, string>> = {
  failed: "the last synchronization failed", "retry-scheduled": "the last synchronization will be retried", "rate-limited": "Canvas is limiting requests; synchronization resumes later",
  "waiting-for-network": "synchronization waits for the network", "waiting-for-auth": "synchronization waits for a working token", cancelled: "the last synchronization was cancelled",
};

/** Which Canvas resources the token may not read (403), e.g. "files (2 courses)". The profile is reported separately. */
export function notPermittedResources(checkpoints: readonly SyncCheckpoint[]): string[] {
  const courses = new Map<ProviderResource, Set<string>>();
  for (const checkpoint of checkpoints) {
    if (checkpoint.status !== "permission-denied" || checkpoint.resource === "profile") continue;
    const set = courses.get(checkpoint.resource) ?? new Set<string>();
    set.add(checkpoint.params.course ?? "");
    courses.set(checkpoint.resource, set);
  }
  return [...courses.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([resource, set]) => {
    const inCourses = [...set].filter(Boolean).length;
    return RESOURCE_LABELS[resource] + (inCourses ? " (" + inCourses + " course" + (inCourses === 1 ? "" : "s") + ")" : "");
  });
}

export function tokenConnectionSummary(input: TokenSummaryInput): TokenConnectionSummary {
  if (input.credentialState === "invalid") {
    return { profileUnavailable: false, sync: { kind: "authentication-rejected", text: "Canvas no longer accepts this token: it was revoked, expired or deleted. Cached data stays readable; paste a new token to resume.", at: null } };
  }
  if (!input.connected) return { profileUnavailable: false, sync: null };
  const profileUnavailable = input.profile === "unavailable";
  if (input.syncing) return { profileUnavailable, sync: { kind: "syncing", text: "Synchronizing with Canvas… " + input.syncing.pagesRead + " page" + (input.syncing.pagesRead === 1 ? "" : "s") + " read so far.", at: null } };
  const last = [...input.runs].reverse().find(run => run.finishedAt !== null) ?? null;
  if (!last) return { profileUnavailable, sync: { kind: "waiting-for-first-sync", text: "Connected. The first synchronization has not finished yet.", at: null } };
  const unfinished = input.checkpoints.some(checkpoint => UNFINISHED.has(checkpoint.status));
  if ((last.status === "succeeded" || last.status === "partial") && !unfinished) {
    const denied = notPermittedResources(input.checkpoints);
    return denied.length
      ? { profileUnavailable, sync: { kind: "not-permitted", text: "Synchronized, except what Canvas does not let this token read: " + denied.join(", ") + ". Everything else is current.", at: last.finishedAt } }
      : { profileUnavailable, sync: { kind: "synchronized", text: "Fully synchronized.", at: last.finishedAt } };
  }
  return { profileUnavailable, sync: { kind: "attention", text: "Connected, but " + (RUN_TEXT[last.status] ?? "some resources did not finish synchronizing") + ". Cached data stays readable.", at: last.finishedAt } };
}
