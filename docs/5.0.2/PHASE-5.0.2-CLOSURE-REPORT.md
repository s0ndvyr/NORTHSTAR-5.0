# NORTHSTAR Phase 5.0.2 — Closure Assessment (for owner acceptance)

**Date:** 2026-12-02 · **Phase:** 5.0.2 Assignment & Coursework Experience · **Status:** all mandatory requirements are implemented and qualified, and the O-2 migration is authorized. **The phase is not closed:** formal closure (D-502-05) and three presentation and design decisions (D-502-02..04) are yours (§6).

## 1. What was implemented

- **Assignment state separation (NS-DATA-008).**
  - Your planning status and Canvas's official state are two separate fields, shown as two badges with provenance.
  - "Completed (marked by you)" never reads as Submitted or Graded and carries "Not confirmed as submitted".
  - A provider refresh never changes it.
  - Every workspace reads one lifecycle selector, and an automated guard enforces that.
- **Personal Completed and target dates.** Canvas assignments use the provider overlay. NORTHSTAR's own assignments are stored as format v2 after the upgrade. Target dates appear on the Calendar as "YOUR TARGET" and never replace the official due date.
- **Assignments workspace:**
  - personal and official filters;
  - planning groups (Needs attention, Due today, Next 7 days, Later, No due date, Finished);
  - a sort by your target date;
  - summary counts that never merge "completed by you" with "submitted".
- **Work destinations:**
  - a Google document linked in the official instructions;
  - an external tool, opened through Canvas's own launch;
  - writing and PDF work to the Canvas page;
  - the plain Canvas link beside it, not replacing it.
- **Workspace archive (NSX-029).**
  - One .zip with the saved workspace and every attachment's bytes, each with a checksum.
  - Restoring verifies everything first, checks space, journals the operation, adds bytes add-only and replaces the workspace only after confirmation.
  - Failures and interruptions are repaired only with your confirmation.
  - Unused files can be downloaded before removal.
- **Saved-data upgrade (O-2), archive-first and reversible**, now **authorized and enabled** (§3).
- **Schema gaps (NS-DATA-004).** Term origin and draft update time were added; Canvas state is stored separately.
- **Defects fixed:**
  - D-502-D1 (from 5.0.1): Export backup failed while Canvas was connected.
  - D-502-D2: a false conflict after the first edit, caught during development.

## 2. Qualification (actual results)

| | |
|---|---|
| **Qualified commit** | `99fa7ce5600d0c0430b29ca28ce66d3a0b184ad8`, tree `71c9d6bebf07d8c9372eb813cfeb633b4309916c`. It records your authorization |
| Command | `bash apps/web/scripts/qualify.sh`, unmodified, in the project test environment (Node 22.23.5, npm 11.6.2, Chromium 1194) |
| **Result** | **RESULT: ALL STEPS PASSED** (20 of 20). Log `evidence/qualification-99fa7ce.log`, SHA-256 `7c897c64…94bb` |
| Unit and script tests | 29 files, **290 passed**, including T-M1..T-M15 (5.0.1 baseline: 246) |
| Browser, default build (authorized) | **67 passed**, 2 skipped by design |
| Browser, security policy enforced | **68 passed**, 1 skipped by design |
| Browser, verification build that may not upgrade | **65 passed**, 4 skipped by design |
| Real 5.0.1 build against upgraded data | **11 of 11 checks passed** (`evidence/old-build-compat-result.txt`) |
| Bundle | JS 702.2/800 KiB raw, 210.5/250 KiB gzip; CSS 98.3/125 KiB; combined 228.8/300 KiB |
| Dependency audit | 0 vulnerabilities |
| Branch | `claude/northstar-5-0-1-impl-re525z`. Local only; not pushed or deployed. Commits after `99fa7ce` change documentation only |

**Qualification history:** `ed8f7c3` and `b15f891` failed; their root causes were fixed (test isolation, and the known R-501-05). `ca4b986` passed before your authorization. All logs are in `evidence/`.

## 3. Migration authorization and safety

- **Authorization:** D-502-01 approved by you on 2026-12-02, quoted verbatim in OWNER-DECISION-REGISTER-5.0.2.md. Recorded in code (`OWNER_AUTHORIZATION`) in `99fa7ce`, and qualified there.
- **Your live saved data has NOT been migrated.** Authorization is not migration. A device's data is migrated only when a build from `99fa7ce` or later runs on that device and you change something there. Opening the app never writes. In your Codespace preview, that means after you update to this branch and then make an edit.
- **Safety, verified:**

