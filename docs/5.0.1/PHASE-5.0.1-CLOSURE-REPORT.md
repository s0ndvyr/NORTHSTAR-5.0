# NORTHSTAR Phase 5.0.1 — Final Qualification and Closure Report (for owner acceptance)

**Date:** 2026-11-30 · **Phase:** 5.0.1 Academic Data & Canvas Intelligence · **Status:** all mandatory closure criteria passed; **the phase stays OPEN until you approve closure (§8).**

## 1. Determination

| | |
|---|---|
| Qualified commit | `412f9552a1a15b9b38731da715b2c3f7728d2b94`, tree `3e8367db6c37168d08c9d49a1341348ab97f0d0b` |
| Qualification | `bash apps/web/scripts/qualify.sh`, unmodified: **RESULT: ALL STEPS PASSED** (log: `evidence/qualification-412f955.log`, SHA-256 `bd7437d1…c1bf7`) |
| Branch | `claude/northstar-5-0-1-impl-re525z` (local; not pushed or deployed, as instructed) |
| Closure gate (assignment §9) | **10 of 10 criteria pass** (PHASE-5.0.1-COMPLETION-REGISTER.md §4) |
| Recommendation | **Approve formal closure of Phase 5.0.1**, with live Canvas verification recorded as an item gated by external authorization (§8) |

## 2. What was delivered (whole phase)

- **One canonical academic data layer.** Official Canvas records are stored with field-level provenance, lifecycle and history.
  - Personal plans and notes are kept separately and can never overwrite official data, or be overwritten by it.
  - Every workspace shows one consistent view.
- **Read-only Canvas integration** through a server-side bridge (OAuth, sealed tokens, exact read-only allowlist).
  - Real access stays locked until the written authorization exists.
  - A clearly labelled simulated Canvas is used for development and tests.
- **Sync:** reliable, resumable and failure-isolated, with visible status.
- **Conflict handling:** conflicts are preserved for review.
- **Offline:** cached reads, and edits made offline are saved and reconciled when connectivity returns.
- **Recovery tools:** export and restore of personal plans, an integrity check, a recovery download for an unreadable store, and safe removal of Canvas data.

## 3. What changed in this closure pass

| Item | Outcome |
|---|---|
| **J48 failure** (your Codespaces run) | **Not a flaky test.** Two product defects, both fixed:<br>• **D1:** a sync was shown as running only after its first step, so Refresh looked available while a sync was starting.<br>• **D2:** a sync interrupted by a reload or closed tab stayed "running" and blocked the next refresh for up to 2 minutes.<br>A test-infrastructure defect was also fixed (**D3:** the simulated Canvas shared one token across sessions).<br>The regression tests fail on the old code; J48 passed 15/15 on both builds. Details: J48-ROOT-CAUSE.md. Note: your artifacts were not available in this session, and the reported line 132 matches no committed version of J48; the failure was reproduced independently (5 of 15 runs) |
| **Bundle budgets** (your approved values) | Implemented: JS 800/250 KiB, CSS 125 KiB, combined gzip 300 KiB. Each limit has a failing negative test; Vite's chunk warning is aligned. Current: JS **655.2/800** raw, **196.4/250** gzip; CSS **95.7/125**; combined **214.1/300** |
| **Freshness** (decision A) | Now follows your boundaries exactly: current ≤ 6 h, aging ≤ 24 h, stale > 24 h, measured from the last successful sync. Previously a failed refresh downgraded fresh data to "aging", contrary to the approved boundaries; it is now shown separately as "last refresh did not complete". All approved defaults are pinned by tests |
| **Recovery acceptance** | Both tests passed (§4). Two defects found while preparing them were fixed: the recovery download was unreachable when the store was unreadable, and "Remove all Canvas data" also deleted your personal plans |
| **Canvas authentication** | Compared with 4.4 (§5) |

## 4. Recovery acceptance tests (simulated Canvas, disposable browser profiles; no real data touched)

**Test A — raw recovery (J57): PASS.** The test seeded a provider store in a format this version cannot read (one official record and one personal plan). It verified, in order:
1. NORTHSTAR shows "Saved Canvas data on this device could not be read. Nothing has been changed or deleted."
2. The database is byte-identical before and after loading.
3. Connecting is paused, and even an authorization return does not write.
4. The recovery panel appears directly under the warning (screenshot `evidence/A1-…png`).
5. The raw download contains exactly the stored meta and records.
6. NORTHSTAR's inspection of the download reports "1 Canvas record(s) and 1 personal plan(s) · … schema 99" (`evidence/A2-…png`).
7. A reload keeps the original intact.
8. A new store can replace it only after a download and a confirmation that warns the file is the only copy.

