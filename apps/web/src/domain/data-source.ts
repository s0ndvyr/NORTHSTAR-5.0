import type { AcademicSnapshot, AcademicTerm } from "./academic";
import { recordsOfType, type ProviderState, type SyncCheckpoint, type SyncRun } from "./provider-store";
import type { ProviderResource } from "./canvas-resources";

/**
 * NORTHSTAR 5.0.5.7 data-source policy (docs/5.0.5.7/DATA-SOURCE-INTEGRITY-5.0.5.7.md).
 *
 * ONE place decides which records the workspace shows and how the source is labelled:
 * - Provider records present (Canvas or the simulated provider), or a live connection: official academic views show the
 *   provider's records plus the student's own NORTHSTAR records. Demo fixtures are HIDDEN from the view by provenance
 *   (`source: "demo"`, never by title or date). Nothing is deleted: the local workspace keeps every record and the
 *   view is rebuilt from it each time.
 * - No provider records and no connection: the local workspace is shown as it is (the demo workspace is labelled demo).
 * - The label is derived from that same decision plus the connection, network and scope coverage: never from a flag.
 */

export type DataSourceKind = "demo" | "personal" | "provider" | "provider-partial" | "provider-cached" | "provider-empty";

export interface ScopeIssue { resource: ProviderResource; count: number }
export interface ScopeCoverage {
  /** Scopes NORTHSTAR read for the active courses (plus the account-wide scopes). */
  total: number;
  succeeded: number;
  /** Canvas answered and refused or does not offer the area (403 permission, 404 on a course area): not retried as an error. */
  restricted: number;
  /** Any other unfinished read (server error, throttling, network, schema, cancelled). */
  failed: number;
  pending: number;
  restrictedBy: ScopeIssue[];
  failedBy: ScopeIssue[];
}

export interface LocalFilterSummary {
  /** Demo fixtures left out of the view (still stored in this browser). */
  hiddenDemoRecords: number;
  /** The student's own records attached to a demo course, left out with that course (still stored). */
  hiddenPersonalRecords: number;
}

export interface DataSource {
  kind: DataSourceKind;
  /** Upper-case topbar label. */
  label: string;
  /** One sentence for screen readers and the Canvas page. */
  detail: string;
  providerName: "Canvas" | "Simulated provider" | null;
  hidesLocalDemo: boolean;
  coverage: ScopeCoverage;
  lastSuccessfulSync: string | null;
  hidden: LocalFilterSummary;
}

const ACTIVE_LIKE = new Set(["active"]);

/** True when the provider store holds course records the view can show (cached or live). */
export function providerHasRecords(provider: ProviderState): boolean {
  return recordsOfType(provider, "course").some(course => course.lifecycle !== "tombstoned");
}

/** Demo fixtures are hidden whenever provider records exist or a provider is connected (even before the first record arrives). */
export function hidesLocalDemo(provider: ProviderState): boolean {
  return provider.connection?.state === "connected" || providerHasRecords(provider);
}

const isDemo = (source: string | undefined, demoWorkspace: boolean) => source === "demo" || (source === undefined && demoWorkspace);

/**
 * The local records the view may show beside provider records. Demo fixtures, and the student's own records that hang on
 * a demo course or demo assignment, are left out; everything else is kept unchanged. Pure: the input is never modified.
 */
