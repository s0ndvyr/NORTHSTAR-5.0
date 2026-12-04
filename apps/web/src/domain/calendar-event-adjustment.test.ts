import { describe, expect, it } from "vitest";
import { connectedEnvironment } from "../../server/test-support";
import { runProviderSync } from "./provider-sync";
import { applyOverlayOperation, commitScope, validateOverlayPatch, type ProviderState } from "./provider-store";
import { applyProviderPersonalRestore, createProviderPersonalExport, previewProviderPersonalRestore, verifyProviderIntegrity } from "./provider-lifecycle";
import { projectWorkspace } from "./academic-projection";
import { initialSnapshot } from "./academic-repository";
import { buildCalendarItems } from "./calendar-model";

// Phase 5.0.4 universal event editing for Canvas (simulated provider) events: a personal adjustment is a NORTHSTAR
// overlay. The Canvas record is never changed, a refresh never erases the adjustment, and a later Canvas change to an
// adjusted field is flagged rather than applied over it. (Real Canvas is not verified here: NSX-027.)
const T1 = "2026-12-04T15:00:00.000Z";

async function synced() {
  const setup = await connectedEnvironment();
  const { state } = await runProviderSync(setup.env, "initial");
  return { setup, state };
}
function adjust(state: ProviderState, id: string, patch: Record<string, unknown>, at = T1): ProviderState {
  const valid = validateOverlayPatch("calendar-event", patch);
  if (!valid.ok) throw new Error(valid.reason);
  return applyOverlayOperation(state, { operationId: "op-" + Math.random(), entityId: id, patch: valid.value, baseOverlayRevision: state.overlays[id]?.revision ?? 0, baseRecordRevision: state.records[id].localRevision, createdAt: at, unverified: false, description: "Event adjustment" }, at).state;
}
const view = (state: ProviderState) => projectWorkspace(initialSnapshot(), state, Date.parse(T1)).view;
const canvasEvent = (state: ProviderState) => Object.values(state.records).find(record => record.entityType === "calendar-event" && record.lifecycle === "active")!;

