import type { BuildInfo } from "./build-info";
import type { DiagnosticEvent } from "./diagnostics";
import { errorViewOf, type DeveloperSettings, type ErrorGroup } from "./diagnostic-store";
import type { SafeValue } from "./diagnostic-sanitize";

/**
 * NORTHSTAR 5.0.5.7 System Monitor model. Every row is derived from an observation passed in (a recorded event, the
 * browser's own state, the server's owner-only snapshot). Nothing is assumed: a missing observation is "not-verified",
 * never "healthy". A saved Canvas token does not make Canvas healthy, and a configured key does not make encryption
 * ready, until the server or a request says so.
 */
export type HealthState = "healthy" | "degraded" | "unavailable" | "not-verified" | "disabled";

export const HEALTH_LABELS: Record<HealthState, string> = {
  healthy: "Healthy", degraded: "Degraded", unavailable: "Unavailable", "not-verified": "Not verified", disabled: "Disabled",
};

export type HealthRowId =
  | "app" | "build" | "environment" | "worker" | "deployment" | "database" | "canvas-connection" | "canvas-auth" | "encryption"
  | "sync" | "data-source" | "background" | "network" | "service-worker" | "offline" | "errors" | "performance";

export interface HealthRow {
  id: HealthRowId;
  label: string;
  state: HealthState;
  /** What was observed (plain sentence). */
  detail: string;
  /** Where the observation came from ("browser", "server snapshot", "recorded events", "build"). */
  source: string;
  /** When it was observed (ISO), or null when nothing was. */
  observedAt: string | null;
}

/** What the server snapshot route answered (already sanitized by the transport), or why it could not. */
export type ServerObservation =
  | { kind: "not-requested" }
  | { kind: "ok"; snapshot: Record<string, SafeValue>; durationMs: number; at: string }
  | { kind: "failed"; reason: "no-server" | "owner-sign-in" | "offline" | "invalid-response" | "not-supported"; status: number | null; at: string };

/** The status route of the Canvas BFF as the app last saw it, or null before it answered. */
export interface BridgeObservation {
  available: boolean;
  /** off | canvas | fixture … when available. */
  mode?: string | null;
  state?: string | null;
  authMode?: string | null;
  encryptionReady?: boolean | null;
  keyGeneration?: number | null;
  credentialState?: string | null;
  reason?: string | null;
}

export interface ServiceWorkerObservation {
  supported: boolean;
  /** True when this page is controlled by a service worker (its app shell can load offline). */
  controlled: boolean;
  registration: "registered" | "none" | "failed" | "unknown";
  updateWaiting: boolean;
}

export interface HealthInputs {
  build: BuildInfo;
  production: boolean;
  events: DiagnosticEvent[];
  errors: ErrorGroup[];
  settings: DeveloperSettings;
  startedAt: string;
  now: Date;
  online: boolean | null;
  serviceWorker: ServiceWorkerObservation | null;
  displayMode: "standalone" | "browser" | "unknown";
  bridge: BridgeObservation | null;
  server: ServerObservation;
  syncing: boolean;
  /** 5.0.5.7: the source of the records on screen (domain/data-source.ts), as the app shell resolved it. */
  dataSource?: { kind: string; label: string; detail: string; hiddenDemoRecords: number; failedScopes?: number } | null;
  /** 5.0.5.7: when the NORTHSTAR server last answered this page; connection failures before it have recovered. */
  lastServerAnswerAt?: string | null;
}

const obj = (value: SafeValue | undefined): Record<string, SafeValue> | null => (value && typeof value === "object" && !Array.isArray(value) ? value : null);
const str = (value: SafeValue | undefined): string | null => (typeof value === "string" ? value : null);
const num = (value: SafeValue | undefined): number | null => (typeof value === "number" && Number.isFinite(value) ? value : null);

/** The newest event matching a predicate (events may be in any order). */
function latest(events: DiagnosticEvent[], match: (event: DiagnosticEvent) => boolean): DiagnosticEvent | null {
  let found: DiagnosticEvent | null = null;
  for (const event of events) if (match(event) && (!found || event.at > found.at)) found = event;
  return found;
}

