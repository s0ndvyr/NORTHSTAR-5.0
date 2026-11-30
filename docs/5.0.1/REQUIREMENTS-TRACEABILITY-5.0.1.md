# Phase 5.0.1 — Requirements Traceability and Implementation Register

> Final per-requirement results (implementation, code/docs, tests, result, gap) are in PHASE-5.0.1-COMPLETION-REGISTER.md §2 (2026-11-30).

Deliverables 15 (traceability) and the authoritative implementation register (instruction §8). Original wording is copied from `docs/5.0.0/REQUIREMENTS-TRACEABILITY.md` (requirement and acceptance columns) and `CROSS-APPLICATION-INTELLIGENCE-PLANNING.md` §13; no approved requirement was reworded or replaced.

**Status vocabulary.** *Implemented* = code exists and is exercised by development tests. *Dev-verified (simulated)* = automated development checks pass against the simulated upstream in this environment. *Canvas-verified* = observed on the authorized target tenant — **no row has this status**; the open external checks are V-501-01..05 (TEST-EVIDENCE-MAP-5.0.1.md §4). *Qualified* = passed the formal Phase 5.0.1 gate — not yet run.

## 1. Cross-Application Intelligence requirements (NS-CAI-001 … NS-CAI-010)

| ID | Approved wording | Acceptance (approved) | Priority · deps | Implementation (task → components) | Status | Verification | Documentation | Known limitations / blockers |
|---|---|---|---|---|---|---|---|---|
| NS-CAI-001 | One canonical academic data layer with domain ownership and workspace projections | Shared validated academic snapshot and workspace projections; … full entity catalogue and provider ownership review remain open | P0 · NS-ARCH-002, NS-DATA-001 | Provider entity catalogue and store (`provider-model`, `provider-store`); unified projection consumed by every workspace (`academic-projection`, `App.tsx`); canonical cross-store references | Implemented | Dev-verified (simulated): `academic-projection.test.ts` (15), `provider-sync.test.ts` (16), J47 | CANONICAL-SCHEMA-AND-ENTITY-CATALOGUE.md | v1 snapshot schema unchanged by design (O-2); personal archive/hide of courses is WC-04 (5.0.3) |
| NS-CAI-002 | Typed, versioned, idempotent internal event propagation | Event contract, ordering, duplicate delivery, retry and subscriber recovery tests | P0 · NS-CAI-001, NS-STATE-001 | `provider-events.ts`; generic consumer (`academic-events.ts`); BroadcastChannel propagation and IndexedDB re-read (`useProviderStore`) | Implemented | Dev-verified: `academic-projection.test.ts` "validates envelopes, dedupes and rejects stale revisions"; J53 cross-tab; 5.0.0 academic event tests unchanged | PROVIDER-INTEGRATION-ARCHITECTURE.md §8 | Events are transient by design; consumers re-read durable state |
| NS-CAI-003 | Provider-aware external update strategy with supported webhooks/polling and manual refresh fallback | Provider capability matrix, rate-limit, cursor, freshness and refresh tests | P0 · NS-CAN-001, NS-CAI-002 | Manual, visible-status (configurable), reconnect and initial refresh; no webhooks assumed; cursors, rate limits (`provider-sync`, BFF) | Implemented | Dev-verified (simulated): sync tests (429, cursor, resume, offline queue); J48, J51 | SYNCHRONIZATION-STATE-MACHINES.md; CANVAS-CAPABILITY-AND-FIELD-MAPPING.md | Canvas throttling behaviour on the real tenant unverified (V-501-04) |
| NS-CAI-004 | Field-level source authority and durable provenance | … field-level source authority matrix and source-precedence/conflict tests remain open | P0 · NS-DATA-002, NS-CAI-001 | Field authority matrix as data; structural write separation; overlay validation; materialized field provenance; source notes in the UI | Implemented | Dev-verified: matrix completeness test; overlay authority tests; J48 | FIELD-AUTHORITY-MATRIX.md | — |
| NS-CAI-005 | Conflict preservation, review and auditable resolution; no universal last-write-wins | … provider conflicts and deletion races remain open | P0 · NS-CAI-004, NS-CAI-002 | Conflict kinds and review state machine; CAS re-apply; orphaned-overlay on deletion; restore conflicts | Implemented | Dev-verified: `provider-store.test.ts` (concurrent edit, notice, orphan, CAS), `provider-lifecycle.test.ts`; J52 | CONFLICT-AND-RECONCILIATION.md | — |
| NS-CAI-006 | Offline cached reads with freshness indicators and bounded cache policy | Offline cache, stale labeling, quota and eviction tests | P1 · NS-DATA-003, NS-STATE-001 | IndexedDB provider store; freshness per scope/record; quota eviction of class C only; bounded history/runs/bodies | Implemented | Dev-verified: freshness and eviction unit tests; J51 offline reads, J54 stale labels | OFFLINE-OPERATION.md; DATA-LIFECYCLE…md | Measured iPad quota/eviction is D-6 (5.0.6); numeric thresholds approved by the owner (decision A, 2026-11-30) |
| NS-CAI-007 | Durable offline local writes and safe local recovery; resumable read-only provider refresh when authorized | Local write durability, storage recovery, read checkpoint resume, permission revalidation and deduplication tests; no provider write queue | P0 · NS-CAI-005, NS-CAI-006, NS-CAN-001 | Overlay operations (idempotent) with pending reconciliation; checkpoint resume; reconnect replay; export/restore; integrity check | Implemented | Dev-verified: store/lifecycle/sync tests; J51 | OFFLINE-OPERATION.md; DATA-LIFECYCLE…md | Unreadable-store recovery path not browser-tested (R-501-08) |
| NS-CAI-008 | Visible synchronization lifecycle, error, retry and recovery status | … provider synchronization states/retries remain unimplemented | P1 · NS-CAI-002, NS-CAI-003 | Top-bar indicator, Canvas page (connection, gate, scopes, runs, pending checks, conflicts), source notes, course-hub scope status | Implemented | Dev-verified: J47, J51, J52, J54, J55 | SYNCHRONIZATION-STATE-MACHINES.md §6 | — |
| NS-CAI-009 | Permission-aware adapter and domain-service boundaries for provider operations | Least-privilege, secret isolation and revocation controls; native submission/provider-write workflows are excluded by NS-SCOPE-001 | P0 · NS-SEC-001, NS-CAN-001 | BFF (sealed tokens, CSRF, allowlist, scopes, revocation); granted-resource checks; overlay service as the only write path; guard rules | Implemented | Dev-verified: `bff-security.test.ts` (14), architecture guard + negative controls, J54 | SECURITY-PRIVACY-AND-PERMISSIONS.md | Live permission behaviour unverified (V-501-01/03) |
| NS-CAI-010 | Cross-workspace consistency and recovery verification | … reconnect, conflict and external-provider recovery remain open | P0 · NS-CAI-001…009 | Projection consumed by Dashboard, Assignments, Courses, Calendar, Gradebook, Resources, Study Lab, Review Center links, AI context | Implemented | Dev-verified: J47–J55 plus the 46 5.0.0 journeys | this register | Formal qualification pending |

