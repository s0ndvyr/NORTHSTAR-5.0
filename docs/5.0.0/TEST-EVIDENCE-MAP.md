# NORTHSTAR 5.0 — Requirement-to-Test and Evidence Map (NSX-016)

**Date:** 2026-11-27, updated 2026-11-28 (owner decisions WC-03/WC-05, preview identity) and 2026-11-29 (A-1 run 1 remediation; **A-1 run 2 passed; Phase 5.0.0 closed**) · **Source:** `apps/web/e2e/*.pw.mjs` and `apps/web/src/domain/*.test.ts` at the commit that adds this file.
**Status:** Partial. It maps every automated test that exists today. It does not claim that every requirement has a test. Requirements with no row below have **no automated evidence**.

## Evidence classes (strongest first)

| Class | Meaning | Qualifies a requirement? |
|---|---|---|
| **CI** | GitHub Actions `northstar-web-qualification.yml` on the exact commit: `npm ci`, `tsc -b`, `npm audit`, Vitest, `vite build`, Playwright | Yes, for automated scope |
| **A-1** | The owner's run of `apps/web/scripts/qualify.sh` on the exact commit: the CI workflow's commands in the same order, with the real libraries, in a clean GitHub Codespace. The full log is reviewed | Yes, for automated scope (owner-approved equivalent of CI) |
| **PW-Q** | Real Playwright Test runner and real Chromium running the repository's journeys against the **offline qualification bundle** (`e2e/offline-qualification/`): real `src/`, `public/sw.js` and `index.html`; esbuild instead of Vite; stand-ins for react-router-dom, framer-motion and lucide-react; static server instead of `vite preview` | No. Strong corroboration only |
| **SHIM** | Domain tests under the vitest-compatible shim (`run-domain-tests.sh`) | No. Corroboration only |
| **NODE** | A repository check script run with real Node (identical in CI) | No, until it runs in CI; the tool itself is real |
| **HARNESS** | (Retired 2026-11-27: all cases moved to Playwright journeys 25–26 and 14–23) | — |
| **STATIC** | Source review, typecheck with stubbed declarations (`typecheck.sh`) | No |
| **DEVICE** | Physical iPad Safari | Required for the device parts of NS-UX-002/NS-QUAL-002. **Deferred to 5.0.6 by owner decision D-6 (2026-11-28)**; none exists, none is claimed. Informal review of the live preview on an iPad is not DEVICE evidence |

Last CI-qualified commit for the 13 original journeys: `4aaa2984` (run 45744014664) and `d6622c8d` (run 45744506192). **No commit after `71dced0` has CI evidence.**

**A-1 run 1** (owner, GitHub Codespace, 2026-11-29, commit `e17c252`, tree `39814fd`) is the first run with the real libraries since `71dced0`. It is real evidence for `e17c252` only:
- **Passed:** `tsc -b`, the architecture guard, the production audit (0 vulnerabilities), Vitest 141/141, `vite build`, the bundle budget, and the CSP build.
- **Failed:** J34 (reduced motion) and J25 (service-worker update), in both browser suites.
- **Environment:** the run used Node v24.22.2, and the clean-tree check tripped on `tsconfig.tsbuildinfo`.

All four are remediated in `c97374d`.

**A-1 run 2 — PASSED** (owner, GitHub Codespace, 2026-11-29T06:44:48Z–06:50:12Z). Commit `c9ea27fb0f6219ddf60f0bfa9050b81a27d3e0f7`, tree `e217e1de094cbd0bfa3cb8488faa6df13d898c6c`, Node v22.23.4, npm 11.6.2. The log is stored byte for byte in `evidence/A-1-run-2-qualification-c9ea27f.log`.
- **Preconditions:** all 3 passed.
- **Install and checks:** `npm ci` (104 packages); `tsc -b`; architecture guard; tooling self-test 26/26; audits found 0 vulnerabilities.
- **Domain tests:** Vitest 4.1.12, **17 files / 146 tests passed**.
- **Build:** `vite build` 6.4.6; bundle budget passed (CSS 94.92 of 100 KiB raw).
- **Browser:** Playwright 1.56.1 with real Chromium. Default build: **45 passed, 1 skipped** (only J24, the CSP journey). CSP-enforced build: **46 passed, 0 skipped**.
- **Clean tree:** 0 changed paths afterwards.

This is the evidence for every journey and domain test below on the qualifying commit. No retries are configured.

## Browser journeys (46) — all passed in A-1 run 2 on `c9ea27f` (J24 runs in the CSP-enforced suite and skips by design in the default build)

