import { describe, expect, it } from "vitest";
import { createAssignment, initialSnapshot } from "./academic-repository";
import { changedCollections, createAcademicEventConsumer, createSnapshotSavedEvent, parseAcademicEvent, SNAPSHOT_SAVED_EVENT } from "./academic-events";

const NOW = new Date("2026-11-27T12:00:00.000Z");
const base = initialSnapshot();
const next = createAssignment(base, { courseId: base.courses[0].id, title: "Event test", description: "", dueAt: "2026-12-10T17:00:00.000Z", pointsPossible: 5, priority: "normal", estimatedMinutes: 10, personalNotes: "" });

describe("typed internal events (NS-CAI-002, CAI contract section 4)", () => {
  it("builds the contract envelope with the new revision and the changed collections only", () => {
    const event = createSnapshotSavedEvent(base, next, { now: NOW });
    expect(event).toMatchObject({ eventType: SNAPSHOT_SAVED_EVENT, eventSchemaVersion: 1, entityType: "academic-workspace", entityId: "local", entityRevision: next.revision, occurredAt: NOW.toISOString(), source: "user-action", causationId: null });
    expect(event.correlationId).toBe(event.eventId);
    expect(event.payload.changedCollections).toEqual(["assignments"]);
    expect(changedCollections(base, base)).toEqual([]);
  });

  it("round-trips through structured cloning and rejects malformed, unknown-type and future-version events", () => {
    const event = createSnapshotSavedEvent(base, next, { now: NOW });
    expect(parseAcademicEvent(JSON.parse(JSON.stringify(event)))).toEqual(event);
    for (const bad of [null, "x", { ...event, eventType: "academic.snapshot.saved.v2" }, { ...event, eventSchemaVersion: 2 }, { ...event, entityRevision: 0 }, { ...event, entityRevision: 1.5 }, { ...event, occurredAt: "never" }, { ...event, source: "provider" }, { ...event, payload: { changedCollections: [1] } }, { ...event, eventId: "" }]) {
      expect(parseAcademicEvent(bad)).toBeNull();
    }
  });

  it("tolerates duplicate delivery: the same event is applied at most once", () => {
    const consumer = createAcademicEventConsumer(base.revision);
    const event = createSnapshotSavedEvent(base, next);
    expect(consumer.accept(event)).toBe("apply");
    expect(consumer.accept(event)).toBe("duplicate");
  });

  it("never lets an older or equal revision regress a newer one, including out-of-order delivery", () => {
    const consumer = createAcademicEventConsumer(base.revision);
    const r2 = createSnapshotSavedEvent(base, next);
    const r3 = createSnapshotSavedEvent(next, { ...next, revision: next.revision + 1 });
    expect(consumer.accept(r3)).toBe("apply");
    expect(consumer.accept(r2)).toBe("stale");
    consumer.observe(next.revision + 5);
    expect(consumer.accept(createSnapshotSavedEvent(next, { ...next, revision: next.revision + 3 }))).toBe("stale");
    expect(consumer.accept(createSnapshotSavedEvent(base, base))).toBe("stale");
  });

  it("keeps deduplication memory bounded", () => {
    const consumer = createAcademicEventConsumer(0, 3);
    const events = [1, 2, 3, 4].map(revision => createSnapshotSavedEvent(null, { ...base, revision }));
    for (const event of events) expect(consumer.accept(event)).toBe("apply");
    // The oldest id fell out of memory; it is still rejected, now as stale by revision.
    expect(consumer.accept(events[0])).toBe("stale");
  });
});
