# WP-7 qualification evidence (5.0.5): the security-review commit

| Item | Value |
|---|---|
| Commit | `8599812770af523914d96b0f35bd279b2723d560` (security review fixes SR-01–SR-04, review document, deployment guide) |
| Tree | `e14c0393fb93912fa2421f588411ff51a97f4e9b` |
| Command | `bash apps/web/scripts/qualify.sh`, in a clean, separate worktree of that commit (Node 22.23.5; npm 11.6.2). It was started **without** `WRANGLER_SEND_METRICS` in the environment, so the script's own setting (SR-04) was the only one in effect |
| Where | Claude's cloud container (Linux). Not the owner's Codespace, not the iPad |
| Log | `qualification-8599812.log` (this folder), unedited |
| Result | **RESULT: ALL STEPS PASSED** |

| Step | Result |
|---|---|
| Typecheck, architecture guard, version consistency (5.0.5), tooling self-test (26/26), production audit | Passed |
| Domain tests (Vitest) | 470 passed (44 files) |
| Production build and bundle budget | Passed. JS 792.52 / 800 KiB raw, 232.66 / 250 gzip; CSS 120.99 / 125 raw, 22.01 / 30 gzip; total 254.66 / 300 |
| Browser journeys, default build | 104 passed, 2 skipped (as designed) |
| Worker: install, typecheck, `wrangler deploy --dry-run` (no upload) | Passed |
| Worker tests in the local Cloudflare runtime | **51 passed**: the 48 before, plus SR-01 concurrency, SR-01 success release and SR-03 unwritable ledger. The AI audit-content assertion was added to an existing test |
| Worker browser journeys J99–J103 and J108 | 6 passed |
| Browser journeys, CSP enforced | 105 passed, 1 skipped |
| Browser journeys, O-2 gate closed | 102 passed, 4 skipped |

What this does **not** show:
- any model call;
- any Cloudflare account;
- any deployment;
- any real Canvas tenant;
- the physical iPad.

It also does not prove that no telemetry left the container: the log records the commands, not network traffic.
