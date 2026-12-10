import { CALENDAR_CONTEXTS_PER_READ, scopeKeyOf, type ProviderReadRequest, type ProviderResource } from "./canvas-resources";
import { ProviderSchemaError, mapCanvasPage, type CanvasMappingContext } from "./canvas-mapping";
import {
  commitScope, newLocalId, recordsOfType, MAX_RUNS,
  type ProviderErrorClass, type ProviderState, type RecordChange, type ConflictRecord, type SyncCheckpoint, type SyncRun, type SyncState, type SyncTrigger,
} from "./provider-store";
import { CANVAS_TRANSFORM_VERSION, type ProviderRecord } from "./provider-model";

/**
 * Read-only provider synchronization (NS-CAI-003, NS-CAI-008, NS-CAN-002; contract section 14).
 *
 * - Sequential: one provider request at a time (Canvas throttling guidance; contract 14.3).
 * - Pagination follows the opaque cursor returned for rel="next"; it is checkpointed after every page, so an
 *   interrupted read resumes where it stopped. A collection is committed only when its last page validated.
 * - Failures are isolated per scope: a 403 on one course's files does not stop that course's assignments.
 * - 401 stops the run (waiting-for-auth); a lost network stops it (waiting-for-network); neither retries in a loop.
 * - Transient failures (5xx, timeout, 429, and, while the device reports it is online, a request that could not connect)
 *   retry with bounded exponential backoff and jitter, honouring Retry-After; permission, validation and invalid-request
 *   failures never retry automatically.
 * - 5.0.5.7: an area of a listed course that Canvas refuses (403) or does not offer (404, e.g. Pages turned off) is
 *   "restricted": not a failure of the run, and re-asked at most once a day by automatic runs (every manual refresh asks again).
 * - A successful HTTP response is not success: success is "every page validated and the scope committed".
 */

export type TransportResult =
  | { ok: true; body: unknown; next: string | null; requestCost: number | null; rateLimitRemaining: number | null }
  | { ok: false; status: number | null; errorClass: ProviderErrorClass; retryAfterMs: number | null; message: string };

export interface ProviderTransport {
  read(request: ProviderReadRequest, cursor: string | null, signal?: AbortSignal): Promise<TransportResult>;
}

export interface RetryPolicy {
  maxAttempts: number;
  baseDelayMs: number;
  maxDelayMs: number;
  /** A wait longer than this is not slept inline: the scope becomes retry-scheduled/rate-limited with a retryAt. */
  maxInlineDelayMs: number;
  maxPagesPerScope: number;
}

export const DEFAULT_RETRY_POLICY: RetryPolicy = { maxAttempts: 3, baseDelayMs: 1000, maxDelayMs: 30_000, maxInlineDelayMs: 30_000, maxPagesPerScope: 200 };

export interface SyncEnvironment {
  transport: ProviderTransport;
  /** Applies an update to the latest persisted state atomically (compare-and-swap with reload on conflict). */
  update(updater: (state: ProviderState) => ProviderState): Promise<ProviderState>;
  now(): Date;
  sleep(ms: number, signal?: AbortSignal): Promise<void>;
  random(): number;
  isOnline(): boolean;
  /** Identifies this tab for the sync lease. */
  holder: string;
  /** Asks the tab holding an unexpired lease whether it is still alive; a holder that does not answer is taken over. */
  isHolderAlive?(holder: string): Promise<boolean>;
  retry?: RetryPolicy;
  signal?: AbortSignal;
  onChanges?(changes: RecordChange[], conflicts: ConflictRecord[], state: ProviderState): void;
  onProgress?(run: SyncRun, state: ProviderState): void;
}

/**
 * Sync lease (one synchronizing tab). Renewed on every page save and progress update, so a live run keeps it; a run
 * that died with its tab (reload, close, navigation) loses it within a minute, and its tab releases it on pagehide.
 */
export const LEASE_MS = 60_000;

/**
 * Marks runs and scope reads left "running" by a tab that no longer holds the lease as cancelled. Checkpoints keep
 * their cursor and staged pages, so the next read resumes instead of restarting (contract 14.1: cancelled preserves
 * the last complete snapshot and checkpoint).
 */
