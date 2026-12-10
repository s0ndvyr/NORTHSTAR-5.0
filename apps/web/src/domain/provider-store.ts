import type { ProviderReadParams, ProviderResource } from "./canvas-resources";
import {
  CANVAS_TRANSFORM_VERSION, PROVIDER_SCHEMA_VERSION, TOMBSTONE_AFTER_MISSING_READS, canonicalIdFor, externalKey,
  type AnyMappedProviderObject, type ProviderEntityType, type ProviderLifecycle, type ProviderRecord, type ProviderRecordOf, type RecordOf,
} from "./provider-model";

/**
 * The canonical provider store (NS-CAI-001/004/005/007/008, CAI-DEC-01..05). Pure functions over one serializable
 * ProviderState value; persistence (provider-persistence.ts) stores it atomically with a revision compare-and-swap.
 *
 * Separation of authority is structural: `records[*].fields` are written only by commitScope (validated provider
 * reads); `overlays[*].fields` are written only by applyOverlayOperation (NORTHSTAR edits). Neither function can write
 * the other's half, and field-authority.test.ts / provider-store.test.ts prove it.
 */

// ---------------------------------------------------------------- types

/** Read synchronization states (CROSS-APPLICATION-DATA-CONTRACTS-AND-STATE-MACHINES.md 14.1). */
export type SyncState =
  | "unconfigured" | "idle" | "queued" | "running" | "partial" | "succeeded" | "waiting-for-network" | "waiting-for-auth"
  | "permission-denied" | "rate-limited" | "retry-scheduled" | "failed" | "stale" | "cancelled";

export type ProviderErrorClass =
  | "invalid-request" | "unauthorized" | "forbidden" | "not-found" | "rate-limited" | "server-error" | "network" | "timeout"
  | "schema" | "cursor-rejected" | "bridge-unavailable" | "gate-closed";

export interface SyncCheckpoint {
  scopeKey: string;
  resource: ProviderResource;
  params: ProviderReadParams;
  status: SyncState;
  /** Opaque BFF cursor wrapping the provider's rel="next" link exactly as returned; never synthesized. */
  cursor: string | null;
  pagesRead: number;
  partial: boolean;
  lastAttemptAt: string | null;
  lastSuccessAt: string | null;
  retryAt: string | null;
  errorClass: ProviderErrorClass | null;
  attempts: number;
  /** Validated, mapped records of the pages read so far in an incomplete read (committed only when the read completes). */
  staged: AnyMappedProviderObject[];
  seenExternalIds: string[];
  identityIncomplete: boolean;
  transformVersion: string;
}

export type SyncTrigger = "manual" | "automatic" | "initial" | "reconnect" | "resume";

export interface SyncRun {
  id: string;
  trigger: SyncTrigger;
  startedAt: string;
  finishedAt: string | null;
  status: SyncState;
  scopesTotal: number;
  scopesSucceeded: number;
  scopesFailed: number;
  /** 5.0.5.7: areas of listed courses Canvas refuses or does not offer (not failures; absent in older stored runs). */
  scopesRestricted?: number;
  pagesRead: number;
  recordsAccepted: number;
  recordsRejected: number;
  requestCost: number;
  rateLimitRemaining: number | null;
  correlationId: string;
  errorClass: ProviderErrorClass | null;
}

export type ConnectionState = "disconnected" | "connected" | "needs-reauthorization" | "revoked";
export type ProviderMode = "canvas" | "simulated";

export interface ProviderConnection {
  provider: "canvas";
  mode: ProviderMode;
  tenantScope: string;
  tenantOrigin: string;
  state: ConnectionState;
  userExternalId: string | null;
  userName: string | null;
  connectedAt: string | null;
  disconnectedAt: string | null;
  /** Read capabilities the BFF reports as enabled for this connection (least privilege). */
  grantedResources: ProviderResource[];
}

/** 5.0.3: Canvas pages, files and module items carry personal library overlays (resource type, tags, relationships). */
export type OverlayEntityType = "assignment" | "course" | "page" | "file" | "module-item" | "calendar-event";
/** 5.0.2: "completed" is the student's own marker (NS-DATA-008); it never implies a Canvas submission. */
export type PersonalPlanningStatus = "not_started" | "in_progress" | "completed" | "missing";
export type OverlayPriority = "low" | "normal" | "high" | "urgent";

export interface OverlayFields {
  priority?: OverlayPriority;
  personalStatus?: PersonalPlanningStatus;
  personalNotes?: string;
  estimatedMinutes?: number;
  personalTargetAt?: string | null;
  personalLabel?: string;
  color?: string;
  // ---- 5.0.3 course (WC-04) ----
  personalGoals?: string;
  /** Personal archive/hide of a Canvas course; never sent to Canvas, never deletes anything. Absent = active. */
  visibility?: "active" | "hidden" | "archived";
  visibilityChangedAt?: string;
  // ---- 5.0.3 library (pages, files, module items) ----
  resourceType?: "lecture" | "reading" | "slides" | "document" | "video" | "link" | "dataset" | "reference";
  tags?: string[];
  /** Your manual corrections of automatic relationships (canonical assignment ids). The provider's own links are unchanged. */
  confirmedAssignmentIds?: string[];
  rejectedAssignmentIds?: string[];
  bookmarked?: boolean;
  // ---- 5.0.4 calendar-event personal adjustment (null clears a field, returning to Canvas's value) ----
  eventTitle?: string | null;
  eventStartsAt?: string | null;
  eventEndsAt?: string | null;
  eventLocation?: string | null;
  reminderMinutes?: number | null;
}

/**
 * Reconciliation of a NORTHSTAR-owned overlay against the official record it annotates. Overlays are never sent to
 * Canvas: "reconciled" means "checked against a fresh official record", not "Canvas has it".
 */
