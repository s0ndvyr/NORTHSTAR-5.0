# NORTHSTAR 5.0.5.7 — Developer Console and diagnostics architecture

Release: 5.0.5.7 (one phase). Baseline: production 5.0.5.6, commit `28f840b1d20289cc63c977463322487bac0352ac`
(branch `claude/northstar-5-0-1-impl-re525z`). Development branch: `development/5.0.5.7-developer-console`.
Production is not deployed, migrated or reconfigured by this phase.

## 1. Stage A audit (verified 2026-12-10)

| Item | Finding |
|---|---|
| Repository | `s0ndvyr/NORTHSTAR-5.0` (local remote still named NORTHSTAR-2.0; GitHub redirects). |
| Baseline | `28f840b` is an ancestor of the 5.0.x branch HEAD `e7cd837` (two docs-only commits after it, `c6fdc04`, `e7cd837`). |
| `main` discrepancy | `main` is `82017f4` (2026-11-24, the 4.4 line). It does **not** contain any 5.0.x work; 5.0.x has only ever lived on `claude/northstar-5-0-1-impl-re525z`, which the deploy workflow deploys from. Nothing to repair; `main` is not touched. |
| Why a new branch | A push of app code to the 5.0.x branch starts the production deploy workflow (it waits for approval). 5.0.5.7 must not become a production candidate, so it is developed on `development/5.0.5.7-developer-console`, which the production workflow does not watch. |
| Existing logging | Server: `SafeLogEvent` → Worker `audit_events` (D1, 90-day retention, owner-only `/owner/audit`). Client: none (no event log, no error boundary, no global error handlers). |
| Network boundary | `src/domain/provider-transport.ts` is the only network client (architecture guard NS-SEC-001/002). Diagnostics use it. |
| Persistence boundary | Only listed modules may touch storage (NS-MIG-004); the new diagnostics storage module is added to that list and to the persistence inventory. |
| Bundle | JS raw 792.6/800 KiB, CSS raw 121.6/125 KiB before this phase. Owner amendment D-5057-01: 880 / 135 (gzip budgets unchanged). |
| Canvas defect | 5.0.5.6 sends no User-Agent to Canvas and classifies any 403 as a Canvas permission refusal (docs/5.0.5.4/INVESTIGATION-CANVAS-403-4X-VS-5.0.5.6.md). |

## 2. Diagnostic event model (one model, client and server)

`src/domain/diagnostics.ts` (framework-free; the Worker imports the same module):

- `DiagnosticEvent { id, at, source: client|server, severity: debug|info|warning|error|critical, subsystem, code,
  trace?, message, outcome?: success|failure|partial|skipped|unknown, durationMs?, context, recoveryKey? }`.
- Subsystems: `app, navigation, react, canvas-auth, canvas-sync, worker, api, database, encryption, storage,
  background, pwa, network, performance, security`.
- `code` is a stable dotted identifier (`canvas.request`, `api.request`, `sync.run`, `react.render-error`, …).
- `trace` correlates one user action across browser → Worker → Canvas: the transport creates it, sends it as
  `x-northstar-trace`, the Worker validates it (`^[A-Za-z0-9_-]{8,40}$`, otherwise generates one), records it in every
  server event and returns it in the response header and in Canvas `diagnosis` objects.

## 3. Sanitization (before anything is stored, displayed or exported)

`src/domain/diagnostic-sanitize.ts` is the single sanitizer. Every event passes `sanitizeEvent` when it is recorded; storage
re-sanitizes what it loads; export sanitizes the finished report again. Rules: sensitive keys (token, secret, password,
passphrase, cookie, authorization, credential, envelope, cipher, signature, session, private, api key) lose their value;
text loses bearer values, Canvas token shapes (`<digits>~<chars>`), JWTs, `key=value` secrets, cookies, e-mail addresses,
URL query strings and long mixed-case high-entropy strings; depth, key count, array length and string length are
bounded. Commit SHAs and UUIDs (lowercase hex) survive so the report stays useful.

## 4. Storage, retention, settings