export function cancelInterruptedRuns(state: ProviderState, now: string, exceptRunId: string | null = null): ProviderState {
  const runs = state.runs.map(item => item.status === "running" && item.finishedAt === null && item.id !== exceptRunId ? { ...item, status: "cancelled" as SyncState, finishedAt: now } : item);
  const checkpoints = Object.fromEntries(Object.entries(state.checkpoints).map(([key, checkpoint]) => [key, checkpoint.status === "running" ? { ...checkpoint, status: "cancelled" as SyncState } : checkpoint]));
  return { ...state, runs, checkpoints };
}

/** Releases this tab's lease and cancels its unfinished run (called when the page is hidden or unloaded). */
export function releaseSyncLease(state: ProviderState, holder: string, now: string): ProviderState {
  if (state.syncLease?.holder !== holder) return state;
  return { ...cancelInterruptedRuns(state, now), syncLease: null, revision: state.revision + 1 };
}

class StopRun extends Error {
  constructor(readonly status: SyncState, readonly errorClass: ProviderErrorClass) { super(status); }
}

export function backoffDelay(policy: RetryPolicy, attempt: number, random: number, retryAfterMs: number | null): number {
  if (retryAfterMs !== null && retryAfterMs >= 0) return Math.min(retryAfterMs, 10 * policy.maxDelayMs);
  const exponential = Math.min(policy.maxDelayMs, policy.baseDelayMs * 2 ** attempt);
  return Math.round(exponential * (0.5 + random * 0.5));
}

const TRANSIENT: ProviderErrorClass[] = ["server-error", "timeout", "rate-limited"];

/** Automatic runs re-ask a restricted area at most this often; a manual refresh always asks again. */
export const RESTRICTED_RECHECK_MS = 24 * 60 * 60 * 1000;

/**
 * True when Canvas answered for an area of a course and refused it (403) or does not offer it (404). The caller decides
 * whether the course is still listed; a missing course is handled by the courses scope, never here.
 */
export function isRestrictedCheckpoint(checkpoint: Pick<SyncCheckpoint, "status" | "errorClass" | "params">): boolean {
  return checkpoint.status === "permission-denied" || checkpoint.errorClass === "forbidden"
    || (checkpoint.errorClass === "not-found" && checkpoint.params.course !== undefined);
}

/** Maps a failed transport result to the scope's next state (contract 14.4). */
export function classifyFailure(result: Extract<TransportResult, { ok: false }>): SyncState {
  switch (result.errorClass) {
    case "unauthorized": return "waiting-for-auth";
    case "forbidden": return "permission-denied";
    case "rate-limited": return "rate-limited";
    case "server-error": case "timeout": return "retry-scheduled";
    case "network": case "bridge-unavailable": return "waiting-for-network";
    case "gate-closed": return "waiting-for-auth";
    default: return "failed";
  }
}

function freshCheckpoint(request: ProviderReadRequest): SyncCheckpoint {
  return {
    scopeKey: scopeKeyOf(request), resource: request.resource, params: request.params, status: "idle", cursor: null, pagesRead: 0, partial: false,
    lastAttemptAt: null, lastSuccessAt: null, retryAt: null, errorClass: null, attempts: 0, staged: [], seenExternalIds: [], identityIncomplete: false,
    transformVersion: CANVAS_TRANSFORM_VERSION,
  };
}

interface RunCounters { pages: number; accepted: number; rejected: number; cost: number; remaining: number | null; succeeded: number; failed: number; restricted: number; total: number }

function contextOf(state: ProviderState): CanvasMappingContext {
  if (!state.connection) throw new StopRun("unconfigured", "gate-closed");
  return { tenantScope: state.connection.tenantScope, tenantOrigin: state.connection.tenantOrigin };
}

function dateOnly(date: Date): string {
  return date.toISOString().slice(0, 10);
}

/** Calendar window: two weeks back, four months ahead (calendar-relevant academic events; deletion detection is limited to it). */
export function calendarWindow(now: Date): { startDate: string; endDate: string } {
  return { startDate: dateOnly(new Date(now.getTime() - 14 * 86_400_000)), endDate: dateOnly(new Date(now.getTime() + 120 * 86_400_000)) };
}

export interface SyncOutcome { run: SyncRun; state: ProviderState }

