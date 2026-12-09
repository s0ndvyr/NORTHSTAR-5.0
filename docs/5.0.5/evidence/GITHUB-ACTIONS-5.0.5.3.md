# Evidence: NORTHSTAR 5.0.5.3 qualification

**Code commit:** `095fe7736dc8c26920e6e34be0dbe1698b29a4e5` on branch `claude/northstar-5-0-1-impl-re525z`.
**Version:** 5.0.5.3, fingerprint `sha256:badfbacb0121bba3101bb0be8599da1de68486b1d39f89160d6ebe8ea1e59805`. The version was frozen after the local qualification below.

Everything here uses the **simulated** Canvas tenant. **Nothing here is evidence of a real Canvas connection.**

## Local qualification (`apps/web/scripts/qualify.sh`, Claude's container, 2026-12-08)

`RESULT: ALL STEPS PASSED for commit 095fe7736dc8 tree 833f5517b60e`

| Step | Result |
|---|---|
| Typecheck, architecture guard, version consistency, tooling self-test, production audit | passed |
| Domain tests (Vitest) | 500 passed (20 new: `server/bff/credential-lifecycle.test.ts` 14, `src/domain/provider-schedule.test.ts` 6) |
| Build and bundle budget | passed (total gzip 256.17 KiB of the 300 KiB budget) |
| Browser journeys, default build | 106 passed, 2 skipped (new: J109, J110; extended: J47, J54) |
| Worker: install, typecheck, audit, D1 migrations on an empty local database, dry run | passed |
| Worker tests (local Cloudflare runtime) | 72 passed (6 new Stage D guard and workflow tests) |
| Worker journeys | 6 passed |
| CSP-enforced journeys | 107 passed |
| O-2 gate-closed journeys | 104 passed, 4 skipped |
| Working tree clean after qualification | passed |

## Negative controls (each new test fails on the old code)

| Test | Result on the code before 5.0.5.3 |
|---|---|
| `credential-lifecycle.test.ts` against the 5.0.5.2 BFF handler | **10 of 14 failed**: PKCE, outage keeps the authorization, early-refresh outage, network outage, confirmed revocation, expired-token revocation, unconfirmed revocation, already invalid, 30-day expiry revocation. The 4 that passed test behaviour 5.0.5.2 already had: the state check, `invalid_grant` reauthorization, the simulated tenant, and message wording. |
| J110 against the 5.0.5.2 `useProviderStore.ts` | **failed**: no automatic sync on open or while visible. |

## GitHub Actions (read from the commit's check runs and the workflow's annotations)

| Run | Commit | Result |
|---|---|---|
| NORTHSTAR 505 — Qualify and deploy, run https://github.com/s0ndvyr/NORTHSTAR-5.0/actions/runs/48099679236 | `0325574` (code identical to `095fe77`; frozen ledger and docs) | **Qualification: success, every step.** Approval-rule check: **success**. Deploy to northstar-505: **waiting for the owner's approval; not deployed** |
| PR #19 qualification, run https://github.com/s0ndvyr/NORTHSTAR-5.0/actions/runs/48099696686 | `0325574` | **success, every step** |
| Runs 48098049405 and 48098074901 | `095fe77` | **cancelled**: superseded by the push of `0325574` (expected concurrency behaviour) |

The step results annotated by both successful runs:

| Step | Result |
|---|---|
| Version consistency | 5.0.5.3, `sha256:badfbacb0121`, frozen, matches |
| Domain tests | 500 passed |
| Browser journeys, default build | 106 passed, 2 skipped |
| Worker migrations on an empty local D1 | `0001_initial.sql`, `0002_ai_usage.sql` |
| Worker tests | 72 passed |
| Worker journeys | 6 passed |
| CSP journeys | 107 passed, 1 skipped |
| O-2 journeys | 104 passed, 4 skipped |
| Everything else (install, typecheck, architecture, tooling, audits, build, bundle, dry run) | passed |

These counts match the local qualification. The legacy 4.4 "test" checks (Phase 3/4 workflows) failed again on PR #19, as they have since before this work; they test the frozen 4.4 application and do not gate 5.0.5.

**What this does not show.** These runs show that the code is qualified. They do not show that Canvas is connected, that real academic data syncs, or that the iPad works.

The deployment waiting in run 48099679236 is 5.0.5.3 at **Stage A, with Canvas off**. If the owner approves it, production gets the reliability and security fixes, and Canvas stays off.
