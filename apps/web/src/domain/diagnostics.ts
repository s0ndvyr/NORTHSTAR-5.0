import { sanitizeContext, sanitizeText, type SafeValue } from "./diagnostic-sanitize";

/**
 * NORTHSTAR 5.0.5.7 diagnostic event model, shared by the browser and the Worker (docs/5.0.5.7/ARCHITECTURE-5.0.5.7.md
 * §2). The Developer Console observes NORTHSTAR; it is never a source of academic data.
 */
export const DIAGNOSTIC_SEVERITIES = ["debug", "info", "warning", "error", "critical"] as const;
export type DiagnosticSeverity = (typeof DIAGNOSTIC_SEVERITIES)[number];

export const DIAGNOSTIC_SUBSYSTEMS = [
  "app", "navigation", "react", "canvas-auth", "canvas-sync", "worker", "api", "database", "encryption", "storage",
  "background", "pwa", "network", "performance", "security",
] as const;
export type DiagnosticSubsystem = (typeof DIAGNOSTIC_SUBSYSTEMS)[number];

export const SUBSYSTEM_LABELS: Record<DiagnosticSubsystem, string> = {
  app: "Application", navigation: "Navigation", react: "Interface", "canvas-auth": "Canvas authentication",
  "canvas-sync": "Canvas synchronization", worker: "NORTHSTAR server", api: "Application API", database: "Database",
  encryption: "Encryption", storage: "Local storage", background: "Background tasks", pwa: "App installation and offline",
  network: "Network", performance: "Performance", security: "Security",
};

export type DiagnosticOutcome = "success" | "failure" | "partial" | "skipped" | "unknown";

export interface DiagnosticEvent {
  id: string;
  at: string;
  source: "client" | "server";
  severity: DiagnosticSeverity;
  subsystem: DiagnosticSubsystem;
  /** Stable dotted identifier, e.g. "canvas.request", "api.request", "react.render-error". */
  code: string;
  /** Correlation identifier shared by the browser, the Worker and the Canvas request trace. */
  trace: string | null;
  message: string;
  outcome: DiagnosticOutcome | null;
  durationMs: number | null;
  context: Record<string, SafeValue>;
  /** A later success with the same key marks a grouped error recovered. */
  recoveryKey: string | null;
}

export interface DiagnosticInput {
  severity: DiagnosticSeverity;
  subsystem: DiagnosticSubsystem;
  code: string;
  message: string;
  trace?: string | null;
  outcome?: DiagnosticOutcome | null;
  durationMs?: number | null;
  context?: Record<string, unknown>;
  recoveryKey?: string | null;
  source?: "client" | "server";
  at?: string;
}

export const severityRank = (severity: DiagnosticSeverity): number => DIAGNOSTIC_SEVERITIES.indexOf(severity);

const TRACE = /^[a-z0-9]{8,32}$/;
export const isTraceId = (value: unknown): value is string => typeof value === "string" && TRACE.test(value);

/** A new correlation identifier: 16 lowercase base-36 characters (never mistaken for a secret by the sanitizer). */
export function newTraceId(random: () => number = Math.random): string {
  const bytes = new Uint8Array(10);
  if (typeof crypto !== "undefined" && typeof crypto.getRandomValues === "function") crypto.getRandomValues(bytes);
  else for (let index = 0; index < bytes.length; index += 1) bytes[index] = Math.floor(random() * 256);
  return Array.from(bytes, byte => (byte % 36).toString(36)).join("").padEnd(16, "0").slice(0, 16);
}

let sequence = 0;

/** Builds a sanitized event. Nothing unsanitized ever leaves this function. */
export function createDiagnosticEvent(input: DiagnosticInput, now: Date = new Date()): DiagnosticEvent {
  sequence = (sequence + 1) % 1_000_000;
  const at = input.at && Number.isFinite(Date.parse(input.at)) ? new Date(input.at).toISOString() : now.toISOString();
  return {
    id: "ev-" + Date.parse(at).toString(36) + "-" + sequence.toString(36) + "-" + newTraceId().slice(0, 4),
    at,
    source: input.source === "server" ? "server" : "client",
    severity: DIAGNOSTIC_SEVERITIES.includes(input.severity) ? input.severity : "info",
    subsystem: DIAGNOSTIC_SUBSYSTEMS.includes(input.subsystem) ? input.subsystem : "app",
    code: sanitizeText(input.code, 60).replace(/[^a-z0-9.-]/gi, "-").toLowerCase() || "event",
    trace: isTraceId(input.trace) ? input.trace : null,
    message: sanitizeText(input.message, 300),
    outcome: input.outcome ?? null,
    durationMs: typeof input.durationMs === "number" && Number.isFinite(input.durationMs) ? Math.max(0, Math.round(input.durationMs)) : null,
    context: sanitizeContext(input.context),
    recoveryKey: input.recoveryKey ? sanitizeText(input.recoveryKey, 80) : null,
  };
}