export async function runProviderSync(env: SyncEnvironment, trigger: SyncTrigger): Promise<SyncOutcome> {
  const policy = env.retry ?? DEFAULT_RETRY_POLICY;
  const started = env.now().toISOString();
  const run: SyncRun = {
    id: newLocalId("run"), trigger, startedAt: started, finishedAt: null, status: "running", scopesTotal: 0, scopesSucceeded: 0, scopesFailed: 0,
    pagesRead: 0, recordsAccepted: 0, recordsRejected: 0, requestCost: 0, rateLimitRemaining: null, correlationId: newLocalId("cor"), errorClass: null,
  };
  const counters: RunCounters = { pages: 0, accepted: 0, rejected: 0, cost: 0, remaining: null, succeeded: 0, failed: 0, restricted: 0, total: 0 };

  let state = await env.update(current => current);
  if (!state.connection || state.connection.state !== "connected") return finishWithoutRun(env, run, state.connection ? "waiting-for-auth" : "unconfigured", state);
  if (!env.isOnline()) {
    state = await env.update(current => ({ ...current, revision: current.revision + 1, pendingRefresh: { requestedAt: started, trigger } }));
    return finishWithoutRun(env, run, "waiting-for-network", state);
  }
  // Acquire the lease (one synchronizing tab). A lease whose holder no longer answers (closed or reloaded tab) is free.
  let deadHolder: string | null = null;
  const lease = state.syncLease;
  if (lease && lease.holder !== env.holder && Date.parse(lease.expiresAt) > env.now().getTime() && env.isHolderAlive && !(await env.isHolderAlive(lease.holder))) deadHolder = lease.holder;
  let leased = false;
  state = await env.update(current => {
    const now = env.now().getTime();
    if (current.syncLease && current.syncLease.holder !== env.holder && current.syncLease.holder !== deadHolder && Date.parse(current.syncLease.expiresAt) > now) return current;
    leased = true;
    // The lease is free (or expired): anything still marked running belongs to a tab that is gone.
    const recovered = cancelInterruptedRuns(current, new Date(now).toISOString());
    return { ...recovered, revision: current.revision + 1, pendingRefresh: null, syncLease: { holder: env.holder, expiresAt: new Date(now + LEASE_MS).toISOString() }, runs: [...recovered.runs, run].slice(-MAX_RUNS) };
  });
  if (!leased) return finishWithoutRun(env, { ...run, status: "queued" }, "queued", state);
  // Visible status from the first moment (NS-CAI-008): the run is reported before its first request is sent.
  env.onProgress?.({ ...run }, state);

  const publish = async (changes: RecordChange[], conflicts: ConflictRecord[]) => {
    if ((changes.length || conflicts.length) && env.onChanges) env.onChanges(changes, conflicts, state);
  };
  const progress = async () => {
    Object.assign(run, { pagesRead: counters.pages, recordsAccepted: counters.accepted, recordsRejected: counters.rejected, requestCost: counters.cost, rateLimitRemaining: counters.remaining, scopesSucceeded: counters.succeeded, scopesFailed: counters.failed, scopesRestricted: counters.restricted, scopesTotal: counters.total });
    state = await env.update(current => ({ ...current, revision: current.revision + 1, runs: current.runs.map(item => item.id === run.id ? { ...run } : item), syncLease: { holder: env.holder, expiresAt: new Date(env.now().getTime() + LEASE_MS).toISOString() } }));
    env.onProgress?.({ ...run }, state);
  };

  const scope = async (request: ProviderReadRequest, options: { ownsMembership?: boolean; membership?: (record: ProviderRecord) => boolean; containerScope?: boolean } = {}) => {
    if (env.signal?.aborted) throw new StopRun("cancelled", "network");
    const granted = state.connection?.grantedResources ?? [];
    if (!granted.includes(request.resource)) return { status: "permission-denied" as SyncState, followUps: [] as string[] };
    counters.total += 1;
    const course = request.params.course !== undefined;
    const restrictable = course || request.resource === "profile";
    const previous = state.checkpoints[scopeKeyOf(request)];
    // A restricted area asked again within a day is not requested by an automatic run: Canvas's answer will not change.
    if (course && trigger !== "manual" && previous && isRestrictedCheckpoint(previous) && previous.lastAttemptAt
      && env.now().getTime() - Date.parse(previous.lastAttemptAt) < RESTRICTED_RECHECK_MS) {
      counters.restricted += 1;
      await progress();
      return { status: previous.status, followUps: [] as string[] };
    }
    const outcome = await readScope(env, policy, request, counters, options, publish, current => { state = current; });
    if (outcome.status === "succeeded") counters.succeeded += 1;
    else if (restrictable && isRestrictedCheckpoint(state.checkpoints[scopeKeyOf(request)] ?? { status: outcome.status, errorClass: null, params: {} })) counters.restricted += 1;
    else counters.failed += 1;
    await progress();
    return outcome;
  };

  let finalStatus: SyncState = "succeeded";
  let finalError: ProviderErrorClass | null = null;
  try {
    const profile = await scope({ resource: "profile", params: {} }, { ownsMembership: false });
    if (profile.status !== "succeeded" && profile.status !== "permission-denied") throw new StopRun(profile.status, "unauthorized");
    await scope({ resource: "courses", params: {} });
    await scope({ resource: "enrollments", params: {} });
    const courses = recordsOfType(state, "course").filter(course => course.lifecycle === "active" || course.lifecycle === "archived");
    for (const course of courses) {
      const id = course.externalRef.externalId;
      const params = { course: id };
      const archivedAndKnown = course.lifecycle === "archived" && state.checkpoints[scopeKeyOf({ resource: "assignments", params })]?.lastSuccessAt;
      if (archivedAndKnown) continue; // concluded course already read once: kept as history, not re-polled
      await scope({ resource: "assignment-groups", params }, { containerScope: true });
      await scope({ resource: "assignments", params }, { containerScope: true });
      await scope({ resource: "submissions", params }, { containerScope: true });
      if (course.lifecycle === "archived") continue;
      const modules = await scope({ resource: "modules", params }, { containerScope: true });
      for (const moduleId of modules.followUps) await scope({ resource: "module-items", params: { course: id, module: moduleId } }, { containerScope: true });
      await scope({ resource: "pages", params }, { containerScope: true });
      await scope({ resource: "files", params }, { containerScope: true });
    }
    const active = recordsOfType(state, "course").filter(course => course.lifecycle === "active").map(course => course.externalRef.externalId).sort();
    const window = calendarWindow(env.now());
    for (let index = 0; index < active.length; index += CALENDAR_CONTEXTS_PER_READ) {
      const contexts = active.slice(index, index + CALENDAR_CONTEXTS_PER_READ);
      await scope({ resource: "calendar-events", params: { contexts, ...window } }, {
        membership: record => record.entityType === "calendar-event" && record.fields.startAt.slice(0, 10) >= window.startDate && record.fields.startAt.slice(0, 10) <= window.endDate,
      });
    }
    if (counters.failed > 0) finalStatus = counters.succeeded > 0 ? "partial" : "failed";
  } catch (error) {
    if (!(error instanceof StopRun)) throw error;
    finalStatus = error.status;
    finalError = error.errorClass;
    if (error.status === "waiting-for-network") {
      state = await env.update(current => ({ ...current, revision: current.revision + 1, pendingRefresh: { requestedAt: env.now().toISOString(), trigger: "reconnect" } }));
    }
    if (error.status === "waiting-for-auth") {
      state = await env.update(current => current.connection ? { ...current, revision: current.revision + 1, connection: { ...current.connection, state: "needs-reauthorization" } } : current);
    }
  }
  run.status = finalStatus;
  run.errorClass = finalError;
  run.finishedAt = env.now().toISOString();
  await progress();
  state = await env.update(current => ({ ...current, revision: current.revision + 1, syncLease: current.syncLease?.holder === env.holder ? null : current.syncLease }));
  return { run: { ...run }, state };
}

