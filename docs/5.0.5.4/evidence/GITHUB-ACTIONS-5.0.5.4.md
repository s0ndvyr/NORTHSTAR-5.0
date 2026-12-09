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

## Stage D commit adb9ced (2026-12-09)

Commit `adb9cedcff755801cf82eec2ee22195a6ffd3181` is the Stage D configuration with version 5.0.5.4 frozen. It is the same commit that passed local qualification (QUALIFICATION-5.0.5.4-adb9ced.md).

| Run | Job | Result |
|---|---|---|
| 48205088266 "NORTHSTAR 505 — Qualify and deploy" | Qualification / Typecheck and production build (2026-12-09T01:28:15Z → 01:44:33Z) | **success**. All 32 working steps passed, including the Worker tests, the Worker browser journeys, the CSP build and the O-2 build |
| 48205088266 | Check that deployments need the owner's approval | **success** |
| 48205088266 | Deploy to northstar-505 | **pending**. It queues behind the older 5.0.5.3 run 48099679236, which still waits for review and holds the concurrency group `northstar-505-deployment`. Nothing deployed |
| 48205094300 "NORTHSTAR Web Qualification" | Typecheck and production build (35 steps) | **success** |

**Superseded runs:**
- 48131156620 (ce40948) was cancelled by GitHub's concurrency handling when the newer run queued.
- 48099679236 (0325574, 5.0.5.3) is still **waiting**. Claude's attempt to cancel it was refused by the session's permission check, so it is left for the owner to reject.
- Approving 48099679236 would deploy older 5.0.5.3 code (Stage A).

Production at the time of writing: `/api/northstar/v1/health` answers `{"worker":"northstar-505","version":"5.0.5.2","ok":true}`.

## Release candidate 5.0.5.5, commit 953484d (2026-12-09)

Commit `953484d5af45f2a9e3249233b835352e0a9c06b5` is version 5.0.5.5, frozen. It adds the encryption preflight and the touch-area fix; the Stage D configuration is unchanged. The same commit passed local qualification (QUALIFICATION-5.0.5.5-953484d.md).

| Run | Job | Result |
|---|---|---|
| 48291180353 "NORTHSTAR 505 — Qualify and deploy" (push, branch `claude/northstar-5-0-1-impl-re525z`) | Qualification / Typecheck and production build (11:25:17Z → 11:37:45Z) | **success** (35 steps) |
| 48291180353 | Check that deployments need the owner's approval | **success** |
| 48291180353 | Deploy to northstar-505 | **pending**. It is queued behind 48099679236, which still waits for review and holds `northstar-505-deployment`. Nothing deployed |
| 48291186032 "NORTHSTAR Web Qualification" | Typecheck and production build | **success** |

**Superseded runs:**
- 48205088266 (adb9ced): **cancelled** by GitHub's concurrency handling when the 5.0.5.5 deploy job queued. Nothing was deployed from it.
- 48099679236 (0325574, 5.0.5.3): still **waiting**. The owner rejects it.

Production at the time of writing: `{"worker":"northstar-505","version":"5.0.5.2","ok":true}`.

## Deployment events, 2026-12-09 (read from GitHub after the owner's report)

| Time (UTC) | Run | Event |
|---|---|---|
| 13:06:22 | 48291180353 attempt 1 | Deploy job **cancelled** before it ran |
| 15:19:59 → 15:20:53 | 48099679236 (0325574, 5.0.5.3, Stage A) | **Approved and deployed.** Report: live health `5.0.5.3`, D1 check found no pending migration for 5.0.5.3, `NORTHSTAR_BFF_SECRET` kept, owner sign-in hash set from the environment secret, all live checks passed, other Workers unchanged |
| 15:36:5x → 15:37:24 | 48291180353 attempt 2 (953484d, 5.0.5.5, Stage D) | Approved. **Failed at step 11** (D1 check). `NORTHSTAR_D1_MIGRATION_APPROVAL` was **empty** in the step's environment. `wrangler d1 migrations list DB --remote` listed `0003_canvas_credentials.sql` to apply. Steps 12–19 (migration, keys, deploy, secrets, live checks) were **skipped** |

Production at 15:46Z: `{"worker":"northstar-505","version":"5.0.5.3","ok":true}`. The app and the Canvas page answer 200; the provider status is 401 `owner-auth-required` when signed out.

## Deployment of 5.0.5.5 (run 48291180353, attempt 4)

Job 148475774357 "Deploy to northstar-505": **success**, finished 2026-12-09T16:43Z. All 19 working steps succeeded, except step 13 (Canvas developer key, OAuth only), which is skipped in personal-token mode.

The run report shows:
- migration `0003_canvas_credentials` applied; nothing pending;
- encryption key created;
- `NORTHSTAR_BFF_SECRET` kept;
- owner sign-in hash set;
- live health `5.0.5.5`, and every live check passed;
- other Workers unchanged.

Claude's own checks afterwards are in STAGE-D-DELIVERY-5.0.5.5.md §8.2.

## Release candidate 5.0.5.6, commit 28f840b (2026-12-09)

| Run | Job | Result |
|---|---|---|
| 48358442365 "NORTHSTAR 505 — Qualify and deploy" | Qualification / Typecheck and production build | **success** |
| 48358442365 | Check that deployments need the owner's approval | **success** |
| 48358442365 | Deploy to northstar-505 | **waiting** for the owner's review. Nothing deployed; production still serves 5.0.5.5 |
| 48358456965 "NORTHSTAR Web Qualification" | Typecheck and production build | **success** |
