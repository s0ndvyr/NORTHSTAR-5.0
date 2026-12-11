# NORTHSTAR 5.0.5.7 — Tracker

One phase, one release identity (5.0.5.7). Branch `development/5.0.5.7-developer-console`, created from `e7cd837`
(the documentation head of `claude/northstar-5-0-1-impl-re525z`, whose deployed code is 5.0.5.6, commit
`28f840b1d20289cc63c977463322487bac0352ac`). Implementation commits: `a9a0476` (console, diagnostics, Canvas tracing, preview path), `b918160` (IndexedDB history and
regression fixes), `421db81` (Worker typecheck). Test fixes: `5e81275` (encryption-preflight helper reads each body at once), `9b38434` (journeys never reuse a pooled
connection). Data-source integrity: `c89fc3a` and `35bbb77`, deployed to the preview by the owner (Cloudflare `ef0bfed2`). Final stabilization: `bf28683`.
Performance correction: `1f3be7c`, deployed to the preview (`0b64e6d9`, run 48786096318). **Owner accepted 5.0.5.7 on 2026-12-11** (report NSR-20261211-sa28ga). Earlier qualified commit: `bf2868370899115e3a8040a71f89e88252bc3d7e`: all local steps passed, and GitHub run 48663417774
qualification succeeded. That run waits for the owner's approval to deploy `bf28683` to the preview. Production: 5.0.5.6.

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
| Data-source policy and label (D-5057-06): demo hidden by provenance, partial/cached/empty labels | yes | yes (9 unit + J135–J140, negative controls) | yes (run 48634985171) | waits for owner approval | **not yet: owner check** | no |
| Provider store: closed connection reopened, failed open not cached, sync.storage only for storage failures | yes | yes (5 unit, negative control) | yes (run 48634985171) | waits for owner approval | — | no |
| Sync retry of dropped connections, backoff after a failed run, restricted Files/Pages areas, health accuracy (D-5057-07) | yes | yes (13 unit + J141, negative controls) | yes (run 48663417774) | waits for owner approval | **not yet: owner check** | no |
| Preview Worker path (D-5057-02) | yes | config + dry run + tests | yes (run 48549923758) | **waits for owner set-up and approval** | — | n/a |

Diagnostics history storage: its own IndexedDB database `northstar-5-diagnostics` (D-5057-05); settings in localStorage.

## Qualification

| Where | Commit | Result |
|---|---|---|
| Local `qualify.sh` | `bf28683` | **ALL STEPS PASSED** (28 steps): 674 unit, 108 Worker, 130+131+128 browser journeys, 12 Worker journeys |
| GitHub run [48663417774](https://github.com/s0ndvyr/NORTHSTAR-5.0/actions/runs/48663417774) | `bf28683` | Qualification **success**; approval check **success**; preview deploy **waiting for the owner** |
| Local `qualify.sh` | `35bbb77` | **ALL STEPS PASSED** (28 steps): 661 unit, 108 Worker, 129+130+127 browser journeys over three builds, 12 Worker journeys |
| GitHub run [48634985171](https://github.com/s0ndvyr/NORTHSTAR-5.0/actions/runs/48634985171) | `35bbb77` | Qualification **success**; approval check **success**; preview deploy **waiting for the owner** |
| GitHub run 48630078132 | `c89fc3a` | failure: bundle budget 884.29/880 KiB (fixed in `35bbb77`, D-5057-01c) |
| Local `qualify.sh` | `421db81` | **ALL STEPS PASSED** (28 steps): 644 unit, 108 Worker, 123+124+121 browser journeys over three builds, 12 Worker journeys |
| GitHub run [48549923758](https://github.com/s0ndvyr/NORTHSTAR-5.0/actions/runs/48549923758) | `421db81` | Qualification **success**; approval check **failed closed** (environment `northstar-preview` does not exist yet); deploy **skipped**. Expected until the owner's one-time set-up |
| GitHub runs 48540799527, 48547098106 | `a9a0476`, `b918160` | failure (J78/J105; Worker typecheck) — fixed in `b918160` and `421db81` |

## Open items

| Item | State | Who |
|---|---|---|
| Approve the preview deployments (runs 48663417774, 48786096318) | done | owner |
| Check the data-source label, the "Data shown in NORTHSTAR" panel and the copied report on the preview | not started | owner |
| Real Canvas test through the preview, diagnostic report sent back | not started | owner |
| Physical iPad check of the console | not started | owner |
| Production deployment of 5.0.5.7 | **not authorized** | separate owner decision |

Production: `northstar-505` still serves 5.0.5.6. Nothing in this phase deployed or changed it.
