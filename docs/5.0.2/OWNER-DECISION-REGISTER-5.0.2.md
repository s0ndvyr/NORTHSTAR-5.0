# Phase 5.0.2 — Owner Decision Register

Every decision below is recorded as **pending** until the owner answers. The phase implements the recommended defaults where code needed a default. A recommendation is not treated as an approval, and nothing irreversible runs without D-502-01.

## 1. Decisions needed from the owner

| ID | Question | Options and consequences | Recommendation | Current implementation |
|---|---|---|---|---|
| **D-502-01 (O-2)** | Authorize the first persisted v2 write (the saved-data upgrade) on your devices? | **Authorize:**<br>• One reviewed commit records the authorization reference in `OWNER_AUTHORIZATION` (`apps/web/src/domain/data-upgrade-gate.ts`) and is qualified.<br>• On each device, the next change you make saves an exact copy of the original, then writes v2.<br>• Personal Completed and personal target dates become available for NORTHSTAR (local) assignments.<br><br>**Defer:**<br>• Everything works as today.<br>• Local assignments cannot be marked Completed or given a target date (Canvas assignments can).<br>• The upgrade stays qualified but unexecuted. | **Authorize.** Archive-first, verified, reversible (MIGRATION-EXECUTION-AND-ROLLBACK-RECORD.md); T-M5..T-M15 pass | Gate **closed** (`OWNER_AUTHORIZATION = null`). No stored data has been upgraded anywhere outside disposable test browsers |
| D-502-02 (BR-3) | After the upgrade, should the offer to download a backup of the original be dismissible or blocking? | **Dismissible:** the exact original is already kept in the browser; the notice offers Download original and Dismiss.<br>**Blocking:** you must download before continuing, at the cost of an extra step on an iPad | **Dismissible** | Dismissible notice, shown only on the save that performed the upgrade |
| D-502-03 | How should the pre-upgrade copy be shown in Settings? | **Listed** in Settings › Saved data with Download, Restore and Remove, and never removed automatically.<br>**Alternative:** download-only, which removes the in-app rollback | **List with Download, Restore and Remove; never automatic** | As recommended; Remove and Restore both ask for confirmation |
| D-502-04 | Cross-store atomicity for attachments | **Keep the journaled two-store protocol:** validate, check space, journal, add bytes, save workspace, release, clear journal. Failures and interruptions are detected and repaired only with confirmation.<br>**Move the workspace into IndexedDB:** true single-transaction atomicity, but it is a persisted-architecture change needing its own authorization and migration | **Keep the journaled protocol**; revisit only if a real failure is ever observed | Journaled protocol (ATTACHMENT-ARCHIVE-AND-RESTORE-DESIGN.md) |
| D-502-05 | Approve formal closure of Phase 5.0.2 | See PHASE-5.0.2-CLOSURE-REPORT.md §8 | Approve, with D-502-01 answered either way | — |

## 2. Inherited decisions honoured (not reopened)

| Decision | How 5.0.2 respects it |
|---|---|
| O-1 (2026-11-27): personal Completed exists, distinct from Submitted/Graded | Implemented as specified (PERSONAL-COMPLETED-STATE-SPECIFICATION.md) |
| O-2 deferral (2026-11-28) | The deferral is not read as an authorization. The gate is closed until D-502-01 |
| NSX-029 (2026-11-28): ownership protocol accepted; archive/restore deferred to 5.0.2 | Archive and restore built on the unchanged protocol: bytes freed only when nothing saved uses them, orphans removed only after confirmation, copies protected |
| WC-03 / WC-05 | Progress is still derived; "Scored" is unchanged. Progress now counts personal Completed, and the label says so (spec §5) |
| WC-04: course archive/hide in 5.0.3 | Not started |
| 5.0.1 decisions A–D, bundle budgets | Unchanged. Budgets enforced (JS 800/250 KiB, CSS 125 KiB, combined gzip 300 KiB) |
| NSX-027: real Canvas gated | Unchanged. All provider evidence uses the labelled simulated provider |
| NSX-028: 4.4 frozen | No legacy file changed |

## 3. Decisions taken inside engineering authority (recorded for transparency)

| ID | Decision | Why |
|---|---|---|
| E-502-01 | The workspace is v2 **in memory** on every build. While the gate is closed, saves stay v1 whenever that is lossless, and anything v1 cannot hold is refused (never silently dropped) | Lets every workspace use the single lifecycle selector now, without writing v2 |
| E-502-02 | The gate can be opened only by the recorded owner authorization or by a qualification build (`NORTHSTAR_O2_GATE=qualification`), which shows a permanent banner. No runtime switch exists | Prevents any accidental upgrade of real data while still qualifying the upgrade in a real browser |
| E-502-03 | Pre-upgrade copies are a list of `{ id, archivedAt, revision, raw }` (raw = exact text) instead of one key holding the text | A later upgrade of different v1 text, for example after a rollback, never replaces an earlier copy (BR-2) |
| E-502-04 | Personal Completed on **Canvas** assignments is available now | It is stored in the 5.0.1 provider overlay, which is separate from the v1 workspace, so it is outside O-2. Rollback note: a 5.0.1 build shows it without a label |
| E-502-05 | The workspace archive is a standard uncompressed ZIP | It opens in the iPad Files app. No new dependency |
| E-502-06 | Destination routing uses only official Canvas fields, and an external tool opens through Canvas's own launch | Matches the established 4.4 routing rules. NORTHSTAR must not forge a tool launch |