/** Validates and re-sanitizes an event read back from storage or received from the server; null when malformed. */
export function reviveDiagnosticEvent(value: unknown): DiagnosticEvent | null {
  if (typeof value !== "object" || value === null) return null;
  const raw = value as Record<string, unknown>;
  if (typeof raw.at !== "string" || !Number.isFinite(Date.parse(raw.at)) || typeof raw.message !== "string" || typeof raw.code !== "string") return null;
  if (!DIAGNOSTIC_SEVERITIES.includes(raw.severity as DiagnosticSeverity) || !DIAGNOSTIC_SUBSYSTEMS.includes(raw.subsystem as DiagnosticSubsystem)) return null;
  const event = createDiagnosticEvent({
    severity: raw.severity as DiagnosticSeverity, subsystem: raw.subsystem as DiagnosticSubsystem, code: raw.code, message: raw.message,
    trace: typeof raw.trace === "string" ? raw.trace : null,
    outcome: ["success", "failure", "partial", "skipped", "unknown"].includes(raw.outcome as string) ? raw.outcome as DiagnosticOutcome : null,
    durationMs: typeof raw.durationMs === "number" ? raw.durationMs : null,
    context: typeof raw.context === "object" && raw.context !== null && !Array.isArray(raw.context) ? raw.context as Record<string, unknown> : {},
    recoveryKey: typeof raw.recoveryKey === "string" ? raw.recoveryKey : null,
    source: raw.source === "server" ? "server" : "client",
    at: raw.at,
  });
  if (typeof raw.id === "string" && /^[A-Za-z0-9-]{4,60}$/.test(raw.id)) event.id = raw.id;
  return event;
}

/** Groups recurring failures: the same subsystem, code and message shape. */
export function errorFingerprint(event: Pick<DiagnosticEvent, "subsystem" | "code" | "message">): string {
  const shape = event.message.toLowerCase().replace(/\d+/g, "#").replace(/\s+/g, " ").slice(0, 120);
  let hash = 2166136261;
  for (const char of event.subsystem + "|" + event.code + "|" + shape) { hash ^= char.charCodeAt(0); hash = Math.imul(hash, 16777619) >>> 0; }
  return event.subsystem + ":" + event.code + ":" + hash.toString(36);
}

/** The most likely failing layer for an event, from its subsystem and context (shown in the Error Center). */
export function likelyLayer(event: Pick<DiagnosticEvent, "subsystem" | "context">): string {
  const classification = typeof event.context.classification === "string" ? event.context.classification : null;
  if (classification === "upstream-html-block" || classification === "proxy-security-block") return "Network security service in front of the school's Canvas";
  if (classification === "canvas-permission" || classification === "canvas-authentication" || classification === "credential-rejected") return "Canvas (the school's Canvas account or token)";
  if (classification === "timeout" || classification === "network") return "Network between the NORTHSTAR server and Canvas";
  switch (event.subsystem) {
    case "canvas-auth": case "canvas-sync": return "Canvas integration";
    case "worker": case "api": return "NORTHSTAR server";
    case "database": return "NORTHSTAR server database";
    case "encryption": return "NORTHSTAR server encryption";
    case "storage": return "This device's browser storage";
    case "network": return "This device's network connection";
    case "pwa": return "App installation / service worker";
    case "react": case "navigation": case "app": return "NORTHSTAR app in this browser";
    case "security": return "NORTHSTAR security controls";
    default: return "Not determined";
  }
}

/** A next step for the owner, from the event's classification or subsystem. Never asks for a secret. */
export function suggestedStep(event: Pick<DiagnosticEvent, "subsystem" | "code" | "context">): string {
  const classification = typeof event.context.classification === "string" ? event.context.classification : null;
  switch (classification) {
    case "upstream-html-block": case "proxy-security-block":
      return "The request was refused before Canvas checked the token. Do not create another token. Copy the Canvas diagnostic report and share it; the school's IT department may need the block details (status, edge service, ray id).";
    case "canvas-permission": return "Canvas recognised the request but does not allow this resource for your account. Other resources may still work; check the Connection Inspector for each resource.";
    case "canvas-authentication": case "credential-rejected": return "Canvas did not accept the token. Check in Canvas (Account › Settings › Approved Integrations) whether it was deleted or has expired.";
    case "throttled": return "Canvas is limiting requests. Wait a few minutes before trying again.";
    case "timeout": case "network": return "Canvas could not be reached from the NORTHSTAR server. Try again later; if it persists, copy the report.";
    case "redirect": return "Canvas answered with a redirect, which NORTHSTAR never follows. Check that the configured Canvas address is your school's Canvas address.";
    default: break;
  }
  switch (event.subsystem) {
    case "storage": return "Free space in browser storage (Settings › Storage health) or export a backup.";
    case "network": return "Check this device's internet connection.";
    case "worker": case "api": return "Reload NORTHSTAR. If it persists, copy the full diagnostic report.";
    case "encryption": return "Do not enter a Canvas token until encryption reports ready.";
    case "react": return "Reload the page. Copy the error report if it happens again.";
    default: return "Copy the diagnostic report for this error and share it for troubleshooting.";
  }
}
