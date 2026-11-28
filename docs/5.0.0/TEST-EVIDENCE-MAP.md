# NORTHSTAR 5.0 — Requirement-to-Test and Evidence Map (NSX-016)

**Date:** 2026-11-27, updated 2026-11-28 (owner decisions WC-03/WC-05, preview identity) · **Source:** `apps/web/e2e/*.pw.mjs` and `apps/web/src/domain/*.test.ts` at the commit that adds this file.
**Status:** Partial. It maps every automated test that exists today. It does not claim that every requirement has a test. Requirements with no row below have **no automated evidence**.

## Evidence classes (strongest first)

| Class | Meaning | Qualifies a requirement? |
|---|---|---|
| **CI** | GitHub Actions `northstar-web-qualification.yml` on the exact commit: `npm ci`, `tsc -b`, `npm audit`, Vitest, `vite build`, Playwright | Yes, for automated scope |
| **PW-Q** | Real Playwright Test runner and real Chromium running the repository's journeys against the **offline qualification bundle** (`e2e/offline-qualification/`): real `src/`, `public/sw.js` and `index.html`; esbuild instead of Vite; stand-ins for react-router-dom, framer-motion and lucide-react; static server instead of `vite preview` | No. Strong corroboration only |
| **SHIM** | Domain tests under the vitest-compatible shim (`run-domain-tests.sh`) | No. Corroboration only |
| **NODE** | A repository check script run with real Node (identical in CI) | No, until it runs in CI; the tool itself is real |
| **HARNESS** | (Retired 2026-11-27: all cases moved to Playwright journeys 25–26 and 14–23) | — |
| **STATIC** | Source review, typecheck with stubbed declarations (`typecheck.sh`) | No |
| **DEVICE** | Physical iPad Safari | Required for the device parts of NS-UX-002/NS-QUAL-002. **Deferred to 5.0.6 by owner decision D-6 (2026-11-28)**; none exists, none is claimed. Informal review of the live preview on an iPad is not DEVICE evidence |

Last CI-qualified commit for the 13 original journeys: `4aaa2984` (run 45744014664) and `d6622c8d` (run 45744506192). **No commit after `71dced0` has CI evidence.**

## Browser journeys (45) — the latest local result is recorded in the current change report (PW-Q; J24 skips without a policy)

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
| 25 | New deployment's worker replaces the old cache; app opens offline after the update (`service-worker.pw.mjs`) | NS-ARCH-001, NS-DATA-005 | NSX-022 | First offline launch after update | Fails on previous sw.js (blank page) |
| 26 | Asset cache bounded; shell and entry bundle never evicted | NS-DATA-005 | NSX-022 | 90 extra assets | Fails on previous sw.js (entry evicted) |
| 27–28 | Per theme: accessible names, unique ids, one main/h1, lang, WCAG AA text contrast incl. pixel-sampled gradients (`accessibility.pw.mjs`) | NS-UX-001, NS-UX-003 | NSX-021 | Light-theme overrides missing | 68 failing rules before `d243477` |
| 29 | Keyboard: visible focus indicator on every tabbed element; no trap | NS-UX-003 | NSX-021 | — | — |
| 30–33 | 320px reflow, iPad mini, iPad Pro portrait/landscape (emulated): no horizontal overflow; 24x24 targets | NS-UX-002 (emulated), NS-UX-003 | NSX-021 | Small targets | Removing the hit-area CSS fails them |
| 34 | Reduced motion: no CSS transitions/animations, and during a route change no transform on `main` and no Web Animation with a transform (`e22a25c`). Locally it passes trivially because the framer-motion stand-in never animates; **with the real library in CI it answers F-2** | NS-UX-003 | NSX-021 | Real framer-motion ignoring the setting | An injected framer-style slide-in is detected |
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

## Repository checks run with real Node (NODE)

| Check | Requirements | Result | Negative controls |
|---|---|---|---|
| `npm run check:architecture` (`scripts/check-architecture.mjs`) | NS-ARCH-002, NS-MIG-004, NS-DATA-006, NS-SCOPE-001, NS-SEC-001 | Pass. Output on the final commit: "Architecture check passed over 19 source files (14 domain), 7 persistent names." (earlier, on `f919dcf`: 18 source files, 13 domain; the added domain file is `src/domain/build-info.ts`) Rules added since: lifecycle table (`20ad829`), colour tokens (`c7e0ea3`). It found the missing recovery-key and probe-key inventory rows | 5 injected violations each fail |

## Domain tests (16 files, 141 cases under the shim)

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
| `build-info.test.ts` | 4 | NS-GOV-005, NS-ARCH-001 (preview identity) | PV-1 |

## Requirements with no automated evidence (non-exhaustive, highest priority first)

NS-UX-002 and NS-QUAL-002 (device; deferred to 5.0.6 by D-6), NS-CAN-002/003/004/011 (no provider), NS-AI-002/003 (no provider), NS-CAI-003/008/009 (provider sync), NS-SEC-002/003, NS-REL-001, NS-MIG-001..005 (legacy runtime not exercised).

**Correction 2026-11-27:** NS-CAI-002 was previously listed here. It now has **local** automated evidence (SHIM `academic-events.test.ts`; PW-Q J35–J37 and the updated J13) and **no CI-qualified evidence**. That is the same position as every other requirement on the current tree: CI-qualified evidence exists only for the 13 original journeys on `4aaa2984`/`d6622c8d`, which predate all 5.0.0 changes since `71dced0`.

**Reconciliation finding (NSX-017):** `NS-SCOPE-001` is cited in 16 documents (including the plan, NSX-020 and the verification blueprint) but has no row in the `REQUIREMENTS-TRACEABILITY.md` catalogue. Its source is the owner's no-LMS-replacement clarification. Adding the row is left to the NSX-017 reconciliation and has not been done here.
