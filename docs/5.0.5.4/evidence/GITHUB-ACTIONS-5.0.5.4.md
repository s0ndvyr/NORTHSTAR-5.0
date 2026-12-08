# GitHub Actions evidence for 5.0.5.4

Pushed commit: `ce40948ec66e6bc6faf3eb26e2997c33156d93ff`. It contains the qualified code of `a3fc079` plus documentation only.

Recorded on 2026-12-08 through the GitHub API (check runs and job logs).

| Workflow | Run | Result |
|---|---|---|
| NORTHSTAR Web Qualification | 48131173740 | **success**. All 30 qualification steps passed. Domain tests: 540 passed. Worker tests: 94 passed. Worker-served journeys: 6 passed. Journeys, default build: 112 passed, 2 skipped. Journeys, CSP enforced: 113 passed, 1 skipped. Journeys, O-2 gate closed: 110 passed, 4 skipped. Bundle budgets passed. These counts are identical to the local run (QUALIFICATION-5.0.5.4-a3fc079.md) |
| NORTHSTAR 505 — Qualify and deploy | 48131156620 | Qualification job **success**. Approval-rule check **success**. Deploy job **pending** (see below). Not approved by Claude |
| NORTHSTAR Phase 3 tests, Phase 4 tests | 48131173748, 48131173613 | failure. These are the legacy 4.4 checks of the frozen 4.4 application. They failed the same way on the 5.0.5.3 commits `095fe77`, `0325574` and `7fcb738` (runs 48098074885, 48098074898, 48099696699, 48099696760, 48104691655, 48104691643). They do not gate 5.0.5 |

## Why the deploy job is "pending", not "waiting"

The deploy job uses the concurrency group `northstar-505-deployment` with `cancel-in-progress: false`.

The 5.0.5.3 run **48099679236** (commit `0325574`) still holds that group: it is waiting for the owner's approval. The 5.0.5.4 deploy job therefore queues behind it.

To proceed, the owner should:
1. **Reject** the old run: Actions › run 48099679236 › Review deployments › Reject. It deploys the older 5.0.5.3 code.
2. Approve run 48131156620 once it shows "waiting".

Claude did neither.
