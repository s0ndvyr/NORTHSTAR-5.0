import { describe, expect, it } from "vitest";
import { connectedEnvironment } from "../../server/test-support";
import { runProviderSync } from "./provider-sync";
import { applyOverlayOperation, findRecordByExternal, type ProviderState } from "./provider-store";
import { applyProviderPersonalRestore, createProviderPersonalExport, previewProviderPersonalRestore, verifyProviderIntegrity } from "./provider-lifecycle";

const T = "2026-11-29T15:00:00.000Z";

async function withPlan() {
  const setup = await connectedEnvironment();
  const { state } = await runProviderSync(setup.env, "initial");
  const lab = findRecordByExternal(state, "assignment", "1000000000000000201")!;
  const edited = applyOverlayOperation(state, { operationId: "op-1", entityId: lab.id, patch: { personalNotes: "mine", priority: "high" }, baseOverlayRevision: 0, baseRecordRevision: lab.localRevision, createdAt: T, unverified: false, description: "x" }, T).state;
  return { state, edited, lab };
}

describe("provider personal-data export, restore and integrity (OFFLINE policy sections 5-6)", () => {
  it("exports only NORTHSTAR-owned data: no Canvas content, grades, feedback or credentials", async () => {
    const { edited } = await withPlan();
    const text = JSON.stringify(createProviderPersonalExport(edited, T));
    expect(text).toContain("mine");
    expect(text).not.toMatch(/Great work|Enzyme Kinetics Overview|access_token|sim-access|\b18\b/);
  });

  it("restores into a fresh store by external identity, idempotently", async () => {
    const { state, edited, lab } = await withPlan();
    const raw = JSON.stringify(createProviderPersonalExport(edited, T));
    const preview = previewProviderPersonalRestore(state, raw);
    if (!preview.ok) throw new Error(preview.reason);
    expect(preview).toMatchObject({ matched: 1, unmatched: 0, changes: 1, tenantMismatch: false });
    const restored = applyProviderPersonalRestore(state, preview.data, T);
    expect(restored.overlays[lab.id].fields).toMatchObject({ personalNotes: "mine", priority: "high" });
    expect(applyProviderPersonalRestore(restored, preview.data, T)).toBe(restored);
  });

  it("never silently overwrites a value saved on this device since the export; keeps it for review", async () => {
    const { edited, lab } = await withPlan();
    const raw = JSON.stringify(createProviderPersonalExport(edited, T));
    const local = applyOverlayOperation(edited, { operationId: "op-2", entityId: lab.id, patch: { personalNotes: "newer local" }, baseOverlayRevision: 1, baseRecordRevision: 1, createdAt: T, unverified: false, description: "x" }, T).state;
    const preview = previewProviderPersonalRestore(local, raw);
    if (!preview.ok) throw new Error(preview.reason);
    const restored = applyProviderPersonalRestore(local, preview.data, T);
    expect(restored.overlays[lab.id].fields.personalNotes).toBe("newer local");
    expect(restored.conflicts.some(item => item.kind === "overlay-concurrent-edit" && item.localValue === "mine")).toBe(true);
  });

  it("rejects malformed, modified or unsupported exports without changing anything", async () => {
    const { state, edited } = await withPlan();
    const data = createProviderPersonalExport(edited, T);
    expect(previewProviderPersonalRestore(state, "{").ok).toBe(false);
    expect(previewProviderPersonalRestore(state, JSON.stringify({ ...data, version: 9 })).ok).toBe(false);
    expect(previewProviderPersonalRestore(state, JSON.stringify({ ...data, overlays: [{ ...data.overlays[0], fields: { personalNotes: "tampered" } }] })).ok).toBe(false);
    expect(previewProviderPersonalRestore(state, JSON.stringify({ ...data, overlays: [{ ...data.overlays[0], fields: { dueAt: "x" } }], checksum: "x" })).ok).toBe(false);
  });

  it("integrity check passes on a synced store and reports a broken external index", async () => {
    const { edited } = await withPlan();
    expect(verifyProviderIntegrity(edited)).toMatchObject({ ok: true });
    const key = Object.keys(edited.externalIndex)[0];
    const broken: ProviderState = { ...edited, externalIndex: { ...edited.externalIndex, [key]: "ns-asg-missing0000000" } };
    const report = verifyProviderIntegrity(broken);
    expect(report.ok).toBe(false);
    expect(report.problems.length).toBeGreaterThan(0);
  });
});