## 2. Canvas and security requirements assigned to 5.0.1 (completion register §4.2 of 5.0.0)

| ID | Approved wording (short) | Implementation | Status | Verification | Blocker |
|---|---|---|---|---|---|
| NS-CAN-001 | Read-only Canvas adapter and authoritative source mapping | `canvas-mapping`, BFF allowlist, no submit operation | Implemented | Dev-verified (simulated) | Live verification needs NSX-027 (V-501-02) |
| NS-CAN-002 | Read-only sync retry/checkpoint, local conflict preservation and visible freshness/error status | `provider-sync`, store, UI | Implemented | Dev-verified (simulated) | — |
| NS-CAN-003 | Canvas capability matrix for each required object and operation, incl. permissions, limitations, versioning and evidence class | CANVAS-CAPABILITY-AND-FIELD-MAPPING.md; COURSE-CONTENT-COVERAGE-MATRIX.md (generated) | Implemented (documentation + code data) | Drift test | Tenant record gated |
| NS-CAN-004 | Capability claims supported by dated official documentation and explicit evidence classes; tenant verification separately gated | Evidence classes reused from the approved 2026-11-25 research | Implemented (no new live claim) | Review | Tenant verification gated |
| NS-CAN-005 | Every Canvas Worker route and external provider operation mapped (source, method, validation, permission, upstream, errors, boundary, evidence) | BFF route contract table | Implemented for the 5.0 BFF | `bff-security.test.ts`; guard | Legacy Worker frozen (NS-CAN-012, NSX-028) |
| NS-CAN-011 | Canvas API use must be authorized …; no live API access until written permission/partnership status is established | Gate enforced in code (`gateOf`) | **Enforced; external decision open** | "gate is closed" test | **Owner/external: written authorization (NSX-027)** |
| NS-SEC-002 | Privileged provider operations require a narrowly scoped server-side BFF | `server/bff` | Implemented | `bff-security.test.ts` | Production host (D-4, 5.0.6) |
| NS-SEC-003 | Every Canvas Worker route documented with method, path, validation, permission, upstream mapping, error behaviour and security boundary | PROVIDER-INTEGRATION-ARCHITECTURE.md §3 | Implemented for the 5.0 BFF | review + tests | Legacy Worker: NS-CAN-012 mapping (5.0.0) |

