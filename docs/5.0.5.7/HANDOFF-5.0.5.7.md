# NORTHSTAR 5.0.5.7 — Handoff

## A. Release identity

| | |
|---|---|
| Version | 5.0.5.7 (one phase, one release identity) |
| Qualified commit | `bf2868370899115e3a8040a71f89e88252bc3d7e` (final stabilization; earlier `35bbb77`, `9b38434`, `421db81`) |
| Branch | `development/5.0.5.7-developer-console` (from `e7cd837`; never merged to `main`, never force-pushed) |
| Repository | https://github.com/s0ndvyr/NORTHSTAR-5.0 |
| Build identity | every screen shows `5.0.5.7` and the commit; the ledger fingerprint is in `apps/web/release/app-versions.json` |
| Production | `northstar-505` still serves **5.0.5.6** (`28f840b`), checked 2026-12-10. Nothing in this phase touched it |

## B. Architecture (details: ARCHITECTURE-5.0.5.7.md)

- **One typed event model** (`src/domain/diagnostics.ts`) for the browser and the server: time, severity, subsystem,
  code, correlation id, message, safe context, outcome, duration. One recorder (`diagnostic-hub.ts`) that the app, the
  transport, the sync engine and React's error boundary all use.
- **Redaction before storage**: every event passes `diagnostic-sanitize.ts` when it is recorded, again when it is loaded,
  and again when a report is built (a final scrub that counts anything it removes).
- **Storage**: history in its own IndexedDB database `northstar-5-diagnostics` (bounded: 250/500/1,000 events, 1/7/30
  days, 100 error groups); per-page pending records so nothing is lost at a navigation or crash; settings in one small
  localStorage record. Diagnostics are never a source of academic data.
- **Worker**: `GET /api/northstar/v1/owner/diagnostics` — owner session and app header required; reports Worker name,
  version, environment, deployment id, D1 reachability and migrations, encryption readiness, Canvas state and recent
  audit outcomes; never a secret value.
- **Canvas tracing**: each connection check or read gets one correlation id, carried from the browser to the Worker
  and back. The browser records when it started and how it ended; the server records every Canvas request it made as
  a stage (`validate` or `read`, resource, GET, status, classification, edge evidence such as content type and
  Cloudflare markers, which User-Agent kind was sent, duration) and returns that safe diagnosis to the browser, where
  the Connection Inspector shows it. A request refused before Canvas (host, session, CSRF, reauthentication) ends with
  NORTHSTAR's own error and no Canvas stage. The body is never kept.

## C. Files changed (from `e7cd837`)

New: `src/diagnostics/{DeveloperConsole.tsx, DiagnosticErrorBoundary.tsx, instrumentation.ts}`,
`src/developer-console.css`, `src/domain/{diagnostics, diagnostic-sanitize, diagnostic-store, diagnostic-storage,
diagnostic-hub, diagnostic-report, system-health, canvas-response-classification}.ts` and their tests,
`server/bff/canvas-diagnostics.test.ts`, `e2e/developer-console.pw.mjs`, Worker `test/diagnostics.test.ts`,
`test/preview.test.ts`, `scripts/preview-config.mjs`, `.github/workflows/northstar-preview-deploy.yml`,
`docs/5.0.5.7/*`.

Modified: `App.tsx`, `main.tsx` (routes, entry points, boundary, instrumentation); `DashboardStudio.tsx` (shortcut);
`ProviderViews.tsx`, `useProviderStore.ts`, `provider-transport.ts`, `bff-contract.ts` (Canvas inspector link, trace,
events); `server/bff/handler.ts`, `config.ts` (restricted User-Agent, classification, trace); fixtures (edge scenarios);
`personal-token.pw.mjs` (J132, J133); bundle budget files (D-5057-01/01b); `check-architecture.mjs` (new persistence
owner); `vite.config.ts` (minifier options); Worker `src/index.ts`, `src/env.ts`, `wrangler.jsonc` (diagnostics route,
version-metadata binding, environment name), `cf-workers-snapshot.mjs`, `live-check.mjs`, `deploy-guard.mjs`,
`local-qualification-server.sh` (target either Worker, never another); version files; `.gitignore`;
persistence inventory §16. Nothing removed.

## D. Feature completion