| # | Journey | Requirements | Task | Failure case covered | Negative control |
|---|---|---|---|---|---|
| 1 | Dashboard, skip link, command palette, navigation | NS-ACAD-001, NS-UX-003 | NSX-021 | Focus return after Escape | — |
| 2 | Create assignment, personal status, reload | NS-ACAD-002, NS-STATE-001, NS-DATA-008 | NSX-030 | Persistence across reload | — |
| 3 | Calendar create and edit | NS-ACAD-003 | NSX-014 | — | — |
| 4 | Course create and hub | NS-ACAD-003, NS-INT-001 | NSX-014 | — | — |
| 5 | Course-linked resource | NS-ACAD-003 | NSX-014 | — | — |
| 6 | Explicit grade not inferred from status | NS-ACAD-003, NS-DATA-002 | NSX-014 | Status ≠ grade | — |
| 7 | Writing draft and structural review | NS-ACAD-003 | NSX-014 | — | — |
| 8 | Self-guided flashcards, no timed tests | NS-SCOPE-001, NS-ACAD-003 | NSX-020 | Quiz engine absent | — |
| 9 | Theme persists | NS-UX-001 | NSX-021 | — | — |
| 10 | AI and Canvas shown as unconnected | NS-AI-001, NS-CAN-001, NS-SCOPE-001 | NSX-020 | No false "connected" claim | — |
| 11 | iPad Pro portrait viewport | NS-UX-002 (emulated only) | NSX-021 | — | — |
| 12 | Cached shell after network loss | NS-CAI-006, NS-OFF-002 | NSX-022 | Offline reload | — |
| 13 | Concurrent edits preserved until bundle acknowledged | NS-CAI-005, NS-CAI-007 | NSX-022/029 | Two tabs, same revision | — |
| 14 | Unreadable data reported, never replaced silently | NS-DATA-005, NS-DATA-003 | NSX-022 (WC-09) | Malformed JSON; retry; download exact bytes; archive-first start-fresh | — |
| 15 | Settings archived copies: list, download exact, decline, remove | NS-DATA-005 | NSX-022 | Declined confirmation keeps copy; survives reload | — |
| 16 | Interrupted attach leaves orphan; removed only after confirmation | NS-DATA-007 | NSX-029 | Crash between bytes and metadata | — |
| 17 | Cleanup spares recent, conflict-named and later-linked files | NS-DATA-007, NS-CAI-005 | NSX-029 | Race: other tab links after check | Deleting from stale list fails it |
| 18 | Check blocked while data unreadable | NS-DATA-005/007 | NSX-029 | Untrustworthy persisted state | — |
| 19 | Removing an attachment removes its bytes | NS-DATA-007 | NSX-029 | — | — |
| 20 | Deep links open and reload, online and offline | NS-ARCH-001, NS-CAI-006 | NSX-022 | Two-segment routes; offline deep link | Fails with previous `base: "./"` |
| 21 | Full storage: start-fresh refuses, then succeeds | NS-DATA-005 | NSX-022 | Real `QuotaExceededError` | — |
| 22 | Attachment removal while save fails keeps bytes | NS-DATA-007, NS-CAI-007 | NSX-029 | Storage refuses writes | Fails on previous App.tsx |
| 23 | Reset keeps bytes a conflict copy names | NS-DATA-007, NS-CAI-005 | NSX-029 | Reset with preserved conflict | Fails on previous App.tsx |
| 24 | Enforced CSP: no violations on any workspace or core action | NS-SEC-001 | NSX-025 | Inline style props, downloads, attachments, offline | `style-src 'none'` makes it fail |
| 25 | Each build registers its own worker (`sw.js?v=<build id>`), with its shell and entry bundle precached. A new deployment (same real file, new `?v=`, no request routing) replaces the old cache, including the legacy constant `northstar-shell-v5.0.0`. The app opens offline after the update (`service-worker.pw.mjs`; rewritten 2026-11-29 after A-1 run 1) | NS-ARCH-001, NS-DATA-005, NS-OFF-002 | NSX-022 | First offline launch after update; a deployment that never installs a new worker | Fails on the `e17c252` sw.js (cache stays `northstar-shell-v5.0.0`, A-1's failure). The older fixture's routed worker script was not applied by Playwright 1.56.1 |
| 46 | A malformed build ID (`../../evil name`) cannot choose a cache name; the worker falls back to `northstar-shell-unversioned` | NS-DATA-005, NS-SEC-001 | NSX-022 | Hostile or broken registration URL | Fails on the `e17c252` sw.js |
| 26 | Asset cache bounded; shell and entry bundle never evicted | NS-DATA-005 | NSX-022 | 90 extra assets | Fails on previous sw.js (entry evicted) |
| 27–28 | Per theme: accessible names, unique ids, one main/h1, lang, WCAG AA text contrast incl. pixel-sampled gradients (`accessibility.pw.mjs`) | NS-UX-001, NS-UX-003 | NSX-021 | Light-theme overrides missing | 68 failing rules before `d243477` |
| 29 | Keyboard: visible focus indicator on every tabbed element; no trap | NS-UX-003 | NSX-021 | — | — |
| 30–33 | 320px reflow, iPad mini, iPad Pro portrait/landscape (emulated): no horizontal overflow; 24x24 targets | NS-UX-002 (emulated), NS-UX-003 | NSX-021 | Small targets | Removing the hit-area CSS fails them |
| 34 | Reduced motion: no CSS transitions or animations; during a route change, no transform on `main` and no Web Animation with a transform (`e22a25c`). **A-1 run 1 answered F-2: it failed with the real framer-motion** (`matrix(1, 0, 0, 1, 0, 7)` and `(…, -5)`): under `reducedMotion="user"` the library applies transform values instead of animating them. Fixed in `c97374d` (no transform at all under reduced motion). The stand-in now applies `initial`/`animate` transforms the same way, so it no longer passes trivially | NS-UX-003 | NSX-021 | Real framer-motion applying transforms under reduced motion | The `e17c252` App fails it locally with A-1's `matrix(1, 0, 0, 1, 0, 7)`; an injected framer-style slide-in is detected |
| 35 | A change saved in one tab appears in another open tab without a reload; both keep editing without conflict | NS-CAI-002, NS-CAI-010 | U-1 | Storage event racing the channel event | Previous App.tsx fails; race reproduced 1/25 before the fix |
| 36 | Forged, malformed, duplicate and stale events change nothing | NS-CAI-002, NS-SEC-001 | U-1 | Untrusted messages | — |
| 37 | A tab in unreadable-data recovery never adopts another tab's workspace automatically | NS-CAI-002, NS-DATA-005 | U-1 | Recovery plus cross-tab | — |
| 38 | D-3: demo assignments labelled DEMO and editable; own assignments labelled PERSONAL | NS-DATA-002, NS-CAI-004 | D-3 | Mislabelled demo data | — |
| 39 | FC-1: storage refuses writes from session start; session-only edits; no attachment stored | NS-DATA-005, NS-DATA-007 | U-4 | Blocked storage | Fails on previous App.tsx |
| 40 | FC-2: IndexedDB unavailable; failure reported; no dangling metadata | NS-DATA-007 | U-4 | IndexedDB failure | — |
| 41 | FC-3: while a conflict is open, further changes are preserved as conflicts, never published or adopted | NS-CAI-002, NS-CAI-005 | U-4 | Conflict plus events | — |
| 42 | FC-4: edit offline and reload offline | NS-CAI-007, NS-ARCH-001 | U-4 | Offline write | — |
| 43 | WC-03: the course editor has no progress field; a new course shows 0%; a stored value (73) is never shown; four assignments at four states (2 closed) show 50% on the card and the course hub; editing keeps the stored value | NS-INT-001..003, NS-ACAD-003, NS-CAI-001 | WC-03 | Manual value mistaken for progress | Fails on the previous App (progress field present) |
| 44 | WC-05: the Gradebook shows "Scored" (option, row label) and never "GRADED"; the stored status stays `graded`; provider assignment state still shows "Graded" | NS-INT-001..003, NS-DATA-002 | WC-05 | Personal score mistaken for provider state | Fails on the previous App ("Graded" option) |
| 45 | Preview identity: every screen shows `PREVIEW · 5.0.0 · <commit>`; tab title names the commit; Settings shows the full commit and "Development preview — not production"; with `NORTHSTAR_EXPECT_COMMIT` (qualify.sh, CI) the build must name exactly that commit | NS-GOV-005, NS-ARCH-001 | PV-1 | Preview mistaken for production or for another commit | A build of another commit fails the expected-commit check |

## Repository checks (NODE: real Node in A-1 and CI; the legacy check is a read-only Python repository check)

| Check | Requirements | Result | Negative controls |
|---|---|---|---|
| `npm run check:architecture` (`scripts/check-architecture.mjs`) | NS-ARCH-002, NS-MIG-004, NS-DATA-006, NS-SCOPE-001, NS-SEC-001 | Pass. Output on the final commit: "Architecture check passed over 20 source files (15 domain), 7 persistent names." (earlier: 18 source files and 13 domain files on `f919dcf`; 19 and 14 on `e17c252`. The files added since are `src/domain/build-info.ts` and `src/domain/route-transition.ts`. The cache-name rule now also matches the `northstar-shell-` prefix) Rules added since: lifecycle table (`20ad829`), colour tokens (`c7e0ea3`). It found the missing recovery-key and probe-key inventory rows | 5 injected violations each fail |
| Legacy persistence lifecycle (`docs/5.0.0/tooling/check-legacy-persistence-lifecycle.py`, 2026-11-29) | NS-MIG-004, NS-DATA-006, NS-CAN-012 | Pass: "90 storage call sites in 8 legacy files, all in the lifecycle table; legacy runtime unchanged since 71dced0." | Dropping a call site, citing a wrong line, and changing a legacy file each fail it |

## Qualification tooling tests (real bash and Git)

| Script | Cases | What it proves | Negative control |
|---|---|---|---|
| `apps/web/scripts/test-qualify-lib.sh` (run by CI and by `qualify.sh`; 26/26 in A-1 run 2) | 26 | The Node gate accepts only major 22 (v24.22.2, A-1's version, is rejected). `.nvmrc` and CI name Node 22. Every generated output (`tsconfig.tsbuildinfo`, `dist`, audit report, Playwright output, the log, `node_modules`) is ignored. Every real change is still detected: untracked file, file in a new directory, modified tracked file, staged deletion, look-alike names, a `.tsbuildinfo` outside the app root. `qualify.sh` end to end with a fake node, npm and nvm: switches Node 24 to 22 and logs it; stops before any step without nvm or when nvm cannot provide 22 (once, no loop); still writes its log; passes with only `tsbuildinfo` present; stops on and names an untracked source file | The `e17c252` `.gitignore` counts `tsconfig.tsbuildinfo` as a change (A-1's failure) |
| `docs/5.0.0/tooling/test-import-bundle-into-codespace.sh` | 13 | The import fails closed when GitHub cannot be queried or fetched; covers every branch state and every local refusal; the remote stays unchanged | The previous script fails 5 |

## Domain tests (17 files, 146 cases; all passed under real Vitest 4.1.12 in A-1 run 2)

| File | Cases | Requirements | Task |
|---|---|---|---|
| `academic-repository.test.ts` | 48 (one case updated for WC-03: no assignments means 0%) | NS-DATA-001/003, NS-STATE-001, NS-ACAD-002/003, NS-DATA-008 | NSX-014/030 |
| `academic-recovery.test.ts` | 19 | NS-DATA-005, NS-CAI-005/007 | NSX-022 |
| `artifact-audit.test.ts` | 6 | NS-DATA-007 | NSX-029 |
| `artifact-release.test.ts` | 6 | NS-DATA-007 | NSX-029 |
| `assignment-lifecycle.test.ts` | 10 | NS-DATA-008 (v2, unwired) | NSX-030 |
| `assignment-lifecycle-v1.test.ts` | 2 | NS-DATA-008 | NSX-030 |
| `migration-procedure.test.ts` | 10 | NS-DATA-003/005 (unwired) | NSX-030 |
| `study-schedule.test.ts` | 3 | NS-ACAD-003 | NSX-014 |
| `content-security-policy.test.ts` | 4 | NS-SEC-001 | NSX-025 |
| `external-links.test.ts` | 11 (2 `it` plus a 9-case `it.each`) | NS-SEC-001 | NSX-025 |
| `academic-events.test.ts` | 5 | NS-CAI-002 | U-1 |
| `field-authority.test.ts` | 4 | NS-DATA-002, NS-CAI-004 | D-3 |
| `ai-assistance.test.ts` | 2 | NS-AI-001 | — |
| `canvas-adapter.test.ts` | 2 | NS-CAN-001, NS-SCOPE-001 | — |
| `course-progress-and-grade-labels.test.ts` | 5 | NS-INT-001..003, NS-ACAD-003 (WC-03, WC-05) | WC-03/WC-05 |
| `build-info.test.ts` | 6 | NS-GOV-005, NS-ARCH-001 (preview identity); NS-DATA-005 (service-worker build ID, unique per build and always accepted by sw.js) | PV-1, A-1 remediation |
| `route-transition.test.ts` | 3 | NS-UX-003 (no transform at all under reduced motion; the slide is kept otherwise) | A-1 remediation |

## Requirements with no automated evidence (non-exhaustive, highest priority first)

NS-UX-002 and NS-QUAL-002 (device; deferred to 5.0.6 by D-6), NS-CAN-002/003/004/011 (no provider), NS-AI-002/003 (no provider), NS-CAI-003/008/009 (provider sync), NS-SEC-002/003, NS-REL-001, NS-MIG-001..005 (legacy runtime not exercised).

**Correction 2026-11-27:** NS-CAI-002 was previously listed here. It now has **local** automated evidence (SHIM `academic-events.test.ts`; PW-Q J35–J37 and the updated J13) and **no CI-qualified evidence**. That is the same position as every other requirement on the current tree: CI-qualified evidence exists only for the 13 original journeys on `4aaa2984`/`d6622c8d`, which predate all 5.0.0 changes since `71dced0`.

**Reconciliation finding (NSX-017):** `NS-SCOPE-001` is cited in 16 documents (including the plan, NSX-020 and the verification blueprint) but has no row in the `REQUIREMENTS-TRACEABILITY.md` catalogue. Its source is the owner's no-LMS-replacement clarification. Adding the row is left to the NSX-017 reconciliation and has not been done here.