export function localRecordsForProviderView(local: AcademicSnapshot): { snapshot: AcademicSnapshot; hidden: LocalFilterSummary } {
  const demoWorkspace = local.term.source === "demo";
  let hiddenDemoRecords = 0, hiddenPersonalRecords = 0;
  const count = (demo: boolean) => { if (demo) hiddenDemoRecords += 1; else hiddenPersonalRecords += 1; };
  const demoCourses = new Set(local.courses.filter(course => isDemo(course.source, demoWorkspace)).map(course => course.id));
  hiddenDemoRecords += demoCourses.size;
  const onDemoCourse = (courseId: string | undefined) => courseId !== undefined && demoCourses.has(courseId);
  const keep = <T extends { source?: string; courseId?: string }>(items: T[] | undefined): T[] => (items ?? []).filter(item => {
    const demo = isDemo(item.source, demoWorkspace);
    if (demo || onDemoCourse(item.courseId)) { count(demo); return false; }
    return true;
  });
  const assignments = keep(local.assignments);
  const visibleAssignments = new Set(assignments.map(item => item.id));
  const hiddenAssignment = (assignmentId: string | undefined) => assignmentId !== undefined && local.assignments.some(item => item.id === assignmentId) && !visibleAssignments.has(assignmentId);
  const events = keep(local.events).filter(item => { if (hiddenAssignment(item.assignmentId)) { count(false); return false; } return true; });
  const writingDrafts = (local.writingDrafts ?? []).filter(item => { if (hiddenAssignment(item.assignmentId)) { count(false); return false; } return true; });
  const gradeItems = keep(local.gradeItems).filter(item => { if (hiddenAssignment(item.assignmentId)) { count(false); return false; } return true; });
  const snapshot: AcademicSnapshot = {
    ...local,
    courses: local.courses.filter(course => !demoCourses.has(course.id)),
    assignments,
    events,
    resources: keep(local.resources),
    studyCards: keep(local.studyCards),
    gradeItems,
    writingDrafts,
  };
  return { snapshot, hidden: { hiddenDemoRecords, hiddenPersonalRecords } };
}

/**
 * The term the provider view shows when the local term is demo data: the provider's current term if any (chosen by the
 * caller), else the span of the provider terms of the visible courses, else a zero-length term (no progress is invented).
 */
export function providerFallbackTerm(provider: ProviderState, now: number): AcademicTerm {
  const courseTerms = new Set(recordsOfType(provider, "course").filter(course => course.lifecycle !== "tombstoned").map(course => course.fields.termId).filter((id): id is string => Boolean(id)));
  const dated = recordsOfType(provider, "term").filter(term => term.lifecycle !== "tombstoned" && courseTerms.has(term.externalRef.externalId) && term.fields.startAt && term.fields.endAt);
  const name = provider.connection?.mode === "simulated" ? "Simulated provider courses" : "Canvas courses";
  if (dated.length) {
    const startsAt = dated.map(term => term.fields.startAt!).sort()[0];
    const endsAt = dated.map(term => term.fields.endAt!).sort().slice(-1)[0];
    return { id: "provider-term-span", name, startsAt, endsAt, source: "canvas" };
  }
  const today = new Date(now).toISOString();
  return { id: "provider-term-none", name: name + " · no current term", startsAt: today, endsAt: today, source: "canvas" };
}

const failedOrRestricted = (checkpoint: SyncCheckpoint, courseIsActive: boolean): "succeeded" | "pending" | "restricted" | "failed" => {
  if (checkpoint.status === "succeeded") return "succeeded";
  if (checkpoint.status === "running" || checkpoint.status === "queued" || checkpoint.status === "idle") return "pending";
  if (checkpoint.status === "permission-denied" || checkpoint.errorClass === "forbidden") return "restricted";
  // A 404 on an area of a course that Canvas still lists (for example Pages turned off in that course) is a restriction of
  // that course, not a failed request. The course's own absence is handled by the courses scope.
  if (checkpoint.errorClass === "not-found" && checkpoint.params.course !== undefined && courseIsActive) return "restricted";
  return "failed";
};

/** Coverage of the latest read of every scope that belongs to an active course or to the account. */
export function scopeCoverage(provider: ProviderState): ScopeCoverage {
  const active = new Set(recordsOfType(provider, "course").filter(course => ACTIVE_LIKE.has(course.lifecycle)).map(course => course.externalRef.externalId));
  const coverage: ScopeCoverage = { total: 0, succeeded: 0, restricted: 0, failed: 0, pending: 0, restrictedBy: [], failedBy: [] };
  const tally = (list: ScopeIssue[], resource: ProviderResource) => { const entry = list.find(item => item.resource === resource); if (entry) entry.count += 1; else list.push({ resource, count: 1 }); };
  for (const checkpoint of Object.values(provider.checkpoints)) {
    const course = checkpoint.params.course;
    if (course !== undefined && !active.has(course)) continue;
    const verdict = failedOrRestricted(checkpoint, course !== undefined && active.has(course));
    coverage.total += 1;
    coverage[verdict] += 1;
    if (verdict === "restricted") tally(coverage.restrictedBy, checkpoint.resource);
    if (verdict === "failed") tally(coverage.failedBy, checkpoint.resource);
  }
  coverage.restrictedBy.sort((a, b) => a.resource.localeCompare(b.resource));
  coverage.failedBy.sort((a, b) => a.resource.localeCompare(b.resource));
  return coverage;
}

