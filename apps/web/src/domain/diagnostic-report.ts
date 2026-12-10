import type { BuildInfo } from "./build-info";
import { SUBSYSTEM_LABELS, likelyLayer, suggestedStep, type DiagnosticEvent, type DiagnosticSubsystem } from "./diagnostics";
import { errorViewOf, type DeveloperSettings, type ErrorGroup } from "./diagnostic-store";
import { REPORT_LIMITS, sanitizeText, sanitizeValue, scrubSecretShapes, type SafeValue } from "./diagnostic-sanitize";
import { HEALTH_LABELS, overallHealth, type HealthRow, type ServerObservation } from "./system-health";

/**
 * NORTHSTAR 5.0.5.7 diagnostic reports. A report is a short human summary followed by one JSON document, ready to paste
 * into a chat or an issue. Everything in it was sanitized when recorded; the whole document is sanitized again here, and
 * the finished text passes a last secret-shape scrub. A report never contains a token, key, cookie, authorization value,
 * passphrase, request or response body, or academic content (course names, assignment text, grades).
 */
export const REPORT_FORMAT = "northstar-diagnostic-report/1";

export type ReportScope =
  | { kind: "full" }
  | { kind: "canvas" }
  | { kind: "subsystem"; subsystem: DiagnosticSubsystem }
  | { kind: "error"; fingerprint: string }
  | { kind: "events"; ids: string[] };

/** Device facts the browser reports (no identifiers beyond what any web page sees). */
export interface DeviceObservation {
  userAgent: string | null;
  platform: string | null;
  language: string | null;
  timeZone: string | null;
  viewport: string | null;
  screen: string | null;
  devicePixelRatio: number | null;
  touchPoints: number | null;
  standalone: boolean | null;
  reducedMotion: boolean | null;
  online: boolean | null;
  cookiesEnabled: boolean | null;
  storageEstimate: string | null;
}

export interface ReportInput {
  scope: ReportScope;
  reportId: string;
  now: Date;
  build: BuildInfo;
  production: boolean;
  device: DeviceObservation;
  health: HealthRow[];
  server: ServerObservation;
  /** Developer Settings › include the server snapshot in exports. */
  serverIncluded: boolean;
  events: DiagnosticEvent[];
  errors: ErrorGroup[];
  settings: DeveloperSettings;
  persistence: string;
}

export interface DiagnosticReport {
  reportId: string;
  title: string;
  text: string;
  /** Secret shapes removed by the final scrub (0 expected; a non-zero count is itself recorded in the report). */
  scrubbed: number;
  eventCount: number;
}

const CANVAS_SUBSYSTEMS: DiagnosticSubsystem[] = ["canvas-auth", "canvas-sync"];
const isCanvasEvent = (event: DiagnosticEvent) => CANVAS_SUBSYSTEMS.includes(event.subsystem) || event.code.startsWith("canvas.") || (event.subsystem === "api" && /\/(credential|provider|status)/.test(String(event.context.endpoint ?? "")));

/** A new report id: NSR- + UTC date + 6 random base36 characters. */
export function newReportId(now: Date = new Date(), random: () => number = Math.random): string {
  let suffix = "";
  for (let index = 0; index < 6; index += 1) suffix += Math.floor(random() * 36).toString(36);
  return "NSR-" + now.toISOString().slice(0, 10).replace(/-/g, "") + "-" + suffix;
}

function titleOf(scope: ReportScope, errors: ErrorGroup[]): string {
  switch (scope.kind) {
    case "full": return "Full diagnostic report";
    case "canvas": return "Canvas diagnostic report";
    case "subsystem": return SUBSYSTEM_LABELS[scope.subsystem] + " report";
    case "error": return "Error report: " + (errors.find(group => group.fingerprint === scope.fingerprint)?.title ?? "unknown error");
    case "events": return "Selected diagnostic events (" + scope.ids.length + ")";
  }
}

