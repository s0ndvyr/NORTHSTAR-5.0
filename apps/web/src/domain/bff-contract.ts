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
  /** 5.0.5.4: how this server authenticates to Canvas. Older servers omit it (= "oauth"). */
  authMode?: "oauth" | "personal-token";
  /** 5.0.5.4, personal-token mode: what the server holds. Never the token itself, nor any part of it. */
  credential?: {
    state: "active" | "invalid" | "unreadable"; savedAt: string; validatedAt: string; stateChangedAt: string;
    /** 5.0.5.5: the key generation the stored envelope was sealed with (from its key id, not decrypted); null = no configured key opens it. */
    keyGeneration?: number | null;
    /**
     * 5.0.5.6: "unavailable" when Canvas accepted the token but did not let it read users/self/profile (permission,
     * account policy or token scope) or answered it unusably; then `user` is null and no identity is invented.
     */
    profile?: "available" | "unavailable";
  } | null;
  /** 5.0.5.5, personal-token mode: the server's encryption preflight. Never the key or any part of it. */
  encryption?: BffEncryptionStatus;
}

/** 5.0.5.5: whether the server can encrypt and authenticate-decrypt with its configured key (a throw-away self-test). */
export interface BffEncryptionStatus {
  ready: boolean;
  /** The current key generation (secret NORTHSTAR_CREDENTIAL_KEY_G<n>), or null when no key is configured. */
  keyGeneration: number | null;
  /** True during a rotation, while the previous generation is still configured to open older envelopes. */
  previousKey: boolean;
}

/**
 * 5.0.5.4: why saving a personal token failed. Each has an owner-facing explanation (credentialErrorMessage); none of
 * them echoes the token or Canvas's response body.
 */
export type CredentialErrorClass =
  | "institution-invalid" | "institution-not-allowed" | "token-format" | "token-rejected" | "token-forbidden"
  | "canvas-unavailable" | "reauthentication-required" | "rate-limited" | "gate-closed" | "invalid-request" | "schema"
  | "owner-auth-required" | "network" | "encryption-unavailable"
  /** 5.0.5.7: refused before Canvas checked the token (block page, network security service, unclassifiable 403). */
  | "canvas-blocked";

export function credentialErrorMessage(errorClass: string, institutionHost: string | null): string {
  const messages: Record<string, string> = {
    "institution-invalid": "Enter your school's Canvas address, for example school.instructure.com.",
    "institution-not-allowed": "This server is set up for " + (institutionHost ?? "one Canvas address") + " only. Your token was not sent anywhere.",
    "token-format": "That is not a Canvas access token. Copy the whole token and paste it again.",
    "token-rejected": "Canvas did not accept this token. It may be mistyped, expired or deleted.",
    "token-forbidden": "Canvas recognized this token, but it may not read your profile, courses or enrollments, so NORTHSTAR cannot use it. Nothing was saved. Check the token in Canvas (Account › Settings › Approved Integrations).",
    "canvas-unavailable": "Canvas could not be reached to check the token. Nothing was saved.",
    "canvas-blocked": "The school's Canvas server, or a security service in front of it, refused NORTHSTAR's request before Canvas checked the token. This does not show a problem with your token, so do not create another one. Nothing was saved. Open Developer Console › Connection Inspector to see what answered.",
    "reauthentication-required": "For your security, sign in to NORTHSTAR again before saving a token.",
    "rate-limited": "Too many attempts, or Canvas is limiting requests right now. Nothing was saved. Wait a few minutes.",
    "gate-closed": "Canvas access is not enabled on this server yet.",
    "owner-auth-required": "Sign in to this NORTHSTAR server first.",
    "encryption-unavailable": "Encryption is not ready on this NORTHSTAR server, so no token can be saved. Your token was not sent anywhere. Do not create a new Canvas token until the Canvas page reports encryption as ready.",
  };
  return messages[errorClass === "network" ? "canvas-unavailable" : errorClass] ?? "The token could not be saved. Nothing was stored.";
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
export type RevocationResult = "revoked" | "already-invalid" | "not-confirmed" | "none" | "deleted";
export type DisconnectResult = RevocationResult | "failed";
const REVOCATION_RESULTS: readonly RevocationResult[] = ["revoked", "already-invalid", "not-confirmed", "none", "deleted"];

export function parseRevocation(value: unknown): RevocationResult | null {
  return isObject(value) && REVOCATION_RESULTS.includes(value.revocation as RevocationResult) ? value.revocation as RevocationResult : null;
}

/** The owner-facing outcome of a disconnect, with the action to take when Canvas did not confirm the revocation. */
export function disconnectMessage(result: DisconnectResult, providerName: string): { tone: "ok" | "action"; text: string } {
  switch (result) {
    case "revoked": return { tone: "ok", text: providerName + " confirmed that NORTHSTAR's access was revoked." };
    case "already-invalid": return { tone: "ok", text: providerName + " no longer accepted this authorization, so there was nothing left to revoke." };
    case "none": return { tone: "ok", text: "This browser held no " + providerName + " authorization." };
    // 5.0.5.4 personal token: NORTHSTAR deletes its encrypted copy; only Canvas can revoke the token itself.
    case "deleted": return { tone: "action", text: "NORTHSTAR deleted its encrypted copy of your access token. The token itself keeps working in " + providerName + " until you delete it there: open " + providerName + ", go to Account › Settings › Approved Integrations, and delete the NORTHSTAR token." };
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
  if (value.authMode !== undefined && value.authMode !== "oauth" && value.authMode !== "personal-token") return null;
  const credential = value.credential;
  if (credential !== undefined && credential !== null && (!isObject(credential) || !["active", "invalid", "unreadable"].includes(String(credential.state))
    || typeof credential.savedAt !== "string" || typeof credential.validatedAt !== "string" || typeof credential.stateChangedAt !== "string"
    || !(credential.keyGeneration === undefined || credential.keyGeneration === null || (Number.isInteger(credential.keyGeneration) && (credential.keyGeneration as number) >= 1))
    || !(credential.profile === undefined || credential.profile === "available" || credential.profile === "unavailable"))) return null;
  const encryption = value.encryption;
  if (encryption !== undefined && (!isObject(encryption) || typeof encryption.ready !== "boolean" || typeof encryption.previousKey !== "boolean"
    || !(encryption.keyGeneration === null || (Number.isInteger(encryption.keyGeneration) && (encryption.keyGeneration as number) >= 1)))) return null;
  // Defence in depth: a status that carries anything token-shaped is refused rather than shown or stored.
  if (/"(token|access_token|envelope|refresh_token)"/i.test(JSON.stringify(value))) return null;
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
