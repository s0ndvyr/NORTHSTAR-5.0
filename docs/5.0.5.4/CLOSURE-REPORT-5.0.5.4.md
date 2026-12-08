# NORTHSTAR 5.0.5.4: closure report

**Deliverable 15 of 15.** Organized as the directive's final report, sections A–N.

**Overall status: implemented and qualified locally, ready for owner review.**
- Not deployed.
- Not verified against real Canvas.
- Not tested on a physical iPad.

Those three need owner actions (§M), and none of them is claimed here.

## A. Repository, branch, commit

| | |
|---|---|
| Repository | `s0ndvyr/NORTHSTAR-5.0` on GitHub (the git remote still uses the earlier name `NORTHSTAR-2.0`, which GitHub redirects) |
| Branch | `claude/northstar-5-0-1-impl-re525z` |
| Baseline | `7fcb738` (5.0.5.3) |
| Implementation commits | `43bbd4c` (server, Worker, deployment), `a3fc079` (UI, adversarial tests, version) |
| Documentation commit | see `git log` (this folder, the register entry, README) |
| Qualified commit | `a3fc079c1d4bf16fecbed7c465d8cdfd6bbd7088` (local qualify.sh, §H) |
| Version | 5.0.5.4 |

## B. Summary

NORTHSTAR can now connect to Canvas with the owner's **personal access token** (D-5054-01), as an alternative to the developer-key (OAuth) mode, which is kept.

How the token is handled:
- The token is entered once in the Canvas page.
- It is checked against Canvas by the server.
- It is sealed with AES-256-GCM under a Worker-only key and stored in D1.
- It is used only by the Worker for the existing 12 GET-only reads.

The owner can replace or delete it. A revoked token is detected and erased. Deployment needs:
- the owner's NSX-027 reference;
- the owner's approval of migration 0003;
- the owner's deployment approval.

## C. Security architecture and credential protection

See THREAT-MODEL-5.0.5.4.md (T-01…T-21, residual risks R-1…R-5) and CREDENTIAL-SECURITY-5.0.5.4.md.

**Where the token is:**
- the password field while typed, then one HTTPS request body;
- Worker memory during validation and each read;
- otherwise only ciphertext in D1.

**Where it never is:**
- browser storage, the URL, React state after submit;
- logs, audit, analytics, error reports;
- AI, GitHub, the repository.

J111 and the leak-sweep test check this.

**Protections:**
- Associated data binds the ciphertext to the account and the Canvas host.
- The key is separate from the ciphertext, with versioned generations, rotation and fail-closed loss.
- The institution must equal the configured https origin: SSRF, redirect and pagination-link protections.
- Owner session, CSRF checks and no CORS.
- Saving needs a sign-in within 15 minutes; 10 saves per hour; 5 failed validations per 15 minutes.
- Audit events never contain the token.

**Defect found and fixed:** cursor binding was truncated to a 16-character prefix. It now binds the full account id, and a negative control was run.

## D. Canvas API

- The same 12 allowlisted GET endpoints as 5.0.5.3: courses, enrollments, assignment groups, assignments, submissions, calendar events, modules, module items, pages, page body, files, profile.
- **No endpoint, parameter or schema was added or invented.**
- Announcements and discussions remain link-only under D-503-01. A new owner decision is required (M-6).
- Quizzes, submission, grading and editing remain excluded.
- **Real Canvas verified: No** for every endpoint (CANVAS-API-FEATURES-AND-SYNC-5.0.5.4.md).

## E. Synchronization

The 5.0.5.3 engine is unchanged:
- first sync after saving, then manual, scheduled and visibility-triggered;
- one sync per browser profile;
- one upstream request per account at a time;
- signed pagination cursors;
- backoff on 429;
- personal overlays never overwritten.

New in 5.0.5.4:
- a 401 invalidates the token and stops reads;
- the status is re-read after a failed sync (J114).

Verified with the simulated tenant only.

## F. Interface

Canvas page in token mode:
- the panel "Connect with a personal access token": Canvas address, password field, **Check and save token**;
- states "Connected with your personal token", "Your token stopped working" and "Your saved token cannot be used", with **Replace token**;
- disconnect with guidance to delete the token in Canvas;
- help text;
- NORTHSTAR's own error messages;
- the OAuth button hidden.

iPad sizing: 44-point targets and 16 px inputs (J116, emulated).

## G. AI and $0

The policy is unchanged and paid inference stays impossible:
- AI modules cannot import or reach the credential or its key (structural Worker test).
- Canvas-token patterns are scrubbed from any AI context.
- Canvas records reach AI only through the existing user-selected context.
- Live AI stays disabled until the zero-spend verification is recorded.

## H. Tests

| Run | Result |
|---|---|
| Web Vitest (local, `a3fc079`) | 540 passed |
| Worker Vitest (local runtime) | 94 passed |
| Playwright, default build (in qualify.sh) | 112 passed, 2 skipped (the CSP journey without a policy, as in CI) |
| Full `qualify.sh` on `a3fc079` (clean tree, Node 22) | **ALL STEPS PASSED** (28 steps): Worker tests 94, Worker-served journeys 6, CSP-enforced journeys 113 passed and 1 skipped, O-2-gate journeys 110 passed and 4 skipped (evidence/QUALIFICATION-5.0.5.4-a3fc079.md) |
| GitHub Actions qualification of the pushed commit `ce40948` | **success** (run 48131173740): the same counts as locally. The legacy 4.4 Phase 3 and Phase 4 checks failed, as on every 5.0.5.3 commit; they do not gate 5.0.5 (evidence/GITHUB-ACTIONS-5.0.5.4.md) |

