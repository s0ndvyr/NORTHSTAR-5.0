# NORTHSTAR Phase 5.0.2 — Closure Report (for owner acceptance)

**Date:** 2026-12-01 · **Phase:** 5.0.2 Assignment & Coursework Experience · **Status:** implemented and qualified. **The phase stays OPEN until you decide the items in §8.**

## 1. Determination

| | |
|---|---|
| Qualified commit | `ca4b98605df064d0e6321dff74b0e8a42225ee09`, tree `ccf940b50e20bfb1db4ea5d54a1859cfa6464988` |
| Qualification | `bash apps/web/scripts/qualify.sh`, unmodified: **RESULT: ALL STEPS PASSED** (20 of 20 steps). Log: `evidence/qualification-ca4b986.log`, SHA-256 `e9e0c92c…0f5620` |
| Branch | `claude/northstar-5-0-1-impl-re525z`. Local only; not pushed or deployed |
| Your data | **Unchanged.** The saved-data upgrade (O-2) is built and qualified, but switched off until you authorize it |
| Recommendation | Authorize O-2 (D-502-01), then approve closure on the qualified authorization commit. If you prefer to wait on O-2, approve closure with the upgrade still off (§8, option B) |

## 2. What you get

- **Personal "Completed"**
  - Mark work "Completed (marked by you)".
  - It is shown apart from Canvas's Submitted and Graded, with a "Not confirmed as submitted" note, and never counted as a submission.
  - Canvas assignments have it now.
  - NORTHSTAR's own assignments get it once the upgrade is authorized.
- **A clearer Assignments workspace**
  - Two badges per item: yours, and Canvas's (or demo).
  - Separate Personal and Official filters.
  - Groups: Needs attention, Due today, Next 7 days, Later, No due date, Finished for planning.
  - A sort by your own target date.
  - Summary counts that never merge "done by you" with "submitted".
- **Personal target dates** ("plan to finish by"), shown on the Calendar as "YOUR TARGET", never replacing the official due date.
- **Where to do the work.** Each Canvas assignment shows its real destination, with the Canvas link beside it:
  - the Google document linked in the instructions;
  - an external tool, opened through Canvas;
  - the Canvas page for writing and PDF work;
  - a note for on-paper work.
- **Workspace archive.** One .zip with your saved workspace and every attachment file:
  - it opens in the Files app;
  - restoring checks every file first and asks before replacing anything;
  - an interrupted restore is reported, and nothing is deleted without your confirmation.
- **Consistent everywhere.** The Dashboard, notifications, course progress, calendar, study guide, search and AI context all use the same rules.

## 3. The saved-data upgrade (O-2) — your decision

- **What it does.** Your saved data moves from format 1 to format 2, so your own status and Canvas's status are stored separately.
- **How it protects your data:**
  - It runs on your next change, not when the app opens.
  - It first keeps an **exact copy** of your original data, then writes the new format and checks it.
  - If anything fails, it puts the original back.
  - Attachments are never touched.
- **Afterwards**, Settings › Saved data lets you:
  - download the original;
  - **restore it** (undo);
  - export for an older NORTHSTAR, with every difference stated;
  - remove the copy when you choose. It is never removed automatically.
- **Evidence:**
  - Tests T-M5..T-M15 pass, including real-browser runs with the upgrade switched on in a disposable profile.
  - 9 deliberate-defect controls (NC-1..NC-9) were run. Each one that removed a single protection was caught. NC-6 removes a check that a second, independent check still covers.
  - See MIGRATION-EXECUTION-AND-ROLLBACK-RECORD.md.
- **To authorize, reply with:** *"I authorize the NORTHSTAR saved-data upgrade (O-2) as described in MIGRATION-EXECUTION-AND-ROLLBACK-RECORD.md."*
  - I then make one small commit that records your authorization.
  - That commit is qualified again.
  - Nothing else changes.

