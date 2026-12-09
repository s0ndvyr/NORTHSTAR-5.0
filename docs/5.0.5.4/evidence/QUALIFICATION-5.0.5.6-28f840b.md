# Local qualification of 5.0.5.6 (commit 28f840b): personal-token validation fix

`apps/web/scripts/qualify.sh` on a clean tree at the commit with the profile-403 fix (DEFECT-5.0.5.6-PROFILE-403.md), with 5.0.5.6 frozen. The raw log is not committed (sha256 `278e372d61b07740dc7784ff49678186bf5fbb90025ead9067ebdff9a5bc4c10`).

Two earlier attempts on the same commit were stopped for **environmental** reasons, unrelated to the code:
1. The container's apt index was stale: Ubuntu returned 404 for `libcups2t64` in "Install Chromium". It was refreshed with `apt-get update`.
2. A preview server left over from the stopped run held port 4173. The ports were freed.

The run below is the complete one.

```
commit:  28f840b1d20289cc63c977463322487bac0352ac
tree:    0e70868dd774ff30abb32a7ae2448a45d7e621b6
app version: 5.0.5.6
branch:  claude/northstar-5-0-1-impl-re525z
node:    v22.23.5   npm (before the npm step): 11.6.2   os: Linux x86_64
started: 2026-12-09T17:12:53Z
finished: 2026-12-09T17:25:50Z
RESULT: 26 passed, 0 failed
RESULT: ALL STEPS PASSED for commit 28f840b1d20289cc63c977463322487bac0352ac tree 0e70868dd774ff30abb32a7ae2448a45d7e621b6
```

| Step | Result |
|---|---|
| Node.js 22, as CI (actions/setup-node node-version 22) | PASS |
| Generated build and test outputs are ignored by Git | PASS |
| Working tree is clean: no tracked change and no untracked file (the log must describe exactly 28f840b1d20289cc63c977463322487bac0352ac) | PASS |
| Update npm installer (CI: npm install --global npm@11.6.2) | PASS |
| Install dependencies from lockfile | PASS |
| Typecheck (tsc -b) | PASS |
| Architecture, persistence-boundary and scope guard | PASS |
| Application version consistency (docs/VERSIONING-POLICY.md) | PASS |
| Qualification tooling self-test (Node gate, clean-tree check) | PASS |
| Production dependency audit | PASS |
| Domain tests (Vitest) | PASS |
| Production build (tsc -b && vite build) | PASS |
| Bundle budget | PASS |
| Install ephemeral Playwright test runner | PASS |
| Install Chromium and its system dependencies | PASS |
| Browser qualification (default build; only the CSP journey skips without a policy, as in CI) | PASS |
| Worker: install dependencies from lockfile | PASS |
| Worker: typecheck | PASS |
| Worker: production dependency audit | PASS |
| Worker: D1 migrations apply in order to an empty LOCAL database (never the deployed one) | PASS |
| Worker: bundle and validate the configuration (wrangler deploy --dry-run; nothing is uploaded) | PASS |
| Worker: tests in the local Cloudflare runtime | PASS |
| Worker: browser journeys (the default build served by the Worker, local runtime) | PASS |
| Build with the opt-in CSP | PASS |
| Browser qualification (CSP enforced) | PASS |
| Build the O-2 verification build (upgrade switched off) | PASS |
| Browser qualification (O-2 gate closed: a build that may not upgrade) | PASS |
| Working tree is still clean after qualification | PASS |

## Counts

| Suite | Result |
|---|---|
| Domain and server tests (Vitest) | 54 files, 572 tests passed. Adds `token-validation.test.ts` (12) and `token-connection-summary.test.ts` (8) |
| Browser, default build | 112 passed, 2 skipped (the CSP journey; J59, which runs in the O-2 build only) |
| Browser, CSP enforced | 113 passed, 1 skipped (J59) |
| Browser, O-2 build | 110 passed, 4 skipped (the CSP journey; `@o2` J66, J67, J69) |
| Worker tests (local Cloudflare runtime) | 4 files, 98 tests passed |
| Worker journeys | 12 passed, including **J122** (profile 403: saved, synchronized, each resource reported on its own) and J117–J121 |
| Production dependency audits (app, Worker) | 0 vulnerabilities |
| Bundle | JS 811.60 kB (budget 819.2 kB); JS gzip 230.98 / 250 KiB; CSS gzip 22.12 / 30 KiB; total gzip 253.10 / 300 KiB |

**What this proves.** These are simulated-tenant and synthetic-answer tests. They do not verify what the real Canvas permits.