export type OverlayReconciliation = "saved-locally" | "pending-reconciliation" | "reconciled" | "needs-review";

export interface PersonalOverlay {
  entityId: string;
  entityType: OverlayEntityType;
  revision: number;
  updatedAt: string;
  fields: OverlayFields;
  /** External identity of the annotated record (provider|tenant|type|id): lets the overlay be exported and re-attached
   * after the provider records were removed (canonical IDs are deterministic, so a reconnect finds it again). */
  externalKey?: string;
  /** Overlay revision at which each field was last written (concurrent-edit detection per field). */
  fieldRevisions: Partial<Record<keyof OverlayFields, number>>;
  /** Official facts the overlay was last reconciled against. */
  basis: { recordRevision: number; dueAt: string | null; lifecycle: ProviderLifecycle };
  reconciliation: OverlayReconciliation;
  reconciledAt: string | null;
}

export type QueuedOperationState = "saved-locally" | "pending-reconciliation" | "reconciled" | "conflict" | "superseded";

/** Offline queue entry (contract section 7) for a permitted NORTHSTAR-owned edit. There is no provider-write entry. */
export interface QueuedOperation {
  operationId: string;
  idempotencyKey: string;
  kind: "overlay-set";
  entityType: OverlayEntityType;
  entityId: string;
  patch: OverlayFields;
  baseOverlayRevision: number;
  baseRecordRevision: number;
  createdAt: string;
  createdOffline: boolean;
  state: QueuedOperationState;
  description: string;
  resolvedAt: string | null;
}

export type ConflictKind = "overlay-concurrent-edit" | "orphaned-overlay" | "official-change-after-plan" | "identity-ambiguous";
/** Conflict review states (contract section 6). */
export type ConflictState = "detected" | "classified" | "awaiting-user-review" | "resolution-selected" | "applying-resolution" | "resolved" | "unresolved";
export type ConflictChoice = "keep-saved" | "use-mine" | "acknowledge" | "clear-overlay";
export type ConflictValue = string | number | boolean | null;

export interface ConflictRecord {
  id: string;
  kind: ConflictKind;
  entityType: ProviderEntityType;
  entityId: string;
  fieldPath: string | null;
  detectedAt: string;
  state: ConflictState;
  classification: "northstar-owned" | "provider-owned" | "notice";
  summary: string;
  baseValue: ConflictValue;
  localValue: ConflictValue;
  providerValue: ConflictValue;
  localRevision: number;
  persistedRevision: number;
  /** For overlay-concurrent-edit: the operation whose value was preserved instead of applied. */
  operationId: string | null;
  allowedChoices: ConflictChoice[];
  resolution: { choice: ConflictChoice; at: string; resultingRevision: number } | null;
  transitions: Array<{ state: ConflictState; at: string }>;
}

export type HistoryKind = "created" | "changed" | "unavailable" | "restored" | "tombstoned" | "archived" | "unarchived";
/** Lifecycle/academic history (metadata only: no grade values, feedback, bodies or notes). */
export interface HistoryEntry {
  at: string;
  entityType: ProviderEntityType;
  entityId: string;
  kind: HistoryKind;
  fields: string[];
  /** Previous/next values only for schedule fields (due/lock/unlock dates, points, title). */
  detail: Record<string, { from: ConflictValue; to: ConflictValue }>;
}

export interface ProviderSettings {
  /** Refresh when the app becomes visible and the newest successful read is older than this; 0 = manual only. */
  autoRefreshMinutes: 0 | 15 | 30 | 60 | 180;
}

export interface ProviderState {
  schemaVersion: typeof PROVIDER_SCHEMA_VERSION;
  revision: number;
  connection: ProviderConnection | null;
  records: Record<string, ProviderRecord>;
  /** ExternalReference index: externalKey -> canonical ID. */
  externalIndex: Record<string, string>;
  overlays: Record<string, PersonalOverlay>;
  checkpoints: Record<string, SyncCheckpoint>;
  runs: SyncRun[];
  conflicts: ConflictRecord[];
  history: HistoryEntry[];
  operations: QueuedOperation[];
  settings: ProviderSettings;
  /** One synchronizing tab at a time (bounded request rate; contract 14.3). Expires so a closed tab cannot block sync. */
  syncLease: { holder: string; expiresAt: string } | null;
  /** A refresh requested while offline (queued state); replayed once on reconnect, then cleared. */
  pendingRefresh: { requestedAt: string; trigger: SyncTrigger } | null;
}

export const MAX_RUNS = 30;
export const MAX_HISTORY = 400;
export const MAX_RESOLVED_OPERATIONS = 100;

export function emptyProviderState(): ProviderState {
  return {
    schemaVersion: PROVIDER_SCHEMA_VERSION, revision: 0, connection: null, records: {}, externalIndex: {}, overlays: {},
    checkpoints: {}, runs: [], conflicts: [], history: [], operations: [], settings: { autoRefreshMinutes: 30 },
    syncLease: null, pendingRefresh: null,
  };
}

export function newLocalId(prefix: string): string {
  return prefix + "-" + (typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));
}

// ---------------------------------------------------------------- change summary (for events)

export interface RecordChange {
  entityId: string;
  entityType: ProviderEntityType;
  kind: HistoryKind;
  fields: string[];
}

export interface CommitResult {
  state: ProviderState;
  changes: RecordChange[];
  conflicts: ConflictRecord[];
}

// ---------------------------------------------------------------- scope commit (validated provider reads)