function age(from: string, now: Date): string {
  const ms = now.getTime() - Date.parse(from);
  if (!Number.isFinite(ms) || ms < 0) return "just now";
  const minutes = Math.round(ms / 60000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return minutes + " min ago";
  const hours = Math.round(minutes / 60);
  return hours < 48 ? hours + " h ago" : Math.round(hours / 24) + " days ago";
}

const SERVER_FAILURE: Record<Extract<ServerObservation, { kind: "failed" }>["reason"], string> = {
  "no-server": "No NORTHSTAR server answered (this build runs without the Worker, or the address is not the Worker's)",
  "owner-sign-in": "The server answered, but its snapshot needs an owner sign-in (Settings › Canvas)",
  offline: "The server could not be reached from this device",
  "invalid-response": "The server answered with something that is not a NORTHSTAR snapshot",
  "not-supported": "The server answered, but it is older than 5.0.5.7 and has no diagnostics route",
};

/** An individual operation slower than this counts as slow on the Performance row. */
export const SLOW_OPERATION_MS = 5000;
/** Events whose duration covers many operations (a whole synchronization): telemetry, never one slow operation. */
export const AGGREGATE_DURATIONS: ReadonlySet<string> = new Set(["sync.finish"]);
const seconds = (ms: number) => (ms / 1000).toFixed(1) + " s";

/** Builds the monitor rows. Pure: the same inputs always give the same rows. */
export function deriveSystemHealth(input: HealthInputs): HealthRow[] {
  const { events, now } = input;
  const at = now.toISOString();
  const rows: HealthRow[] = [];
  const snapshot = input.server.kind === "ok" ? input.server.snapshot : null;
  const serverAt = input.server.kind === "not-requested" ? null : input.server.at;
  const serverFailure = input.server.kind === "failed" ? SERVER_FAILURE[input.server.reason] : input.server.kind === "not-requested" ? "The server snapshot has not been requested on this page yet" : null;

  // Application initialization.
  const start = latest(events, event => event.code === "app.start" && event.at >= input.startedAt);
  const reactCrash = latest(events, event => event.subsystem === "react" && event.at >= input.startedAt && (event.severity === "error" || event.severity === "critical"));
  rows.push({
    id: "app", label: "Application", source: "recorded events",
    state: !start ? "not-verified" : reactCrash ? "degraded" : "healthy",
    detail: !start ? "No start-up event was recorded on this page" : reactCrash ? "Started; a screen failed to render since (see Error Center)" : "Started " + age(start.at, now) + (typeof start.durationMs === "number" ? " · ready in " + start.durationMs + " ms" : ""),
    observedAt: start?.at ?? null,
  });

  // Build identity.
  const knownCommit = /^[0-9a-f]{40}$/.test(input.build.commit);
  rows.push({
    id: "build", label: "Version and build", source: "build",
    state: !knownCommit ? "not-verified" : input.build.dirty ? "degraded" : "healthy",
    detail: "NORTHSTAR " + input.build.version + " · " + (knownCommit ? input.build.commit.slice(0, 7) : "commit unknown") + (input.build.dirty ? " · built from uncommitted changes" : "") + " · " + input.build.source,
    observedAt: input.build.builtAt,
  });

  // Environment.
  const environment = snapshot ? str(snapshot.environment) : null;
  rows.push({
    id: "environment", label: "Environment", source: snapshot ? "server snapshot" : "build",
    state: environment ? "healthy" : "not-verified",
    detail: environment ? "Server environment: " + environment + (input.production ? " · optimized build" : " · development build") : (input.production ? "Optimized build; " : "Development build; ") + "the server's environment is not known (" + (serverFailure ?? "no answer") + ")",
    observedAt: environment ? serverAt : null,
  });

  // Worker connectivity.
  const lastApi = latest(events, event => event.code === "api.request" || event.code === "network.request-failed" || event.code === "network.timeout");
  const workerName = snapshot ? str(snapshot.worker) : null;
  const workerSignedOut = input.server.kind === "failed" && input.server.reason === "owner-sign-in";
  rows.push({
    id: "worker", label: "NORTHSTAR server (Worker)", source: snapshot ? "server snapshot" : lastApi ? "recorded events" : "browser",
    state: snapshot ? "healthy" : input.server.kind === "failed" && (input.server.reason === "offline" || input.server.reason === "no-server") ? "unavailable"
      : lastApi && lastApi.outcome === "failure" && lastApi.subsystem === "network" ? "unavailable"
      // Reachable and identified as the Worker: only the Worker has the owner-only snapshot route (it refused because the
      // owner is signed out). A server that answers without that route (the development server, an older Worker) is a
      // NORTHSTAR server, but which one is not verified (found by J124).
      : input.bridge?.available && workerSignedOut ? "healthy" : "not-verified",
    detail: snapshot ? workerName + " answered in " + (input.server.kind === "ok" ? input.server.durationMs : 0) + " ms · version " + (str(snapshot.version) ?? "unknown")
      : input.bridge?.available ? "A NORTHSTAR server answered" + (serverFailure ? "; " + serverFailure.toLowerCase() : "")
      : serverFailure ?? "Not observed",
    observedAt: snapshot ? serverAt : lastApi?.at ?? serverAt,
  });

  // Deployment identity.
  const deployment = snapshot ? obj(snapshot.deployment) : null;
  const versionId = deployment ? str(deployment.versionId) : null;
  rows.push({
    id: "deployment", label: "Worker deployment", source: snapshot ? "server snapshot" : "—",
    state: versionId ? "healthy" : "not-verified",
    detail: versionId ? "Cloudflare version " + versionId.slice(0, 8) + (str(deployment?.timestamp) ? " · deployed " + str(deployment?.timestamp) : "") : snapshot ? "This server does not report a deployment id (local or older Worker)" : "Not observed",
    observedAt: versionId ? serverAt : null,
  });

  // Database.
  const database = snapshot ? obj(snapshot.database) : null;
  const migrations = Array.isArray(database?.migrations) ? database.migrations.map(item => str(obj(item)?.name)).filter((name): name is string => Boolean(name)) : null;
  rows.push({
    id: "database", label: "Database (D1)", source: database ? "server snapshot" : "—",
    state: !database ? "not-verified" : database.reachable === true ? "healthy" : "unavailable",
    detail: !database ? "Not observed (" + (serverFailure ?? "no snapshot") + ")" : database.reachable === true
      ? "Answered in " + (num(database.roundTripMs) ?? "?") + " ms · " + (migrations ? migrations.length + " migrations applied, latest " + (migrations[migrations.length - 1] ?? "none") : "migration list not readable")
      : str(database.error) ?? "The database did not answer",
    observedAt: database ? serverAt : null,
  });

  // Canvas connection (what the server holds) and authentication (what Canvas last answered).
  const canvas = snapshot ? obj(snapshot.canvas) : null;
  const credentialState = canvas ? str(canvas.credentialState) : input.bridge?.credentialState ?? null;
  const canvasMode = canvas ? str(canvas.mode) : input.bridge?.mode ?? null;
  const canvasOff = (canvas && canvas.available === false) || canvasMode === "off" || (input.bridge && !input.bridge.available && !snapshot);
  const lastAuth = latest(events, event => event.code === "canvas.connect");
  // 5.0.5.7: Canvas's own refusal of one course area (403 permission) or a missing area (404) comes after it accepted the
  // credential, so it says nothing about authentication (it made this row degraded after every sync). Anything else counts.
  const lastCanvasRequest = latest(events, event => event.code === "canvas.request" && event.context.classification !== "canvas-permission" && event.context.classification !== "not-found");
  const lastSync = latest(events, event => event.code === "sync.finish" && event.outcome !== "skipped");
  rows.push({
    id: "canvas-connection", label: "Canvas connection", source: canvas ? "server snapshot" : input.bridge ? "Canvas status route" : "—",
    state: canvasOff ? "disabled" : credentialState === "active" ? (lastSync?.outcome === "success" || lastAuth?.outcome === "success" ? "healthy" : "not-verified")
      : credentialState === "invalid" || credentialState === "unreadable" || credentialState === "other-host" ? "unavailable"
      : credentialState === "none" ? "not-verified" : input.bridge?.state === "connected" ? "not-verified" : "not-verified",
    detail: canvasOff ? "Canvas is switched off on this server" + (canvas && str(canvas.reason) ? " (" + str(canvas.reason) + ")" : "")
      : credentialState === "active" ? "A personal token is saved encrypted for " + (canvas ? str(canvas.tenantHost) ?? "the school's Canvas" : "the school's Canvas") + (lastSync?.outcome === "success" ? "; the last synchronization succeeded" : "; no successful Canvas read has been observed on this device yet")
      : credentialState === "none" ? "No Canvas token is saved on the server"
      : credentialState ? "The saved credential is " + credentialState
      : input.bridge?.state ? "Server reports: " + input.bridge.state : "Not observed",
    observedAt: canvas ? serverAt : null,
  });
  rows.push({
    id: "canvas-auth", label: "Canvas authentication", source: lastAuth || lastCanvasRequest ? "recorded events" : "—",
    state: canvasOff ? "disabled" : !lastAuth && !lastCanvasRequest ? "not-verified"
      : (lastCanvasRequest && (!lastAuth || lastCanvasRequest.at >= lastAuth.at) ? lastCanvasRequest : lastAuth)!.outcome === "success" ? "healthy" : "degraded",
    detail: canvasOff ? "Not applicable while Canvas is off" : !lastAuth && !lastCanvasRequest ? "No Canvas request has been observed on this device (the outcome of a saved token is unknown until one runs)"
      : (() => { const event = lastCanvasRequest && (!lastAuth || lastCanvasRequest.at >= lastAuth.at) ? lastCanvasRequest : lastAuth!; return event.message + " · " + age(event.at, now); })(),
    observedAt: (lastCanvasRequest && (!lastAuth || lastCanvasRequest.at >= lastAuth.at) ? lastCanvasRequest : lastAuth)?.at ?? null,
  });

  // Encryption.
  const encryption = canvas ? obj(canvas.encryption) : null;
  const ready = encryption ? encryption.ready === true : input.bridge?.encryptionReady ?? null;
  const generation = encryption ? num(encryption.keyGeneration) : input.bridge?.keyGeneration ?? null;
  const signIn = snapshot ? obj(snapshot.signIn) : null;
  const authMode = canvas ? str(canvas.authMode) : input.bridge?.authMode ?? null;
  rows.push({
    id: "encryption", label: "Credential encryption", source: encryption ? "server snapshot" : input.bridge?.encryptionReady !== undefined && input.bridge?.encryptionReady !== null ? "Canvas status route" : "—",
    state: canvasOff || (authMode && authMode !== "personal-token") ? "disabled" : ready === true ? "healthy" : ready === false ? "unavailable" : "not-verified",
    detail: canvasOff || (authMode && authMode !== "personal-token") ? "Not used: no personal token mode on this server"
      : ready === true ? "AES-256-GCM self-test passed on the server · key generation " + (generation ?? "?") + (encryption?.previousKey === true ? " · previous key kept for rotation" : "") + (signIn ? (signIn.reauthenticatedRecently === true ? " · this sign-in may save a token now" : " · saving a token needs a fresh sign-in (15 min)") : "")
      : ready === false ? "The server's self-test failed or no key is configured: a token cannot be saved" : "Not observed (sign in to the server to check)",
    observedAt: encryption || ready !== null ? serverAt : null,
  });

  // Synchronization.
  // 5.0.5.7: a failed attempt after a successful one keeps the earlier copy (it is still shown): degraded, not unavailable.
  const lastGoodSync = latest(events, event => event.code === "sync.finish" && (event.outcome === "success" || event.outcome === "partial"));
  rows.push({
    id: "sync", label: "Last synchronization", source: lastSync ? "recorded events" : "—",
    state: canvasOff ? "disabled" : !lastSync ? "not-verified" : lastSync.outcome === "success" ? "healthy" : lastSync.outcome === "partial" || lastGoodSync ? "degraded" : "unavailable",
    detail: canvasOff ? "Canvas is off" : !lastSync ? "No synchronization finished while diagnostics were recording" : lastSync.message + " · " + age(lastSync.at, now)
      + (typeof lastSync.durationMs === "number" ? " · took " + seconds(lastSync.durationMs) : "")
      + (lastSync.outcome !== "success" && lastSync.outcome !== "partial" && lastGoodSync ? " · the copy from " + age(lastGoodSync.at, now) + " is kept and shown; it is retried automatically" : ""),
    observedAt: lastSync?.at ?? null,
  });
  const ds = input.dataSource ?? null;
  rows.push({
    id: "data-source", label: "Data shown", source: ds ? "app state" : "—",
    // Areas Canvas does not share are an external limit, not a fault: only scopes that failed to read degrade this row.
    state: !ds ? "not-verified" : ds.kind === "provider" || ds.kind === "demo" || ds.kind === "personal" || (ds.kind === "provider-partial" && ds.failedScopes === 0) ? "healthy" : ds.kind === "provider-empty" ? "not-verified" : "degraded",
    detail: !ds ? "Not observed" : ds.label + " · " + ds.detail + (ds.hiddenDemoRecords ? " · " + ds.hiddenDemoRecords + " demo records hidden (kept)" : ""),
    observedAt: ds ? now.toISOString() : null,
  });
  rows.push({
    id: "background", label: "Background tasks", source: "browser",
    state: canvasOff ? "disabled" : input.syncing ? "healthy" : !lastSync ? "not-verified" : lastSync.outcome === "failure" ? "degraded" : "healthy",
    detail: canvasOff ? "No Canvas background work while Canvas is off" : (input.syncing ? "A synchronization is running now" : "No synchronization running") + (lastSync ? " · the last one finished " + age(lastSync.at, now) + " (" + lastSync.outcome + ")" : " · none observed yet") + " · automatic refresh is checked while NORTHSTAR is open",
    observedAt: input.syncing ? at : lastSync?.at ?? null,
  });

  // Network.
  const recentWindow = now.getTime() - 10 * 60 * 1000;
  const recent = events.filter(event => event.subsystem === "network" && event.outcome === "failure" && Date.parse(event.at) >= recentWindow);
  // 5.0.5.7: a failure the server has answered since is recovered; it no longer degrades the row for ten minutes.
  const answered = input.lastServerAnswerAt ?? "";
  const recentNetworkFailures = recent.filter(event => event.at > answered).length;
  const recovered = recent.length - recentNetworkFailures;
  rows.push({
    id: "network", label: "Network", source: "browser",
    state: input.online === null ? "not-verified" : !input.online ? "unavailable" : recentNetworkFailures > 0 ? "degraded" : "healthy",
    detail: (input.online === null ? "The browser did not report its connection" : !input.online ? "The device reports it is offline" : recentNetworkFailures > 0 ? "Online; " + recentNetworkFailures + " request(s) failed to connect or timed out in the last 10 minutes and the server has not answered since" : "Online; no unrecovered connection failure in the last 10 minutes")
      + (recovered ? " · " + recovered + " earlier failure(s) recovered" : ""),
    observedAt: at,
  });

  // PWA and offline.
  const sw = input.serviceWorker;
  rows.push({
    id: "service-worker", label: "PWA and service worker", source: "browser",
    state: !sw ? "not-verified" : !sw.supported ? "unavailable" : !input.production ? "disabled" : sw.registration === "failed" ? "unavailable" : sw.controlled ? (sw.updateWaiting ? "degraded" : "healthy") : sw.registration === "registered" ? "not-verified" : "not-verified",
    detail: !sw ? "Not observed yet" : !sw.supported ? "This browser has no service worker support" : !input.production ? "Development builds do not register the service worker"
      : sw.registration === "failed" ? "The service worker could not be registered" : sw.controlled ? "This page is served by the service worker" + (sw.updateWaiting ? " · a newer version is waiting (reload to use it)" : "")
      : sw.registration === "registered" ? "Registered; it controls the page after the next reload" : "No registration found",
    observedAt: sw ? at : null,
  });
  rows.push({
    id: "offline", label: "Offline readiness", source: "browser",
    state: !sw || !input.production ? (input.production ? "not-verified" : "disabled") : sw.controlled ? "healthy" : "not-verified",
    detail: (sw?.controlled ? "The app shell can open without a connection; Canvas data shown is the last synchronized copy" : "Not verified: the page is not controlled by the service worker") + " · display: " + input.displayMode,
    observedAt: sw ? at : null,
  });

  // Errors.
  const active = input.errors.filter(group => errorViewOf(group) === "active");
  const acknowledged = input.errors.filter(group => errorViewOf(group) === "acknowledged");
  rows.push({
    id: "errors", label: "Warnings and errors", source: "recorded events",
    state: active.some(group => group.severity === "critical") ? "unavailable" : active.length || acknowledged.length ? "degraded" : "healthy",
    detail: active.length + " active, " + acknowledged.length + " acknowledged, " + input.errors.filter(group => errorViewOf(group) === "recovered").length + " recovered" + (input.errors.some(group => errorViewOf(group) === "dismissed") ? ", some dismissed (still unresolved)" : ""),
    observedAt: at,
  });

  // Performance.
  // 5.0.5.7: individual operations only (start-up, one request, one Canvas read, one unresponsive moment). A whole
  // synchronization is a batch of about 64 deliberately sequential Canvas reads, so its total duration is reported as
  // synchronization telemetry below and on the "Last synchronization" row, never as one slow operation (it made a healthy
  // sync degrade this row). Its individual requests are still recorded and counted here when they are slow.
  const slowOps = events.filter(event => typeof event.durationMs === "number" && event.durationMs > SLOW_OPERATION_MS && !AGGREGATE_DURATIONS.has(event.code) && Date.parse(event.at) >= recentWindow);
  const slow = slowOps.length;
  const slowest = slowOps.reduce<DiagnosticEvent | null>((worst, event) => (!worst || event.durationMs! > worst.durationMs! ? event : worst), null);
  rows.push({
    id: "performance", label: "Performance", source: "recorded events",
    state: !input.settings.performanceMonitoring ? "disabled" : !start || typeof start.durationMs !== "number" ? "not-verified" : start.durationMs > 4000 || slow > 0 ? "degraded" : "healthy",
    detail: !input.settings.performanceMonitoring ? "Performance monitoring is off (Developer Settings)" : (start && typeof start.durationMs === "number" ? "Start-up " + start.durationMs + " ms" : "Start-up time not measured") + " · " + slow + " slow operation(s) (over 5 s) in the last 10 minutes"
      + (slowest ? " (slowest: " + slowest.code + " " + seconds(slowest.durationMs!) + ")" : "")
      + (typeof lastSync?.durationMs === "number" ? " · last full synchronization " + seconds(lastSync.durationMs) + " (synchronization telemetry, not counted)" : ""),
    observedAt: start?.at ?? null,
  });
  return rows;
}

/** The overall state: the worst observed row. Disabled and not-verified rows never make the whole look healthy or broken. */
export function overallHealth(rows: HealthRow[]): { state: HealthState; counts: Record<HealthState, number> } {
  const counts: Record<HealthState, number> = { healthy: 0, degraded: 0, unavailable: 0, "not-verified": 0, disabled: 0 };
  for (const row of rows) counts[row.state] += 1;
  const state: HealthState = counts.unavailable ? "unavailable" : counts.degraded ? "degraded" : counts.healthy && !counts["not-verified"] ? "healthy" : counts.healthy ? "not-verified" : "not-verified";
  return { state, counts };
}
