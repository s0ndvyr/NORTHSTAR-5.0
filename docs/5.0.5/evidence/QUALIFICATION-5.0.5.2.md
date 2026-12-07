# Qualification evidence: 5.0.5.2

| Item | Value |
|---|---|
| Qualified commit (the one to deploy) | **`985989ef4b6e2ab66fbf56cb8fdd3a9006390c6c`**, tree `40ce7888c2ddd02d2e30a3d4b8e910cf45cbd7e3`, application 5.0.5.2, fingerprint `sha256:33e16157…` (ledger: frozen, matches) |
| Command | `bash apps/web/scripts/qualify.sh` in a clean, separate worktree (Node 22.23.5; npm 11.6.2), 2026-12-07 |
| Where | Claude's cloud container (Linux). Not the owner's Codespace, not the iPad |
| Log | `qualification-985989e.log` (this folder), unedited. SHA-256 `05b725173f4b422182f883378f0c4a01249d7c44f2ff42e1a1023bd8bc539d24` |
| Result | **RESULT: ALL STEPS PASSED** (26 steps) |

| Step | Result |
|---|---|
| Typecheck, architecture guard, version consistency, tooling self-test (26/26), production audit (0 vulnerabilities) | Passed |
| Domain tests (Vitest) | **480 passed** (46 files). The 472 before, plus server health (2), server status (3) and development backend (3) |
| Production build and bundle budget | Passed. JS **795.13 / 800 KiB raw** (4.9 KiB headroom), 233.53 / 250 gzip; CSS 120.99 / 125, 22.01 / 30 gzip; total 255.54 / 300 |
| Browser journeys, default build | 104 passed, 2 skipped (as designed) |
| Worker: install, typecheck, `wrangler deploy --dry-run` (DB, ASSETS, BFF_MODE "off", every Canvas and AI variable "") | Passed |
| Worker tests in the local Cloudflare runtime | **56 passed**. The 54 before, plus "no `--remote`; every dev and migration call `--local`" and "development secrets never in `.dev.vars`" |
| Worker browser journeys J99–J103, J108 | 6 passed. J99 now also checks Settings: "NORTHSTAR server connected", the version, "sign in for Canvas and AI" |
| Browser journeys, CSP enforced | 105 passed, 1 skipped |
| Browser journeys, O-2 gate closed | 102 passed, 4 skipped |

**Skipped tests.** The 7 skips are the same as for `63412d6`:
- the CSP journey without a policy;
- J59 with the gate open;
- J66, J67 and J69 with the gate closed.

Each ran and passed in another pass of the same run. None was retried or flaky.

**The run before it failed.** The qualification of `ab16147` (the 5.0.5.2 code commit) **failed** one Worker test. It asserted the literal version "5.0.5.1", which went stale at the bump. Its log, `qualification-ab16147.log`, is kept unedited in this folder.
- `985989e` changes only that test. It now compares with the one version source. The application code and fingerprint are unchanged.
- Every other step of `ab16147` passed.

**Before qualification: development backend in a browser** (RELEASE-5.0.5.2.md §2). This was Playwright, Chromium emulating the "iPad Pro 11" device profile against `npm run dev:server`:
- sign-in, persistence across a reload, and the server status;
- AI reported unavailable with the server's reasons;
- no page errors.

This is emulation, **not the physical iPad**.

**What this does not show:**
- any deployment;
- any Cloudflare-hosted request to `northstar-505`;
- any model call;
- any real Canvas tenant;
- the physical iPad or the installed PWA.