**Test B — remove all Canvas data (J58): PASS.** The test connected the simulated provider and confirmed 12 Canvas assignments appeared. It then saved a personal plan ("Plan survives removal") and confirmed "Remove all Simulated provider data". The confirmation reads: *"…Official Simulated provider records, sync history and the connection are removed. Your personal plans and notes for Simulated provider items are kept and reattach if you connect again."*

Afterwards:
- **Provider data:** 0 records; connection, index, checkpoints, runs, history and lease all empty. No official title, name, grade or feedback text remains anywhere in the stored value.
- **UI:** shows no Canvas items.
- **Personal data:** the plan is intact, and your local workspace (localStorage) is byte-identical.
- **Reconnect:** the plan re-attaches (`evidence/B2-…png`).

Deleting the plans themselves is a separate, confirmed action.

**Manual acceptance:** not required for safety. The screenshots are provided if you want to look at the guided recovery experience.

## 5. Canvas authentication findings

The full comparison is in CANVAS-AUTHENTICATION-ARCHITECTURE-REVIEW.md.

- **NORTHSTAR 4.4:**
  - used a **personal access token** you generated in Canvas, held in the browser (optionally in an encrypted device vault);
  - sent it through the Worker pinned to `nnps.instructure.com`;
  - the token was unscoped and the app had write paths;
  - no administrator was needed.
- **NORTHSTAR 5.0.1:**
  - uses **OAuth through the server-side bridge**, with tokens never in the browser and read-only scopes;
  - but it needs a **developer key from a district Canvas administrator**. That is a practical regression for a single student.
- **Recommendation:**
  - keep OAuth as primary;
  - add a limited personal-token mode later (token sealed server-side, same read-only allowlist, bridge login required when not on your own machine), owner decision **OD-501-07**;
  - never return to a token held in the browser.
- **Three separate requirements:**
  1. **Institutional/Instructure policy permission (NSX-027).** Required for either method.
  2. **A developer key.** OAuth only.
  3. **Your normal Canvas sign-in.**
- **Not verified:** whether NNPS allows student tokens or will issue a developer key; any live behaviour.

## 6. Owner decisions recorded

| Decision | Status |
|---|---|
| A — data defaults (6 h / 24 h, 30 min refresh, 400 history, 30 runs, 30-day session, 20,000 chars) | Recorded and implemented; tests prove it |
| B — announcements link-only in 5.0.1; content retrieval deferred to 5.0.3 | Recorded as an approved deferral |
| C — simulated kept; real Canvas intended; 5.0 architecture kept; token vs OAuth evaluated; no unverified claims | Recorded; §5 |
| D — 5.0.0/5.0.1 decision baseline preserved | Recorded; nothing reversed |
| Bundle budgets | Recorded and implemented |

## 7. Remaining risks and deferrals (none blocks safe or correct operation today)

| Item | Why it does not block | Target |
|---|---|---|
| Real Canvas connection unverified (needs NSX-027 authorization) | Real access is locked in code until the authorization reference is configured | Phase that enables the real connection |
| Route-transition input loss (R-501-05) | Only unsaved typing during the 0.3 s page transition can be lost; saved data never is | 5.0.6 |
| In-memory bridge sessions (R-501-06) | Nothing is deployed; a restart just requires reconnecting | 5.0.6 (hosting, D-4) |
| Plaintext provider data in IndexedDB (R-501-07) | Same posture as the approved 5.0.0 stores; no credentials stored in the browser | **5.0.6 security review required** (not a permanent acceptance) |
| Announcement content | Approved deferral | 5.0.3 |
| Carried 5.0.0 deferrals (O-2, NSX-029, WC-04, D-4, D-6, NSX-028) | Unchanged | 5.0.2 / 5.0.3 / 5.0.6 |

## 8. Decisions needed from you to close Phase 5.0.1

1. **Approve formal closure of Phase 5.0.1** on qualified commit `412f955` (tree `3e8367d`). The approval accepts that real-Canvas verification (V-501-01..05) is **not** part of 5.0.1 closure and stays gated by NSX-027 written authorization, and it accepts the risk classifications in §7.
2. *(Optional, non-blocking.)* OD-501-07: approve, in principle, a limited personal-access-token mode for a later phase.
3. *(Optional, non-blocking.)* OD-501-08: keep the unchanged CSS-gzip limit of 30 KiB. With it, the approved combined 300 KiB limit cannot be the first to fail, because 250 + 30 = 280. Alternatively, drop or raise the CSS-gzip limit so the combined limit governs.

Phase 5.0.2 will not begin until you approve item 1.
