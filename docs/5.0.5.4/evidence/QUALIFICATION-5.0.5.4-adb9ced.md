# Local qualification of 5.0.5.4 Stage D (commit adb9ced)

`apps/web/scripts/qualify.sh` on a clean tree, at the commit with the Stage D configuration, journeys J117–J120 and version 5.0.5.4 frozen. This file summarizes the log; the raw log is not committed (directive: no logs in the repository).

```
commit:  adb9cedcff755801cf82eec2ee22195a6ffd3181
tree:    316f70f2e961002946f9b602de286890d02be184
app version: 5.0.5.4
branch:  claude/northstar-5-0-1-impl-re525z
node:    v22.23.5   npm (before the npm step): 11.6.2   os: Linux x86_64
started: 2026-12-09T01:27:48Z
finished: 2026-12-09T01:42:11Z
RESULT: 26 passed, 0 failed
RESULT: ALL STEPS PASSED for commit adb9cedcff755801cf82eec2ee22195a6ffd3181 tree 316f70f2e961002946f9b602de286890d02be184
```

| Step | Result |
|---|---|
| Node.js 22, as CI (actions/setup-node node-version 22) | PASS |
| Generated build and test outputs are ignored by Git | PASS |
| Working tree is clean: no tracked change and no untracked file (the log must describe exactly adb9cedcff755801cf82eec2ee22195a6ffd3181) | PASS |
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
| Domain tests (Vitest) | 51 files, 542 tests passed |
| Browser, default build | 112 passed, 2 skipped: the CSP journey (needs the CSP build) and J59 (runs only in the O-2 gate-closed build) |
| Browser, CSP enforced | 113 passed, 1 skipped: J59 (O-2 build only) |
| Browser, O-2 build | 110 passed, 4 skipped: the CSP journey and the three `@o2` upgrade journeys J66, J67, J69 (they need the upgrade switched on) |
| Worker tests (local Cloudflare runtime) | 4 files, 96 tests passed |
| Worker journeys | 10 passed, including J117, J118, J119, J120 (personal-token Worker on port 8789) |
| Production dependency audits (app, Worker) | 0 vulnerabilities |
| Bundle | JS 806.49 kB (budget 800 KiB = 819.2 kB); CSS gzip 22.08 / 30 KiB; total gzip 251.59 / 300 KiB |

## New Stage D journeys (from the log)

```
✓   7 [worker-personal-token] › e2e/worker-personal-token.pw.mjs:81:1 › J117 Stage D: a recent sign-in is accepted for saving the token; it is validated, encrypted and used (2.1s)
✓   8 [worker-personal-token] › e2e/worker-personal-token.pw.mjs:93:1 › J118 Stage D: an expired sign-in is refused before Canvas is contacted, and the owner is led through recovery (5.6s)
✓   9 [worker-personal-token] › e2e/worker-personal-token.pw.mjs:121:1 › J119 Stage D: the token never appears in any response, request other than the one save, storage, page, AI request, audit or server log (4.0s)
✓  10 [worker-personal-token] › e2e/worker-personal-token.pw.mjs:156:1 › J120 Stage D: no route, method or parameter reaches a Canvas write; Canvas only ever received allowlisted GETs (2.2s)
```
