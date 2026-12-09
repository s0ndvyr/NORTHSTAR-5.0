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

## Failed re-run of run 47880006408, and its fix (2026-12-08)

**What failed.** The owner re-ran run 47880006408 (commit `468e096`) after newer commits had been pushed. One journey failed, "preview identity … names the exact commit": expected `468e0969729c…`, received `94fa6887fcd8…`. The result was 103 passed, 1 failed, 2 skipped. The steps after it, including every Worker check, were skipped, and so was the deployment.

**Root cause.** A re-run keeps the run's original `github.sha` (`468e096`), which the build-identity journey expects through `NORTHSTAR_EXPECT_COMMIT`. But the qualification checkout used `ref: github.ref`, the branch name, and a branch name resolves to the branch's *current* head, `94fa688`. Vite stamps the build from `git rev-parse HEAD`, so the run built and tested newer code than the commit it reported. The deploy job checks out `github.sha`, so it would have deployed different code from what was tested. The journey caught a real mismatch.

**The build identity chain:**

| Link | Value |
|---|---|
| Run commit | `github.sha` (for a pull request, its head SHA) |
| Expected commit | `NORTHSTAR_EXPECT_COMMIT`, the same expression |
| Checkout | **was** `github.ref`, **now** `env.NORTHSTAR_EXPECT_COMMIT` |
| Build stamp | `apps/web/vite.config.ts` reads `git rev-parse HEAD` into `__NORTHSTAR_BUILD__`, which the preview identity shows on every screen |
| Test | The journey in `e2e/workspaces.pw.mjs` compares that stamp with `NORTHSTAR_EXPECT_COMMIT` |
| Runtime version | Separate from the commit: it comes from `package.json` (5.0.5.2), and `/health` and Settings report it |

**Fix, in commit `43413cc`:**
- The checkout uses the exact commit, and a first step verifies `git rev-parse HEAD` against it.
- The deploy job verifies its checkout against `github.sha`.
- Every qualification step now runs after an earlier failure, unless its own prerequisite failed, as `qualify.sh` does. A journey failure can no longer hide the Worker, CSP and O-2 checks.
- Two regression tests were added; both fail on the previous workflow.
- The preview-identity test was not changed.

**Result on GitHub**, run https://github.com/s0ndvyr/NORTHSTAR-5.0/actions/runs/48081487498, commit `43413cc`:

| Item | Result |
|---|---|
| Qualification | **success**, every step |
| Version | 5.0.5.2, fingerprint `sha256:33e16157dcc3`, frozen, matches |
| Domain tests | 480 passed |
| Browser journeys | 104 passed, 2 skipped, including preview identity |
| Worker | install, typecheck and production audit passed; D1 migrations 0001 and 0002 applied to an empty local database; dry run passed; tests 66 passed; journeys 6 passed |
| CSP journeys | 105 passed, 1 skipped |
| O-2 journeys | 102 passed, 4 skipped |
| Approval-rule check | **success**: the environment `northstar-505` requires approval |
| Deploy to northstar-505 | **waiting for the owner's approval**; not deployed |

**Pull request #19's run** on `43413cc`: success, with the same counts.
