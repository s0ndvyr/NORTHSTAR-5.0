# Qualification evidence: 5.0.5.1, commit 63412d6 (deployment-approved build)

| Item | Value |
|---|---|
| Commit | `63412d6fda1473641da0bd4f3a56fbc01566202c` (5.0.5.1; Stage A configuration; date-independent calendar-model fixture) |
| Tree | `5c3527d51271bd04bbc81343556bf9d69486b9b8` |
| Command | `bash apps/web/scripts/qualify.sh`, in a clean, separate worktree of that commit (Node 22.23.5; npm 11.6.2), started 2026-12-07T02:43:55Z |
| Where | Claude's cloud container (Linux). Not the owner's Codespace, not the iPad |
| Log | `qualification-63412d6.log` (this folder), unedited. SHA-256 `c9840108dde0ab588175b17bc2769ed550e377ace25898cbbb68289759113329` |
| Result | **RESULT: ALL STEPS PASSED** |

| Step | Result |
|---|---|
| Typecheck, architecture guard, version consistency (5.0.5.1 frozen), tooling self-test (26/26), production audit (0 vulnerabilities) | Passed |
| Domain tests (Vitest) | 472 passed (44 files) |
| Production build and bundle budget | Passed. JS 792.52 / 800 KiB raw, 232.66 / 250 gzip; CSS 120.99 / 125 raw, 22.01 / 30 gzip; total 254.66 / 300 |
| Browser journeys, default build | 104 passed, 2 skipped (CSP journey: no policy in this build; J59: gate open in this build) |
| Worker: install, typecheck, `wrangler deploy --dry-run` (bindings: DB, ASSETS, BFF_MODE "off", every Canvas and AI variable "") | Passed |
| Worker tests in the local Cloudflare runtime | 54 passed |
| Worker browser journeys J99–J103, J108 | 6 passed |
| Browser journeys, CSP enforced | 105 passed, 1 skipped (J59) |
| Browser journeys, O-2 gate closed | 102 passed, 4 skipped (CSP journey; J66, J67, J69 need an open gate) |

Every skipped journey ran and passed in another pass of the same run. None was retried or flaky.

**The run before it failed.** The qualification of `61cfd2c` on 2026-12-07 failed one domain test ("reports deadline pressure": 4 deadlines instead of 3). The test fixture mixed the demo data, which is dated relative to the current day, with fixed dates. `63412d6` fixed the fixture only. With the clock faked from 2026-12-04 to 2026-12-11, the old fixture failed on 4 dates and the new one on none.

**Owner decision.** The owner approved deploying this commit on 2026-12-07 (OWNER-DECISION-REGISTER-5.0.5.md). The deployment attempt and its outcome are recorded in RELEASE-5.0.5.2.md §3.
