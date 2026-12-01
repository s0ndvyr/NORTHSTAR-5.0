/**
 * O-2 authorization gate for the persisted v1 -> v2 workspace upgrade (Phase 5.0.2; V1-TO-V2-MIGRATION-SPECIFICATION.md).
 *
 * The upgrade code is implemented and qualified, but the FIRST persisted v2 write needs the owner's written
 * authorization (O-2). Until OWNER_AUTHORIZATION names that authorization, a normal build never writes schema version 2
 * over stored version-1 data: it reads v1, works on an in-memory v2 copy, and saves v1 whenever that is lossless.
 *
 * Exactly two things can open the gate:
 * 1. OWNER_AUTHORIZATION below, set in a reviewed commit after the owner's written authorization is received.
 * 2. A qualification build made with NORTHSTAR_O2_GATE=qualification (vite.config.ts), used only by the automated browser
 *    suite in a disposable profile. Such a build shows a permanent banner and says it must not be used with real data.
 *
 * There is no runtime switch reachable from the user interface, storage, a URL or the network.
 */
export interface OwnerAuthorization {
  /** Where the written authorization is recorded (e.g. "owner message 2026-12-02, recorded in OWNER-DECISION-REGISTER D-502-01"). */
  reference: string;
  authorizedAt: string;
}

/** null = not authorized. Changing this value is the single, reviewable act that enables the upgrade for real data. */
export const OWNER_AUTHORIZATION: OwnerAuthorization | null = null;

declare const __NORTHSTAR_O2_QUALIFICATION__: boolean | undefined;
const QUALIFICATION_BUILD = typeof __NORTHSTAR_O2_QUALIFICATION__ !== "undefined" && __NORTHSTAR_O2_QUALIFICATION__ === true;

export type UpgradeGateState =
  | { open: false; mode: "not-authorized" }
  | { open: true; mode: "owner-authorized"; authorization: OwnerAuthorization }
  | { open: true; mode: "qualification-build" };

let testOverride: boolean | null = null;

export function upgradeGate(): UpgradeGateState {
  if (testOverride !== null) return testOverride ? { open: true, mode: "qualification-build" } : { open: false, mode: "not-authorized" };
  if (OWNER_AUTHORIZATION) return { open: true, mode: "owner-authorized", authorization: OWNER_AUTHORIZATION };
  if (QUALIFICATION_BUILD) return { open: true, mode: "qualification-build" };
  return { open: false, mode: "not-authorized" };
}

export function isUpgradeGateOpen(): boolean {
  return upgradeGate().open;
}

/** Unit tests only (the architecture guard forbids importing this name from application code). */
export function setUpgradeGateForTests(open: boolean | null): void {
  testOverride = open;
}