// 5.0.3: file/page identity fields are recorded with their previous value too, so a resource's history keeps a durable
// version reference (Canvas's own updated time, name, size and type) even though no earlier bytes are stored.
const SCHEDULE_FIELDS = new Set(["dueAt", "unlockAt", "lockAt", "pointsPossible", "title", "startAt", "endAt", "name", "workflowState", "displayName", "providerUpdatedAt", "sizeBytes", "contentType", "locked", "hidden", "lockedForUser", "published"]);
/** Fields whose changes are recorded without values (academic-record or content). */
const VALUE_FREE_HISTORY = new Set(["score", "grade", "comments", "rubricAssessment", "currentScore", "finalScore", "currentGrade", "finalGrade", "descriptionText", "bodyText"]);
/** Page bodies are read by a separate on-demand scope; a list read must not erase the cached body. */
const PAGE_BODY_FIELDS = ["bodyText", "bodyLinks", "bodyTruncated", "bodyVersion"] as const;

function same(a: unknown, b: unknown): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

function historyValue(value: unknown): ConflictValue {
  return value === null || typeof value === "string" || typeof value === "number" || typeof value === "boolean" ? value : null;
}

function lifecycleFor(object: AnyMappedProviderObject): ProviderLifecycle {
  if (object.entityType === "course" && object.fields.workflowState === "completed") return "archived";
  if (object.entityType === "calendar-event" && object.fields.workflowState === "deleted") return "unavailable";
  return "active";
}

export interface ScopeCommit {
  scopeKey: string;
  objects: AnyMappedProviderObject[];
  seenExternalIds: string[];
  /** The scope owns record membership: records it previously produced and did not return now are "missing". */
  ownsMembership: boolean;
  identityIncomplete: boolean;
  /** Only records accepted by this filter take part in missing-record detection (e.g. a calendar date window). */
  membershipFilter?: (record: ProviderRecord) => boolean;
  /** The scope's container itself is gone (404): every record it owns counts as missing. */
  containerMissing?: boolean;
}

function pushHistory(state: ProviderState, entry: HistoryEntry): void {
  state.history.push(entry);
  if (state.history.length > MAX_HISTORY) state.history.splice(0, state.history.length - MAX_HISTORY);
}

/**
 * Merges one complete, validated scope read into the store. Idempotent: committing the same read twice changes nothing
 * the second time. Never touches overlays' fields; reconciles overlays whose official record changed.
 */
export function commitScope(previous: ProviderState, commit: ScopeCommit, now: string): CommitResult {
  const state: ProviderState = { ...previous, records: { ...previous.records }, externalIndex: { ...previous.externalIndex }, history: [...previous.history], conflicts: [...previous.conflicts], overlays: { ...previous.overlays } };
  const changes: RecordChange[] = [];
  const newConflicts: ConflictRecord[] = [];
  const committedIds = new Set<string>();

  for (const object of commit.objects) {
    const key = externalKey(object.externalRef);
    let id = state.externalIndex[key] ?? canonicalIdFor(object.externalRef);
    const occupant = state.records[id];
    if (occupant && externalKey(occupant.externalRef) !== key) {
      // Two provider objects claim the same canonical identity: keep both, never merge (contract 14.5 rule 5).
      id = id + "-" + Object.keys(state.records).filter(other => other.startsWith(id)).length;
      newConflicts.push(conflict(now, "identity-ambiguous", object.entityType, id, null, "Two provider records claimed one canonical identity; both were kept.", null, null, key, ["acknowledge"]));
    }
    state.externalIndex[key] = id;
    committedIds.add(id);
    const existing = state.records[id] as ProviderRecordOf<typeof object.entityType> | undefined;
    const lifecycle = lifecycleFor(object);
    if (!existing) {
      const fieldChangedAt: Record<string, string> = {};
      for (const field of Object.keys(object.fields)) fieldChangedAt[field] = now;
      state.records[id] = {
        id, entityType: object.entityType, schemaVersion: PROVIDER_SCHEMA_VERSION, localRevision: 1, lifecycle,
        externalRef: object.externalRef, scopeKey: commit.scopeKey, createdAt: now, updatedAt: now,
        observedAt: now, sourceUpdatedAt: object.sourceUpdatedAt, transformVersion: CANVAS_TRANSFORM_VERSION,
        fieldChangedAt, missingReads: 0, missingSince: null, fields: object.fields,
      } as ProviderRecord;
      changes.push({ entityId: id, entityType: object.entityType, kind: "created", fields: [] });
      pushHistory(state, { at: now, entityType: object.entityType, entityId: id, kind: "created", fields: [], detail: {} });
      continue;
    }
    const nextFields: Record<string, unknown> = { ...object.fields };
    const previousFields = existing.fields as unknown as Record<string, unknown>;
    if (object.entityType === "page" && nextFields.bodyText === null) {
      for (const field of PAGE_BODY_FIELDS) nextFields[field] = previousFields[field];
    }
    const changedFields = Object.keys(nextFields).filter(field => !same(previousFields[field], nextFields[field]));
    const lifecycleChanged = existing.lifecycle !== lifecycle;
    const fieldChangedAt: Record<string, string> = { ...existing.fieldChangedAt };
    for (const field of changedFields) fieldChangedAt[field] = now;
    const record = {
      ...existing,
      fields: nextFields,
      externalRef: object.externalRef,
      scopeKey: commit.ownsMembership ? commit.scopeKey : existing.scopeKey,
      observedAt: now,
      sourceUpdatedAt: object.sourceUpdatedAt ?? existing.sourceUpdatedAt,
      transformVersion: CANVAS_TRANSFORM_VERSION,
      missingReads: 0,
      missingSince: null,
      lifecycle,
      fieldChangedAt,
      localRevision: existing.localRevision + (changedFields.length || lifecycleChanged ? 1 : 0),
      updatedAt: changedFields.length || lifecycleChanged ? now : existing.updatedAt,
    } as ProviderRecord;
    state.records[id] = record;
    if (changedFields.length) {
      const detail: HistoryEntry["detail"] = {};
      for (const field of changedFields) if (SCHEDULE_FIELDS.has(field) && !VALUE_FREE_HISTORY.has(field)) detail[field] = { from: historyValue(previousFields[field]), to: historyValue(nextFields[field]) };
      changes.push({ entityId: id, entityType: object.entityType, kind: "changed", fields: changedFields });
      pushHistory(state, { at: now, entityType: object.entityType, entityId: id, kind: "changed", fields: changedFields, detail });
    }
    if (lifecycleChanged) {
      const kind: HistoryKind = lifecycle === "archived" ? "archived" : existing.lifecycle === "archived" ? "unarchived" : "restored";
      changes.push({ entityId: id, entityType: object.entityType, kind, fields: [] });
      pushHistory(state, { at: now, entityType: object.entityType, entityId: id, kind, fields: [], detail: {} });
    }
  }

  // Missing-record detection: only for a complete read whose every record identity was readable.
  if (commit.ownsMembership && !commit.identityIncomplete) {
    const seen = new Set(commit.seenExternalIds);
    for (const record of Object.values(state.records)) {
      if (record.scopeKey !== commit.scopeKey || committedIds.has(record.id) || record.lifecycle === "tombstoned") continue;
      if (!commit.containerMissing && seen.has(record.externalRef.externalId)) continue;
      if (commit.membershipFilter && !commit.membershipFilter(record)) continue;
      const missingReads = record.missingReads + 1;
      const lifecycle: ProviderLifecycle = missingReads >= TOMBSTONE_AFTER_MISSING_READS ? "tombstoned" : "unavailable";
      const kind: HistoryKind = lifecycle === "tombstoned" ? "tombstoned" : "unavailable";
      if (record.lifecycle !== lifecycle) {
        changes.push({ entityId: record.id, entityType: record.entityType, kind, fields: [] });
        pushHistory(state, { at: now, entityType: record.entityType, entityId: record.id, kind, fields: [], detail: {} });
      }
      state.records[record.id] = { ...record, missingReads, missingSince: record.missingSince ?? now, lifecycle, localRevision: record.localRevision + (record.lifecycle !== lifecycle ? 1 : 0), updatedAt: record.lifecycle !== lifecycle ? now : record.updatedAt } as ProviderRecord;
    }
  }

  const reconciled = reconcileOverlays(state, changes, now);
  newConflicts.push(...reconciled);
  state.conflicts.push(...newConflicts);
  state.revision = previous.revision + 1;
  return { state, changes, conflicts: newConflicts };
}

