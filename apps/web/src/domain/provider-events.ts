import type { ProviderEntityType } from "./provider-model";
import type { HistoryKind } from "./provider-store";

/**
 * Typed, versioned provider-domain events (NS-CAI-002, CAI-DEC-02), using the same envelope as academic-events.ts
 * (CROSS-APPLICATION-DATA-CONTRACTS-AND-STATE-MACHINES.md section 4). One entity: the provider store, whose revision
 * increases on every committed update. Consumers dedupe by eventId, reject stale revisions and re-read IndexedDB, so a
 * lost, duplicated or reordered event can delay an update but never corrupt data. Payloads carry entity references
 * and change kinds only, never grades, feedback, bodies or notes.
 */
export const PROVIDER_EVENT_CHANNEL = "northstar-provider-events-v1";
export const PROVIDER_EVENT_SCHEMA_VERSION = 1;
export const PROVIDER_EVENT_TYPES = [
  "provider.records.changed.v1", "provider.sync.progressed.v1", "provider.sync.failed.v1", "provider.conflict.detected.v1",
  "provider.conflict.resolved.v1", "provider.overlay.saved.v1", "provider.connection.changed.v1",
] as const;
export type ProviderEventType = typeof PROVIDER_EVENT_TYPES[number];

export interface ProviderChangeEvent {
  eventId: string;
  eventType: ProviderEventType;
  eventSchemaVersion: typeof PROVIDER_EVENT_SCHEMA_VERSION;
  entityType: "provider-store";
  entityId: "local";
  entityRevision: number;
  occurredAt: string;
  source: "provider-sync" | "user-action" | "recovery";
  correlationId: string;
  causationId: string | null;
  payload: { changes: Array<{ entityType: ProviderEntityType; entityId: string; kind: HistoryKind | "overlay" | "conflict" }> };
}

export function createProviderEvent(eventType: ProviderEventType, revision: number, source: ProviderChangeEvent["source"], changes: ProviderChangeEvent["payload"]["changes"], options: { correlationId?: string; causationId?: string | null; now?: Date } = {}): ProviderChangeEvent {
  const eventId = "pev-" + (typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : Date.now() + "-" + Math.random().toString(36).slice(2));
  return {
    eventId, eventType, eventSchemaVersion: PROVIDER_EVENT_SCHEMA_VERSION, entityType: "provider-store", entityId: "local", entityRevision: revision,
    occurredAt: (options.now ?? new Date()).toISOString(), source, correlationId: options.correlationId ?? eventId, causationId: options.causationId ?? null,
    // Bounded: a large sync announces at most 200 references; consumers re-read the store anyway.
    payload: { changes: changes.slice(0, 200) },
  };
}

export function parseProviderEvent(value: unknown): ProviderChangeEvent | null {
  if (typeof value !== "object" || value === null) return null;
  const event = value as Record<string, unknown>;
  const payload = event.payload as Record<string, unknown> | undefined;
  const valid = typeof event.eventId === "string" && event.eventId.length > 0 && event.eventId.length <= 100
    && PROVIDER_EVENT_TYPES.includes(event.eventType as ProviderEventType)
    && event.eventSchemaVersion === PROVIDER_EVENT_SCHEMA_VERSION && event.entityType === "provider-store" && event.entityId === "local"
    && Number.isInteger(event.entityRevision) && (event.entityRevision as number) >= 0
    && typeof event.occurredAt === "string" && Number.isFinite(Date.parse(event.occurredAt))
    && (event.source === "provider-sync" || event.source === "user-action" || event.source === "recovery")
    && typeof event.correlationId === "string" && (event.causationId === null || typeof event.causationId === "string")
    && typeof payload === "object" && payload !== null && Array.isArray(payload.changes) && payload.changes.length <= 200
    && payload.changes.every(item => typeof item === "object" && item !== null && typeof (item as Record<string, unknown>).entityId === "string");
  return valid ? (value as ProviderChangeEvent) : null;
}