- Client events and error groups: their own IndexedDB database `northstar-5-diagnostics` (store `history`, record
  `state`), so diagnostics never compete with academic data for the small localStorage quota (D-5057-05). Nothing is
  written to the history until it has loaded: until then each page writes only its own events to its own record in a
  `pending` store, and the next page to load merges them (once each, by event id) and deletes them in the same
  transaction. Errors and critical events are written at once, others after about 750 ms, so an error just before a
  navigation or crash is not lost. A full or blocked database keeps the history in memory and the console says so. Settings: `localStorage["northstar-5-developer-settings-v1"]`, written only when a setting changes (owner
  module `src/domain/diagnostic-storage.ts`).
- Bounded by `maxEvents` (250/500/1000, default 500), `retentionDays` (1/7/30, default 7) and 100 error groups.
- Settings: verbosity basic (warning+), standard (info+), detailed (debug+); toggles for Canvas, network, sync and
  performance diagnostics; live monitoring; export preferences. Error and critical events and the `security`
  subsystem are always recorded; the server audit log is not affected by any client setting.
- If storage fails (quota, private mode) diagnostics continue in memory and the System Monitor says so.
- The diagnostic system never stores academic content, Canvas records, request or response bodies.

## 5. Server diagnostics (Worker)

- Canvas requests: `src/domain/canvas-response-classification.ts` classifies every Canvas answer from status, content
  type, edge headers (`cf-ray`, `cf-mitigated`, `server`), Canvas application headers (`x-request-context-id`,
  `x-canvas-meta`) and at most 4 KiB of the body (read only to classify; never stored): `ok`, `credential-rejected`,
  `canvas-authentication`, `canvas-permission`, `upstream-html-block`, `proxy-security-block`, `throttled`, `redirect`,
  `not-found`, `canvas-server-error`, `unexpected-content`, `timeout`, `network`, `unknown`. Only a fixed vocabulary
  key of a Canvas JSON error and a sanitized HTML `<title>` (≤ 80 chars) are kept.
- Every Canvas request is a trace stage `{ stage, resource, method: GET, status, contentType, classification, edge,
  canvasHeaders, durationMs, summary }`, logged as a `SafeLogEvent` with the trace, written to `audit_events`
  (event `canvas-request`; no migration needed) and returned to the browser in `diagnosis` on credential and read errors.
- `GET /api/northstar/v1/owner/diagnostics` (owner session + app header; no public access): Worker name, version,
  environment, deployment version id (Cloudflare version metadata when bound), D1 round-trip and applied migrations,
  Canvas mode, auth mode, gate, tenant host, credential state (never the token), encryption readiness and recent server
  events (audit rows, already secret-free). It reads; it changes nothing.

## 6. Canvas User-Agent (owner-approved restricted behaviour)

Requests to the configured Canvas origin only carry the requesting browser's User-Agent (printable ASCII, ≤ 256
chars), or `NORTHSTAR-bff/5.0` when there is none. The header is never sent to any other host and never taken from any
other client-controlled header. `upstream()` adds it only when the URL's origin equals `config.tenantOrigin`.

## 7. Client

- `src/domain/diagnostic-store.ts`: pure reducer (record, filter, retention, error grouping, lifecycle
  acknowledged / dismissed / recovered / unresolved). Dismissal hides; it never marks a problem fixed; only a later
  success with the same `recoveryKey` marks it recovered, and a new occurrence re-opens it.
- `src/domain/diagnostic-hub.ts`: the in-page singleton the rest of the app records into (no React dependency).
- `src/domain/diagnostic-report.ts`: full, Canvas, subsystem, error and event-selection reports: a human summary
  followed by JSON, sanitized again as a whole.
- `src/domain/system-health.ts`: the System Monitor rows. A row is Healthy only from a positive observation; no data is
  "Not verified".
- `src/diagnostics/`: instrumentation (startup, window errors and unhandled rejections, navigation, online/offline,
  service-worker lifecycle, navigation timing), the React error boundary, the console UI and its hook.
- Entry points: Settings › Advanced › Developer Console, and the compact dashboard quick-access button, both opening
  `/settings/developer`.

## 8. Failure behaviour

All recording is wrapped: a diagnostics failure never throws into the app. The console renders unavailable states for
anything it cannot observe (no Worker on this host, owner not signed in, endpoint missing, storage unavailable).