// ---------------------------------------------------------------- overlays (NORTHSTAR-owned)

const OVERLAY_ENTITY_TYPES: OverlayEntityType[] = ["assignment", "course", "page", "file", "module-item", "calendar-event"];
const RESOURCE_TYPE_VALUES = ["lecture", "reading", "slides", "document", "video", "link", "dataset", "reference"];
const PRIORITIES: OverlayPriority[] = ["low", "normal", "high", "urgent"];
const PLANNING_STATUSES: PersonalPlanningStatus[] = ["not_started", "in_progress", "completed", "missing"];
const COLOURS = ["blue", "violet", "teal", "amber", "rose", "slate"];

/**
 * Validates a NORTHSTAR edit of a provider entity. Only overlay fields are accepted; an official field name, a
 * provider-owned status (submitted/graded) or an unknown key makes the whole patch invalid (nothing is applied).
 */
/** The overlay fields each entity type accepts (field-authority-matrix.ts lists every one of them as NORTHSTAR-owned). */
const RESOURCE_OVERLAY_FIELDS = ["resourceType", "tags", "confirmedAssignmentIds", "rejectedAssignmentIds", "personalNotes", "bookmarked"];
export const OVERLAY_ALLOWED_FIELDS: Readonly<Record<OverlayEntityType, readonly string[]>> = {
  assignment: ["priority", "personalStatus", "personalNotes", "estimatedMinutes", "personalTargetAt"],
  course: ["personalLabel", "color", "personalNotes", "personalGoals", "visibility", "visibilityChangedAt"],
  page: RESOURCE_OVERLAY_FIELDS, file: RESOURCE_OVERLAY_FIELDS, "module-item": RESOURCE_OVERLAY_FIELDS,
  // 5.0.4 universal event editing: a personal adjustment of an official calendar event (Canvas is never written).
  "calendar-event": ["eventTitle", "eventStartsAt", "eventEndsAt", "eventLocation", "personalNotes", "reminderMinutes"],
};

