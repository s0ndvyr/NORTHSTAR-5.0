# Phase 5.0.2 — Owner Decision Register

**Updated 2026-12-02.**
- D-502-01 is **approved** by the owner (§1).
- D-502-02, D-502-03, D-502-04 and D-502-05 are **pending**.

Where code needed a behaviour for a pending decision, the recommended option is implemented and labelled as the default awaiting decision. It is not an approval.

## 1. Decisions taken by the owner

| ID | Decision | Date | Owner's words (verbatim) | Effect |
|---|---|---|---|---|
| **D-502-01 (O-2)** | **APPROVED AND AUTHORIZED:** the v1-to-v2 persisted academic data migration | 2026-12-02 | "D-502-01 — SAVED-DATA MIGRATION: APPROVED AND AUTHORIZED. I authorize the v1-to-v2 persisted academic data migration described in the approved Phase 5.0.0 migration specification and carried into Phase 5.0.2." | Recorded in code as `OWNER_AUTHORIZATION` (`apps/web/src/domain/data-upgrade-gate.ts`, commit `99fa7ce`). Qualified: `qualify.sh` passed all steps on `99fa7ce`. Normal builds from `99fa7ce` on may upgrade a device's stored workspace |

**What the authorization does and does not mean:**
- It **does not mean any saved data has been migrated.** No device's data has been changed by this decision.
- A device's data is migrated only when **an authorized build** (commit `99fa7ce` or later) runs on that device **and** the user makes a change there. Opening the app never writes.
- The migration keeps an exact copy of the original first (MIGRATION-EXECUTION-AND-ROLLBACK-RECORD.md).
- The owner's live preview data changes only after the owner updates the Codespace to this branch and then edits something.
- The authorization covers the migration as specified in 5.0.0 and carried into 5.0.2. The three implementation deviations (all safer or additive) are listed in MIGRATION-EXECUTION-AND-ROLLBACK-RECORD.md §6 and summarized in the closure report, so the owner can object to any of them before closure.

## 2. Decisions still needed from the owner (exact wording, recommendation, and what is built)

### D-502-02 — first-save backup offer (BR-3)

> **Question:** After the saved-data upgrade, should the offer to download a backup of the original data be **dismissible** or **blocking**?

| Option | Consequence |
|---|---|
| **Dismissible** (recommended) | A notice appears on the save that performed the upgrade, with "Download original" and "Dismiss". The exact original is already kept in the browser (Settings › Saved data), so dismissing loses nothing |
| Blocking | You must download the original before continuing. It is an extra step on an iPad, and it adds no protection beyond the in-browser copy |

**Built:** the dismissible notice, as the recommended default awaiting this decision. If you choose blocking, it is a small change and is re-qualified.

### D-502-03 — exposure of the pre-upgrade copy in Settings

> **Question:** How should the pre-upgrade copy of your original data be shown in Settings?

| Option | Consequence |
|---|---|
| **Listed with Download, Restore and Remove; never removed automatically** (recommended) | You can save it, roll back to it (with confirmation; the replaced data goes to the recovery store) or delete it (with confirmation) |
| Download only | No in-app rollback; the copy can only be taken out of the browser |

**Built:** the recommended listing, as the default awaiting this decision.

### D-502-04 — cross-store atomicity for attachments

> **Question:** Keep the journaled two-store protocol for archive restore (workspace in browser storage, files in the browser database), or plan to move the whole workspace into the browser database for single-transaction atomicity?

| Option | Consequence |
|---|---|
| **Keep the journaled protocol** (recommended) | Not atomic, but every partial state is detected and repaired only with your confirmation; no used file is deleted and no unverified workspace replaces yours. No further data migration |
| Move the workspace into IndexedDB (a later phase) | True atomicity, but a second persisted-data migration that needs its own authorization, plus new recovery paths |

**Built:** the journaled protocol (ATTACHMENT-ARCHIVE-AND-RESTORE-DESIGN.md §7).

### D-502-05 — formal closure of Phase 5.0.2

> **Question:** Approve formal closure of Phase 5.0.2 on qualified commit `99fa7ce5600d0c0430b29ca28ce66d3a0b184ad8` (tree `71c9d6bebf07d8c9372eb813cfeb633b4309916c`)?

The closure report §6 states that every mandatory requirement is implemented and qualified. It also states that D-502-02..04 can be decided at closure: the built defaults are the recommendations.

## 3. Inherited decisions honoured (not reopened)

| Decision | How 5.0.2 respects it |
|---|---|
| O-1 (2026-11-27): personal Completed, distinct from Submitted/Graded | Implemented as specified |
| O-2 deferral (2026-11-28) | Not read as an authorization. The upgrade stayed off in every delivered build until D-502-01 (2026-12-02) |
| NSX-029 (2026-11-28): ownership protocol accepted; archive/restore in 5.0.2 | Archive and restore built on the unchanged protocol. Pre-upgrade copies now also protect the files they name |
| WC-03 / WC-05 | Progress derived (now counting personal Completed, with that stated in the label). "Scored" unchanged |
| WC-04 (5.0.3) | Not started |
| 5.0.1 decisions A–D; bundle budgets | Unchanged and enforced |
| NSX-027: real Canvas gated | Unchanged. The simulated provider stays labelled |
| NSX-028: 4.4 frozen | No legacy file changed |

## 4. Engineering decisions (within engineering authority; recorded for transparency)

| ID | Decision | Why |
|---|---|---|
| E-502-01 | The workspace is v2 **in memory** in every build. A build that may not upgrade saves v1 whenever that is lossless and refuses (never drops) anything v1 cannot hold | One lifecycle selector everywhere without writing v2 before authorization |
| E-502-02 | The upgrade is enabled only by the recorded owner authorization. Build-time overrides exist only for automated qualification: `closed`, a verification build that may not upgrade (closing always wins), and `qualification`. Both show a permanent banner. No runtime switch exists | Real data can be upgraded only by an authorized build |
| E-502-03 | Pre-upgrade copies are a list of entries, each holding the exact original text | A later upgrade never replaces an earlier copy (BR-2) |
| E-502-04 | Personal Completed on Canvas assignments used the 5.0.1 overlay store from the start (outside O-2) | The overlay is separate from the v1 workspace |
| E-502-05 | The workspace archive is a standard uncompressed ZIP | It opens in the Files app; no new dependency |
| E-502-06 | Destination routing uses only official Canvas fields; external tools open through Canvas's own launch | Established routing rules; no forged launch |
| E-502-07 | Spec 5.2.2, the no-room-for-a-copy path: the upgrade runs without an in-browser copy only after the user has downloaded the **exact** original and confirmed. It applies to that exact text only, and verification and restore still apply | The 5.0.0 specification requires this path; implemented with the owner's authorization in force |