function eventsFor(input: ReportInput): DiagnosticEvent[] {
  const newestFirst = [...input.events].sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0));
  const { scope } = input;
  let chosen: DiagnosticEvent[];
  if (scope.kind === "canvas") chosen = newestFirst.filter(isCanvasEvent);
  else if (scope.kind === "subsystem") chosen = newestFirst.filter(event => event.subsystem === scope.subsystem);
  else if (scope.kind === "error") {
    const group = input.errors.find(item => item.fingerprint === scope.fingerprint);
    const ids = new Set(group?.eventIds ?? []);
    const traces = new Set(newestFirst.filter(event => ids.has(event.id) && event.trace).map(event => event.trace));
    chosen = newestFirst.filter(event => ids.has(event.id) || (event.trace !== null && traces.has(event.trace)));
  } else if (scope.kind === "events") {
    const ids = new Set(scope.ids);
    chosen = newestFirst.filter(event => ids.has(event.id));
  } else chosen = newestFirst;
  return chosen.slice(0, scope.kind === "events" ? REPORT_LIMITS.maxItems : input.settings.exportEventLimit);
}

const compactEvent = (event: DiagnosticEvent): Record<string, unknown> => ({
  at: event.at, severity: event.severity, subsystem: event.subsystem, code: event.code, trace: event.trace, outcome: event.outcome,
  durationMs: event.durationMs, message: event.message, source: event.source, context: event.context, id: event.id,
});

const compactError = (group: ErrorGroup): Record<string, unknown> => ({
  fingerprint: group.fingerprint, view: errorViewOf(group), status: group.status, severity: group.severity, subsystem: group.subsystem, code: group.code,
  message: group.title, firstAt: group.firstAt, lastAt: group.lastAt, count: group.count, acknowledgedAt: group.acknowledgedAt,
  dismissedAt: group.dismissedAt, recoveredAt: group.recoveredAt, traces: group.traces, likelyLayer: group.layer, suggestedStep: group.suggestion,
});

/** The server snapshot in a report: everything except the audit list is kept; the audit list follows the scope. */
function serverSection(server: ServerObservation, scope: ReportScope): Record<string, unknown> {
  if (server.kind === "not-requested") return { observed: false, reason: "not requested on this page" };
  if (server.kind === "failed") return { observed: false, reason: server.reason, httpStatus: server.status, at: server.at };
  const { events, ...rest } = server.snapshot;
  const audit = Array.isArray(events) ? events : [];
  const relevant = scope.kind === "canvas" ? audit.filter(item => { const name = item && typeof item === "object" && !Array.isArray(item) ? String(item.event ?? "") : ""; return name.startsWith("canvas") || name.startsWith("credential"); }) : audit;
  return { observed: true, at: server.at, durationMs: server.durationMs, ...rest, auditEvents: scope.kind === "full" || scope.kind === "canvas" ? relevant : [] };
}

/** One line per health row, for the human summary. */
const healthLine = (row: HealthRow) => "- " + row.label + ": " + HEALTH_LABELS[row.state] + " — " + row.detail;