export function validateOverlayPatch(entityType: OverlayEntityType, patch: Record<string, unknown>): { ok: true; value: OverlayFields } | { ok: false; reason: string } {
  const allowed = OVERLAY_ALLOWED_FIELDS[entityType];
  const value: OverlayFields = {};
  for (const [key, raw] of Object.entries(patch)) {
    if (raw === undefined) continue;
    if (!allowed.includes(key)) return { ok: false, reason: key + " is not a NORTHSTAR-owned field of a provider " + entityType };
    switch (key) {
      case "priority": if (!PRIORITIES.includes(raw as OverlayPriority)) return { ok: false, reason: "invalid priority" }; value.priority = raw as OverlayPriority; break;
      case "personalStatus": if (!PLANNING_STATUSES.includes(raw as PersonalPlanningStatus)) return { ok: false, reason: "personal status cannot be a provider-owned state" }; value.personalStatus = raw as PersonalPlanningStatus; break;
      case "personalNotes": if (typeof raw !== "string" || raw.length > 20000) return { ok: false, reason: "invalid notes" }; value.personalNotes = raw; break;
      case "estimatedMinutes": if (typeof raw !== "number" || !Number.isFinite(raw) || raw < 0 || raw > 100000) return { ok: false, reason: "invalid estimate" }; value.estimatedMinutes = Math.round(raw); break;
      case "personalTargetAt": if (raw !== null && (typeof raw !== "string" || !Number.isFinite(Date.parse(raw)))) return { ok: false, reason: "invalid target date" }; value.personalTargetAt = raw === null ? null : new Date(Date.parse(raw as string)).toISOString(); break;
      case "personalLabel": if (typeof raw !== "string" || raw.length > 120) return { ok: false, reason: "invalid label" }; value.personalLabel = raw.trim(); break;
      case "color": if (!COLOURS.includes(raw as string)) return { ok: false, reason: "invalid colour" }; value.color = raw as string; break;
      case "personalGoals": if (typeof raw !== "string" || raw.length > 20000) return { ok: false, reason: "invalid goals" }; value.personalGoals = raw; break;
      case "visibility": if (raw !== "active" && raw !== "hidden" && raw !== "archived") return { ok: false, reason: "invalid visibility" }; value.visibility = raw; break;
      case "visibilityChangedAt": if (typeof raw !== "string" || !Number.isFinite(Date.parse(raw))) return { ok: false, reason: "invalid time" }; value.visibilityChangedAt = new Date(Date.parse(raw)).toISOString(); break;
      case "resourceType": if (!RESOURCE_TYPE_VALUES.includes(raw as string)) return { ok: false, reason: "invalid resource type" }; value.resourceType = raw as OverlayFields["resourceType"]; break;
      case "tags": if (!Array.isArray(raw) || raw.length > 30 || !raw.every(tag => typeof tag === "string" && tag.trim() && tag.length <= 40)) return { ok: false, reason: "invalid tags" }; value.tags = (raw as string[]).map(tag => tag.trim()); break;
      case "confirmedAssignmentIds":
      case "rejectedAssignmentIds": if (!Array.isArray(raw) || raw.length > 100 || !raw.every(id => typeof id === "string" && id.length > 0 && id.length <= 64)) return { ok: false, reason: "invalid relationship" }; value[key] = [...new Set(raw as string[])]; break;
      case "bookmarked": if (typeof raw !== "boolean") return { ok: false, reason: "invalid bookmark" }; value.bookmarked = raw; break;
      case "eventTitle": if (raw !== null && (typeof raw !== "string" || !raw.trim() || raw.length > 200)) return { ok: false, reason: "invalid title" }; value.eventTitle = raw === null ? null : (raw as string).trim(); break;
      case "eventLocation": if (raw !== null && (typeof raw !== "string" || raw.length > 200)) return { ok: false, reason: "invalid location" }; value.eventLocation = raw === null ? null : (raw as string).trim(); break;
      case "eventStartsAt":
      case "eventEndsAt": if (raw !== null && (typeof raw !== "string" || !Number.isFinite(Date.parse(raw)))) return { ok: false, reason: "invalid time" }; value[key] = raw === null ? null : new Date(Date.parse(raw as string)).toISOString(); break;
      case "reminderMinutes": if (raw !== null && !(typeof raw === "number" && Number.isInteger(raw) && raw >= 0 && raw <= 10080)) return { ok: false, reason: "invalid reminder" }; value.reminderMinutes = raw as number | null; break;
    }
  }
  return { ok: true, value };
}

export interface OverlayOperationInput {
  operationId: string;
  entityId: string;
  patch: OverlayFields;
  baseOverlayRevision: number;
  baseRecordRevision: number;
  createdAt: string;
  /** The edit was made while the official record could not be verified (offline, stale or disconnected). */
  unverified: boolean;
  description: string;
}

function conflict(now: string, kind: ConflictKind, entityType: ProviderEntityType, entityId: string, fieldPath: string | null, summary: string, baseValue: ConflictValue, localValue: ConflictValue, providerValue: ConflictValue, allowedChoices: ConflictChoice[], extra: Partial<ConflictRecord> = {}): ConflictRecord {
  const classification: ConflictRecord["classification"] = kind === "overlay-concurrent-edit" || kind === "orphaned-overlay" ? "northstar-owned" : kind === "official-change-after-plan" ? "notice" : "provider-owned";
  return {
    id: newLocalId("cnf"), kind, entityType, entityId, fieldPath, detectedAt: now, state: "awaiting-user-review", classification, summary,
    baseValue, localValue, providerValue, localRevision: 0, persistedRevision: 0, operationId: null, allowedChoices, resolution: null,
    transitions: [{ state: "detected", at: now }, { state: "classified", at: now }, { state: "awaiting-user-review", at: now }],
    ...extra,
  };
}

function overlayBasis(record: ProviderRecord): PersonalOverlay["basis"] {
  return { recordRevision: record.localRevision, dueAt: record.entityType === "assignment" ? record.fields.dueAt : null, lifecycle: record.lifecycle };
}

/**
 * Applies a queued overlay edit. Idempotent by operationId. A concurrent edit of the same field (the overlay revision
 * moved since the edit's base) is never decided by time: the saved value stays, the proposed value is preserved in a
 * ConflictRecord for review. Disjoint fields merge deterministically (lossless).
 */
