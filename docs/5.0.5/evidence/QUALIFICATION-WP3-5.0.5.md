# WP-3 qualification evidence (5.0.5)

| Item | Value |
|---|---|
| Commit | `e0878cd02a464398225b031e1bbfbd4e66997aae` (WP-3 implementation `6643da9` plus the tooling fix) |
| Tree | `ce5437820f5fb40ecc7482d80325f8fddac47317` |
| Command | `bash apps/web/scripts/qualify.sh` (clean tree; Node 22; npm 11.6.2) |
| Where | Claude's cloud container (Linux). Not the owner's Codespace, not the iPad |
| Log | `qualification-e0878cd.log` (this folder), unedited |
| Result | **RESULT: ALL STEPS PASSED** |

| Step | Result |
|---|---|
| Typecheck, architecture guard, version consistency (5.0.5), tooling self-test (26/26), production audit | Passed |
| Domain tests (Vitest) | 433 passed (40 files) |
| Production build and bundle budget | Passed. JS 773.10 / 800 KiB raw, 226.58 / 250 gzip; CSS 122.68 / 125 raw, 22.18 / 30 gzip; total 248.76 / 300 |
| Browser journeys, default build | 100 passed, 2 skipped (CSP-only journey and the O-2-closed-only journey, as designed) |
| Worker: install, typecheck, `wrangler deploy --dry-run` (no upload) | Passed |
| Worker tests in the local Cloudflare runtime (workerd, local D1, real migrations) | 26 passed |
| Worker browser journeys J99–J103 (the build served by the Worker under `wrangler dev --local`) | 5 passed |
| Browser journeys, CSP enforced | 101 passed, 1 skipped |
| Browser journeys, O-2 gate closed | 98 passed, 4 skipped |
| Working tree clean after qualification | Passed |

What this does **not** show: any deployment, any Cloudflare account, any real Canvas tenant, any AI inference, or the physical iPad.