/** Builds the report text for a scope. Pure. */
export function buildDiagnosticReport(input: ReportInput): DiagnosticReport {
  const title = titleOf(input.scope, input.errors);
  const events = eventsFor(input);
  const health = input.scope.kind === "full" ? input.health : input.scope.kind === "canvas" ? input.health.filter(row => ["worker", "database", "canvas-connection", "canvas-auth", "encryption", "sync", "network"].includes(row.id)) : [];
  const overall = overallHealth(input.health);
  const scope = input.scope;
  const errors = scope.kind === "error" ? input.errors.filter(group => group.fingerprint === scope.fingerprint)
    : scope.kind === "canvas" ? input.errors.filter(group => CANVAS_SUBSYSTEMS.includes(group.subsystem))
    : scope.kind === "subsystem" ? input.errors.filter(group => group.subsystem === scope.subsystem)
    : scope.kind === "full" ? input.errors : [];
  const canvasTimeline = input.scope.kind === "full" || input.scope.kind === "canvas"
    ? events.filter(event => event.code === "canvas.request" || event.code === "canvas.connect").slice(0, 60).map(event => ({
      at: event.at, trace: event.trace, stage: event.context.stage ?? null, resource: event.context.resource ?? null, method: event.context.method ?? "GET",
      status: event.context.status ?? event.context.httpStatus ?? null, classification: event.context.classification ?? event.context.errorClass ?? null,
      contentType: event.context.contentType ?? null, edge: event.context.edge ?? null, ray: event.context.ray ?? null, canvasHeaders: event.context.canvasHeaders ?? null,
      userAgentSent: event.context.userAgentSent ?? null, durationMs: event.durationMs, outcome: event.outcome,
    })) : undefined;

  const document: Record<string, unknown> = {
    format: REPORT_FORMAT,
    reportId: input.reportId,
    scope: input.scope.kind === "subsystem" ? "subsystem:" + input.scope.subsystem : input.scope.kind === "error" ? "error:" + input.scope.fingerprint : input.scope.kind,
    generatedAt: input.now.toISOString(),
    northstar: { version: input.build.version, commit: input.build.commit, branch: input.build.branch, workingTree: input.build.dirty ? "uncommitted changes" : "clean", builtAt: input.build.builtAt, builtBy: input.build.source, build: input.production ? "optimized" : "development" },
    device: input.device,
    overall: { state: overall.state, counts: overall.counts },
    health: health.map(row => ({ id: row.id, state: row.state, detail: row.detail, source: row.source, observedAt: row.observedAt })),
    server: input.scope.kind === "full" || input.scope.kind === "canvas" ? (input.serverIncluded ? serverSection(input.server, input.scope) : { observed: false, reason: "left out by Developer Settings" }) : undefined,
    canvasTimeline,
    errors: errors.map(compactError),
    events: events.map(compactEvent),
    settings: input.scope.kind === "full" ? input.settings : undefined,
    diagnosticsStorage: input.persistence,
    privacy: "Sanitized before storage and again before export. Contains no Canvas token, encryption key, cookie, authorization header, passphrase, request or response body, or course content.",
  };
  // Sections outside the scope are left out entirely (not exported as null).
  const present = Object.fromEntries(Object.entries(document).filter(([, value]) => value !== undefined));
  const safe = sanitizeValue(present, 0, REPORT_LIMITS) as Record<string, SafeValue>;

  const summary: string[] = [
    "NORTHSTAR " + title,
    "Report " + input.reportId + " · " + input.now.toISOString(),
    "Version " + input.build.version + " · commit " + (input.build.commit === "unknown" ? "unknown" : input.build.commit.slice(0, 12)) + " · " + (input.production ? "optimized build" : "development build"),
    "Overall: " + HEALTH_LABELS[overall.state] + " (" + overall.counts.healthy + " healthy, " + overall.counts.degraded + " degraded, " + overall.counts.unavailable + " unavailable, " + overall.counts["not-verified"] + " not verified, " + overall.counts.disabled + " disabled)",
  ];
  if (health.length) summary.push("", "Health:", ...health.map(healthLine));
  if (canvasTimeline?.length) {
    summary.push("", "Canvas requests (newest first):");
    for (const step of canvasTimeline.slice(0, 15)) summary.push("- " + step.at + " " + [step.stage, step.resource, step.status, step.classification, step.edge && step.edge !== "none" ? "edge " + step.edge : null, step.userAgentSent ? "UA " + step.userAgentSent : null].filter(Boolean).join(" · ") + (step.trace ? " · trace " + step.trace : ""));
  }
  if (errors.length) {
    summary.push("", "Errors:");
    for (const group of errors.slice(0, 15)) summary.push("- [" + errorViewOf(group) + "] " + group.title + " ×" + group.count + " (last " + group.lastAt + ") · layer: " + group.layer + " · next: " + group.suggestion);
  }
  if (input.scope.kind === "error" && !errors.length) summary.push("", "The selected error is no longer in the history.");
  summary.push("", events.length + " event(s) included · diagnostics storage: " + input.persistence);
  summary.push("Sanitized: no token, key, cookie, authorization value, passphrase, body or course content is included.");

  const raw = summary.map(line => sanitizeText(line, 2000)).join("\n") + "\n\n```json\n" + JSON.stringify(safe, null, 2) + "\n```\n";
  const scrubbed = scrubSecretShapes(raw);
  const text = scrubbed.removed ? scrubbed.text + "\nNote: the final check removed " + scrubbed.removed + " value(s) shaped like a secret.\n" : scrubbed.text;
  return { reportId: input.reportId, title, text, scrubbed: scrubbed.removed, eventCount: events.length };
}

/** For the Error Center: the likely layer and next step of a group's newest event (re-derived for display). */
export function errorGuidance(group: ErrorGroup, events: DiagnosticEvent[]): { layer: string; step: string } {
  const newest = events.filter(event => group.eventIds.includes(event.id)).sort((a, b) => (a.at < b.at ? 1 : -1))[0];
  return newest ? { layer: likelyLayer(newest), step: suggestedStep(newest) } : { layer: group.layer, step: group.suggestion };
}