export function applyOverlayOperation(previous: ProviderState, input: OverlayOperationInput, now: string): CommitResult {
  if (previous.operations.some(operation => operation.operationId === input.operationId)) return { state: previous, changes: [], conflicts: [] };
  const record = previous.records[input.entityId];
  if (!record || !OVERLAY_ENTITY_TYPES.includes(record.entityType as OverlayEntityType)) return { state: previous, changes: [], conflicts: [] };
  const entityType = record.entityType as OverlayEntityType;
  const state: ProviderState = { ...previous, overlays: { ...previous.overlays }, operations: [...previous.operations], conflicts: [...previous.conflicts] };
  const current = state.overlays[input.entityId];
  const fields: OverlayFields = { ...(current?.fields ?? {}) };
  const fieldRevisions: PersonalOverlay["fieldRevisions"] = { ...(current?.fieldRevisions ?? {}) };
  const conflicts: ConflictRecord[] = [];
  const nextRevision = (current?.revision ?? 0) + 1;
  let applied = 0;
  for (const [field, value] of Object.entries(input.patch) as Array<[keyof OverlayFields, OverlayFields[keyof OverlayFields]]>) {
    const saved = fields[field];
    const writtenAfterBase = (fieldRevisions[field] ?? 0) > input.baseOverlayRevision;
    if (current && writtenAfterBase && !same(saved, value)) {
      conflicts.push(conflict(now, "overlay-concurrent-edit", record.entityType, record.id, field, "This field was changed in another tab or session before this edit was saved. Both values are kept.", null, historyValue(value), historyValue(saved), ["keep-saved", "use-mine"], { localRevision: input.baseOverlayRevision, persistedRevision: current.revision, operationId: input.operationId }));
      continue;
    }
    if (same(saved, value)) continue;
    (fields as Record<string, unknown>)[field] = value;
    fieldRevisions[field] = nextRevision;
    applied += 1;
  }
  const unverified = input.unverified || record.lifecycle !== "active" && record.lifecycle !== "archived";
  const overlay: PersonalOverlay = {
    entityId: record.id, entityType, externalKey: externalKey(record.externalRef), revision: applied ? nextRevision : current?.revision ?? 0, updatedAt: applied ? now : current?.updatedAt ?? now, fields, fieldRevisions,
    basis: current && unverified ? current.basis : overlayBasis(record),
    reconciliation: conflicts.length ? "needs-review" : unverified ? "pending-reconciliation" : "reconciled",
    reconciledAt: unverified ? current?.reconciledAt ?? null : now,
  };
  state.overlays[record.id] = overlay;
  state.operations.push({
    operationId: input.operationId, idempotencyKey: input.operationId + ":" + input.entityId, kind: "overlay-set", entityType, entityId: record.id,
    patch: input.patch, baseOverlayRevision: input.baseOverlayRevision, baseRecordRevision: input.baseRecordRevision, createdAt: input.createdAt,
    createdOffline: input.unverified, state: conflicts.length ? "conflict" : unverified ? "pending-reconciliation" : "reconciled", description: input.description,
    resolvedAt: conflicts.length || unverified ? null : now,
  });
  trimOperations(state);
  state.conflicts.push(...conflicts);
  state.revision = previous.revision + 1;
  return { state, changes: [], conflicts };
}

function trimOperations(state: ProviderState): void {
  const resolved = state.operations.filter(operation => operation.state === "reconciled" || operation.state === "superseded");
  const excess = resolved.length - MAX_RESOLVED_OPERATIONS;
  if (excess <= 0) return;
  const drop = new Set(resolved.slice(0, excess).map(operation => operation.operationId));
  state.operations = state.operations.filter(operation => !drop.has(operation.operationId));
}

/**
 * Reconnect reconciliation (contract section 8, NS-CAI-007): after a validated read, each overlay whose official
 * record changed (or that was saved while unverified) is re-evaluated. Lossless cases are reconciled automatically;
 * a plan invalidated by an official change, or an overlay whose record disappeared, becomes a ConflictRecord.
 * Personal values are never discarded.
 */
function reconcileOverlays(state: ProviderState, changes: RecordChange[], now: string): ConflictRecord[] {
  const conflicts: ConflictRecord[] = [];
  const touched = new Set(changes.map(change => change.entityId));
  for (const overlay of Object.values(state.overlays)) {
    const record = state.records[overlay.entityId];
    if (!record) continue;
    if (!touched.has(overlay.entityId) && overlay.reconciliation !== "pending-reconciliation") continue;
    if (overlay.reconciliation === "needs-review" && !touched.has(overlay.entityId)) continue;
    const openFor = (kind: ConflictKind) => state.conflicts.concat(conflicts).some(item => item.entityId === overlay.entityId && item.kind === kind && item.state !== "resolved");
    let review = false;
    if (record.lifecycle === "unavailable" || record.lifecycle === "tombstoned") {
      if (!openFor("orphaned-overlay")) conflicts.push(conflict(now, "orphaned-overlay", record.entityType, record.id, null, "Canvas no longer returns this record. Your personal notes and plans for it are kept.", null, null, record.lifecycle, ["acknowledge", "clear-overlay"]));
      review = true;
    } else if (record.entityType === "assignment") {
      const dueAt = record.fields.dueAt;
      const target = overlay.fields.personalTargetAt ?? null;
      if (overlay.basis.dueAt !== dueAt && target && dueAt && Date.parse(target) > Date.parse(dueAt) && !openFor("official-change-after-plan")) {
        conflicts.push(conflict(now, "official-change-after-plan", "assignment", record.id, "dueAt", "The official due date moved before your personal target date. Both dates are kept; review your plan.", overlay.basis.dueAt, target, dueAt, ["acknowledge"]));
        review = true;
      }
    }
    state.overlays[overlay.entityId] = { ...overlay, basis: review ? overlay.basis : overlayBasis(record), reconciliation: review ? "needs-review" : "reconciled", reconciledAt: review ? overlay.reconciledAt : now };
    if (!review) {
      state.operations = state.operations.map(operation => operation.entityId === overlay.entityId && operation.state === "pending-reconciliation" ? { ...operation, state: "reconciled", resolvedAt: now } : operation);
    }
  }
  return conflicts;
}

