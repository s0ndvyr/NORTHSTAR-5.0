# Phase 5.0.2 — Entry Assessment

> Historical record of the phase entry (2026-12-01). Since then the owner approved D-502-01 (O-2) on 2026-12-01 ET (2026-12-02 UTC) and closed the phase (D-502-05); current decisions are in OWNER-DECISION-REGISTER-5.0.2.md.

**Date:** 2026-12-01 · **Phase:** 5.0.2 Assignment & Coursework Experience · **Branch:** `claude/northstar-5-0-1-impl-re525z` (the designated development branch; local only, not pushed)

## 1. Repository state at entry

| Check | Result |
|---|---|
| Branch / HEAD at entry | `claude/northstar-5-0-1-impl-re525z` at `f0d2c629e54b2007f93b566d943e1230bd185391` (5.0.1 final HEAD) |
| Working tree | Clean |
| Full history | Present (`git rev-parse --is-shallow-repository` = false since the 2026-11-30 bundle fix) |
| 5.0.1 register correction | Incorporated by fast-forward to `929a2a91a84ab7cc3f72e9e77e93775d35ce5f40` (one file, documentation only). This is the 5.0.2 baseline |
| Toolchain | Node 22.23.5, npm 11.6.2 (unchanged) |

## 2. 5.0.1 closure baseline (confirmed, not reopened)

- **Formal closure:** approved by the owner. The final Codespaces qualification passed.
- **Qualified code commit:** `412f9552a1a15b9b38731da715b2c3f7728d2b94`. Only documentation changed after it.
- **Announcements:** link-only in 5.0.1. Content retrieval is deferred to 5.0.3 (owner decision B).
- **Real Canvas:** still gated by NSX-027 written authorization. The simulated provider stays labelled as simulated.

5.0.1 was not reopened. One pre-existing 5.0.1 defect was found and fixed during 5.0.2 (D-502-D1, §5).

## 3. Inherited 5.0.2 requirements (from the 5.0.0 decision packet §3 and the completion register)

| Inherited item | State found in the code at entry |
|---|---|
| **O-2:** v1→v2 migration; T-M5..T-M15 green in CI; archive-first and reversible | The record conversion existed but was unwired (`assignment-lifecycle.ts`). The archive-first procedure existed but was unwired (`migration-procedure.ts`). T-M6..T-M9 and T-M13 were tested at procedure level only. Not executable in the app. No stored data had been changed |
| **NSX-029:** binary attachment archive/restore and cross-store atomicity | Ownership protocol implemented and accepted: safe release, orphan audit, confirmation before removal. No binary archive or restore |
| **NS-DATA-008:** schema split and personal `completed` | v1 guards only. The Canvas overlay had no `completed`. The 5.0.1 projection merged official and personal state into one display field |
| **NS-DATA-004:** required-field gaps needing a schema change | Two gaps: AcademicTerm `sourceKind` and WritingDraft `updatedAt` (ENTITY-IMPLEMENTATION-MAPPING.md §3). ProviderAssignmentState is designed as `providerState`. FileAsset `ownerType`/`storageRef` and StudyArtifact `kind` were dispositioned as needing no schema change |
| **NS-ACAD-002:** assignment organization and cross-workspace synchronization | Foundation slice: create/edit/delete, personal status, search, filter, notes, shared projections |

## 4. Genuinely unresolved owner decisions (everything else is already authorized)

| ID | Decision | Recommendation | Blocks |
|---|---|---|---|
| **D-502-01 (O-2)** | Authorize the **first persisted v2 write** on your devices | Authorize. The upgrade is implemented and qualified with the gate open in a disposable browser, and it is archive-first and reversible | The upgrade only. Everything else works with the gate closed |
| D-502-02 (BR-3) | First-save backup offer: dismissible or blocking | Dismissible, as implemented: the exact original copy already protects the data | Nothing until D-502-01 |
| D-502-03 | How the pre-upgrade copy is shown in Settings | Listed with Download, Restore and Remove. Never removed automatically. Implemented as recommended | Nothing until D-502-01 |
| D-502-04 | Cross-store atomicity design | Keep the journaled two-store protocol. Do not move the workspace into IndexedDB now: that is a persisted-architecture change needing its own authorization | Nothing |

None of these decisions blocked work: everything authorized was built and qualified with the O-2 gate closed by default (`apps/web/src/domain/data-upgrade-gate.ts`).

## 5. Work plan (internal work packages, all completed in this phase)

1. **P1 — schema v2:**
   - v2 in memory, with reversible v1↔v2 conversion;
   - the O-2 gate;
   - the wired archive-first upgrade;
   - backups, conflicts and pre-upgrade copies.
2. **P2 — personal Completed state** and the lifecycle selector in every workspace.
3. **P3 — NSX-029 workspace archive** with attachment bytes:
   - journaled restore;
   - quota checks;
   - orphan recovery.
4. **P4 — assignment experience:**
   - planning groups and status facets;
   - personal target dates;
   - work destinations;
   - calendar targets.
5. **P5 — qualification:**
   - unit, browser and negative-control tests;
   - `qualify.sh` and CI gain the qualification-build run with the O-2 gate open.
6. **P6 — documentation, evidence and closure report.**
