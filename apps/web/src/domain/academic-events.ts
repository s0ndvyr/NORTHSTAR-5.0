import type { AcademicSnapshot } from "./academic";

/**
 * Typed internal events (NS-CAI-002, CAI-DEC-02) implementing the envelope in
 * docs/5.0.0/CROSS-APPLICATION-DATA-CONTRACTS-AND-STATE-MACHINES.md section 4.
 *
 * Scope today: one local workspace entity whose revision increases on every committed change. An event announces that
 * a revision was durably saved; consumers re-read the persisted snapshot rather than trusting the payload, so a lost,
 * duplicated or reordered event can delay an update but can never corrupt data.
 */
export const ACADEMIC_EVENT_CHANNEL = "northstar-academic-events-v1";
export const SNAPSHOT_SAVED_EVENT = "academic.snapshot.saved.v1";
export const ACADEMIC_EVENT_SCHEMA_VERSION = 1;
export const WORKSPACE_ENTITY = { type: "academic-workspace", id: "local" } as const;

export type AcademicEventSource = "user-action" | "import" | "reset" | "recovery";

export interface AcademicChangeEvent {
  eventId: string;
  eventType: typeof SNAPSHOT_SAVED_EVENT;
  eventSchemaVersion: typeof ACADEMIC_EVENT_SCHEMA_VERSION;
  entityType: typeof WORKSPACE_ENTITY.type;
  entityId: typeof WORKSPACE_ENTITY.id;
  /** Revision after the transition. */
  entityRevision: number;
  occurredAt: string;
  source: AcademicEventSource;
  /** Groups a multi-step workflow; equal to eventId for single-step changes. */
  correlationId: string;
  /** The event or action that caused this one, when known. */
  causationId: string | null;
  /** Minimal change information: which top-level collections differ from the previous saved revision. */
  payload: { changedCollections: string[] };
}

const SOURCES: AcademicEventSource[] = ["user-action", "import", "reset", "recovery"];

function newEventId(): string {
  return "evt-" + (typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : Date.now() + "-" + Math.random().toString(36).slice(2));
}

/** Top-level snapshot fields whose content differs; `revision` itself is not reported. */
export function changedCollections(previous: AcademicSnapshot | null, next: AcademicSnapshot): string[] {
  const keys = new Set([...Object.keys(previous ?? {}), ...Object.keys(next)]);
  keys.delete("revision");
  const before = (previous ?? {}) as Record<string, unknown>;
  const after = next as unknown as Record<string, unknown>;
  return [...keys].filter(key => JSON.stringify(before[key]) !== JSON.stringify(after[key])).sort();
}

export function createSnapshotSavedEvent(previous: AcademicSnapshot | null, next: AcademicSnapshot, options: { source?: AcademicEventSource; causationId?: string | null; correlationId?: string; now?: Date } = {}): AcademicChangeEvent {
  const eventId = newEventId();
  return {
    eventId,
    eventType: SNAPSHOT_SAVED_EVENT,
    eventSchemaVersion: ACADEMIC_EVENT_SCHEMA_VERSION,
    entityType: WORKSPACE_ENTITY.type,
    entityId: WORKSPACE_ENTITY.id,
    entityRevision: next.revision,
    occurredAt: (options.now ?? new Date()).toISOString(),
    source: options.source ?? "user-action",
    correlationId: options.correlationId ?? eventId,
    causationId: options.causationId ?? null,
    payload: { changedCollections: changedCollections(previous, next) },
  };
}

/** Validates an untrusted message. Unknown event types or schema versions are rejected, never guessed. */
export function parseAcademicEvent(value: unknown): AcademicChangeEvent | null {
  if (typeof value !== "object" || value === null) return null;
  const event = value as Record<string, unknown>;
  const payload = event.payload as Record<string, unknown> | undefined;
  const valid = typeof event.eventId === "string" && event.eventId.length > 0 && event.eventId.length <= 100
    && event.eventType === SNAPSHOT_SAVED_EVENT
    && event.eventSchemaVersion === ACADEMIC_EVENT_SCHEMA_VERSION
    && event.entityType === WORKSPACE_ENTITY.type && event.entityId === WORKSPACE_ENTITY.id
    && Number.isInteger(event.entityRevision) && (event.entityRevision as number) >= 1
    && typeof event.occurredAt === "string" && Number.isFinite(Date.parse(event.occurredAt))
    && SOURCES.includes(event.source as AcademicEventSource)
    && typeof event.correlationId === "string"
    && (event.causationId === null || typeof event.causationId === "string")
    && typeof payload === "object" && payload !== null && Array.isArray(payload.changedCollections)
    && payload.changedCollections.every(item => typeof item === "string");
  return valid ? (value as AcademicChangeEvent) : null;
}

export type EventDecision = "apply" | "duplicate" | "stale";

export interface AcademicEventConsumer<E extends { eventId: string; entityRevision: number } = AcademicChangeEvent> {
  /** Decides what to do with a validated event; "apply" is returned at most once per event and per newer revision. */
  accept(event: E): EventDecision;
  /** Records a revision this consumer already has (its own save, or a reload), so older events are stale. */
  observe(revision: number): void;
}

/** Deduplicates by eventId (bounded memory) and rejects events that cannot advance the known revision. */
export function createAcademicEventConsumer<E extends { eventId: string; entityRevision: number } = AcademicChangeEvent>(initialRevision: number, memory = 200): AcademicEventConsumer<E> {
  let known = initialRevision;
  const seen: string[] = [];
  const seenSet = new Set<string>();
  return {
    accept(event) {
      if (seenSet.has(event.eventId)) return "duplicate";
      seenSet.add(event.eventId);
      seen.push(event.eventId);
      if (seen.length > memory) seenSet.delete(seen.shift()!);
      if (event.entityRevision <= known) return "stale";
      known = event.entityRevision;
      return "apply";
    },
    observe(revision) {
      if (revision > known) known = revision;
    },
  };
}
