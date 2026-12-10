# NORTHSTAR 5.0.5.7 — Tracker

One phase, one release identity (5.0.5.7). Branch `development/5.0.5.7-developer-console`, created from `e7cd837`
(the documentation head of `claude/northstar-5-0-1-impl-re525z`, whose deployed code is 5.0.5.6, commit
`28f840b1d20289cc63c977463322487bac0352ac`). Implementation commits: `a9a0476` (console, diagnostics, Canvas tracing, preview path), `b918160` (IndexedDB history and
regression fixes), `421db81` (Worker typecheck). Test fixes: `5e81275` (encryption-preflight helper reads each body at once), `9b38434` (journeys never reuse a pooled
connection). **Latest qualified commit: `9b384341c500849c5fd8edd17b26719b9561fe29`** — local all steps passed; GitHub run
48590685817 qualification success. App code identical to `421db81`. Preview: not deployed. Production: 5.0.5.6.

Status words: *Implemented* · *Locally tested* · *GitHub qualified* · *Verified in preview* · *Verified against real Canvas* ·
*Deployed (production)* · *Production-verified*. A status is claimed only with evidence (TEST-EVIDENCE-5.0.5.7.md).

| Item | Implemented | Locally tested | GitHub qualified | Preview | Real Canvas | Production |
|---|---|---|---|---|---|---|
| System Monitor (16 observed rows, 5 states) | yes | yes (unit + J124, J130) | yes (run 48549923758) | not yet | — | no |
| Diagnostic Console (search, filters, trace, selection) | yes | yes (unit + J125, J131) | yes (run 48549923758) | not yet | — | no |
| Connection Inspector (Canvas timeline, Worker, D1, encryption, network, API) | yes | yes (J129, J132, J133; Worker snapshot unit tests) | yes (run 48549923758) | not yet | not yet | no |
| Error Center (active/ack/dismissed/recovered, grouping, per-error report) | yes | yes (unit + J125) | yes (run 48549923758) | not yet | — | no |
| Developer Settings (persisted; real effect) | yes | yes (unit + J128) | yes (run 48549923758) | not yet | — | no |
| Diagnostic Export (full, Canvas, subsystem, error, selected; clipboard fallback) | yes | yes (unit + J126, J127, J132) | yes (run 48549923758) | not yet | — | no |
| Dashboard shortcut and Settings › Advanced entry | yes | yes (J123) | yes (run 48549923758) | not yet | — | no |
| Instrumentation (app, React, network/API, sync, storage, SW, performance, navigation) | yes | yes (unit + J125, J126, J131) | yes (run 48549923758) | not yet | — | no |
| Canvas User-Agent to the Canvas origin only (D-5057-03) | yes | yes (13 server tests incl. negative control; J133) | yes (run 48549923758) | not yet | **not yet: owner test** | no |
| 403 classification and per-stage Canvas trace | yes | yes (classification unit tests; J132) | yes (run 48549923758) | not yet | **not yet: owner test** | no |
| Worker owner-only `/owner/diagnostics` | yes | yes (Worker tests) | yes (run 48549923758) | not yet | — | no |
| Preview Worker path (D-5057-02) | yes | config + dry run + tests | yes (run 48549923758) | **waits for owner set-up and approval** | — | n/a |

Diagnostics history storage: its own IndexedDB database `northstar-5-diagnostics` (D-5057-05); settings in localStorage.

## Qualification

| Where | Commit | Result |
|---|---|---|
| Local `qualify.sh` | `421db81` | **ALL STEPS PASSED** (28 steps): 644 unit, 108 Worker, 123+124+121 browser journeys over three builds, 12 Worker journeys |
| GitHub run [48549923758](https://github.com/s0ndvyr/NORTHSTAR-5.0/actions/runs/48549923758) | `421db81` | Qualification **success**; approval check **failed closed** (environment `northstar-preview` does not exist yet); deploy **skipped**. Expected until the owner's one-time set-up |
| GitHub runs 48540799527, 48547098106 | `a9a0476`, `b918160` | failure (J78/J105; Worker typecheck) — fixed in `b918160` and `421db81` |

## Open items

| Item | State | Who |
|---|---|---|
| Create GitHub environment `northstar-preview` (required reviewer + 2 secrets), re-run, approve | waiting | owner |
| Preview deployment and its live checks | not started | after owner approval |
| Real Canvas test through the preview, diagnostic report sent back | not started | owner |
| Physical iPad check of the console | not started | owner |
| Production deployment of 5.0.5.7 | **not authorized** | separate owner decision |

Production: `northstar-505` still serves 5.0.5.6. Nothing in this phase deployed or changed it.