## 4. Inherited requirements

| Requirement | Result |
|---|---|
| O-2 migration | Implemented and qualified; **execution waits for your authorization** |
| NSX-029 attachment archive/restore | Implemented and qualified, on the unchanged ownership rules |
| NS-DATA-008 personal Completed | Implemented and qualified (local items need O-2) |
| NS-DATA-004 schema gaps | Term origin and draft update time added; Canvas state stored separately; two catalogue items need no change |

## 5. Defects found and fixed

- **Pre-existing in 5.0.1 (D-502-D1).** "Export backup" in Settings failed while Canvas was connected. It is fixed, and the regression test fails against the old code.
- **Found during 5.0.2 development and fixed before any delivery (D-502-D2).** A false "two tabs changed the same data" warning appeared after a first edit.

## 6. Quality numbers

- **Unit and script tests:** 288 (29 files). The 5.0.1 baseline was 246.
- **Browser journeys:** run on three builds: normal, security policy enforced, and upgrade switched on for testing. Results: normal 65 passed / 3 skipped by design; security policy 66 / 2; upgrade on 66 / 2 — no failures.
- **Bundle:** JS 700.0/800 KiB raw, 210.0/250 KiB gzip; CSS 98.3/125 KiB; combined 228.3/300 KiB.
- **Dependency audit:** 0 vulnerabilities.

## 6a. Qualification history (transparent)

The first two formal runs failed. Both causes were found and fixed before the passing run on `ca4b986`. Both failed logs are kept in `evidence/`.

| Run | Result | Cause | Fix |
|---|---|---|---|
| `ed8f7c3` | **Failed:** one journey on the normal build (J58) and one on the security-policy build (J52) | The simulated Canvas has one shared "scenario". The new 5.0.2 journeys changed it while other journeys ran in parallel | Journeys that use the simulated Canvas now run one at a time |
| `b15f891` | **Failed:** one journey on the upgrade build (typing lost in the draft editor) | The known, owner-accepted R-501-05: typing during the 0.2-second page transition can be lost (rework planned for 5.0.6). 0 of 30 isolated repeats reproduced it | The journey types only after the page has settled. No assertion changed |
| `ca4b986` | **Passed: all steps** | — | — |

## 7. Remaining risks and deferrals (none blocks safe use)

| Item | Why it does not block | When |
|---|---|---|
| O-2 execution | Off until you authorize; everything else works | Your decision |
| Archives and backups are not encrypted | Same as the approved JSON backup; the app says to keep them private | 5.0.6 security review |
| Physical iPad checks (including archive in Safari and Files) and manual accessibility | Automated checks pass on iPad sizes | 5.0.6 (D-6) |
| Real Canvas | Locked until the NSX-027 authorization | Later phase |
| Typing during a page transition can be lost (R-501-05) | Saved data is never lost; it was seen once in testing under heavy load | 5.0.6 (already planned) |
| Course archive/hide; announcement content; full Calendar, Resources, Dashboard Studio, AI | Approved later scope | 5.0.3–5.0.5 |

## 8. Decisions needed from you

1. **D-502-01 — authorize the saved-data upgrade (O-2)?** Recommended: yes (§3).
2. D-502-02 — the offer to download the original after the upgrade: **dismissible** (recommended, as built) or blocking?
3. D-502-03 — keep the original copy listed in Settings with Download, Restore and Remove, never removed automatically? Recommended: yes, as built.
4. D-502-04 — keep the journaled archive restore rather than moving your workspace into a single database? Recommended: yes.
5. **D-502-05 — formal closure of Phase 5.0.2:**
   - **Option A (recommended):** close on the qualified authorization commit after you authorize O-2.
   - **Option B:** close now on ca4b986 with O-2 recorded as an open authorization item. The upgrade stays off; personal Completed and target dates for NORTHSTAR's own assignments wait for it.

Phase 5.0.3 will not begin until you approve closure.
