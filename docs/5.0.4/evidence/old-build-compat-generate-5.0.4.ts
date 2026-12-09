// Writes data with the 5.0.4 code for the old-build compatibility check (docs/5.0.4/evidence). Not part of the 5.0.4 tree.
import { it, expect } from "vitest";
import { writeFileSync } from "node:fs";
import { connectedEnvironment } from "../../server/test-support";
import { runProviderSync } from "./provider-sync";
import { applyOverlayOperation, validateOverlayPatch, type ProviderState } from "./provider-store";
import { createProviderPersonalExport, verifyProviderIntegrity } from "./provider-lifecycle";
import { initialSnapshot, updateAcademicEvent, createAcademicEvent, serializeSnapshot } from "./academic-repository";
const DIR = process.env.COMPAT_DIR!;
const AT = "2026-12-04T15:00:00.000Z";
function adjust(state: ProviderState, id: string, patch: Record<string, unknown>, op: string) {
  const valid = validateOverlayPatch("calendar-event", patch); if (!valid.ok) throw new Error(valid.reason);
  return applyOverlayOperation(state, { operationId: op, entityId: id, patch: valid.value, baseOverlayRevision: state.overlays[id]?.revision ?? 0, baseRecordRevision: state.records[id].localRevision, createdAt: AT, unverified: false, description: "Event adjustment" }, AT).state;
}
it("writes 5.0.4 data", async () => {
  let snapshot = updateAcademicEvent(initialSnapshot(), "event-eng-seminar", { title: "Writing seminar (moved)", location: "Library room 3", reminderMinutes: 2880 });
  snapshot = createAcademicEvent(snapshot, { title: "Office visit", kind: "personal", startsAt: "2026-12-10T15:00:00.000Z", endsAt: "2026-12-10T15:30:00.000Z", notes: "", location: "Room 12", reminderMinutes: 15 } as never);
  expect(snapshot.events!.find(e => e.title === "Office visit")).toMatchObject({ location: "Room 12", reminderMinutes: 15, source: "northstar" });
  writeFileSync(DIR + "/compat-v2.json", serializeSnapshot(snapshot, 2).text);
  const v1 = serializeSnapshot(snapshot, 1); expect(v1.storable).toBe(true); writeFileSync(DIR + "/compat-v1.json", v1.text);
  const setup = await connectedEnvironment();
  const { state } = await runProviderSync(setup.env, "initial");
  const events = Object.values(state.records).filter(r => r.entityType === "calendar-event" && r.lifecycle === "active");
  let adjusted = adjust(state, events[0].id, { eventTitle: "My lab slot", eventLocation: "Library 3F", reminderMinutes: 30 }, "op-a");
  adjusted = adjust(adjusted, events[1].id, { eventTitle: "Temporary" }, "op-b");
  adjusted = adjust(adjusted, events[1].id, { eventTitle: null }, "op-c"); // cleared with "Use Canvas values"
  expect(verifyProviderIntegrity(adjusted).ok).toBe(true);
  writeFileSync(DIR + "/compat-provider.json", JSON.stringify({ recordId: events[0].id, clearedId: events[1].id, officialTitle: (events[0].fields as { title: string }).title, state: adjusted, export: JSON.stringify(createProviderPersonalExport(adjusted, AT)) }));
});
