import { PROVIDER_SCHEMA_VERSION, externalKey } from "./provider-model";
import {
  applyOverlayOperation, validateOverlayPatch,
  type ConflictRecord, type OverlayEntityType, type OverlayFields, type ProviderState,
} from "./provider-store";

/**
 * Provider-store lifecycle: personal-data export/restore, integrity verification (OFFLINE-CACHE-RETENTION-AND-RECOVERY
 * -POLICY.md sections 5-6; docs/5.0.1/DATA-LIFECYCLE-RETENTION-AND-RECOVERY.md).
 *
 * The export contains only NORTHSTAR-owned data tied to provider records (class A/B: overlays, open conflicts, queued
 * operations) plus the external identity each overlay annotates, so it can be re-attached after a reinstall or on
 * another device. It never contains provider credentials, official provider content, grades or feedback.
 */
export const PROVIDER_EXPORT_FORMAT = "northstar-provider-personal-data";
export const PROVIDER_EXPORT_VERSION = 1;

interface ExportedOverlay { entityType: OverlayEntityType; externalKey: string; fields: OverlayFields; updatedAt: string }
export interface ProviderPersonalExport {
  format: typeof PROVIDER_EXPORT_FORMAT;
  version: typeof PROVIDER_EXPORT_VERSION;
  exportedAt: string;
  storeSchemaVersion: number;
  tenantScope: string | null;
  overlays: ExportedOverlay[];
  openConflicts: Array<Pick<ConflictRecord, "kind" | "fieldPath" | "summary" | "detectedAt" | "localValue">>;
  /** SHA-256-free integrity check: length + FNV digest of the overlay payload (detects truncation and edits). */
  checksum: string;
}

function digest(text: string): string {
  let hash = 0x811c9dc5;
  for (let index = 0; index < text.length; index += 1) hash = Math.imul(hash ^ text.charCodeAt(index), 0x01000193) >>> 0;
  return text.length + ":" + hash.toString(16);
}

export function createProviderPersonalExport(state: ProviderState, now: string): ProviderPersonalExport {
  const overlays: ExportedOverlay[] = Object.values(state.overlays).flatMap(overlay => {
    const record = state.records[overlay.entityId];
    // Orphaned overlays (provider records removed) are exported by the identity they carry.
    const key = record ? externalKey(record.externalRef) : overlay.externalKey;
    if (!key) return [];
    return [{ entityType: overlay.entityType, externalKey: key, fields: overlay.fields, updatedAt: overlay.updatedAt }];
  }).sort((a, b) => a.externalKey.localeCompare(b.externalKey));
  return {
    format: PROVIDER_EXPORT_FORMAT, version: PROVIDER_EXPORT_VERSION, exportedAt: now, storeSchemaVersion: state.schemaVersion,
    tenantScope: state.connection?.tenantScope ?? null, overlays,
    openConflicts: state.conflicts.filter(conflict => conflict.state !== "resolved").map(({ kind, fieldPath, summary, detectedAt, localValue }) => ({ kind, fieldPath, summary, detectedAt, localValue })),
    checksum: digest(JSON.stringify(overlays)),
  };
}

export type RestorePreview =
  | { ok: false; reason: string }
  | { ok: true; matched: number; unmatched: number; changes: number; tenantMismatch: boolean; data: ProviderPersonalExport };

/** Validates an export (format, version, checksum, every overlay patch) without changing anything (restore staging). */
export function previewProviderPersonalRestore(state: ProviderState, raw: string): RestorePreview {
  let data: ProviderPersonalExport;
  try { data = JSON.parse(raw) as ProviderPersonalExport; } catch { return { ok: false, reason: "The file is not valid JSON." }; }
  if (typeof data !== "object" || data === null || data.format !== PROVIDER_EXPORT_FORMAT) return { ok: false, reason: "The file is not a NORTHSTAR Canvas personal-data export." };
  if (data.version !== PROVIDER_EXPORT_VERSION) return { ok: false, reason: "This export version is not supported by this NORTHSTAR version." };
  if (!Array.isArray(data.overlays) || data.checksum !== digest(JSON.stringify(data.overlays))) return { ok: false, reason: "The export is incomplete or was modified (checksum mismatch)." };
  let matched = 0; let unmatched = 0; let changes = 0;
  for (const overlay of data.overlays) {
    if (!overlay || !["assignment", "course", "page", "file", "module-item", "calendar-event"].includes(overlay.entityType) || typeof overlay.externalKey !== "string") return { ok: false, reason: "The export contains an invalid entry." };
    const valid = validateOverlayPatch(overlay.entityType, overlay.fields as Record<string, unknown>);
    if (!valid.ok) return { ok: false, reason: "The export contains an invalid entry: " + valid.reason + "." };
    const id = state.externalIndex[overlay.externalKey];
    if (!id || !state.records[id]) { unmatched += 1; continue; }
    matched += 1;
    if (JSON.stringify(state.overlays[id]?.fields ?? {}) !== JSON.stringify(valid.value)) changes += 1;
  }
  return { ok: true, matched, unmatched, changes, tenantMismatch: data.tenantScope !== null && data.tenantScope !== (state.connection?.tenantScope ?? null), data };
}