describe("Canvas calendar events: personal adjustment (overlay)", () => {
  it("shows your values, keeps Canvas's official values beside them, and changes no provider record", async () => {
    const { state } = await synced();
    const record = canvasEvent(state);
    const fields = record.fields as { title: string; startAt: string; endAt: string | null };
    const start = new Date(Date.parse(fields.startAt) + 3_600_000).toISOString();
    const end = new Date(Date.parse(fields.startAt) + 2 * 3_600_000).toISOString();
    const next = adjust(state, record.id, { eventTitle: "My lab slot", eventStartsAt: start, eventEndsAt: end, eventLocation: "Library 3F", personalNotes: "Bring goggles", reminderMinutes: 30 });
    expect(next.records).toEqual(state.records);
    const event = view(next).events!.find(item => item.id === record.id)!;
    expect(event).toMatchObject({ title: "My lab slot", startsAt: start, endsAt: end, location: "Library 3F", notes: "Bring goggles", reminderMinutes: 30, source: "canvas" });
    expect(event.adjustment).toMatchObject({ fields: ["title", "startsAt", "endsAt", "location", "notes", "reminderMinutes"], official: { title: fields.title, startsAt: fields.startAt }, canvasChangedSince: false });
    // One event, the same id: no duplicate is created as a workaround.
    expect(view(next).events!.filter(item => item.id === record.id)).toHaveLength(1);
    expect(view(next).events).toHaveLength(view(state).events!.length);
    const item = buildCalendarItems(view(next), { viewerTimeZone: "UTC", includeArchived: true }).find(entry => entry.sourceId === record.id)!;
    expect(item).toMatchObject({ editPath: "adjust", adjusted: true, adjustmentOutdated: false, readOnly: true, title: "My lab slot" });
  });

  it("a refresh never erases the adjustment; a later Canvas change to an adjusted field is flagged, not applied over it", async () => {
    const { setup, state } = await synced();
    const record = canvasEvent(state);
    const adjusted = adjust(state, record.id, { eventTitle: "Mine" });
    // A real refresh over the stored state (same simulated provider, a second complete read).
    await setup.env.update(() => adjusted);
    const refreshed = await runProviderSync(setup.env, "manual");
    expect(refreshed.state.runs.length).toBeGreaterThan(state.runs.length);
    const next = refreshed.state;
    expect(next.overlays[record.id].fields).toMatchObject({ eventTitle: "Mine" });
    expect(view(next).events!.find(item => item.id === record.id)!.title).toBe("Mine");
    // Canvas renames the event after the adjustment (a later validated read).
    const object = { entityType: record.entityType, externalRef: record.externalRef, sourceUpdatedAt: "2026-12-05T10:00:00.000Z", fields: { ...record.fields, title: "Lab moved by instructor" } } as never;
    const later = commitScope(next, { scopeKey: record.scopeKey, objects: [object], seenExternalIds: [record.externalRef.externalId], ownsMembership: false, identityIncomplete: false }, "2026-12-05T10:00:00.000Z").state;
    const event = view(later).events!.find(item => item.id === record.id)!;
    expect(event.title).toBe("Mine");
    expect(event.adjustment).toMatchObject({ official: { title: "Lab moved by instructor" }, canvasChangedSince: true });
    // Negative control: a Canvas change to a field you did not adjust is applied and not flagged.
    const other = adjust(state, record.id, { eventLocation: "Room 9" });
    const changedTitle = commitScope(other, { scopeKey: record.scopeKey, objects: [object], seenExternalIds: [record.externalRef.externalId], ownsMembership: false, identityIncomplete: false }, "2026-12-05T10:00:00.000Z").state;
    expect(view(changedTitle).events!.find(item => item.id === record.id)).toMatchObject({ title: "Lab moved by instructor", adjustment: { canvasChangedSince: false } });
  });

  it("clearing the adjustment returns to Canvas's values; official fields can never be written", async () => {
    const { state } = await synced();
    const record = canvasEvent(state);
    const adjusted = adjust(state, record.id, { eventTitle: "Mine", reminderMinutes: 10 });
    const cleared = adjust(adjusted, record.id, { eventTitle: null, reminderMinutes: null });
    const event = view(cleared).events!.find(item => item.id === record.id)!;
    expect(event.title).toBe((record.fields as { title: string }).title);
    expect(event.adjustment).toBeUndefined();
    for (const field of ["title", "startAt", "endAt", "locationName", "workflowState", "htmlUrl"]) expect(validateOverlayPatch("calendar-event", { [field]: "x" }).ok).toBe(false);
    expect(validateOverlayPatch("calendar-event", { eventStartsAt: "not a time" }).ok).toBe(false);
    expect(validateOverlayPatch("calendar-event", { reminderMinutes: -5 }).ok).toBe(false);
    expect(validateOverlayPatch("calendar-event", { eventTitle: "   " }).ok).toBe(false);
  });

  it("adjustments are in the personal export, restore through the overlay service, and pass the integrity check", async () => {
    const { state } = await synced();
    const record = canvasEvent(state);
    const adjusted = adjust(state, record.id, { eventTitle: "Mine", eventLocation: "Library 3F", reminderMinutes: 30 });
    const cleared = adjust(adjusted, Object.values(adjusted.records).filter(item => item.entityType === "calendar-event" && item.lifecycle === "active")[1].id, { eventTitle: null });
    expect(verifyProviderIntegrity(cleared)).toMatchObject({ ok: true, problems: [] });
    const raw = JSON.stringify(createProviderPersonalExport(cleared, T1));
    const exported = JSON.parse(raw).overlays.filter((item: { entityType: string }) => item.entityType === "calendar-event");
    expect(exported).toHaveLength(2);
    // Restored into a store without the adjustment (e.g. after "remove all Canvas data" and a fresh sync).
    const preview = previewProviderPersonalRestore(state, raw);
    if (!preview.ok) throw new Error(preview.reason);
    expect(preview.matched).toBe(2);
    const restored = applyProviderPersonalRestore(state, preview.data, T1);
    expect(view(restored).events!.find(item => item.id === record.id)).toMatchObject({ title: "Mine", location: "Library 3F", reminderMinutes: 30 });
    expect(restored.records).toEqual(state.records);
    // An entry that tries to write an official Canvas field is skipped by the restore (validated again on apply).
    const tampered = { ...preview.data, overlays: preview.data.overlays.map(item => item.entityType === "calendar-event" ? { ...item, fields: { title: "Renamed" } as never } : item) };
    const refused = applyProviderPersonalRestore(state, tampered, T1);
    expect(refused.overlays[record.id]).toBeUndefined();
    expect(view(refused).events!.find(item => item.id === record.id)!.title).toBe((record.fields as { title: string }).title);
  });
});
