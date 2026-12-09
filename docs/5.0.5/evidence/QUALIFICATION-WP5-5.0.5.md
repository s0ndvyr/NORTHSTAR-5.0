# WP-5 qualification evidence (5.0.5)

| Item | Value |
|---|---|
| Commit | `195cd9677b31d6373e65809c751622ba50722e8f` (WP-5 AI foundation) |
| Tree | `dc9b44e3afd3d4d6f1c0b24cf178e30b2b457a01` |
| Command | `bash apps/web/scripts/qualify.sh`, run in a clean, separate worktree of that commit (Node 22.23.5; npm 11.6.2) |
| Where | Claude's cloud container (Linux). Not the owner's Codespace, not the iPad |
| Log | `qualification-195cd96.log` (this folder), unedited |
| Result | **RESULT: ALL STEPS PASSED** |

| Step | Result |
|---|---|
| Typecheck, architecture guard, version consistency (5.0.5), tooling self-test (26/26), production audit | Passed |
| Domain tests (Vitest) | 458 passed (42 files) |
| Production build and bundle budget | Passed. JS 775.10 / 800 KiB raw, 227.11 / 250 gzip; CSS 122.68 / 125 raw, 22.18 / 30 gzip; total 249.29 / 300 |
| Browser journeys, default build | 100 passed, 2 skipped (as designed) |
| Worker: install, typecheck, `wrangler deploy --dry-run` (no upload) | Passed |
| Worker tests in the local Cloudflare runtime (workerd, local D1 with migrations 0001 and 0002) | 48 passed (26 Worker, 22 AI) |
| Worker browser journeys J99–J103 | 5 passed |
| Browser journeys, CSP enforced | 101 passed, 1 skipped |
| Browser journeys, O-2 gate closed | 98 passed, 4 skipped |

What this does **not** show: any model call (the AI tests use a test-only fake binding), any Cloudflare account, any deployment, any real Canvas tenant, or the physical iPad.
