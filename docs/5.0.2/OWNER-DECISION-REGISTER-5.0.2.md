# Phase 5.0.2 — Owner Decision Register (final)

**Final state:** all five Phase 5.0.2 owner decisions are **APPROVED**, and Phase 5.0.2 is **formally CLOSED** (D-502-05).
- Register finalized 2026-12-02 UTC (2026-12-01 Eastern Time).
- Dates are given with an explicit timezone. ET is the owner's local Eastern Time (EST, UTC−5, in December). UTC is the time base of the development environment and of every commit and log.

## 1. Owner decisions

| ID | Decision | Approved (owner's local time) | Owner's words (verbatim) | Implementation and evidence |
|---|---|---|---|---|
| **D-502-01 (O-2)** | **APPROVED AND AUTHORIZED:** v1-to-v2 persisted academic data migration | **2026-12-01, Eastern Time.** The same event is 2026-12-02 in UTC (see §2) | "D-502-01 — SAVED-DATA MIGRATION: APPROVED AND AUTHORIZED. I authorize the v1-to-v2 persisted academic data migration described in the approved Phase 5.0.0 migration specification and carried into Phase 5.0.2." | Recorded in code as `OWNER_AUTHORIZATION` (`apps/web/src/domain/data-upgrade-gate.ts`) in commit `99fa7ce` (committed 2026-12-02T03:09:16Z = 2026-12-01 22:09 EST). `qualify.sh` passed all steps on `99fa7ce` |
| **D-502-02 (BR-3)** | **APPROVED:** the post-migration backup download offer is **dismissible** | Received in the final closure instruction (2026-12-02 UTC session) | "D-502-02: Approve the dismissible post-migration backup download offer." | The notice "Your saved data now uses the new format" offers **Download original** and **Dismiss**; it is a status notice, not a blocking dialog (App.tsx). Verified unchanged in `99fa7ce`; J66 exercises both buttons |
| **D-502-03** | **APPROVED:** the original pre-migration copy is listed in Settings with Download, Restore and Remove, and is **never deleted automatically** | Same | "D-502-03: Approve listing the original pre-migration copy in Settings with Download, Restore, and Remove options. It must never be automatically deleted." | Settings › Saved data lists each copy with Download, Restore and Remove (`DataUpgradePanel.tsx`). The only code that deletes a copy is `removePremigrationEntry`, called solely from that Remove action after a confirmation. Copies survive reset, import, start-fresh and rollback (BR-2 test, T-M13, J66) |
| **D-502-04** | **APPROVED:** keep the journaled two-store attachment restore protocol; **no further workspace data migration** | Same | "D-502-04: Approve retaining the journaled two-store attachment restore protocol. Do not introduce another workspace data migration." | The journaled protocol is implemented (`workspace-archive.ts`; ATTACHMENT-ARCHIVE-AND-RESTORE-DESIGN.md §3–§7). The workspace stays in localStorage; the workspace repository has no IndexedDB access. No other migration exists or is planned in 5.0.2 |
| **D-502-05** | **APPROVED:** formal closure of Phase 5.0.2, subject to the date/timezone correction | Same | "D-502-05: I authorize formal closure of Phase 5.0.2, subject to the following final correction." | Correction made (§2), documentation only. Phase 5.0.2 **CLOSED** (PHASE-5.0.2-CLOSURE-REPORT.md) |

## 2. Date and timezone correction for D-502-01 (investigated)

| Item | Finding |
|---|---|
| Owner's statement | The authorization was given on **2026-12-01, Eastern Time** |
| Earlier record | 2026-12-02, in this register, the migration record, the closure report and the code record |
| Cause | **UTC conversion.**<br>• The development environment runs in UTC (`/etc/timezone` = Etc/UTC; every commit and log is in UTC).<br>• When the authorization message arrived, the environment's date had already rolled to 2026-12-02 UTC.<br>• I recorded that UTC calendar date without converting to the owner's timezone. |
| What the evidence fixes | • **Earliest:** received after 2026-12-02T00:00:00Z, when the environment reported the date change. That is 2026-12-01 19:00 EST.<br>• **Latest:** received before 2026-12-02T03:09:16Z, the commit `99fa7ce` that recorded it. That is 2026-12-01 22:09 EST.<br>• **Exact minute:** not recorded by the environment. **Not invented here.** |
| Corrected record | **Authorization event: 2026-12-01 (ET).** Same event in UTC: **2026-12-02**, between 00:00 and 03:09 UTC. Both are labelled wherever the date appears |
| Values left unchanged, by instruction | • `OWNER_AUTHORIZATION.authorizedAt = "2026-12-02"` and the reference text "Owner decision D-502-01, 2026-12-02 (…)" in the qualified code `99fa7ce`, which the Settings panel displays.<br>• The commit message of `99fa7ce`.<br>Both are the **UTC calendar date** of the same event. They were left unchanged to keep the qualified implementation intact (no functional effect). Recorded as KI-502-01 (CLOSURE-REPORT §5): the label can gain an explicit "UTC" or the ET date the next time application code changes |

## 3. Inherited decisions honoured (not reopened)

| Decision | How 5.0.2 respects it |
|---|---|
| O-1 (2026-11-27): personal Completed, distinct from Submitted/Graded | Implemented as specified |
| O-2 deferral (2026-11-28) | Not read as an authorization. The upgrade stayed off in every build until D-502-01 (2026-12-01 ET; recorded in `99fa7ce`) |
| NSX-029 (2026-11-28): ownership protocol accepted; archive/restore in 5.0.2 | Archive and restore built on the unchanged protocol. Pre-upgrade copies also protect the files they name |
| WC-03 / WC-05 | Progress derived (counting personal Completed, with that stated in the label). "Scored" unchanged |
| WC-04 (5.0.3) | Not started |
| 5.0.1 decisions A–D; bundle budgets | Unchanged and enforced |
| NSX-027: real Canvas gated | Unchanged. The simulated provider stays labelled |
| NSX-028: 4.4 frozen | No legacy file changed |

## 4. Engineering decisions (within engineering authority; recorded for transparency)

| ID | Decision | Why |
|---|---|---|
| E-502-01 | The workspace is v2 **in memory** in every build. A build that may not upgrade saves v1 whenever that is lossless and refuses (never drops) anything v1 cannot hold | One lifecycle selector everywhere |
| E-502-02 | The upgrade is enabled only by the recorded owner authorization. Build-time overrides exist only for automated qualification: `closed` (closing always wins) and `qualification`. Both show a permanent banner. No runtime switch exists | Real data can be upgraded only by an authorized build |
| E-502-03 | Pre-upgrade copies are a list of entries, each holding the exact original text | A later upgrade never replaces an earlier copy (BR-2) |
| E-502-04 | Personal Completed on Canvas assignments uses the 5.0.1 overlay store | The overlay is separate from the v1 workspace |
| E-502-05 | The workspace archive is a standard uncompressed ZIP | It opens in the Files app; no new dependency |
| E-502-06 | Destination routing uses only official Canvas fields; external tools open through Canvas's own launch | Established routing rules |
| E-502-07 | Spec 5.2.2: without room for the in-browser copy, the upgrade runs only after the user downloads the exact original and confirms; verification and restore still apply | Required by the 5.0.0 specification |