const RESOURCE_WORDS: Partial<Record<ProviderResource, string>> = {
  files: "Files", pages: "Pages", modules: "Modules", "module-items": "Module items", assignments: "Assignments", submissions: "Submissions",
  "assignment-groups": "Assignment groups", "calendar-events": "Calendar", courses: "Courses", enrollments: "Enrollments", profile: "Profile", "page-body": "Page bodies",
};
const issueText = (issues: ScopeIssue[]) => issues.map(issue => (RESOURCE_WORDS[issue.resource] ?? issue.resource) + " in " + issue.count + (issue.count === 1 ? " scope" : " scopes")).join(", ");

function latestFinishedRun(provider: ProviderState): SyncRun | null {
  return [...provider.runs].reverse().find(run => run.finishedAt !== null && run.status !== "queued" && run.status !== "cancelled") ?? null;
}

/**
 * The source of the records the workspace shows right now. `hidden` is what the projection left out (see
 * localRecordsForProviderView); `online` is the browser's network state.
 */
export function resolveDataSource(input: { localKind: "demo" | "personal"; provider: ProviderState; online: boolean; hidden: LocalFilterSummary }): DataSource {
  const { provider } = input;
  const connection = provider.connection;
  const coverage = scopeCoverage(provider);
  const latest = latestFinishedRun(provider);
  const lastSuccessfulSync = [...provider.runs].reverse().find(run => run.status === "succeeded" || run.status === "partial")?.finishedAt ?? null;
  const hides = hidesLocalDemo(provider);
  const base = { coverage, lastSuccessfulSync, hidden: input.hidden, hidesLocalDemo: hides };
  if (!hides) {
    return input.localKind === "demo"
      ? { ...base, kind: "demo", label: "LOCAL DEMO DATA", detail: "Illustrative demo records stored in this browser. No Canvas records are present.", providerName: null }
      : { ...base, kind: "personal", label: "PERSONAL WORKSPACE", detail: "Your own NORTHSTAR records stored in this browser. No Canvas records are present.", providerName: null };
  }
  const providerName = connection?.mode === "simulated" ? "Simulated provider" : "Canvas";
  const NAME = providerName === "Canvas" ? "CANVAS" : "SIMULATED PROVIDER";
  const since = lastSuccessfulSync ? " Last successful sync " + lastSuccessfulSync + "." : " No successful sync yet.";
  if (!providerHasRecords(provider)) {
    return { ...base, kind: "provider-empty", label: NAME + " · NO RECORDS YET", detail: providerName + " is connected but NORTHSTAR has no records from it yet. Demo records are not shown." + since, providerName };
  }
  if (connection?.state !== "connected" || !input.online) {
    const why = !input.online ? "This device is offline." : connection ? (connection.state === "needs-reauthorization" ? providerName + " needs to be reconnected." : providerName + " is disconnected.") : providerName + " is not connected.";
    return { ...base, kind: "provider-cached", label: "CACHED " + NAME + " DATA", detail: why + " Showing the " + providerName + " records saved in this browser." + since, providerName };
  }
  const incomplete = coverage.failed > 0 || coverage.restricted > 0 || (latest !== null && latest.status !== "succeeded");
  if (incomplete) {
    const parts = [coverage.succeeded + " of " + coverage.total + " scopes read."];
    if (coverage.restricted) parts.push("Not shared by " + providerName + ": " + issueText(coverage.restrictedBy) + ".");
    if (coverage.failed) parts.push("Not read this time: " + issueText(coverage.failedBy) + ".");
    return { ...base, kind: "provider-partial", label: NAME + " DATA · PARTIAL SYNC", detail: parts.join(" ") + since, providerName };
  }
  return { ...base, kind: "provider", label: NAME + " DATA", detail: "All " + coverage.total + " scopes read from " + providerName + "." + since, providerName };
}