/** Resolves a conflict through the owning service. Official (provider-owned) values can never be chosen into an overlay. */
export function resolveConflict(previous: ProviderState, conflictId: string, choice: ConflictChoice, now: string): CommitResult | { error: string } {
  const target = previous.conflicts.find(item => item.id === conflictId);
  if (!target) return { error: "conflict not found" };
  if (target.state === "resolved") return { state: previous, changes: [], conflicts: [] };
  if (!target.allowedChoices.includes(choice)) return { error: "that choice is not available for this conflict" };
  const state: ProviderState = { ...previous, overlays: { ...previous.overlays }, operations: [...previous.operations], conflicts: [...previous.conflicts] };
  const overlay = state.overlays[target.entityId];
  if (choice === "use-mine" && overlay && target.fieldPath) {
    const field = target.fieldPath as keyof OverlayFields;
    state.overlays[target.entityId] = { ...overlay, revision: overlay.revision + 1, updatedAt: now, fields: { ...overlay.fields, [field]: target.localValue }, fieldRevisions: { ...overlay.fieldRevisions, [field]: overlay.revision + 1 } };
  }
  if (choice === "clear-overlay" && overlay) {
    // Explicit user decision only; the cleared values remain in the conflict record for the export/audit trail.
    delete state.overlays[target.entityId];
  }
  const resolution = { choice, at: now, resultingRevision: (state.overlays[target.entityId]?.revision ?? 0) };
  state.conflicts = state.conflicts.map(item => item.id === conflictId ? {
    ...item, state: "resolved" as const, resolution,
    transitions: [...item.transitions, { state: "resolution-selected" as const, at: now }, { state: "applying-resolution" as const, at: now }, { state: "resolved" as const, at: now }],
  } : item);
  if (target.operationId) state.operations = state.operations.map(operation => operation.operationId === target.operationId ? { ...operation, state: choice === "use-mine" ? "reconciled" : "superseded", resolvedAt: now } : operation);
  const remaining = state.conflicts.some(item => item.entityId === target.entityId && item.state !== "resolved");
  const current = state.overlays[target.entityId];
  const record = state.records[target.entityId];
  if (current && !remaining && record) state.overlays[target.entityId] = { ...current, reconciliation: "reconciled", reconciledAt: now, basis: overlayBasis(record) };
  state.revision = previous.revision + 1;
  return { state, changes: [], conflicts: [] };
}

// ---------------------------------------------------------------- connection lifecycle

/** Disconnect / revocation (OFFLINE-CACHE-RETENTION-AND-RECOVERY-POLICY.md section 7): reads stop, records are kept as
 * cached history marked unverifiable, overlays and every NORTHSTAR-owned record are preserved. */
export function markConnection(previous: ProviderState, connection: ProviderConnection | null, now: string): ProviderState {
  const state: ProviderState = { ...previous, connection, revision: previous.revision + 1, checkpoints: { ...previous.checkpoints } };
  if (!connection || connection.state !== "connected") {
    for (const [key, checkpoint] of Object.entries(state.checkpoints)) {
      if (checkpoint.status === "running" || checkpoint.status === "queued" || checkpoint.status === "retry-scheduled" || checkpoint.status === "rate-limited") {
        state.checkpoints[key] = { ...checkpoint, status: connection?.state === "needs-reauthorization" ? "waiting-for-auth" : "cancelled", lastAttemptAt: now };
      }
    }
  }
  return state;
}

/**
 * "Remove all Canvas data" (user-confirmed, acceptance test B): removes every provider-sourced item — official records,
 * the external index, checkpoints, runs, history, the connection and provider-derived review items — and keeps every
 * NORTHSTAR-authored item: personal overlays (plans, notes, labels), their queued operations and unresolved
 * conflicts between two of the user's own values. Kept overlays carry their external identity and re-attach on
 * reconnect. Deleting the personal plans as well is a separate, explicitly confirmed action.
 */
export function removeProviderSourcedData(previous: ProviderState): ProviderState {
  const base = emptyProviderState();
  return {
    ...base,
    revision: previous.revision + 1,
    settings: previous.settings,
    overlays: previous.overlays,
    operations: previous.operations.filter(operation => operation.state !== "reconciled" && operation.state !== "superseded"),
    conflicts: previous.conflicts.filter(conflict => conflict.kind === "overlay-concurrent-edit" && conflict.state !== "resolved"),
  };
}

/** Explicit, separately confirmed deletion of the user's personal plans and notes for provider items. */
export function removePersonalOverlays(previous: ProviderState): ProviderState {
  return { ...previous, revision: previous.revision + 1, overlays: {}, operations: [], conflicts: previous.conflicts.filter(conflict => conflict.kind !== "overlay-concurrent-edit" && conflict.kind !== "orphaned-overlay") };
}

/** Explicit "remove cached Canvas data" (user-confirmed): removes provider records, checkpoints and runs; keeps overlays
 * as orphaned personal data unless the user also removes them. Never touches the local v1 workspace. */
export function forgetProviderRecords(previous: ProviderState, removeOverlays: boolean): ProviderState {
  return {
    ...emptyProviderState(), revision: previous.revision + 1, settings: previous.settings, connection: previous.connection,
    overlays: removeOverlays ? {} : previous.overlays, conflicts: previous.conflicts, operations: removeOverlays ? [] : previous.operations,
    // Overlays without records are kept for export; the projection shows them as orphaned personal data.
    history: previous.history,
  };
}

// ---------------------------------------------------------------- freshness (NS-CAI-006)

export type Freshness = "current" | "aging" | "stale" | "unavailable" | "unknown";

/**
 * Owner-approved freshness policy (decision A, 2026-11-30; docs/5.0.1/DECISIONS-AND-RETIREMENT-REGISTER-5.0.1.md).
 *
 * Age = now − the last SUCCESSFUL validated read of the record's scope (`checkpoint.lastSuccessAt`, device clock).
 *   current  age ≤ 6 h
 *   aging    6 h < age ≤ 24 h
 *   stale    age > 24 h
 * Special cases (in this order):
 *   - record no longer returned by the provider (unavailable/tombstoned) → "unavailable";
 *   - no successful read yet (missing timestamp)                         → "unknown";
 *   - provider not connected (disconnected, revoked, needs reauthorization): the data cannot be refreshed → "stale";
 *   - negative age (device clock moved backwards since the read)        → treated as age 0.
 * A failed later refresh does NOT change the age class (the data is exactly as old as its last successful read); it
 * is reported separately by `scopeRefreshFailed` and shown next to the freshness.
 */