async function finishWithoutRun(env: SyncEnvironment, run: SyncRun, status: SyncState, state: ProviderState): Promise<SyncOutcome> {
  const finished = { ...run, status, finishedAt: env.now().toISOString() };
  env.onProgress?.(finished, state);
  return { run: finished, state };
}

interface ScopeOutcome { status: SyncState; followUps: string[] }

async function readScope(
  env: SyncEnvironment, policy: RetryPolicy, request: ProviderReadRequest, counters: RunCounters,
  options: { ownsMembership?: boolean; membership?: (record: ProviderRecord) => boolean; containerScope?: boolean },
  publish: (changes: RecordChange[], conflicts: ConflictRecord[]) => Promise<void>,
  setState: (state: ProviderState) => void,
): Promise<ScopeOutcome> {
  const key = scopeKeyOf(request);
  const ownsMembership = options.ownsMembership ?? true;
  let latest = await env.update(current => current);
  setState(latest);
  const existing = latest.checkpoints[key];
  // Resume an interrupted read from its last validated page; otherwise start the collection again.
  let checkpoint: SyncCheckpoint = existing?.partial && existing.cursor && existing.transformVersion === CANVAS_TRANSFORM_VERSION
    ? { ...existing, status: "running" }
    : { ...(existing ?? freshCheckpoint(request)), params: request.params, status: "running", cursor: null, pagesRead: 0, partial: false, staged: [], seenExternalIds: [], identityIncomplete: false, transformVersion: CANVAS_TRANSFORM_VERSION };
  const followUps: string[] = [];
  let restarted = false;
  const save = async (next: SyncCheckpoint) => {
    checkpoint = next;
    latest = await env.update(current => ({
      ...current, revision: current.revision + 1, checkpoints: { ...current.checkpoints, [key]: next },
      syncLease: current.syncLease?.holder === env.holder ? { holder: env.holder, expiresAt: new Date(env.now().getTime() + LEASE_MS).toISOString() } : current.syncLease,
    }));
    setState(latest);
  };
  await save({ ...checkpoint, lastAttemptAt: env.now().toISOString() });

  for (;;) {
    if (checkpoint.pagesRead >= policy.maxPagesPerScope) {
      await save({ ...checkpoint, status: "failed", errorClass: "invalid-request", partial: true });
      return { status: "failed", followUps };
    }
    const result = await requestWithRetry(env, policy, request, checkpoint.cursor);
    if (!result.ok) {
      if (result.errorClass === "cursor-rejected" && !restarted) {
        // The provider no longer accepts the saved link: restart the bounded read; deduplication is by external identity.
        restarted = true;
        await save({ ...checkpoint, cursor: null, pagesRead: 0, staged: [], seenExternalIds: [], identityIncomplete: false, partial: false });
        continue;
      }
      const status = classifyFailure(result);
      const retryAt = result.retryAfterMs !== null || status === "retry-scheduled" || status === "rate-limited"
        ? new Date(env.now().getTime() + Math.max(result.retryAfterMs ?? 0, backoffDelay(policy, policy.maxAttempts, env.random(), null))).toISOString() : null;
      if (result.errorClass === "not-found" && options.containerScope && ownsMembership) {
        // The scope's container is gone. Treat as authoritative evidence of absence (tombstone only after repeats).
        let missing: { changes: RecordChange[]; conflicts: ConflictRecord[] } = { changes: [], conflicts: [] };
        latest = await env.update(current => {
          const committed = commitScope(current, { scopeKey: key, objects: [], seenExternalIds: [], ownsMembership: true, identityIncomplete: false, containerMissing: true }, env.now().toISOString());
          missing = committed;
          return committed.state;
        });
        setState(latest);
        await publish(missing.changes, missing.conflicts);
      }
      await save({ ...checkpoint, status, errorClass: result.errorClass, retryAt, attempts: checkpoint.attempts + 1, partial: checkpoint.pagesRead > 0 });
      if (status === "waiting-for-auth") throw new StopRun("waiting-for-auth", result.errorClass);
      if (status === "waiting-for-network") throw new StopRun("waiting-for-network", result.errorClass);
      return { status, followUps };
    }
    counters.pages += 1;
    if (result.requestCost !== null) counters.cost += result.requestCost;
    if (result.rateLimitRemaining !== null) counters.remaining = result.rateLimitRemaining;
    let page;
    try {
      page = mapCanvasPage(request, result.body, contextOf(latest));
    } catch (error) {
      if (!(error instanceof ProviderSchemaError)) throw error;
      // The whole page is rejected; the previous complete snapshot and the last valid checkpoint are kept.
      await save({ ...checkpoint, status: "failed", errorClass: "schema", partial: checkpoint.pagesRead > 0 });
      return { status: "failed", followUps };
    }
    counters.accepted += page.objects.length;
    counters.rejected += page.rejected;
    followUps.push(...page.moduleItemFollowUps);
    if (page.profile) {
      const profile = page.profile;
      latest = await env.update(current => current.connection ? { ...current, revision: current.revision + 1, connection: { ...current.connection, userExternalId: profile.externalId, userName: profile.name } } : current);
      setState(latest);
    }
    const staged = [...checkpoint.staged, ...page.objects];
    const seen = [...checkpoint.seenExternalIds, ...page.seenExternalIds];
    const identityIncomplete = checkpoint.identityIncomplete || page.identityIncomplete;
    if (result.next) {
      await save({ ...checkpoint, cursor: result.next, pagesRead: checkpoint.pagesRead + 1, partial: true, staged, seenExternalIds: seen, identityIncomplete, status: "running" });
      continue;
    }
    const now = env.now().toISOString();
    const commit = { scopeKey: key, objects: staged, seenExternalIds: seen, ownsMembership, identityIncomplete, membershipFilter: options.membership };
    let outcome: { changes: RecordChange[]; conflicts: ConflictRecord[] } = { changes: [], conflicts: [] };
    const done: SyncCheckpoint = { ...checkpoint, status: "succeeded", cursor: null, pagesRead: checkpoint.pagesRead + 1, partial: false, staged: [], seenExternalIds: [], identityIncomplete: false, lastSuccessAt: now, retryAt: null, errorClass: null, attempts: 0 };
    latest = await env.update(current => {
      const committed = commitScope(current, commit, now);
      outcome = committed;
      return { ...committed.state, checkpoints: { ...committed.state.checkpoints, [key]: done } };
    });
    checkpoint = done;
    setState(latest);
    await publish(outcome.changes, outcome.conflicts);
    return { status: "succeeded", followUps: [...new Set(followUps)] };
  }
}

