# Evidence: first GitHub Actions run of the 5.0.5 deployment workflow (2026-12-07)

**Commit.** `468e096` (branch `claude/northstar-5-0-1-impl-re525z`). The application code is identical to `985989e`: version 5.0.5.2, frozen fingerprint `sha256:33e16157…`, confirmed in this run by the version check.

**Run.** "NORTHSTAR 505 — Qualify and deploy", https://github.com/s0ndvyr/NORTHSTAR-5.0/actions/runs/47880006408. It was triggered by the push and ran on GitHub-hosted `ubuntu-24.04` runners.

**How it was read.** Claude's environment cannot open Actions logs. The results below come from the commit's check runs and from the annotations the workflow writes (`apps/web/scripts/ci-summary.mjs`), read through the GitHub API.

| Job | Result | Started / finished (UTC) | Detail |
|---|---|---|---|
| Qualification / Typecheck and production build | **success** | 17:32:35 / 17:44:54 | Every step passed (table below) |
| Check that deployments need the owner's approval | **failure: correct, fails closed** | 17:44:57 / 17:45:02 | "The GitHub environment **northstar-505** does not exist yet." **Owner action required** (IPAD-FIRST-WORKFLOW-5.0.5.md, Part A) |
| Deploy to northstar-505 | **skipped** | — | Not reached. Nothing was deployed, and no Cloudflare credential was used |

**Qualification steps, all passed, as annotated by the run:**

| Step | Result |
|---|---|
| Dependencies install from the lockfile | passed |
| TypeScript typecheck | passed |
| Architecture, persistence and scope guard | passed |
| Application version consistency | 5.0.5.2 · `sha256:33e16157dcc3` · frozen, matches |
| Qualification tooling self-test | passed |
| Production dependency audit | passed |
| Domain tests (Vitest) | 480 passed |
| Production build | passed |
| Bundle budget | passed |
| Browser journeys, default build | 104 passed, 2 skipped |
| Worker: install, typecheck, production audit | passed |
| Worker: D1 migrations on an empty local database | `0001_initial.sql`, `0002_ai_usage.sql` applied; none pending |
| Worker: dry-run bundle and configuration check | passed |
| Worker: tests in the local Cloudflare runtime | 64 passed |
| Worker: browser journeys | 6 passed |
| Browser journeys, CSP enforced | 105 passed, 1 skipped |
| Browser journeys, O-2 gate closed | 102 passed, 4 skipped |

These counts match the local qualification of `985989e` (QUALIFICATION-5.0.5.2.md). The Worker count adds the 8 new deployment-guard tests, so it is 64 instead of 56.

**Also on this push:**
- **The pull-request runs of Workflow A** (PR #19 into `main`) on `468e096` and `ac115d5` were **cancelled**, because each later push superseded them. A pull-request run re-runs on each push to the PR's branch.
- **The pull-request run on `7ff19a5` completed: success**, every step passed, with the same counts as above. Run: https://github.com/s0ndvyr/NORTHSTAR-5.0/actions/runs/47882874877.
- **The two legacy 4.4 "test" checks** (the Phase 3 and Phase 4 workflows, which test the frozen 4.4 root application) failed, as they have on PR #19 since at least `b0979b7`, before this work. They do not gate the 5.0.5 deployment.
- **Cloudflare "Workers Builds" preview builds** of the Workers `northstar-5-0` and `northstar-2-0` ran. These come from the owner's existing Cloudflare Git integration, not from this work. Their `modified_on` times were unchanged when checked on 2026-12-07.