export const FRESHNESS_POLICY = { currentHours: 6, agingHours: 24 } as const;

export function freshnessForAge(ageMs: number): Exclude<Freshness, "unavailable" | "unknown"> {
  const hours = Math.max(0, ageMs) / 3_600_000;
  if (hours <= FRESHNESS_POLICY.currentHours) return "current";
  if (hours <= FRESHNESS_POLICY.agingHours) return "aging";
  return "stale";
}

export function scopeFreshness(state: ProviderState, scopeKey: string, now: number): Freshness {
  const checkpoint = state.checkpoints[scopeKey];
  const lastSuccess = checkpoint?.lastSuccessAt ? Date.parse(checkpoint.lastSuccessAt) : Number.NaN;
  if (!Number.isFinite(lastSuccess)) return "unknown";
  if (!state.connection || state.connection.state !== "connected") return "stale";
  return freshnessForAge(now - lastSuccess);
}

const FAILED_REFRESH: SyncState[] = ["failed", "retry-scheduled", "rate-limited", "permission-denied", "waiting-for-auth", "waiting-for-network", "partial"];
/** The most recent read attempt of this scope did not succeed (shown next to freshness; does not change it). */
export function scopeRefreshFailed(state: ProviderState, scopeKey: string): boolean {
  const checkpoint = state.checkpoints[scopeKey];
  return Boolean(checkpoint && FAILED_REFRESH.includes(checkpoint.status));
}

export function recordFreshness(state: ProviderState, record: ProviderRecord, now: number): Freshness {
  if (record.lifecycle === "unavailable" || record.lifecycle === "tombstoned") return "unavailable";
  return scopeFreshness(state, record.scopeKey, now);
}

/** How often an open, visible NORTHSTAR checks whether an automatic refresh is due (5.0.5.3 G-6). */
export const AUTO_REFRESH_CHECK_MS = 60_000;

/**
 * Scheduled sync (5.0.5.3 G-6): an automatic refresh is due when the connection is connected, automatic refresh is on
 * (settings.autoRefreshMinutes > 0; default 30), the device is online, the page is visible, and the last finished run
 * ended at least autoRefreshMinutes ago, or no run has finished yet. Checked when the app opens, when it becomes visible
 * again, and every AUTO_REFRESH_CHECK_MS while it stays visible.
 *
 * 5.0.5.7: a run that did not read the data (it could not connect, failed, or was cancelled when the page was hidden) is
 * retried sooner, with backoff: 1, 2, 4, 8 … minutes after it, by the number of such runs in a row, never later than the
 * configured interval and never in a tight loop. Before, it counted as a full attempt, so one dropped connection left the
 * data unrefreshed for 30 minutes.
 */
export function autoRefreshDue(state: ProviderState, now: number, device: { online: boolean; visible: boolean }): boolean {
  if (!device.online || !device.visible) return false;
  if (state.connection?.state !== "connected" || state.settings.autoRefreshMinutes === 0) return false;
  const finished = state.runs.filter(run => run.finishedAt && run.status !== "queued");
  const last = finished[finished.length - 1];
  if (!last) return true;
  let unsuccessful = 0;
  for (let index = finished.length - 1; index >= 0 && finished[index].status !== "succeeded" && finished[index].status !== "partial"; index -= 1) unsuccessful += 1;
  const interval = state.settings.autoRefreshMinutes * 60_000;
  const wait = unsuccessful ? Math.min(interval, 60_000 * 2 ** Math.min(unsuccessful - 1, 10)) : interval;
  const at = Date.parse(last.finishedAt!);
  // A finish time in the future (device clock moved backwards) is treated as "just now", never as overdue.
  return Number.isFinite(at) ? now - Math.min(at, now) >= wait : true;
}

export function latestSuccessfulSync(state: ProviderState): string | null {
  const run = [...state.runs].reverse().find(item => item.status === "succeeded" || item.status === "partial");
  return run?.finishedAt ?? null;
}

/** Field-level provenance materialized from record metadata and the static authority matrix (contract 10.3). */
export interface FieldProvenance {
  entityType: ProviderEntityType;
  entityId: string;
  fieldPath: string;
  authority: "provider";
  provider: "canvas";
  tenantScope: string;
  externalId: string;
  observedAt: string;
  sourceUpdatedAt: string | null;
  changedAt: string | null;
  transformVersion: string;
  freshness: Freshness;
}

export function fieldProvenance(state: ProviderState, record: ProviderRecord, fieldPath: string, now: number): FieldProvenance {
  return {
    entityType: record.entityType, entityId: record.id, fieldPath, authority: "provider", provider: "canvas",
    tenantScope: record.externalRef.tenantScope, externalId: record.externalRef.externalId, observedAt: record.observedAt,
    sourceUpdatedAt: record.sourceUpdatedAt, changedAt: (record.fieldChangedAt as Record<string, string | undefined>)[fieldPath] ?? null,
    transformVersion: record.transformVersion, freshness: recordFreshness(state, record, now),
  };
}

export function recordsOfType<T extends ProviderEntityType>(state: ProviderState, type: T): Array<RecordOf<T>> {
  return Object.values(state.records).filter((record): record is RecordOf<T> => record.entityType === type);
}

export function findRecordByExternal(state: ProviderState, objectType: ProviderEntityType, externalId: string): ProviderRecord | undefined {
  const tenantScope = state.connection?.tenantScope;
  if (!tenantScope) return undefined;
  const id = state.externalIndex[externalKey({ provider: "canvas", tenantScope, objectType, externalId })];
  return id ? state.records[id] : undefined;
}
