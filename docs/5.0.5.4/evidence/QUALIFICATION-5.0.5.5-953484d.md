# Local qualification of 5.0.5.5 Stage D release candidate (commit 953484d)

`apps/web/scripts/qualify.sh` on a clean tree at the commit with the encryption preflight, the touch-area fix, the Stage D delivery record and 5.0.5.5 frozen. Stage D configuration unchanged from `adb9ced`. Raw log not committed (sha256 `172296c2aaa5804490ef5f3e974c601223302b0078b1f31a58270946604fc60d`).

```
commit:  953484d5af45f2a9e3249233b835352e0a9c06b5
tree:    d6f1d491fc6b96956d54433767c27c1acef7ee64
app version: 5.0.5.5
branch:  claude/northstar-5-0-1-impl-re525z
node:    v22.23.5   npm (before the npm step): 11.6.2   os: Linux x86_64
started: 2026-12-09T11:24:52Z
finished: 2026-12-09T11:39:23Z
RESULT: 26 passed, 0 failed
RESULT: ALL STEPS PASSED for commit 953484d5af45f2a9e3249233b835352e0a9c06b5 tree d6f1d491fc6b96956d54433767c27c1acef7ee64
```

| Step | Result |
|---|---|
| Node.js 22, as CI (actions/setup-node node-version 22) | PASS |
| Generated build and test outputs are ignored by Git | PASS |
| Working tree is clean: no tracked change and no untracked file (the log must describe exactly 953484d5af45f2a9e3249233b835352e0a9c06b5) | PASS |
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
| Domain tests (Vitest) | 52 files, 552 tests passed (adds `encryption-preflight.test.ts`, 10 tests) |
| Browser, default build | 112 passed, 2 skipped (CSP journey; J59, O-2 only) |
| Browser, CSP enforced | 113 passed, 1 skipped (J59) |
| Browser, O-2 build | 110 passed, 4 skipped (CSP journey; `@o2` J66, J67, J69) |
| Worker tests (local Cloudflare runtime) | 4 files, 98 tests passed (adds encryption preflight with the production Stage D configuration) |
| Worker journeys | 11 passed: J117 (now also encryption-ready line and 44 px tap area), J118, J119, J120, J121 (encryption not ready) |
| Production dependency audits (app, Worker) | 0 vulnerabilities |
| Bundle | JS 807.94 kB (budget 819.2 kB); JS gzip 229.95 / 250 KiB; CSS gzip 22.12 / 30 KiB; total gzip 252.08 / 300 KiB |