| Section | Implemented | Locally tested | GitHub qualified | Verified against a real service |
|---|---|---|---|---|
| System Monitor | yes | yes | yes | not yet (preview) |
| Diagnostic Console | yes | yes | yes | not yet (preview) |
| Connection Inspector | yes | yes (simulated Canvas) | yes | **not yet: real Canvas** |
| Error Center | yes | yes | yes | not yet (preview) |
| Developer Settings | yes | yes | yes | not yet (preview) |
| Diagnostic Export | yes | yes | yes | not yet (preview) |

Both entry points (dashboard *Diagnostics* chip, Settings › Advanced) open the same console (J123).

## E. Canvas investigation

- **What was wrong (most likely)**: 5.0.5.6's server called Canvas without a browser User-Agent; the 4.x bridge always
  sent one. A request without it was refused with 403 at `nnps.instructure.com`'s edge, and 5.0.5.6 reported every 403 as
  a Canvas permission problem without recording what answered.
- **Evidence**: the 4.x-vs-5.0.5.6 investigation (`docs/5.0.5.4/INVESTIGATION-CANVAS-403-4X-VS-5.0.5.6.md`). It is
  strong but **not proven against the owner's real account** until a real attempt is recorded.
- **What changed**: the browser's own User-Agent is forwarded to the configured Canvas origin only (fixed fallback when
  none; never to other hosts; never other client headers); 403s are classified from evidence (Canvas JSON permission,
  Canvas authentication, HTML block page, network security edge, unknown); every stage is traced and shown in the
  Connection Inspector; messages no longer blame the token for an edge block.
- **Tests**: 13 server tests with a negative control (5 fail without the fix), classification unit tests, J132 (edge
  block explained, nothing saved, token absent from the report) and J133 (edge requiring a browser UA accepts the token).
- **Still needs the owner**: one real connection attempt through the preview and the diagnostic report.

## F. Security verification

Sanitizer (20 tests: tokens, bearer/basic, JWT, key=value and JSON secrets, NORTHSTAR and `__Host-` cookies, e-mail,
URL queries, high-entropy strings, nested values, error messages, bounds, idempotence); report export re-scrub (a
smuggled secret is still removed); J126 (a secret thrown in an error is absent from the clipboard report and from
storage); User-Agent only to the Canvas origin; owner-only diagnostics endpoint (refused without session or app header);
no new public endpoint, proxy, destination or header passthrough; the 12-resource GET-only allowlist, encryption,
CSRF and reauthentication unchanged and still covered by the existing adversarial tests (all passing).

## G. Testing evidence

See TEST-EVIDENCE-5.0.5.7.md. Local `qualify.sh` on `421db81`: **ALL STEPS PASSED**. GitHub run
[48549923758](https://github.com/s0ndvyr/NORTHSTAR-5.0/actions/runs/48549923758): qualification **success**; the
approval check failed closed because the `northstar-preview` environment does not exist yet; nothing deployed.

## H. Preview instructions

PREVIEW-AND-OWNER-TESTING-5.0.5.7.md. Address once deployed: https://northstar-preview.s0ndvyr.workers.dev (separate
Worker, database and keys; not deployed yet). The token is entered only in the preview's own Canvas page.

## H2. Data-source integrity (after the first preview)

See DATA-SOURCE-INTEGRITY-5.0.5.7.md. Demo fixtures are now hidden by stored provenance whenever Canvas records exist,
and nothing is deleted. The label is derived from the records actually shown. Course areas Canvas does not share are reported as
"not shared". The provider store recovers from a closed IndexedDB connection. Qualified locally and in GitHub run 48634985171.

## H3. Final stabilization (owner report NSR-20261210-hxh224)

See STABILIZATION-5.0.5.7.md. Dropped connections are retried. A sync that read nothing is retried in minutes, not after 30.
Files/Pages areas the school does not share are "restricted": not failures, re-checked daily, an accepted external
limitation. Health rows no longer stay degraded after recovery. Qualified locally and in GitHub run 48663417774.

## I. Outstanding

| Item | Category |
|---|---|
| All six sections, instrumentation, Canvas tracing, User-Agent fix | Locally tested and GitHub qualified (simulated Canvas, emulated iPad) |
| Preview deployment | Implemented; dry-run and tests pass; **not deployed** (owner set-up and approval) |
| Real Canvas connection | **Not verified** |
| Physical iPad | **Not verified** (emulation only) |
| Production 5.0.5.7 | **Not deployed; not authorized** |
| Two tabs writing the history at the same time can overwrite each other's latest events (last writer wins; errors are written at once, so the window is small) | Known limitation |