/**
 * Applies a previewed restore through the normal overlay service: each entry is an idempotent operation (same export
 * restored twice changes nothing), and a value that differs from what this device saved since becomes a conflict
 * instead of silently replacing it.
 */
export function applyProviderPersonalRestore(state: ProviderState, data: ProviderPersonalExport, now: string): ProviderState {
  let next = state;
  for (const overlay of data.overlays) {
    const id = next.externalIndex[overlay.externalKey];
    if (!id || !next.records[id]) continue;
    const valid = validateOverlayPatch(overlay.entityType, overlay.fields as Record<string, unknown>);
    if (!valid.ok) continue;
    // Base revision 0: anything this device wrote after install counts as "written after base" and is preserved.
    next = applyOverlayOperation(next, {
      operationId: "restore:" + digest(overlay.externalKey + JSON.stringify(overlay.fields) + data.exportedAt), entityId: id, patch: valid.value,
      baseOverlayRevision: 0, baseRecordRevision: next.records[id].localRevision, createdAt: now, unverified: false, description: "Restored from export",
    }, now).state;
  }
  return next;
}

export interface IntegrityReport { ok: boolean; checked: number; problems: string[] }

/** Structural integrity verification of the provider store (run on demand from the Canvas page and in tests). */
export function verifyProviderIntegrity(state: ProviderState): IntegrityReport {
  const problems: string[] = [];
  if (state.schemaVersion !== PROVIDER_SCHEMA_VERSION) problems.push("unexpected store schema version " + state.schemaVersion);
  const records = Object.values(state.records);
  for (const record of records) {
    const key = externalKey(record.externalRef);
    if (state.externalIndex[key] !== record.id) problems.push("external index does not point at " + record.id);
    if (record.localRevision < 1 || !Number.isInteger(record.localRevision)) problems.push("invalid revision on " + record.id);
    if (record.lifecycle === "tombstoned" && record.missingReads < 2) problems.push("tombstone without repeated evidence on " + record.id);
  }
  for (const [key, id] of Object.entries(state.externalIndex)) if (!state.records[id]) problems.push("external index entry without record: " + key.split("|")[2]);
  for (const overlay of Object.values(state.overlays)) {
    const record = state.records[overlay.entityId];
    if (record && record.entityType !== overlay.entityType) problems.push("overlay type mismatch on " + overlay.entityId);
    if (!validateOverlayPatch(overlay.entityType, overlay.fields as Record<string, unknown>).ok) problems.push("invalid overlay fields on " + overlay.entityId);
  }
  const ids = new Set<string>();
  for (const conflict of state.conflicts) { if (ids.has(conflict.id)) problems.push("duplicate conflict " + conflict.id); ids.add(conflict.id); }
  for (const checkpoint of Object.values(state.checkpoints)) if (checkpoint.partial && checkpoint.cursor === null && checkpoint.staged.length > 0 && checkpoint.status === "succeeded") problems.push("succeeded checkpoint still holds staged pages: " + checkpoint.scopeKey);
  return { ok: problems.length === 0, checked: records.length + Object.keys(state.overlays).length + state.conflicts.length, problems };
}

/** What a raw recovery download contains (acceptance test A): checked without trusting or loading it. */
export interface RawProviderInspection { readable: boolean; database: string | null; schemaVersion: unknown; recordCount: number; overlayCount: number; recognizedFormat: boolean; problems: string[] }

export function inspectRawProviderData(raw: string): RawProviderInspection {
  const report: RawProviderInspection = { readable: false, database: null, schemaVersion: null, recordCount: 0, overlayCount: 0, recognizedFormat: false, problems: [] };
  let value: unknown;
  try { value = JSON.parse(raw); } catch { report.problems.push("not JSON"); return report; }
  if (typeof value !== "object" || value === null) { report.problems.push("not an object"); return report; }
  const data = value as { database?: unknown; meta?: unknown; records?: unknown };
  report.readable = true;
  report.database = typeof data.database === "string" ? data.database : null;
  if (!Array.isArray(data.records)) report.problems.push("records missing"); else report.recordCount = data.records.length;
  if (typeof data.meta !== "object" || data.meta === null) { report.problems.push("meta missing"); return report; }
  const meta = data.meta as Record<string, unknown>;
  report.schemaVersion = meta.schemaVersion ?? null;
  report.overlayCount = typeof meta.overlays === "object" && meta.overlays !== null ? Object.keys(meta.overlays).length : 0;
  report.recognizedFormat = meta.schemaVersion === PROVIDER_SCHEMA_VERSION && Number.isInteger(meta.revision) && Array.isArray(meta.runs) && typeof meta.checkpoints === "object";
  if (!report.recognizedFormat) report.problems.push("store format not recognised by this NORTHSTAR version (schema " + String(report.schemaVersion) + ")");
  return report;
}
