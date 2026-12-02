/**
 * O-2 authorization gate for the persisted v1 -> v2 workspace upgrade (Phase 5.0.2; V1-TO-V2-MIGRATION-SPECIFICATION.md).
 *
 * The owner AUTHORIZED the upgrade in writing on 2026-12-02 (decision D-502-01, recorded in
 * docs/5.0.2/OWNER-DECISION-REGISTER-5.0.2.md). An authorized build upgrades a device's stored v1 workspace on the first
 * change made there, archive-first; opening the app never writes. Authorization is not migration: a device's data stays
 * v1 until an authorized build runs there and the user changes something.
 *
 * Build-time overrides (vite.config.ts, NORTHSTAR_O2_GATE), for automated qualification in disposable profiles only:
 * - "closed": a verification build that behaves as if no authorization existed (proves the protections of a build that
 *   may not upgrade). Shows a permanent banner.
 * - "qualification": opens the gate without an owner authorization (kept for completeness). Shows a permanent banner.
 * There is no runtime switch reachable from the user interface, storage, a URL or the network.
 */
export interface OwnerAuthorization {
  /** Where the written authorization is recorded. */
  reference: string;
  authorizedAt: string;
}

/** The single, reviewable record that enables the upgrade for real data (null would mean "not authorized"). */
export const OWNER_AUTHORIZATION: OwnerAuthorization | null = {
  reference: "Owner decision D-502-01, 2026-12-02 (docs/5.0.2/OWNER-DECISION-REGISTER-5.0.2.md)",
  authorizedAt: "2026-12-02",
};

declare const __NORTHSTAR_O2_GATE__: string | undefined;
const BUILD_OVERRIDE = typeof __NORTHSTAR_O2_GATE__ === "string" ? __NORTHSTAR_O2_GATE__ : "";

export type UpgradeGateState =
  | { open: false; mode: "not-authorized" }
  | { open: false; mode: "verification-closed" }
  | { open: true; mode: "owner-authorized"; authorization: OwnerAuthorization }
  | { open: true; mode: "qualification-build" };

let testOverride: boolean | null = null;

export function upgradeGate(): UpgradeGateState {
  if (testOverride !== null) return testOverride ? { open: true, mode: "qualification-build" } : { open: false, mode: "not-authorized" };
  // Closing always wins: a verification build can never upgrade, whatever is authorized.
  if (BUILD_OVERRIDE === "closed") return { open: false, mode: "verification-closed" };
  if (OWNER_AUTHORIZATION) return { open: true, mode: "owner-authorized", authorization: OWNER_AUTHORIZATION };
  if (BUILD_OVERRIDE === "qualification") return { open: true, mode: "qualification-build" };
  return { open: false, mode: "not-authorized" };
}

export function isUpgradeGateOpen(): boolean {
  return upgradeGate().open;
}

/** Unit tests only (the architecture guard forbids importing this name from application code). */
export function setUpgradeGateForTests(open: boolean | null): void {
  testOverride = open;
}
