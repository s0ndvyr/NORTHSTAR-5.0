# Local qualification of 5.0.5.4 (commit a3fc079)

`apps/web/scripts/qualify.sh` on a clean tree. Summary of the log; the raw log is not committed (directive: no logs in the repository).

```
commit:  a3fc079c1d4bf16fecbed7c465d8cdfd6bbd7088
tree:    e3aebb856e2615c982f65441bb28137ff4997cc2
app version: 5.0.5.4
branch:  claude/northstar-5-0-1-impl-re525z
node:    v22.23.5   npm (before the npm step): 11.6.2   os: Linux x86_64
started: 2026-12-08T18:16:59Z
finished: 2026-12-08T18:30:23Z
commit:  a3fc079c1d4bf16fecbed7c465d8cdfd6bbd7088
tree:    e3aebb856e2615c982f65441bb28137ff4997cc2
app version: 5.0.5.4
```

| Step | Result |
|---|---|
| Node.js 22, as CI (actions/setup-node node-version 22) | PASS |
| Generated build and test outputs are ignored by Git | PASS |
| Working tree is clean: no tracked change and no untracked file (the log must describe exactly a3fc079c1d4bf16fecbed7c465d8cdfd6bbd7088) | PASS |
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

Counts:
- Web Vitest: 51 files, 540 tests passed.
- Journeys, default build: 112 passed, 2 skipped (the CSP journey without a policy, as in CI).
- Worker Vitest (local Cloudflare runtime): 94 passed.
- Worker-served journeys: 6 passed.
- Journeys with the CSP enforced: 113 passed, 1 skipped.
- Journeys with the O-2 gate closed: 110 passed, 4 skipped.

```
RESULT: ALL STEPS PASSED for commit a3fc079c1d4bf16fecbed7c465d8cdfd6bbd7088 tree e3aebb856e2615c982f65441bb28137ff4997cc2
```
