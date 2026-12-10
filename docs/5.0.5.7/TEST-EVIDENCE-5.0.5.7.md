# NORTHSTAR 5.0.5.7 — Test evidence

Every number below comes from a run on the commit named; nothing is estimated or carried over. Simulated tests use
NORTHSTAR's local Canvas fixture (`server/fixtures/fixture-canvas.ts`) and never a real token. **Nothing here is evidence
from the real `nnps.instructure.com` or from a physical iPad.**

## 0c. Latest: commit `bf2868370899115e3a8040a71f89e88252bc3d7e` (final stabilization, D-5057-07)

Local `qualify.sh` on a clean tree: `RESULT: ALL STEPS PASSED for commit bf2868370899115e3a8040a71f89e88252bc3d7e tree
bcb87430c220118700029b276e0c4ead2f233531`. That is 28 steps: 674/674 unit tests (adds `sync-reliability.test.ts` 7, schedule backoff 1,
health 5), 108/108 Worker tests, browser 130 + 2 skipped (default), 131 + 1 (CSP), 128 + 4 (O-2 gate closed), and 12 Worker
journeys. J141 is the new journey in each build. JS raw 883.73/890, JS gzip 258.41/262 KiB.
GitHub run [48663417774](https://github.com/s0ndvyr/NORTHSTAR-5.0/actions/runs/48663417774): qualification **success**,
approval check **success**, preview deployment **waiting for the owner**.
Negative controls on the previous code:
- all 7 sync tests and the backoff test fail;
- 4 of the 5 health tests fail;
- J141 fails on the previous build.

## 0b. Commit `35bbb77b8084c0a35dab6ae7423bc3c6c2b0d58f` (data-source integrity, D-5057-06 and D-5057-01c)

Implementation in `c89fc3a`, budget fit in `35bbb77`. Local `qualify.sh` on a clean tree: `RESULT: ALL STEPS PASSED for
commit 35bbb77b8084c0a35dab6ae7423bc3c6c2b0d58f tree 277c2c36e374857b816d4654623287ffc8e70872`. That is 28 steps: 661/661
unit tests, 108/108 Worker tests, and browser 129 passed + 2 skipped (default), 130 + 1 (CSP), 127 + 4 (O-2 gate closed),
plus 12 Worker journeys. Bundle: JS raw 882.23/890, JS gzip 257.93/262, CSS raw 134.16/135, CSS gzip 23.95/30, total gzip
281.88/300 KiB. The 6 extra journeys in each build are J135–J140.
GitHub run [48634985171](https://github.com/s0ndvyr/NORTHSTAR-5.0/actions/runs/48634985171): qualification **success**,
approval check **success**, preview deployment **waiting for the owner**.
`c89fc3a` alone failed the bundle budget (884.29/880) locally and in GitHub run 48630078132. Nothing was deployed.
Negative controls: filter off → 6/9 data-source unit tests and J135–J140 fail; old provider-store code → 5/5 store tests fail.

## 0a. Commit `9b384341c500849c5fd8edd17b26719b9561fe29` (connection-safe journey fixture)

Local `qualify.sh` on a clean tree: `RESULT: ALL STEPS PASSED for commit 9b384341c500849c5fd8edd17b26719b9561fe29 tree e7daf08cda0715732a5baef3fc2c06741f4cadc6`
— 28 steps; 646/646 unit (62 files, incl. the new guard), 108/108 Worker, browser 123 passed + 2 skipped (default),
124 + 1 (CSP), 121 + 4 (O-2 gate closed), 12 Worker journeys.
GitHub run [48590685817](https://github.com/s0ndvyr/NORTHSTAR-5.0/actions/runs/48590685817): qualification **success**
(same counts), approval check **success**; deployment pending (queued behind run 48580621988's deployment, which waits for
the owner). Also: O-2 closed build, simulated-provider project with `--repeat-each=3`: 84 passed, 0 failed.

## 0. Commit `5e812752d0f6080e3226ba8c866c33322a5f90e0` (test fix)

Local `qualify.sh`: `RESULT: ALL STEPS PASSED for commit 5e812752d0f6080e3226ba8c866c33322a5f90e0 tree cf86d370fda4d12e79b2c9f4ff137e101a3b1c20`
(28 steps; 644/644 unit, 108/108 Worker, browser 123 + 124 + 121 passed with 2 / 1 / 4 build-variant skips, 12 Worker
journeys). The Worker suite alone also passed 108/108 three consecutive times.

## 1. Full local qualification — commit `421db81b1c3c515f4e7838dd190708f88ff80348`

Command: `bash apps/web/scripts/qualify.sh` on a clean tree (Node 22, as CI). Finished 2026-12-10T13:06:15Z.
Result line: `RESULT: ALL STEPS PASSED for commit 421db81b1c3c515f4e7838dd190708f88ff80348 tree a904a0ace936326b2baf8731955e19c19582b170`.

| Step | Result |
|---|---|
| Node 22; ignored outputs; clean tree before | pass |
| Install from lockfile; typecheck (`tsc -b`) | pass |
| Architecture, persistence-boundary and scope guard | pass (88 source files, 11 server files, 16 persistent names) |
| Application version consistency (5.0.5.7 ledger) | pass |
| Qualification tooling self-test | pass (26/26, the tool's own checks, not the product) |
| Production dependency audit | pass |
| Domain tests (Vitest) | **644 passed / 644**, 61 files |
| Production build; bundle budget | pass — JS raw 875.30/880, JS gzip 255.69/262, CSS raw 134.16/135, CSS gzip 23.95/30, total gzip 279.63/300 KiB |
| Browser qualification, default build | **123 passed, 2 skipped** (the CSP journey without a policy; the O-2 closed-gate journey) |
| Worker: install, typecheck, audit | pass |
| Worker: D1 migrations 0001–0003 on an empty **local** database | pass |
| Worker: `wrangler deploy --dry-run` (nothing uploaded) | pass |
| Worker: tests in the local Cloudflare runtime | **108 passed / 108**, 6 files |
| Worker: browser journeys served by the Worker | **12 passed** |
| Build with the opt-in CSP; browser qualification with CSP enforced | **124 passed, 1 skipped** |
| O-2 verification build; browser qualification with the gate closed | **121 passed, 4 skipped** (journeys that need an open gate) |
| Clean tree after qualification | pass |

Skips are the existing build-variant gates; no test was skipped, deleted or weakened to pass.

## 2. GitHub Actions

| Run | Commit | Result |
|---|---|---|
| [48540799527](https://github.com/s0ndvyr/NORTHSTAR-5.0/actions/runs/48540799527) | `a9a0476` | **failure**: J78 and J105 failed in all three builds (defects 7 and 8 below) |
| [48547098106](https://github.com/s0ndvyr/NORTHSTAR-5.0/actions/runs/48547098106) | `b918160` | **failure**: Worker typecheck (defect 10) |
| [48549923758](https://github.com/s0ndvyr/NORTHSTAR-5.0/actions/runs/48549923758) | `421db81` | attempts 1–3: qualification **success**, approval check failed closed (environment missing, then without Required reviewers); attempt 4: qualification **failure**, one Worker test `Body is unusable` (defect 11); attempt 5 started 15:34 by the owner |
| [48580621988](https://github.com/s0ndvyr/NORTHSTAR-5.0/actions/runs/48580621988) | `5e81275` | attempt 1 cancelled by GitHub (concurrency); attempt 2: qualification **success**, approval check **success**, deployment **waiting for the owner** |
| [48590685817](https://github.com/s0ndvyr/NORTHSTAR-5.0/actions/runs/48590685817) | `9b38434` | qualification **success**, approval check **success**, deployment pending behind 48580621988 |

In each run the approval check and the deployment are skipped when qualification fails. No run deployed anything.

## 3. New 5.0.5.7 tests

| Area | Tests |
|---|---|
| Sanitizer (`diagnostic-sanitize.test.ts`) | 20: bearer/basic headers, `Authorization`/`Cookie`/`Set-Cookie` keys, `northstar_` and `__Host-` cookies, key=value secrets, URL query strings, long high-entropy strings, Canvas-style `1234~…` tokens, nested objects, arrays, error messages, depth/size bounds, idempotence; SHAs and UUIDs kept |
| Response classification (`canvas-response-classification.test.ts`) | 6: 2xx/3xx; Canvas's own JSON refusals vs everything else that answers 403 (HTML block pages, Cloudflare markers); 401 rejected credential; 429 and Canvas's rate-limit 403 as throttling; 404, server errors and an edge's own 5xx; the body is never kept. Network failures and timeouts are covered by the transport tests |
| Store, hub, persistence (`diagnostic-store.test.ts`) | 15: verbosity and switches, error grouping and recurrence, acknowledge/dismiss never mark fixed, recovery, retention, asynchronous load without overwriting, pending records, urgent error writes, merge once by id, clear before load, storage full |
| Health (`system-health.test.ts`) | 8: missing data is never *Healthy*; a saved token is not a healthy connection and *configured* encryption is not *ready*; Canvas healthy only after an observed read; a server is *Healthy* only when identified as the Worker; failures *Unavailable*; Canvas off is *Disabled*; a dirty build is not healthy |
| Report (`diagnostic-report.test.ts`) | 5: full report structure; a secret smuggled past the recorder is still not exported; Canvas/subsystem/error/selected scopes; size limit; report ids |
| Transport (`provider-transport-diagnostics.test.ts`) | 5: a new correlation id per request; Canvas reads recorded without query values; token-save stages recorded without the token; network failure and timeout as network events; the owner snapshot sanitized on receipt |
| Server (`server/bff/canvas-diagnostics.test.ts`) | 13: browser User-Agent to the Canvas origin only and never elsewhere, fallback UA, no client-controlled headers, per-stage trace, 403 classes, edge scenarios |
| Worker (`test/diagnostics.test.ts`, `test/preview.test.ts`) | `/owner/diagnostics` is refused without an owner session and without the app header; it reports Worker, database, migrations, encryption and Canvas state without any secret; the preview Worker reports its own name; the preview config refuses the production Worker, database and address |
| Journeys J123–J131 (`e2e/developer-console.pw.mjs`, iPad 1194×834, touch) | both entry points; health honesty; failed request → event → error → acknowledge/dismiss/recovered; full report via clipboard with a secret thrown in an error absent from the report and from storage; clipboard refused → selected text + download; settings persist and really change recording; inspector without Canvas; 44 px targets, no horizontal scroll, reduced motion; a crashing screen contained and recorded, route templates without ids |
| Journeys J132–J133 (`e2e/personal-token.pw.mjs`) | an HTML block before Canvas is explained as such, nothing saved, token absent from the report; an edge that needs a browser User-Agent accepts the forwarded one and the token is saved |

**Negative control (User-Agent fix):** with the one line that sets the browser User-Agent for the Canvas origin removed
from `server/bff/handler.ts`, 5 of the 13 server diagnostics tests fail; restored, 13/13 pass.

## 4. Defects found by the new tests and fixed in 5.0.5.7

1. Developer Console re-requested the server snapshot in a loop (provider object identity) — fixed with refs.
2. The Worker row read *Healthy* when any server answered (the simulated BFF) — now only when identified as the Worker.
3. Redaction was not idempotent (`[redacted]]]`) — fixed.
4. *Network diagnostics* off did not cover Worker/Canvas API requests — fixed.
5. An error group did not recover when the success event was below the recording threshold — fixed.
6. Three console controls were below 44 px — fixed.
7. The dashboard shortcut reused the `dash-fresh` class (J78 strict-mode clash) — own class.
8. History in localStorage changed J105's whole-localStorage comparison and, worse, competed with academic data for
   the localStorage quota (J69) — history moved to its own IndexedDB database (D-5057-05).
9. After the move, an error or route change just before a navigation or crash could be lost (J125, J126, J131) — per-page
   pending records, immediate error writes, explicit transaction commit.
10. Worker `env.ts` redeclared two generated bindings as optional (Worker typecheck) — removed.
11. Intermittent (GitHub attempt 4 only): the encryption-preflight test helper `statusWith` left the signed-out response's
    body unread across two further requests and never read the login response's body. Miniflare requires bodies to be
    read at once (`MINIFLARE_ASSERT_BODIES_CONSUMED=true` flagged both: 8 errors before, 0 after). Fixed in `5e81275`
    (test only; assertions, configuration and product code unchanged). Other Worker tests leave status-only bodies
    unread; none reads a body late, so none can fail this way, and they were left unchanged.
12. Intermittent (GitHub 48549923758 attempt 5, O-2 build): J68's first request, `POST /simulated/scenario`, failed with
    `socket hang up`. Playwright sends all `page.request` calls of a worker through one keep-alive agent without an idle
    timeout (Node ignores the server's `Keep-Alive: timeout=5` hint when the agent has no timeout), so journeys reuse each
    other's connections (verified: 0 new connections for three later contexts); the preview server closes idle ones after
    5 s, and J68 reused the socket J64 left about 6 s earlier. Not reproduced locally (a timing race; the trace artifact
    could not be downloaded from this environment). Fixed in `9b38434`: `e2e/fixtures.mjs` sends every `page.request`
    with `Connection: close` (verified: each request on its own connection), the nine journey files using `page.request`
    import it, and `scripts/e2e-fixtures.test.mjs` enforces that (negative control: it fails when a file reverts).
    No assertion, journey, server or product file changed.

## 5. Not tested here

- The real `nnps.instructure.com` (needs the owner's token, entered only in the preview's own page).
- A physical iPad (all iPad checks are Chromium emulation at 1194×834 with touch).
- The preview deployment itself (needs the owner's GitHub environment and approval).
