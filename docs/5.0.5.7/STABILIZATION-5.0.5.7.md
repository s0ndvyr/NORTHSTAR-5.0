# NORTHSTAR 5.0.5.7 — Final stabilization

Trigger: the owner's preview diagnostic report **NSR-20261210-hxh224** (5.0.5.7, commit `35bbb77`, Worker `northstar-preview`,
Cloudflare deployment `ef0bfed2`).
- Health: 11 healthy, 5 degraded, 1 unavailable.
- Canvas: last successful sync 49/64 scopes; Files HTTP 403; Pages HTTP 404.
- The latest automatic sync was `waiting-for-network`, 0/1 resources, after `GET /provider/read (profile)` failed to connect (TypeError, about 901 ms).
- One historical unresolved `sync.storage` error.

Fix commit: `bf28683`. No migration, no allowlist change, no Worker change, no change to encryption, token handling,
redaction, CSRF or reauthentication.

## 1. Defects and root causes

| # | What the owner saw | Root cause (code) | Fix |
|---|---|---|---|
| S1 | Automatic sync `waiting-for-network`, 0/1 resources, profile read "failed to connect" | `requestWithRetry` (`src/domain/provider-sync.ts`) retried only 5xx, timeouts and 429. A request that threw (Safari's `TypeError: Load failed`, typical when iPadOS wakes a backgrounded page and the radio is not ready yet) ended the whole run at the first attempt, before any data was read. | While the device reports it is online, a request that cannot connect is retried with the existing bounded, jittered backoff (3 attempts, 1 s then 2 s). Offline it still stops at once and queues a refresh for reconnect. |
| S2 | The sync stayed failed for a long time after the blip | `autoRefreshDue` (`src/domain/provider-store.ts`) counted any finished run as an attempt, so a run that read nothing waited the full 30-minute interval. The browser's `online` event does not fire when the device never reported itself offline, so nothing else retried. | A run that did not read the data (failed, waiting-for-network, retry-scheduled, cancelled when the page was hidden) is retried after 1, 2, 4, 8 … minutes, never later than the configured interval and never in a tight loop. A succeeded or partial run resets the backoff. |
| S3 | Every sync "partial"; Files and Pages asked again on every run | A 403 or 404 on one area of a listed course counted as a failed scope, so every run was `partial`. Automatic runs re-requested the refused areas every 30 minutes. | Such an area is now *restricted*, not failed (`isRestrictedCheckpoint`). The run succeeds and the area is counted in the new optional `run.scopesRestricted`. Automatic runs ask a restricted area again at most once a day (`RESTRICTED_RECHECK_MS`); every manual refresh asks again; when the school turns the area on, the next check reads it. |
| S4 | Historical `sync.storage` "unresolved" forever | An error group recovers when a later event with the same recovery key succeeds. Because of S3 every run finished `partial`, never `success`, so the group could never recover. The storage fault itself was diagnosed and fixed earlier (closed iPadOS connection, cached failed open, misattributed application errors; DATA-SOURCE-INTEGRITY §5). | With S3 fixed, the next succeeded run recovers it. Nothing was deleted or reset. |
| S5 | Canvas authentication degraded | The row used the latest Canvas request of any kind. A Files 403 or Pages 404, which comes after Canvas has accepted the credential, made it degraded after every sync. | The row now looks only at answers that speak to the credential. An area-level 403 (`canvas-permission`) or 404 (`not-found`) is ignored there. A 401 or a block before Canvas still degrades it. |
| S6 | Network degraded although later requests worked | The row counted every connection failure of the last 10 minutes. | A failure that the server has answered since is shown as recovered, and the row is healthy. |
| S7 | Last synchronization unavailable after one failed attempt | Any non-success made the row unavailable, even with a good copy on screen. | A failed attempt after a successful sync is *degraded*, and the row says the earlier copy is kept and retried automatically. Unavailable is kept for "never synchronized". |
| S8 | Data shown degraded | Areas Canvas does not share made the row degraded permanently. | Healthy when the only gap is restricted areas; degraded when a scope actually failed to read, or the data is cached. The label still says `CANVAS DATA · PARTIAL SYNC` with "Not shared by Canvas: Files in N, Pages in M", because the coverage really is partial. |

The background-tasks and warnings-and-errors rows followed from S1, S2 and S4 and needed no separate change.

## 2. Files and Pages: what the requests are

- Files: `GET /api/v1/courses/:id/files?per_page=50`. Pages: `GET /api/v1/courses/:id/pages?per_page=50`. Both are
  Canvas's documented list endpoints (`server/bff/canvas-allowlist.ts`). The course id comes from Canvas's own course
  list and is URL-encoded. The same requests succeed for other courses in the same run (49 of 64 scopes), so the route
  and API version are not wrong.
- Files 403: classified `canvas-permission` in the owner's report, which the Worker assigns only to a 403 that is Canvas's own JSON refusal, not a block page.
  The school does not let students list the Files area of those courses. **Accepted external limitation.** NORTHSTAR
  cannot and must not work around it.
- Pages 404: Canvas returns 404 for the pages list when a course has Pages turned off. The 5.0.5.7 classification
  records the evidence key `feature-disabled` when Canvas says so. **Accepted external limitation.** Since S3 it is
  reported as "not shared", not as a failure.
- Invalid credential vs permission: 401 stops the run and asks to reconnect (cached data kept); a 403 on one area does
  not (test (3)).

## 3. Data safety

- No IndexedDB, D1, browser storage, Canvas record, personal record or credential is deleted or reset. No migration.
  `scopesRestricted` is an optional field, and older stored runs without it read as 0.
- A failed attempt never removes records, never marks them missing and is never counted as a success. The retry
  deduplicates by Canvas identity (test (5)(6)).
- The 33 hidden demo records stay stored and hidden behind Canvas records (D-5057-06 unchanged).

## 4. Tests

| Owner item | Test |
|---|---|
| 1 Files 403 | `sync-reliability.test.ts` (1)(2)(7) and the restricted-recheck test; classification unit tests |
| 2 Pages 404 | same, with the `pages-disabled` fixture; `feature-disabled` classification test |
| 3 Invalid token vs permission | `sync-reliability.test.ts` (3); J112, J114; classification tests |
| 4 Temporary network failure and automatic recovery | (4) retry and its offline negative control; schedule backoff test; J141 (dropped connection in the browser) |
| 5 Failed sync keeps the previous copy | (5)(6); health test (5)(13) |
| 6 Retry without duplicates | (5)(6); existing idempotence test |
| 7 Partial sync with unavailable optional resources | (1)(2)(7); G7–G8; J137 |
| 8–9 IndexedDB read/write failures, abort and recovery | `provider-persistence.test.ts` (5 tests) |
| 10 Concurrent sync prevention | (10); existing lease tests D2 |
| 11 Safari/iPad storage | `provider-persistence.test.ts` (iPadOS `onclose` reopen; failed open not cached) |
| 12 Background task recovery | schedule backoff test (cancelled and waiting-for-network runs retried); J141 |
| 13 Accurate health | 5 new `system-health.test.ts` tests; J140, J141 |
| 14 Canvas/demo separation | J135–J140; data-source unit tests |
| 15 Encryption and credential isolation | Worker suite (108); J111–J116, J132–J133 (unchanged and passing) |

Negative controls:
- Against the previous sync code, all 7 new sync tests and the backoff test fail. Tests (3) and (10) fail only because the old code called restricted-area runs "partial"; they mainly guard existing behaviour.
- Against the previous health code, 4 of the 5 new health tests fail. The storage-recovery test passes there, because the recovery mechanism existed and S3 was what blocked it.
- Against the previous build, J141 fails.

## 5. Qualification

Local `qualify.sh` on a clean tree: `RESULT: ALL STEPS PASSED for commit bf2868370899115e3a8040a71f89e88252bc3d7e tree
bcb87430c220118700029b276e0c4ead2f233531`. That is 28 steps: 674/674 unit tests and 108/108 Worker tests. Browser: 130 passed + 2
skipped (default build), 131 + 1 (CSP), 128 + 4 (O-2 gate closed), plus 12 Worker journeys. JS raw 883.73/890 KiB,
JS gzip 258.41/262 KiB.
GitHub run [48663417774](https://github.com/s0ndvyr/NORTHSTAR-5.0/actions/runs/48663417774): qualification **success**,
approval check **success**, preview deployment **waiting for the owner**.

## 6. Real Canvas verification

Not done yet: it needs the owner's preview deployment approval and the owner's own check on the iPad.

## 7. Accepted external limitations

- Files areas the school does not share with students (403 `canvas-permission`).
- Pages areas turned off in some courses (404).
- Both are reported as "not shared by Canvas", never filled with demo data, and checked again daily and on every manual refresh.


## Closure (2026-12-11)

- Performance correction `1f3be7c`. The local qualification passed all 28 steps: 679 unit tests, 108 Worker tests, browser 130 + 2 skipped, 131 + 1 and 128 + 4, and 12 Worker journeys.
- GitHub run [48786096318](https://github.com/s0ndvyr/NORTHSTAR-5.0/actions/runs/48786096318) qualified it and deployed it, with the owner's approval, to `northstar-preview` as Cloudflare version `0b64e6d9-4fba-414a-9edd-b1e51d224dc7` (2026-12-11T14:21Z).
- Owner report NSR-20261211-sa28ga (5.0.5.7, `1f3be7c`): 15 healthy, 1 degraded, 0 unavailable, 1 not verified, 0 active errors.
  - The sync succeeded: 50/64 scopes, 14 not shared by Canvas (Files 6, Pages 8), 1,802 records.
  - The full sync took 75.5 s. That now appears as telemetry, not as a slow operation.
  - Performance is degraded by one genuinely slow individual request: `api.request` 7.3 s, counted as intended.
  - Canvas authentication is "not verified", because only area-level 403/404 Canvas traces were recorded on that device. This is a cosmetic gap, carried to 5.0.6.
- **The owner accepted 5.0.5.7 on 2026-12-11, with the one Performance degradation.**
- Production `northstar-505` was not touched and still serves 5.0.5.6. A production deployment of 5.0.5.7 was never authorized.
