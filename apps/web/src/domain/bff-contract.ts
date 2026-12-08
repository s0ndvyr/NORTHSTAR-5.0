import { PROVIDER_RESOURCES, type ProviderResource } from "./canvas-resources";
import type { ProviderErrorClass } from "./provider-store";

/**
 * Browser <-> BFF contract (NS-SEC-002, NS-SEC-003, NS-CAI-009; docs/5.0.1/PROVIDER-INTEGRATION-ARCHITECTURE.md).
 * Shared by apps/web/src (client) and apps/web/server (BFF) so both sides validate the same shapes.
 *
 * The browser never receives a provider credential. It holds only an HttpOnly session cookie it cannot read, and it
 * must send BFF_HEADER on every call (a cross-site page cannot add a custom header without a CORS preflight, which the
 * BFF never grants).
 */
export const BFF_BASE_PATH = "/api/northstar/v1";
export const BFF_HEADER = "x-northstar-bff";
export const BFF_CONTRACT_VERSION = 1;

export type BffConnectionState = "disconnected" | "connected" | "needs-reauthorization";

export interface BffConnectionStatus {
  bridge: "northstar-bff";
  contractVersion: typeof BFF_CONTRACT_VERSION;
  /** "simulated" is the deterministic fixture provider (development and tests), never Canvas. */
  mode: "canvas" | "simulated";
  /** NSX-027 / NS-CAN-011 authorization gate. Closed means the BFF refuses to start any Canvas authorization. */
  gate: { open: boolean; reason: string; authorizationRecord: string | null };
  state: BffConnectionState;
  tenantScope: string | null;
  tenantOrigin: string | null;
  user: { externalId: string; name: string | null } | null;
  grantedResources: ProviderResource[];
  connectedAt: string | null;
}

export interface BffReadResponse {
  contractVersion: typeof BFF_CONTRACT_VERSION;
  resource: ProviderResource;
  items: unknown;
  /** Opaque, BFF-signed wrapper of the provider's rel="next" link; null on the last page. */
  next: string | null;
  rate: { cost: number | null; remaining: number | null };
}

export interface BffError {
  error: { class: ProviderErrorClass; status: number | null; retryAfterMs: number | null; message: string };
}

const ERROR_CLASSES: ProviderErrorClass[] = ["invalid-request", "unauthorized", "forbidden", "not-found", "rate-limited", "server-error", "network", "timeout", "schema", "cursor-rejected", "bridge-unavailable", "gate-closed"];

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);
const optionalString = (value: unknown) => value === null || typeof value === "string";

/**
 * What a disconnect could confirm about the grant at Canvas (5.0.5.3 G-4). NORTHSTAR forgets its copy of the
 * authorization in every case; only "revoked" and "already-invalid" mean Canvas no longer honours it.
 * "failed" (browser side only): the disconnect request itself did not reach the server.
 */
export type RevocationResult = "revoked" | "already-invalid" | "not-confirmed" | "none";
export type DisconnectResult = RevocationResult | "failed";
const REVOCATION_RESULTS: readonly RevocationResult[] = ["revoked", "already-invalid", "not-confirmed", "none"];

export function parseRevocation(value: unknown): RevocationResult | null {
  return isObject(value) && REVOCATION_RESULTS.includes(value.revocation as RevocationResult) ? value.revocation as RevocationResult : null;
}

/** The owner-facing outcome of a disconnect, with the action to take when Canvas did not confirm the revocation. */
export function disconnectMessage(result: DisconnectResult, providerName: string): { tone: "ok" | "action"; text: string } {
  switch (result) {
    case "revoked": return { tone: "ok", text: providerName + " confirmed that NORTHSTAR's access was revoked." };
    case "already-invalid": return { tone: "ok", text: providerName + " no longer accepted this authorization, so there was nothing left to revoke." };
    case "none": return { tone: "ok", text: "This browser held no " + providerName + " authorization." };
    case "not-confirmed": return { tone: "action", text: "NORTHSTAR forgot its access, but " + providerName + " did not confirm the revocation. To be sure, open " + providerName + ", go to Account › Settings › Approved Integrations, and delete NORTHSTAR there." };
    case "failed": return { tone: "action", text: "The NORTHSTAR server could not be reached, so the authorization may still be active. Try again when you are online, or remove NORTHSTAR in " + providerName + " under Account › Settings › Approved Integrations." };
  }
}

export function parseConnectionStatus(value: unknown): BffConnectionStatus | null {
  if (!isObject(value) || value.bridge !== "northstar-bff" || value.contractVersion !== BFF_CONTRACT_VERSION) return null;
  if (value.mode !== "canvas" && value.mode !== "simulated") return null;
  if (!["disconnected", "connected", "needs-reauthorization"].includes(String(value.state))) return null;
  const gate = value.gate;
  if (!isObject(gate) || typeof gate.open !== "boolean" || typeof gate.reason !== "string" || !optionalString(gate.authorizationRecord)) return null;
  if (!optionalString(value.tenantScope) || !optionalString(value.tenantOrigin) || !optionalString(value.connectedAt)) return null;
  if (typeof value.tenantOrigin === "string" && !/^https:\/\/[a-z0-9.-]+(:\d+)?$/i.test(value.tenantOrigin)) return null;
  const user = value.user;
  if (user !== null && (!isObject(user) || typeof user.externalId !== "string" || !optionalString(user.name))) return null;
  if (!Array.isArray(value.grantedResources) || !value.grantedResources.every(item => PROVIDER_RESOURCES.includes(item as ProviderResource))) return null;
  return value as unknown as BffConnectionStatus;
}

export function parseReadResponse(value: unknown): BffReadResponse | null {
  if (!isObject(value) || value.contractVersion !== BFF_CONTRACT_VERSION || !PROVIDER_RESOURCES.includes(value.resource as ProviderResource)) return null;
  if (!("items" in value) || !optionalString(value.next) || (typeof value.next === "string" && value.next.length > 4096)) return null;
  const rate = value.rate;
  if (!isObject(rate) || !(rate.cost === null || typeof rate.cost === "number") || !(rate.remaining === null || typeof rate.remaining === "number")) return null;
  return value as unknown as BffReadResponse;
}

export function parseBffError(value: unknown): BffError["error"] | null {
  if (!isObject(value) || !isObject(value.error)) return null;
  const error = value.error;
  if (!ERROR_CLASSES.includes(error.class as ProviderErrorClass) || typeof error.message !== "string") return null;
  return {
    class: error.class as ProviderErrorClass,
    status: typeof error.status === "number" ? error.status : null,
    retryAfterMs: typeof error.retryAfterMs === "number" && error.retryAfterMs >= 0 ? error.retryAfterMs : null,
    message: error.message.slice(0, 300),
  };
}