**A journey failure investigated before the run:**
- An earlier full run (before the rebuild) failed 4 journeys: service worker, J61, J64, preview identity.
- All four compared the version 5.0.5.4 with a `dist` built before the version bump, which still said 5.0.5.3.
- After rebuilding, all four passed unchanged. No test was modified.

## I. Security qualification

SECURITY-TESTING-5.0.5.4.md lists every attack category in the directive with its test. All pass against the simulated tenant, and the negative controls were run.

Not covered:
- real Canvas;
- Cloudflare runtime specifics beyond Miniflare;
- an external penetration test;
- the reauthentication screen path in a browser (L-13).

## J. Known limitations

KNOWN-LIMITATIONS-5.0.5.4.md L-1…L-13. The most important:
- no real Canvas verification (L-1);
- no automatic token deletion in Canvas (L-3);
- broad token authority (L-4);
- physical iPad not tested (L-8).

## K. Files changed

**Server (BFF, `apps/web/server`):**
- `bff/crypto.ts`
- `bff/credential-store.ts`
- `bff/config.ts`
- `bff/handler.ts`
- `fixtures/fixture-canvas.ts`
- `test-support.ts`
- `vite-plugin.ts`
- `bff/personal-token.test.ts` (new)
- `bff/personal-token-adversarial.test.ts` (new)

**Client (`apps/web/src`):**
- `domain/bff-contract.ts`
- `domain/provider-transport.ts`
- `provider/useProviderStore.ts`
- `provider/ProviderViews.tsx`
- `workspaces.css`

**Web build and tests (`apps/web`):**
- `vite.config.ts` (terser)
- `package.json` and `package-lock.json` (5.0.5.4, terser 5.36.0)
- `release/app-versions.json`
- `playwright.config.mjs`
- `e2e/personal-token.pw.mjs` (new)
- `scripts/synthetic-token.test.mjs` (new)

**Worker (`apps/worker`):**
- `migrations/0003_canvas_credentials.sql` (new)
- `src/d1-credential-store.ts` (new)
- `src/bff.ts`
- `src/env.ts`
- `src/owner-auth.ts`
- `src/rate-limit.ts`
- `src/index.ts`
- `wrangler.jsonc`
- `package.json` and `package-lock.json`
- `scripts/deploy-guard.mjs`
- `scripts/d1-migration-plan.mjs` (new)
- `scripts/deploy-summary.mjs`
- `test/deployment.test.ts`
- `test/personal-token.test.ts` (new)
- `test/worker.test.ts`

**Workflow and docs:**
- `.github/workflows/northstar-505-deploy.yml`
- `docs/5.0.5.4/*` (new)
- `docs/5.0.5/OWNER-DECISION-REGISTER-5.0.5.md`
- `README.md`

## L. Deployment status

- **Not deployed.**
- Pushing the branch starts qualification and then waits for the owner's approval.
- As committed (Stage A, Canvas off), the deploy job will stop at the database check until migration 0003 is approved (DEPLOYMENT-5.0.5.4.md §3). This is expected.
- The deploy run for `ce40948` is 48131156620. Its deploy job is **pending** behind the 5.0.5.3 run 48099679236, which still waits for approval and holds the deployment concurrency group. The owner should reject the old run first (M-3a).
- Claude approved nothing.

## M. Owner actions

| # | Action | Where |
|---|---|---|
| M-1 | Review this report and the policy changes in IMPLEMENTATION-SPEC-5.0.5.4.md §4: migration approval mechanism; terser minifier | — |
| M-2 | Decide whether the school office's confirmation is the NSX-027 authorization, and if so send the reference string, Canvas address, resources and an explicit Stage D personal-token authorization | OWNER-CONNECTION-GUIDE Part A |
| M-3 | Set `NORTHSTAR_D1_MIGRATION_APPROVAL` = `0003_canvas_credentials` in the GitHub environment `northstar-505` | Part B |
| M-3a | Reject the old 5.0.5.3 deploy run 48099679236 (it would deploy older code and blocks the new run) | GitHub Actions |
| M-4 | Approve the deployment (only a run whose qualification passed) | Part B |
| M-5 | Give the separate connection approval; then create the token in Canvas (with an expiry date) and save it **only in NORTHSTAR's Canvas page**, never in a chat or GitHub | Part C |
| M-6 | If announcements and discussions are wanted, a new decision that records NSX-027 resolved and authorizes extending the allowlist (D-503-01) | CANVAS-API-FEATURES-AND-SYNC §1 |
| M-7 | Real Canvas and physical iPad verification; report results (never the token) | Part D; IPAD-PWA-TESTING §3 |
| M-8 | On disconnect, also delete the token in Canvas | Part D |

## N. Overall completion

| Area | Status |
|---|---|
| Implementation of the authorized scope (WP-01…WP-14) | **Complete**, except as deferred or limited: announcements and discussions (D-503-01); Canvas-side token deletion (L-3) |
| Local tests and security qualification | **Complete** (simulated) |
| Browser tests | **Complete** (Chromium), except the reauthentication screen path (L-13) |
| iPad | **Not done** (emulated only) |
| Deployment | **Not done** (owner approval) |
| Real Canvas verification | **Not done** (owner connection approval) |