async function requestWithRetry(env: SyncEnvironment, policy: RetryPolicy, request: ProviderReadRequest, cursor: string | null): Promise<TransportResult> {
  let attempt = 0;
  for (;;) {
    if (!env.isOnline()) return { ok: false, status: null, errorClass: "network", retryAfterMs: null, message: "offline" };
    let result: TransportResult;
    try {
      result = await env.transport.read(request, cursor, env.signal);
    } catch {
      result = { ok: false, status: null, errorClass: "network", retryAfterMs: null, message: "request failed" };
    }
    // 5.0.5.7: a request that could not connect while the device still reports it is online (iPadOS waking a page,
    // a brief radio drop) is retried like a timeout. Offline, or after the last attempt, it stops the run as before.
    const transient = TRANSIENT.includes(result.ok ? "server-error" : result.errorClass) || (!result.ok && result.errorClass === "network" && env.isOnline() && !env.signal?.aborted);
    if (result.ok || !transient) return result;
    attempt += 1;
    if (attempt >= policy.maxAttempts) return result;
    const delay = backoffDelay(policy, attempt - 1, env.random(), result.retryAfterMs);
    if (delay > policy.maxInlineDelayMs) return result;
    await env.sleep(delay, env.signal);
  }
}

/** Reads one page body on demand (content coverage: pages are displayed from cache once read). */
export async function readPageBody(env: SyncEnvironment, courseExternalId: string, slug: string): Promise<{ status: SyncState; state: ProviderState }> {
  const policy = env.retry ?? DEFAULT_RETRY_POLICY;
  const counters: RunCounters = { pages: 0, accepted: 0, rejected: 0, cost: 0, remaining: null, succeeded: 0, failed: 0, restricted: 0, total: 0 };
  let state = await env.update(current => current);
  if (!state.connection || state.connection.state !== "connected" || !state.connection.grantedResources.includes("page-body")) return { status: "permission-denied", state };
  try {
    const outcome = await readScope(env, policy, { resource: "page-body", params: { course: courseExternalId, page: slug } }, counters, { ownsMembership: false },
      async (changes, conflicts) => { if (env.onChanges && (changes.length || conflicts.length)) env.onChanges(changes, conflicts, state); }, current => { state = current; });
    return { status: outcome.status, state };
  } catch (error) {
    if (error instanceof StopRun) return { status: error.status, state };
    throw error;
  }
}

export const SYNC_RESOURCES_IN_ORDER: readonly ProviderResource[] = ["profile", "courses", "enrollments", "assignment-groups", "assignments", "submissions", "modules", "module-items", "pages", "files", "calendar-events", "page-body"];