## 3. Supporting requirements touched

| ID | Effect in 5.0.1 |
|---|---|
| NS-SCOPE-001 | Preserved: no submission, quiz, discussion or editor capability; guard extended to server code |
| NS-DATA-008 | Preserved and extended: provider Submitted/Graded only from provider state (status-1) |
| NS-MIG-004 / NS-DATA-006 | Extended: new persistence owner traced in inventory §11; guard enforces it |
| NS-SEC-001 | Extended: network client allowed only in the BFF transport, relative paths only |
| NS-UX-003 | Automated contrast/target checks extended to connected surfaces (J55); a pre-existing light-theme label defect fixed. Manual AT remains D-6 |

## 4. Instruction workstreams → requirement coverage

| Workstream (instruction §6) | Requirements | Disposition |
|---|---|---|
| A Canonical data architecture | NS-CAI-001, 004 | Implemented |
| B Canvas integration and provider architecture | NS-CAN-001/005, NS-SEC-002/003, NS-CAI-009 | Implemented; live tenant gated |
| C Course and enrollment intelligence | NS-CAN-001, NS-CAI-001 | Implemented (personal archive/hide → 5.0.3) |
| D Assignment and assessment intelligence | NS-CAN-001, NS-DATA-008 | Implemented read-only (OD-501-01) |
| E Course content coverage | NS-CAN-003 | Implemented; announcements link-only (decision B, retrieval deferred to 5.0.3) |
| F Synchronization and change detection | NS-CAI-003, 008, NS-CAN-002 | Implemented |
| G Authority, provenance, conflicts | NS-CAI-004, 005 | Implemented |
| H Offline and queued reconciliation | NS-CAI-006, 007 | Implemented |
| I Workload and calendar intelligence | NS-CAI-010 (contracts for 5.0.3/5.0.4) | Implemented as data contracts + minimal surfaces |
| J Security, privacy, permissions | NS-SEC-001/002, NS-CAI-009, NS-CAN-011 | Implemented; gate open item external |
| K Lifecycle, retention, migration, recovery | NS-CAI-006/007, NS-DATA-005, NS-MIG-001 | Implemented (no v1 migration: O-2) |
| L Cross-application integration | NS-CAI-010 | Implemented |
| M Documentation and traceability | — | This set (README.md index) |
