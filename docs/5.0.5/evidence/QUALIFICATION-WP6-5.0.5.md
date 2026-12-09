# WP-6 qualification evidence (5.0.5)

| Item | Value |
|---|---|
| Commit | `3fdc77e8c472b01a30c5b09c641f3b2da06921e1` (WP-6 `f36bf3d` plus the contrast fix) |
| Tree | `f3fd1d9869d489984b61a21c16683dadf75216cd` |
| Command | `bash apps/web/scripts/qualify.sh`, run in a clean, separate worktree of that commit (Node 22.23.5; npm 11.6.2) |
| Where | Claude's cloud container (Linux). Not the owner's Codespace, not the iPad |
| Log | `qualification-3fdc77e.log` (this folder), unedited |
| Result | **RESULT: ALL STEPS PASSED** |

| Step | Result |
|---|---|
| Typecheck, architecture guard, version consistency (5.0.5), tooling self-test (26/26), production audit | Passed |
| Domain tests (Vitest) | 470 passed (44 files) |
| Production build and bundle budget | Passed. JS 792.52 / 800 KiB raw, 232.66 / 250 gzip; CSS 120.99 / 125 raw, 22.01 / 30 gzip; total 254.66 / 300 |
| Browser journeys, default build | 104 passed, 2 skipped (as designed) |
| Worker: install, typecheck, `wrangler deploy --dry-run` (no upload) | Passed |
| Worker tests in the local Cloudflare runtime (workerd, local D1, migrations 0001 and 0002) | 48 passed |
| Worker browser journeys J99–J103 and J108 | 6 passed |
| Browser journeys, CSP enforced | 105 passed, 1 skipped |
| Browser journeys, O-2 gate closed | 102 passed, 4 skipped |

## Defect found by qualification and fixed

The first full qualification of the WP-6 commit `f36bf3d` **failed**.
- **Which journey.** "light theme: names, structure and WCAG AA text contrast on every route" failed in the default and CSP-enforced runs.
- **What it found.** On `/ai`, two hints ("Sending is off while AI is unavailable." and "Never sent: passwords…") measured **3.01:1**, below the 4.5:1 required.
- **The fix.** Commit `3fdc77e` gives both hints the light theme's panel text token.
- **Evidence.** This run is on the fixed commit. The log of the failed run was not kept in the repository; it failed only on that contrast assertion.

What this does **not** show: any model call, any Cloudflare account, any deployment, any real Canvas tenant, or the physical iPad.
