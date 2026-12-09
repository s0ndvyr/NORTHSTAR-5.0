# Phase 5.0.2 — Requirements Traceability Matrix

Traces every requirement carried into 5.0.2 to its implementation, its tests and the qualified result.
- **Sources:** 5.0.0 REQUIREMENTS-TRACEABILITY.md, PHASE-5.0.0-OWNER-DECISION-PACKET.md §3 (entry criteria for 5.0.2), PHASE-5.0.1-COMPLETION-REGISTER.md (carried items), and the 5.0.2 assignment.
- **Qualification column:** refers to `qualify.sh` on `99fa7ce5600d0c0430b29ca28ce66d3a0b184ad8` (tree `71c9d6be…`): ALL STEPS PASSED.
- **Audit date:** 2026-12-02 UTC (2026-12-01 ET), end-to-end phase audit. Final state: all owner decisions approved; Phase 5.0.2 CLOSED.

## 1. Inherited from 5.0.0 and 5.0.1

| Inherited ID (wording, short) | 5.0.2 entry criterion | R-502 | Implementation | Tests | Qualified | Status |
|---|---|---|---|---|---|---|
| **O-2** written authorization for the v1→v2 persisted migration | "written owner authorization to run the migration" | R-502-01 | `OWNER_AUTHORIZATION` (`data-upgrade-gate.ts`) | gate test; the closed verification build | yes | **Satisfied:** D-502-01, 2026-12-01 (ET) / 2026-12-02 (UTC) |
| O-2 / NS-DATA-003 migration part: versioned migration, backup, restore, recovery | "T-M5..T-M15 green in CI on the wiring commit; archive-first, reversible procedure as designed" | R-502-01, R-502-02 | `academic-schema.ts`, `academic-repository.ts` (`upgradeStoredWorkspace`, `saveAcademicSnapshotResult`, pre-upgrade copies, `storedV1TextForExport`), `migration-procedure.ts`, `DataUpgradePanel.tsx`, App notices | T-M1..T-M15 (`workspace-upgrade.test.ts` 26, `migration-procedure.test.ts`, `assignment-lifecycle*.test.ts`); J59, J66, J67, J69; real 5.0.1 build check 11/11; NC-1..NC-12 | yes, all three builds | **Met.** "Green in CI": `qualify.sh` (the same steps as CI) passed; GitHub Actions runs when you push the branch |
| **NSX-029** / NS-DATA-007 / NS-DATA-005 archive part: binary attachment archive and restore, cross-store atomicity | "specification and implementation of binary attachment archive/restore; cross-store atomicity design" | R-502-03 | `zip-store.ts`, `workspace-archive.ts`, `assignment-artifact-storage.ts`, `WorkspaceArchivePanel.tsx`, `StorageHealthPanel.tsx` | `workspace-archive.test.ts` (12), `zip-interop.test.mjs`; J61, J62, J63 | yes | **Met.** Atomicity by journal, as approved (D-502-04) |
| **NS-DATA-008** personal versus provider-owned status; personal `completed` | "schema split and personal completed state" | R-502-04 | `academic.ts` (model, `selectAssignmentLifecycle`), repository guards, projection status-1 (v2), overlay `completed`, `AssignmentState.tsx`; architecture guard CS-4 | CS-1..CS-6; J47, J60, J65, J66 | yes | **Met** |
| **NS-DATA-004** field-level catalogue: schema-change gaps | "NS-DATA-004 required-field gaps that need a schema change" | R-502-05 | term `source`, draft `updatedAt`, `providerState`. FileAsset and StudyArtifact need no change (DATA-MODEL-AND-LIFECYCLE-CHANGES.md §3) | NS-DATA-004 tests; J66 | yes | **Met** |
| **NS-ACAD-002** assignment organization and cross-workspace synchronization (phase 5.0.2) | completion of the foundation slice | R-502-06, R-502-08 | Assignments workspace (groups, facets, target sort), dashboard, notifications, calendar, course hub, study guide, search, AI context | `academic-repository.test`, `ai-assistance.test`; J35, J59, J60, J65 | yes | **Met** for 5.0.2 scope. Dashboard Studio, full Calendar and Resources are 5.0.3/5.0.4 |
| 5.0.1 carry: O-2 and NSX-029 (completion register row "Carried 5.0.0 deferrals") | as above | — | as above | as above | yes | **Closed in 5.0.2** |
| 5.0.1 carry: announcements content (decision B) | deferred to 5.0.3 | — | link-only (unchanged) | — | — | **Deferred** (approved) |

## 2. 5.0.2 assignment scope

| Scope item (assignment §3, §2) | R-502 | Evidence | Status |
|---|---|---|---|
| Assignment organization and tracking | R-502-06 | J35, J59, J65 | Met |
| Personal deadlines, statuses, priorities | R-502-07, R-502-04 | J59, J60, J65, J66; unit guards | Met |
| Coursework visibility and workload; course and calendar relationships | R-502-08 | CROSS-WORKSPACE-INTEGRATION-RECORD.md | Met |
| Assignment progress and intelligence; lifecycle coordination | R-502-04, R-502-08 | progress and notification tests; AI context test | Met |
| External destinations: Google Docs, external tools, writing and PDF to Canvas; Canvas link kept, not primary | R-502-09 | `assignment-destination.test.ts`, J68 | Met (real tools unverified: NSX-027) |
| No submission, quiz engine or editor; no false provider status | NS-SCOPE-001, CS-3 | architecture guard (scope rules); `assignment-lifecycle-v1.test` | Met |
| Bundle budgets and negative tests | R-502-11 | `bundle-budget.test.mjs`; budget step | Met |
| Automated accessibility of new surfaces | R-502-10 | accessibility journeys, J55 | Met (manual AT and iPad: D-6, 5.0.6) |

## 3. Assignment §4A migration protections → evidence

See MIGRATION-EXECUTION-AND-ROLLBACK-RECORD.md §4 (protections 1–10) and §8 (failure guarantee). Every row has a test, and the four core protections have a negative control: archive (NC-1, NC-3, NC-12), lossy guard (NC-2), rollback preservation (NC-5) and gate (NC-7).