| Protection | Evidence |
|---|---|
| An exact copy of the original is stored and read back before anything v2 is written; if it cannot be, nothing is upgraded | T-M6, T-M7, J66, J69; NC-1, NC-3, NC-12 |
| v2 is verified to convert back to the original **byte for byte**, then read back after writing; any failure restores the exact original | T-M6, T-M9; NC-2 |
| An interrupted upgrade leaves v1 readable and retries cleanly | T-M8 |
| Storage full: only after you download the exact original and confirm (spec 5.2.2); declining changes nothing | J69, two unit tests, NC-10 |
| Rollback restores the exact original and keeps the replaced data | T-M13, J66; NC-5 |
| Conflicts and recovery copies are preserved; v1 conflict entries are never rewritten | T-M10, T-M11 |
| Attachments are never touched; files named by the copy are protected | T-M15 (unit and browser) |
| Old builds: real 5.0.1 refuses to load v2 as its own, never overwrites it, and imports the older-version export | T-M4; real old-build check |
| Lossy downgrade is disclosed (Completed shows as In progress) | T-M12, J66 |

**Conclusion:** no tested failure path destroys or overwrites your recoverable v1 data without an exact copy existing, either in the browser or as the download you confirmed.

**Deviations from the 5.0.0 specification** (MIGRATION record §6). All are safer or additive; tell me if you object to any:
1. Original copies are kept as a list, so a later upgrade never replaces an earlier copy.
2. Rollback first keeps the replaced v2 data in the recovery store.
3. v2 also carries the two NS-DATA-004 fields and the optional personal target date.

## 4. Remaining owner decisions (not approved; the built defaults are the recommendations)

| ID | Exact question | Recommendation | Built today |
|---|---|---|---|
| **D-502-02** | After the saved-data upgrade, should the offer to download a backup of the original data be **dismissible** or **blocking**? | **Dismissible:** the exact original is already kept in the browser | Dismissible notice (default awaiting your decision) |
| **D-502-03** | How should the pre-upgrade copy of your original data be shown in Settings? | **Listed with Download, Restore and Remove; never removed automatically** | As recommended (default awaiting your decision) |
| **D-502-04** | Keep the journaled two-store protocol for archive restore, or plan to move the whole workspace into the browser database for single-transaction atomicity? | **Keep the journaled protocol:** moving would be a second data migration | Journaled protocol |
| **D-502-05** | Approve formal closure of Phase 5.0.2 on `99fa7ce`? | **Approve** (§6) | — |

## 5. Outstanding defects and deferred requirements

- **Defects open in 5.0.2:** none.
- **Carried, owner-accepted:**

| Item | Target |
|---|---|
| R-501-05: typing during the 0.2-second page transition can be lost (seen once in testing; saved data is never affected) | 5.0.6 |
| R-501-06 / R-501-07: in-memory bridge sessions; unencrypted local data, including archives and backups (R-502-07) | 5.0.6 security review |
| Real Canvas verification (NSX-027, V-501-01..05), including real external-tool and Google behaviour | Phase enabling real Canvas |
| Physical iPad and manual accessibility checks (D-6), now including archive download/restore in Safari and Files, and device storage quota | 5.0.6 |
| Course archive/hide (WC-04); announcement content (decision B); full Calendar, Resources and Dashboard Studio; AI provider | 5.0.3–5.0.5 |

## 6. Readiness for formal closure

**Ready for formal closure, pending your decisions.**
- Every mandatory 5.0.2 requirement inherited from 5.0.0 and 5.0.1 is implemented, qualified and traced (REQUIREMENTS-TRACEABILITY-5.0.2.md). That covers O-2, NSX-029, NS-DATA-008, NS-DATA-004 and NS-ACAD-002.
- The migration is authorized, with its safety qualified.
- The working tree is clean and there are no open defects.
- **Closure requires:**
  - **D-502-05** (closure approval);
  - your answers to **D-502-02..04**, or an explicit statement that the built recommended defaults stand.

If you choose "blocking" for D-502-02, I will make that small change and re-qualify before closure. Phase 5.0.3 has not begun and will not begin until you approve closure.
