# Phase 5.0.2 — Requirements Completion Register

**Status vocabulary:**
- **Implemented** — code exists and is exercised by tests.
- **Qualified** — passed `qualify.sh` on the delivered commit (§3).
- **Gated** — needs an owner or external authorization before it takes effect on real data.
- **Deferred** — approved for a later phase; not claimed here.

No row is marked complete on documentation alone.

## 1. Requirements

| ID | Source | Requirement (short) | Status | Code evidence | Test evidence | Qualification | Outstanding / risk |
|---|---|---|---|---|---|---|---|
| R-502-01 | O-2; NS-DATA-003 (migration part); V1-TO-V2 spec | Archive-first, reversible v1→v2 persisted upgrade, wired, with rollback | **Implemented, qualified; execution Gated (D-502-01)** | `academic-schema.ts`, `academic-repository.ts` (`upgradeStoredWorkspace`, `saveAcademicSnapshotResult`, pre-upgrade copies), `migration-procedure.ts`, `data-upgrade-gate.ts`, `DataUpgradePanel.tsx` | T-M1..T-M15: `workspace-upgrade.test.ts` (24), `migration-procedure.test.ts`, `assignment-lifecycle*.test.ts`; J59, J66, J67; NC-1..NC-8b | §3 | First persisted v2 write needs D-502-01. R-502-01..03 |
| R-502-02 | O-2 spec §10 | First-save backup offer (BR-3) and pre-upgrade copy exposure | **Implemented as recommended; decisions pending** (D-502-02, D-502-03) | App upgrade notice; `DataUpgradePanel.tsx` | J66 (download original, restore, remove) | §3 | Owner confirmation |
| R-502-03 | NSX-029; NS-DATA-007; NS-DATA-005 (archive part) | Binary attachment archive and restore; manifest and metadata consistency; cross-store failure handling; interrupted-operation recovery; quota handling; orphan detection and recovery; safe deletion | **Implemented, qualified** | `zip-store.ts`, `workspace-archive.ts`, `assignment-artifact-storage.ts`, `WorkspaceArchivePanel.tsx`, `StorageHealthPanel.tsx`, App interrupted-restore notice | `workspace-archive.test.ts` (12), `zip-interop.test.mjs` (1); J61, J62, J63; earlier attachment journeys unchanged | §3 | Cross-store atomicity by journal (D-502-04). Device quota measurement is D-6 (5.0.6) |
| R-502-04 | NS-DATA-008; O-1 | Personal Completed distinct from provider Submitted/Graded; local actions never create provider facts; both visible, surviving sync and reconciliation | **Implemented, qualified.** Local (v1-stored) assignments get Completed once the gate opens; Canvas assignments have it now | `academic.ts` (model, selector), `academic-repository.ts` (guards), `academic-projection.ts` (status-1 v2), `provider-store.ts` (overlay), `AssignmentState.tsx`; architecture guard rule CS-4 | CS-1..CS-6: lifecycle tests, `academic-repository.test` (boundary, notifications), `academic-projection.test` (status-1 v2), `assignment-lifecycle-v1.test`; J47, J60, J65, J66; guard negative controls | §3 | — |
| R-502-05 | NS-DATA-004 | Required-field schema gaps | **Implemented** (term `source`, draft `updatedAt`, `providerState`); FileAsset and StudyArtifact need no change (documented) | `academic.ts`, `academic-schema.ts`, validators | `workspace-upgrade.test` (NS-DATA-004 tests), J66 | §3 | — |
| R-502-06 | NS-ACAD-002 | Assignment organization and cross-workspace synchronization (planning status, search/filter, notes, shared projections) | **Implemented, qualified** for 5.0.2: planning groups, personal and official facets, target-date sort, grouped/list view | `App.tsx` Assignments, `workspace-intelligence.ts` | `workspace-intelligence` via `academic-repository.test`, J35 (create/update), J59, J60, J65 | §3 | — |
| R-502-07 | 5.0.2 scope (personal deadlines, statuses, priorities) | Personal target date, status and priority, separate from official facts | **Implemented.** Target date for local assignments needs v2 (gate); for Canvas assignments it works now (overlay) | `AssignmentEditor`, overlay editor, calendar targets | `academic-repository.test` (invalid target refused), J59 (disabled with reason), J65 | §3 | Local target date Gated with D-502-01 |
| R-502-08 | 5.0.2 scope; WORKSPACE-INTEGRATION-CONTRACTS | Coursework visibility, workload, course and calendar relationships, consistent across workspaces | **Implemented, qualified** | CROSS-WORKSPACE-INTEGRATION-RECORD.md | listed there | §3 | Full Calendar, Resources and Dashboard Studio remain 5.0.3/5.0.4 |
| R-502-09 | Product direction (assignment §2) | External destinations: Google Docs → document; external tools → the tool (through Canvas's launch); writing and PDF → Canvas page; Canvas link kept but not primary | **Implemented, qualified** | `assignment-destination.ts`, `ProviderViews.tsx` | `assignment-destination.test.ts` (5), J68 | §3 | Real tool behaviour unverified (NSX-027) |
| R-502-10 | NS-UX-003 (automated part) | New surfaces meet the automated accessibility checks in both themes and at iPad and 320 px widths | **Qualified** | CSS tokens only | accessibility journeys (8), J55 | §3 | Manual AT and physical iPad remain D-6 (5.0.6) |
| R-502-11 | Assignment §7 | Bundle budgets kept with their negative tests | **Qualified** | `bundle-budget.mjs` (unchanged limits) | `bundle-budget.test.mjs` (10); check-bundle step | §3 | — |

## 2. Defects found and fixed in this phase

| ID | Defect | Origin | Fix | Regression evidence |
|---|---|---|---|---|
| D-502-D1 | Settings › Export backup failed while Canvas was connected: Settings received the merged view, which fails local validation | Pre-existing (5.0.1) | Settings receives the local workspace | J64 fails on the old code (NC-9) and passes now |
| D-502-D2 | Identical content in a different key order was treated as a change, so the first edit after a fresh seed was preserved as a conflict | Introduced during 5.0.2 development; caught by the browser suite before any commit | Conversions preserve key order; equality is order-independent | `workspace-upgrade.test` key-order tests; NC-8b |

## 3. Qualification of the delivered commit

`qualify.sh` on **`ca4b98605df064d0e6321dff74b0e8a42225ee09`** (tree `ccf940b5…`): **ALL STEPS PASSED** (`evidence/qualification-ca4b986.log`). Every "Qualified" row above refers to this run. Commits after it change documentation only. Two earlier failed runs and their root causes are in TEST-EVIDENCE-MAP-5.0.2.md §1.

## 4. Approved deferrals carried (not claimed)

- WC-04 course archive/hide (5.0.3).
- Announcement content (5.0.3, decision B).
- D-4 hosting and headers; D-6 physical iPad and manual AT; NSX-028 legacy retirement (all 5.0.6).
- NSX-027 real Canvas.
- R-501-05/06/07 (5.0.6).
