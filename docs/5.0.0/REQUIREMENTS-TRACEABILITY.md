# NORTHSTAR 5.0 — Initial Requirements Traceability

> **Phase 5.0.2 (2026-12-02 UTC):** the requirements carried into 5.0.2 (O-2 / NS-DATA-003 migration part, NS-DATA-004 gaps, NS-DATA-005 / NS-DATA-007 archive, NS-DATA-008, NS-ACAD-002) are traced in `docs/5.0.2/REQUIREMENTS-TRACEABILITY-5.0.2.md` (qualified on `99fa7ce`). The rows below record their 5.0.0 status.

> **Phase 5.0.0 status authority (re-reconciled 2026-11-29 at the Phase 5.0.0 closure; earlier 2026-11-28 after the owner decisions):** `PHASE-5.0.0-COMPLETION-REGISTER.md` holds the current per-requirement status, phase assignment, evidence and blockers. Every status cell below starts with the register status at closure (2026-11-29). Requirements owned by later phases keep their 2026-11-28 disposition and are marked "outside Phase 5.0.0". Owner-approved deferrals are shown as deferrals to their phase (5.0.2, 5.0.3 or 5.0.6), never as completed implementation.

Status values: **Planned**, **Audit required**, **Not implemented**, **Not verified**, **In progress**. Implementation progress is not release acceptance; every acceptance criterion still needs evidence.

| ID | Requirement | Priority | Dependencies | Implementation / verification evidence | Status |
|---|---|---|---|---|---|
| NS-ARCH-001 | React + TypeScript + Vite iPad-first PWA | P0 | Engineering foundation | `apps/web/` client, PWA manifest/service worker, committed npm lockfile, successful clean-install/typecheck/build CI, 13 browser journeys including iPad-sized/offline-shell checks; physical iPad Safari remains outstanding | Register 2026-11-29 (Phase 5.0.0 closed): Verified (A-1, `c9ea27f`) (previously: In progress) |
| NS-ARCH-002 | Clear workspace/domain boundaries | P0 | NS-ARCH-001 | Architecture map and dependency-boundary tests | Register 2026-11-29 (Phase 5.0.0 closed): Verified (A-1, `c9ea27f`) (previously: Planned) |
| NS-DATA-001 | Canonical shared academic data model | P0 | Domain boundaries | Shared browser snapshot covers term/course/assignment/resource/study-card/draft/event/grade-item records with relationship validation and backup round-trip tests | Register 2026-11-29 (Phase 5.0.0 closed): Verified (A-1, `c9ea27f`) (previously: In progress) |
| NS-DATA-002 | Field ownership, provenance, and source authority | P0 | NS-DATA-001 | Canonical records carry demo/personal origin metadata and the UI exposes it across assignments, courses, calendar, Gradebook and Study Lab; field-authority/conflict tests remain open | Register 2026-11-29 (Phase 5.0.0 closed): Verified (A-1, `c9ea27f`) (previously: In progress) |
| NS-DATA-003 | Versioned migration, backup, restore, and recovery | P0 | NS-DATA-001 | Validated local JSON export/import and full-snapshot round-trip tests; interrupted writes, storage quota and long-term migration/recovery tests remain open | Register 2026-11-29 (Phase 5.0.0 closed): Verified (A-1, `c9ea27f`) for the 5.0.0 part (backup, restore, recovery); migration **deferred to 5.0.2** (O-2, owner-approved; not executed) (previously: In progress) |
| NS-STATE-001 | Centralized state, persistence, autosave, and drafts | P0 | NS-DATA-001 | Shared revisioned local snapshot with assignment/resource/study/event/grade/draft commands, storage fallback, backup/restore, deterministic cross-tab initialization, two-sided conflict preservation and explicit conflict-export acknowledgement; persistent theme preference | Register 2026-11-29 (Phase 5.0.0 closed): Verified (A-1, `c9ea27f`) (previously: In progress) |
| NS-UX-001 | Unified authoritative design system | P0 | NS-ARCH-001 | Midnight default and persistent Light theme, shared workspace surfaces, common controls and reduced-motion treatment; full component inventory and visual/accessibility audit remain open | Register 2026-11-29 (Phase 5.0.0 closed): Verified (A-1, `c9ea27f`) (previously: In progress) |
| NS-UX-002 | iPad-first touch, orientation, and adaptive layouts | P0 | NS-UX-001 | Physical iPad acceptance evidence | Register 2026-11-29 (Phase 5.0.0 closed): Verified (A-1, `c9ea27f`) for the 5.0.0 part (emulated layouts, 5.0.0 part); device part **deferred to 5.0.6** (D-6, owner-approved) (previously: Not verified) |
| NS-UX-003 | Reduced motion and accessible interaction | P1 | NS-UX-001 | Reduced-motion CSS, skip navigation, focus-visible/forced-colors styling, dialog focus containment/restoration and 12 browser journeys; screen-reader, contrast and manual keyboard/touch review remain open | Register 2026-11-29 (Phase 5.0.0 closed): Verified (A-1, `c9ea27f`) for the 5.0.0 part (automatable part); manual AT review **deferred to 5.0.6** (D-6, owner-approved) (previously: In progress) |
| NS-ACAD-001 | Dashboard command center and intelligent priorities | P1 | NS-DATA-001 | Overview derives term progress, priority ranking, per-course completion, recorded-points summary, next event and latest saved writing from the shared snapshot | Register 2026-11-29 (outside Phase 5.0.0): Impl/unverif. (foundation slice) (phase 5.0.4) (previously: In progress) |
| NS-ACAD-002 | Assignment organization and cross-workspace synchronization | P0 | NS-DATA-001, NS-STATE-001 | Assignment create/edit/delete, personal planning status/search/filter, local notes and shared dashboard/calendar/course projections; no native turn-in or provider submission | Register 2026-11-29 (outside Phase 5.0.0): Impl/unverif. (foundation slice) (phase 5.0.2) (previously: In progress) |
| NS-ACAD-003 | Courses, Calendar, Gradebook, Resources, Study Lab, Review Center | P0 | NS-DATA-001 | Course hubs, personal calendar events, explicit grade records, resource CRUD, spaced-repetition cards and persistent writing review drafts | Register 2026-11-29 (outside Phase 5.0.0): Impl/unverif. (foundation slice) (phase 5.0.3) (previously: In progress) |
| NS-CAN-001 | Read-only Canvas adapter and authoritative source mapping | P0 | NS-DATA-002, NS-CAN-011 | Read-only courses/assignments/grades contract tests; authorized live verification only after policy permission; no submit operation | Register 2026-11-29 (outside Phase 5.0.0): Blocked by owner decision (NSX-027 written authorization) (phase 5.0.1) (previously: Not verified — adapter remains unconfigured) |
| NS-CAN-002 | Read-only sync retry/checkpoint, local conflict preservation and visible freshness/error status | P0 | NS-CAN-001, NS-STATE-001 | Pagination interruption, read retry/backoff, last-good snapshot, local conflict and freshness tests; no provider write replay | Register 2026-11-29 (outside Phase 5.0.0): Blocked by owner decision (NSX-027 written authorization) (phase 5.0.1) (previously: In progress — contract specified; provider pipeline not implemented) |
| NS-AI-001 | Provider-neutral AI service boundary | P1 | NS-ARCH-002 | Adapter contract tests | Register 2026-11-29 (outside Phase 5.0.0): NS-AI-001 boundary implemented as a simulation; NS-AI-002/003 not started (phase 5.0.5) (previously: Planned) |
| NS-AI-002 | Relevant, course-bounded context with source transparency | P1 | NS-DATA-002, NS-AI-001 | Grounding, relevance, and boundary tests | Register 2026-11-29 (outside Phase 5.0.0): NS-AI-001 boundary implemented as a simulation; NS-AI-002/003 not started (phase 5.0.5) (previously: Planned) |
| NS-AI-003 | Approval before consequential AI actions | P0 | NS-AI-001, NS-STATE-001 | Permission and approval-flow tests | Register 2026-11-29 (outside Phase 5.0.0): NS-AI-001 boundary implemented as a simulation; NS-AI-002/003 not started (phase 5.0.5) (previously: Planned) |
| NS-SEC-001 | Secret isolation, least privilege, and secure integration boundaries | P0 | NS-ARCH-002 | Secret scan, threat review, security tests, storage/data-at-rest review and provider authorization gate | Register 2026-11-29 (Phase 5.0.0 closed): Verified (A-1, `c9ea27f`) for the 5.0.0 part (client); response headers **deferred to 5.0.6** (D-4, owner-approved) (previously: Partial — threat model, 21-file static source review and HTTPS URL validation passed CI; local plaintext data, future BFF/token custody, CSP and dynamic security tests remain) |
| NS-QUAL-001 | Automated build, type, lint, unit, integration, and regression gates | P0 | NS-ARCH-001 | Successful clean `npm ci`, strict typecheck, production dependency audit, 61 domain tests across 4 files, 13 Playwright browser journeys and production build in CI (run 45744506192); lint, component/integration coverage and device checks remain open | Register 2026-11-29 (Phase 5.0.0 closed): Verified (A-1, `c9ea27f`) (previously: In progress) |
| NS-QUAL-002 | Performance, accessibility, and physical iPad qualification | P0 | NS-UX-001 | Chromium iPad Pro portrait viewport and offline-shell checks pass; physical iPad Safari, performance/battery, assistive technology and complete accessibility audit remain outstanding | Register 2026-11-29 (outside Phase 5.0.0): Deferred to 5.0.6 (owner decision D-6, 2026-11-28; physical-device evidence and release authorization are 5.0.6 entry criteria) (phase 5.0.6) (previously: In progress) |
| NS-REL-001 | Controlled preview/production release, rollback and monitoring with isolated CI/preview/production promotion, automated gates, explicit approval, release evidence and version traceability | P0 | NS-QUAL-001, NS-GOV-005, NS-SEC-002 | Approved release workflow, versioned manifest, gated promotion, rollback rehearsal and monitoring evidence; current 5.0 has no release workflow or production deployment | Register 2026-11-29 (outside Phase 5.0.0): Deferred to 5.0.6 (owner decision D-6, 2026-11-28; physical-device evidence and release authorization are 5.0.6 entry criteria) (phase 5.0.6) (previously: Partial — legacy 4.4 release records exist; 5.0 release/rollback remains unimplemented) |
| NS-CAI-001 | One canonical academic data layer with domain ownership and workspace projections | P0 | NS-ARCH-002, NS-DATA-001 | Shared validated academic snapshot and workspace projections; 49 domain tests and cross-workspace browser journeys pass; full entity catalogue and provider ownership review remain open | Register 2026-11-29 (Phase 5.0.0 closed): Verified (A-1, `c9ea27f`) (previously: In progress) |
| NS-CAI-002 | Typed, versioned, idempotent internal event propagation | P0 | NS-CAI-001, NS-STATE-001 | Event contract, ordering, duplicate delivery, retry and subscriber recovery tests | Register 2026-11-29 (Phase 5.0.0 closed): Verified (A-1, `c9ea27f`) (previously: Planned) |
| NS-CAI-003 | Provider-aware external updates using supported webhooks/polling and manual refresh fallback | P0 | NS-CAN-001, NS-CAI-002 | Provider capability matrix, rate-limit, cursor, freshness and refresh tests | Register 2026-11-29 (outside Phase 5.0.0): Blocked by owner decision (NSX-027 written authorization) (phase 5.0.1) (previously: Audit required) |
| NS-CAI-004 | Field-level source authority and durable provenance | P0 | NS-DATA-002, NS-CAI-001 | Demo/personal provenance retained in canonical records and surfaced in workspace views; field-level source authority matrix and source-precedence/conflict tests remain open | Register 2026-11-29 (Phase 5.0.0 closed): Verified (A-1, `c9ea27f`) (previously: In progress) |
| NS-CAI-005 | Conflict preservation, review and auditable resolution; no universal last-write-wins | P0 | NS-CAI-004, NS-CAI-002 | Local same-revision/stale-write guards, deterministic initial seeding and explicit conflict-export acknowledgement preserve both snapshots; 13 Playwright journeys passed in run 45744014664; provider conflicts and deletion races remain open | Register 2026-11-29 (Phase 5.0.0 closed): Verified (A-1, `c9ea27f`) (previously: In progress) |
| NS-CAI-006 | Offline cached reads with freshness indicators and bounded cache policy | P1 | NS-DATA-003, NS-STATE-001 | Offline cache, stale labeling, quota and eviction tests | Register 2026-11-29 (outside Phase 5.0.0): Blocked by owner decision (NSX-027 written authorization) (phase 5.0.1) (previously: Planned) |
| NS-CAI-007 | Durable offline local writes and safe local recovery; resumable read-only provider refresh when authorized | P0 | NS-CAI-005, NS-CAI-006, NS-CAN-001 | Local write durability, storage recovery, read checkpoint resume, permission revalidation and deduplication tests; no provider write queue | Register 2026-11-29 (Phase 5.0.0 closed): Verified (A-1, `c9ea27f`) (previously: Planned) |
| NS-CAI-008 | Visible synchronization lifecycle, error, retry and recovery status | P1 | NS-CAI-002, NS-CAI-003 | Local cross-tab update notice, concurrent-edit alert, conflict export and reload recovery are implemented and browser-tested; provider synchronization states/retries remain unimplemented | Register 2026-11-29 (outside Phase 5.0.0): Blocked by owner decision (NSX-027 written authorization) (phase 5.0.1) (previously: In progress) |
| NS-CAI-009 | Permission-aware adapter and domain-service boundaries for provider operations | P0 | NS-SEC-001, NS-CAN-001 | Least-privilege, secret isolation and revocation controls; native submission/provider-write workflows are excluded by NS-SCOPE-001 | Register 2026-11-29 (outside Phase 5.0.0): Blocked by owner decision (NSX-027 written authorization) (phase 5.0.1) (previously: Restricted by NS-SCOPE-001; historical approval retained) |
| NS-CAI-010 | Cross-workspace consistency and recovery verification | P0 | NS-CAI-001 through NS-CAI-009 | Twelve passing Playwright journeys cover connected workspaces, local persistence, iPad-sized layout and offline app-shell reload; reconnect, conflict and external-provider recovery remain open | Register 2026-11-29 (Phase 5.0.0 closed): Verified (A-1, `c9ea27f`) (previously: In progress) |


| NS-DATA-004 | Field-level canonical entity catalogue with explicit relationships, ownership, lifecycle and field provenance | P0 | NS-DATA-001, NS-DATA-002, NS-CAI-001, NS-CAI-004 | Detailed logical schema, ownership, relationships, provenance, nullability and lifecycle test specifications | Register 2026-11-29 (Phase 5.0.0 closed): Verified (owner acceptance under D-5, 2026-11-28); schema-change gaps **deferred to 5.0.2** (O-2) (previously: In progress — logical schema addendum recorded; implementation mapping open) |
| NS-CAN-003 | Canvas capability matrix for each required object and operation, including permissions, limitations, versioning and evidence class | P0 | NS-CAN-001, NS-CAI-003, NS-CAI-004, NS-SEC-001 | Dated official-documentation matrix, endpoint/scope inventory, target-tenant verification record only when separately authorized | Register 2026-11-29 (outside Phase 5.0.0): Blocked by owner decision (NSX-027 written authorization) (phase 5.0.1) (previously: In progress — public API baseline captured; route/field mapping remains open) |
| NS-DATA-005 | Data-class cache, freshness, quota, retention, backup, restore, disconnect and eviction policy | P0 | NS-DATA-003, NS-CAI-006, NS-CAI-007, NS-SEC-001 | Data-class lifecycle policy, storage inventory, quota/eviction tests, integrity/restore rehearsal and disconnect/revocation tests | Register 2026-11-29 (Phase 5.0.0 closed): Verified (A-1, `c9ea27f`) for the 5.0.0 part (local); attachment archive **deferred to 5.0.2** (NSX-029) and Safari eviction measurement **deferred to 5.0.6** (D-6) (previously: In progress — local stores and shell cache mapped; quota/retention evidence open) |
| NS-MIG-001 | Capability-led legacy workflow and data mapping with preservation, replacement, parity and rollback criteria | P0 | ADR-5-002, ADR-5-007, NS-DATA-003, NS-CAI-010 | Storage/call-site inventory, source-to-target mapping, reconciliation fixtures, parity and rollback evidence | Register 2026-11-29 (Phase 5.0.0 closed): Verified for 5.0.0 (legacy frozen, NSX-028 approved; map complete against the repository); legacy import and retirement **deferred to 5.0.6** (previously: In progress — source/storage and Worker route families mapped; full call graph/parity open) |
| NS-QUAL-003 | Requirement-linked data architecture verification blueprint including failure, recovery, security and iPad evidence | P0 | NS-QUAL-001, NS-QUAL-002, NS-CAI-001 through NS-CAI-010, NS-DATA-003 | Traceable test matrix, repeatable reports, recovery evidence and environment/device metadata | Register 2026-11-29 (Phase 5.0.0 closed): Verified (A-1, `c9ea27f`) (previously: In progress — blueprint and negative-scope acceptance recorded; full qualification pending) |

## Traceability rule

Every new implementation requirement must include a unique ID, decision/source, priority, dependencies, implementation criteria, verification method, and acceptance status. Status changes require evidence. A plan, mock, or simulated integration is not proof of live behavior.

## Cross-Application Intelligence decision source

NS-CAI-001 through NS-CAI-010 derive from the user's five approved decisions dated 2026-11-25 (CAI-DEC-01 through CAI-DEC-05) and the supporting specification in CROSS-APPLICATION-INTELLIGENCE-PLANNING.md. These requirements remain planned; none is represented as implemented or verified.


## Data Architecture Planning checkpoint source

NS-DATA-004, NS-CAN-003, NS-DATA-005, NS-MIG-001 and NS-QUAL-003 derive from the user's approved A/A/A/A/A Data Architecture Planning checkpoint dated 2026-11-25 (DAP-DEC-01 through DAP-DEC-05). These requirements are planning/audit items. Their addition does not represent implementation or verification.


| NS-ARCH-003 | Integrated architecture specification governs client, domain, provider, persistence and workspace boundaries | P0 | NS-ARCH-001, NS-ARCH-002, NS-DATA-001, NS-CAI-001 | Reviewed master specification and domain-boundary ADRs | Register 2026-11-29 (Phase 5.0.0 closed): Verified (owner acceptance D-5, 2026-11-28) (previously: Planned) |
| NS-ARCH-004 | Conventional, maintainable toolchain and library choices are documented with rationale and deviation control | P1 | NS-ARCH-001, NS-QUAL-001 | Approved toolchain matrix, lockfile and ADR review after separate implementation authorization | Register 2026-11-29 (Phase 5.0.0 closed): Verified (owner acceptance ADR-0001, 2026-11-28) (previously: Planned) |
| NS-MIG-002 | Complete source-level legacy inventory covers routes, workflows, storage, files, call sites, integrations, dependencies and preservation requirements | P0 | NS-MIG-001, NS-CAI-010 | Reconciled source inventory, source-to-target map, parity fixtures and rollback plan | Register 2026-11-29 (Phase 5.0.0 closed): Verified for 5.0.0 (inventory complete against the repository; legacy frozen, NSX-028 approved); retirement **deferred to 5.0.6** (previously: Audit required) |
| NS-GOV-001 | Cross-Application Intelligence planning sign-off requires complete specifications, traceability, risk/open-decision review and acceptance criteria | P0 | NS-CAI-001 through NS-CAI-010, NS-DATA-004/005, NS-CAN-003, NS-MIG-001/002, NS-QUAL-003 | Completed design-gate checklist and user sign-off record | Register 2026-11-29 (Phase 5.0.0 closed): Verified (owner sign-off D-5, 2026-11-28) (previously: Planned) |
| NS-GOV-002 | Cross-system planning and integration readiness continue without implementation until separately authorized | P0 | NS-GOV-001, all approved 5.0 workstream decisions | Updated phase tracker and explicit authorization record before any implementation | Register 2026-11-29 (Phase 5.0.0 closed): Verified (REPO) (previously: Planned) |

## Integrated architecture planning decision source

NS-ARCH-003, NS-ARCH-004, NS-MIG-002, NS-GOV-001 and NS-GOV-002 derive from the user's C/B/A/A/A integrated architecture planning checkpoint dated 2026-11-25 (EFP-DEC-01 through EFP-DEC-05). Recommended library/tool choices remain planning defaults; no dependency is installed and no requirement is marked implemented or verified.


| NS-MIG-003 | Legacy source inventory reconciles all routes, storage keys/stores, read/write call sites, Worker routes, dependencies, files and deployment configuration | P0 | NS-MIG-001, NS-MIG-002 | Reconciled path inventory, storage/call-site matrix, provider route catalogue and dependency inventory | Register 2026-11-29 (Phase 5.0.0 closed): Verified for 5.0.0 (inventory complete against the repository; legacy frozen, NSX-028 approved); retirement **deferred to 5.0.6** (previously: In progress) |
| NS-CAN-004 | Canvas capability claims are supported by dated official endpoint documentation and explicit evidence classes; tenant verification is separately gated | P0 | NS-CAN-003, NS-CAI-002 | Endpoint/method/scope/pagination/limitation evidence matrix and separate tenant acceptance record | Register 2026-11-29 (outside Phase 5.0.0): Blocked by owner decision (NSX-027 written authorization) (phase 5.0.1) (previously: In progress — official sources captured; detailed route mapping remains) |
| NS-OFF-002 | Offline cache, freshness, retention and recovery limits are derived from measured platform constraints and data sensitivity | P1 | NS-DATA-005, NS-CAI-005 | Measurement record, data-class policy, quota/eviction and recovery acceptance evidence | Register 2026-11-29 (Phase 5.0.0 closed): Verified (A-1, `c9ea27f`) for the 5.0.0 part (policy and bounded cache, Chromium); measured Safari/iPad quota and eviction **deferred to 5.0.6** (D-6, owner-approved) (previously: Planned) |
| NS-SEC-002 | Privileged provider operations require a narrowly scoped server-side BFF or equivalent boundary | P0 | NS-CAI-002, NS-CAI-003, NS-ARCH-003 | Threat-reviewed BFF contract, route/method allowlist, auth/scope and secret-isolation tests | Register 2026-11-29 (outside Phase 5.0.0): Blocked by owner decision (NSX-027 written authorization) (phase 5.0.1) (previously: Partial — BFF/token boundary specified; no 5.0 BFF or provider token handling implemented) |
| NS-INT-001 | Workspace integration contracts cover Assignments, Courses, Calendar, Gradebook, Resources, Study Lab and AI Workspace | P0 | NS-ARCH-003, NS-CAI-001, NS-CAI-002 | Per-workspace entity/command/event/offline/permission/acceptance matrix | Register 2026-11-29 (Phase 5.0.0 closed): Verified (A-1, `c9ea27f`) for the 5.0.0 part (contracts **accepted** D-2; WC-03 and WC-05 implemented 2026-11-28); WC-04 course archive/hide **deferred to 5.0.3** (previously: Specified (draft) |

These requirements derive from EFP-DEC-06 through EFP-DEC-10 (user checkpoint A/A/A/A/A dated 2026-11-25). Initial source evidence is documented in LEGACY-SOURCE-INVENTORY-INITIAL-REVIEW.md. No item is considered implemented or verified.


| NS-MIG-004 | Every browser persistence mechanism is inventoried by key/store/schema, data class, owner, reader, writer, migration, fallback, retention and deletion lifecycle | P0 | NS-MIG-001, NS-MIG-002, NS-DATA-005 | Reconciled localStorage/sessionStorage/IndexedDB matrix with all read/write/delete call sites and recovery evidence | Register 2026-11-29 (Phase 5.0.0 closed): Verified (5.0 app: A-1 `c9ea27f`; legacy: REPO, inventory §10) (previously: In progress — primary keys/stores mapped; exhaustive call-site lifecycle review open) |
| NS-SEC-003 | Every Canvas Worker route is documented with method, path, query/body validation, permission, upstream mapping, error behavior and security boundary | P0 | NS-SEC-002, NS-CAN-003, NS-MIG-003 | Complete source-to-test route matrix and threat-reviewed route contract | Register 2026-11-29 (outside Phase 5.0.0): Blocked by owner decision (NSX-027 written authorization) (phase 5.0.1) (previously: In progress — route families/test evidence mapped; full per-route threat review open) |
| NS-INT-002 | Each NORTHSTAR workspace has an explicit integration contract for entities, commands, events, permissions, offline behavior, conflict handling, freshness and acceptance | P0 | NS-INT-001, NS-CAI-001, NS-CAI-002, NS-SEC-002 | Reviewed contract set covering Assignments, Courses, Calendar, Gradebook, Resources, Study Lab and AI Workspace | Register 2026-11-29 (Phase 5.0.0 closed): Verified (A-1, `c9ea27f`) for the 5.0.0 part (contracts **accepted** D-2; WC-03 and WC-05 implemented 2026-11-28); WC-04 course archive/hide **deferred to 5.0.3** (previously: Specified (draft) |
| NS-GOV-003 | Inventory findings are reconciled to requirements, migration strategy, risk register and preservation/rollback gates before planning sign-off | P0 | NS-MIG-002, NS-MIG-003, NS-MIG-004, NS-SEC-003, NS-INT-002 | Traceability reconciliation and completed preservation/retirement gate review | Register 2026-11-29 (Phase 5.0.0 closed): Verified (owner review under D-5, 2026-11-28) (previously: Planned) |

These requirements derive from EFP-DEC-11 through EFP-DEC-15 (user checkpoint A/A/A/A/A dated 2026-11-25). The initial evidence checkpoint is documented in SOURCE-TREE-AND-PERSISTENCE-INVENTORY.md. No requirement is represented as implemented or verified.


## Module 1 — Comprehensive Legacy and Integration Evidence requirements

The following requirements derive from the user's A/A/A/A/A decisions EFP-DEC-16 through EFP-DEC-20 dated 2026-11-25. They are planning/audit requirements; none is implemented or verified.

| ID | Requirement | Priority | Dependencies | Implementation / verification evidence | Status |
|---|---|---|---|---|---|
| NS-MIG-005 | Every tracked legacy source, configuration, test, deployment and native artifact is accounted for with purpose, imports/dependencies, consumers, execution role, workflow relationships and preservation disposition | P0 | NS-MIG-002, NS-MIG-003 | Exact-source path inventory, dependency/consumer graph and source-to-workflow map | Register 2026-11-29 (Phase 5.0.0 closed): Verified for 5.0.0 (inventory complete against the repository; legacy frozen, NSX-028 approved); retirement **deferred to 5.0.6** (previously: Audit required) |
| NS-DATA-006 | Every persistence mechanism, key, store, schema and file lifecycle is traced to all read/write/delete/migration/fallback/cleanup/backup/recovery call sites | P0 | NS-MIG-004, NS-DATA-005 | Reconciled persistence matrix and lifecycle/recovery evidence | Register 2026-11-29 (Phase 5.0.0 closed): Verified (5.0 app: A-1 `c9ea27f`; legacy: REPO, inventory §10) (previously: In progress — persistence inventory documented; call-site/recovery evidence incomplete) |
| NS-CAN-005 | Every Canvas Worker route and external provider operation is mapped to source, method, validation, permission, upstream endpoint, error behavior, security boundary and official evidence | P0 | NS-SEC-003, NS-CAN-004, NS-SEC-002 | Complete route/source/test/provider evidence catalogue and separate tenant verification gate | Register 2026-11-29 (outside Phase 5.0.0): Blocked by owner decision (NSX-027 written authorization) (phase 5.0.1) (previously: In progress — legacy route families mapped; per-route method/upstream/test matrix remains) |
| NS-CAN-011 | Canvas API use must be authorized under the current Instructure API Policy and applicable Customer/User relationship; no live API access until written permission/partnership status is established | P0 | NS-CAN-003, NS-SEC-001, NS-GOV-002 | Dated policy review and written institution/Customer/Instructure authorization record; exact permitted tenant and read-only scope | Register 2026-11-29 (outside Phase 5.0.0): Blocked by owner decision (NSX-027 written authorization) (phase 5.0.1) (previously: Blocked — applicability and written permission unresolved) |
| NS-INT-003 | Seven workspace contracts define entities, ownership, projections, commands, events, permissions, offline/conflict/freshness behavior, migration and acceptance | P0 | NS-INT-002, NS-ARCH-003, NS-CAI-001 | Reviewed contracts for Assignments, Courses, Calendar, Gradebook, Resources, Study Lab and AI Workspace | Register 2026-11-29 (Phase 5.0.0 closed): Verified (A-1, `c9ea27f`) for the 5.0.0 part (contracts **accepted** D-2; WC-03 and WC-05 implemented 2026-11-28); WC-04 course archive/hide **deferred to 5.0.3** (previously: Specified (draft) |
| NS-GOV-004 | Module sign-off requires exact-source reconciliation and evidence-backed preservation, parity, backup/restore, rollback and risk gates | P0 | NS-GOV-003, NS-MIG-005, NS-DATA-006, NS-CAN-005, NS-INT-003 | Completed reconciliation report, open-risk disposition and explicit user sign-off | Register 2026-11-29 (Phase 5.0.0 closed): Verified (gate review passed, 2026-11-29) (previously: Planned) |

Supporting specification: MODULE-1-LEGACY-AND-INTEGRATION-EVIDENCE-PLAN.md. Approval of these requirements authorizes planning and static source analysis only. It does not authorize application implementation, migration, dependency installation, live provider/tenant access, Worker deployment, legacy deletion, production changes, build/test execution or runtime qualification.


## Module 2 — Repository, Engineering Standards and Qualification requirements

These requirements derive from EFP-DEC-21 through EFP-DEC-25 and the user's additional planning-process instruction dated 2026-11-25. They describe planned controls, not implemented or verified controls.

| ID | Requirement | Priority | Dependencies | Acceptance / verification evidence | Status |
|---|---|---|---|---|---|
| NS-GOV-005 | NORTHSTAR 5.0 work is isolated on a dedicated development branch with production and stabilization history protected | P0 | NS-GOV-001, NS-GOV-003 | Verified branch/base/merge model and repository protection plan | Register 2026-11-29 (Phase 5.0.0 closed): Verified (REPO) (previously: Planned) |
| NS-ARCH-005 | Future 5.0 application source is isolated in a defined application directory with documented boundaries from legacy source and planning artifacts | P0 | NS-ARCH-001, NS-MIG-005 | Reconciled source boundary map compatible with hosting, PWA and native iOS constraints; no accidental legacy runtime imports or release coupling | Register 2026-11-29 (Phase 5.0.0 closed): Verified (isolation, REPO); hosting part **deferred to 5.0.6** (D-4, owner-approved 2026-11-28) (previously: Partial — new app is isolated under `apps/web/`; complete dependency/hosting/native integration reconciliation remains) |
| NS-ENG-001 | Engineering toolchain uses React, TypeScript, Vite, npm, committed lockfile, strict type checking, documented Node.js LTS and controlled dependency governance | P0 | NS-ARCH-001, NS-ARCH-004, NS-ARCH-005 | Versioned toolchain decision record and compatibility/security review | Register 2026-11-29 (Phase 5.0.0 closed): Verified (A-1, `c9ea27f`) (previously: Partial — React/TypeScript/Vite, npm lockfile and strict CI are present; complete ADR and Node.js LTS policy remain) |
| NS-QUAL-004 | Quality strategy covers static checks, unit, component, integration, end-to-end, regression, accessibility, security, performance, offline/recovery and physical iPad acceptance | P0 | NS-ENG-001, NS-INT-003, NS-SEC-002 | Test strategy, workflow traceability, requirement-linked evidence templates and explicit device/security/release gates | Register 2026-11-29 (Phase 5.0.0 closed): Verified (A-1, `c9ea27f`) for the 5.0.0 part (all layers except device); device layer **deferred to 5.0.6** (D-6, owner-approved) (previously: Partial — strategy and verification blueprint documented; complete accessibility, security, performance, offline/recovery and physical iPad qualification remain) |

| NS-GOV-006 | NORTHSTAR planning modules group varied related topics, provide recommendations/trade-offs and free-text input, carry decisions forward and avoid repetitive five-question cycles | P0 | NS-GOV-003 | Planning artifacts demonstrate coherent grouped coverage, traceability and non-repetitive decision handling | Register 2026-11-29 (Phase 5.0.0 closed): Verified (REPO, process) (previously: Approved planning rule) |

Supporting specification: MODULE-2-REPOSITORY-ENGINEERING-AND-QUALIFICATION-PLAN.md. The planning approvals themselves did not authorize implementation. A subsequent explicit user instruction authorizes continued local/demo application implementation and development-branch CI/build/test work. It does not authorize live provider access, credentials, destructive migration, legacy retirement, production deployment or release promotion.

### Requirement identifier reconciliation — 2026-11-26

A duplicate-ID audit distinguished canonical requirement rows from the separate implementation-evidence table below (which intentionally references existing IDs and is not a second requirement catalogue).

- The Module 2 source-isolation requirement previously reused NS-ARCH-004; it is now uniquely identified as NS-ARCH-005. NS-ARCH-004 remains the toolchain/library governance requirement.
- The Module 2 quality-strategy requirement previously reused NS-QUAL-001; it is now NS-QUAL-004. NS-QUAL-001 remains the automated CI/build/type/test gate requirement. The specific GitHub Actions workflow is implementation evidence for NS-QUAL-001, not another requirement.
- The Module 2 release-governance row was merged into the canonical NS-REL-001 requirement, combining controlled promotion, explicit approval, version traceability, rollback and monitoring.
- The repeated NS-ARCH-001, NS-DATA-001, NS-STATE-001 and NS-ACAD-001/002/003 rows in the implementation-evidence table remain evidence references only and are not duplicate requirement definitions.

Verification is performed against canonical requirement rows before the “Implementation evidence checkpoint” heading. Each canonical requirement ID must occur exactly once; evidence-table references may repeat those IDs by design.



## Implementation evidence checkpoint — 2026-11-26

The following is a progress annotation, not an acceptance update. Existing requirement statuses remain unchanged until verification evidence is attached.

| Requirement | Current implementation evidence | Remaining acceptance evidence |
|---|---|---|
| NS-DATA-005 (recovery) / NSX-022 | WC-09: unreadable stored data is reported with a reason, never replaced silently, archived byte-for-byte before any forced replace, and shown to the student through a recovery banner (`148ae8d`, `4f1ca3c`; guide `UNREADABLE-DATA-RECOVERY.md`). 18 domain tests plus mutation checks (local shim only) | CI on real Vitest/Playwright; Safari/iPad. Done locally: the app's own Playwright journeys 14–23 pass with the real runner against the offline qualification bundle (PW-Q, not CI): recovery copies, quota, deep links offline, orphan audit/cleanup, safe byte release (`0f04f8f`, `eff63db`, `4e833b7`); service-worker update/bound HARNESS-only |
| NS-DATA-008 (completed state) | `PERSONAL-COMPLETED-STATE-SPECIFICATION.md`; unwired model and selector with 10 tests (`3d2f4c0`, shim only) | Owner authorization O-2; v2 persistence; per-consumer UI tests (CS-4/CS-5) |
| NS-DATA-005 (migration) | `V1-TO-V2-MIGRATION-SPECIFICATION.md` with backup, compatibility, rollback and 15-item test plan; four items already passing locally | O-2 authorization; app wiring; T-M5 (load), T-M10, T-M12, T-M14 remain; T-M6..T-M9, T-M13, T-M15 pass for the unwired procedure (shim) |
| NS-INT-001 / NS-INT-002 / NS-INT-003 | `WORKSPACE-INTEGRATION-CONTRACTS.md` (`5a17830`) specifies entities, ownership, commands, invariants, projections, offline/conflict behavior and existing test evidence for Assignments, Courses, Calendar, Gradebook, Resources, Study Lab and AI Workspace from the source. Two contract defects fixed with regression tests (`36e0ffa`, `8ce8fe8`) | Owner acceptance; typed event contracts (NSX-010); resolution of open defects WC-03 to WC-09; CI on the new commits |
| NS-DATA-003 | `8ce8fe8`: changing an assignment's course now moves linked events and grade items so the snapshot stays valid (previously saves silently failed). Regression test fails on old code, passes on new (local shim only) | CI run; browser journey for editing an assignment's course |
| NS-SEC-001 / NS-SEC-002 | `CSP-SECURITY-ASSESSMENT.md` (`6bc5aa2`): source evidence of script, network, style, font, blob and worker use; recommended policy; compatibility concerns | Implementation as build-only policy, Playwright test for `securitypolicyviolation`, CI run; hosting decision for real headers |
| NS-ARCH-001 | React/TypeScript/Vite client exists under `apps/web/`; strict TypeScript configuration, workspace routing, PWA shell and service-worker registration are present. Code checkpoint d6622c8d passed typecheck, audit, build, 61 domain tests and 13 browser journeys in run 45744506192. | Physical iPad Safari/PWA acceptance and full accessibility/performance review. |
| NS-DATA-001 | Version-1 local snapshot includes terms, courses, assignments, resources, flashcards, writing drafts, events, grade items and artifact metadata; runtime validation checks shape, relationships, enums and duplicate identities. | Full canonical entity catalogue, migration/restore coverage, field-level provenance and complete domain integrity tests. |
| NS-STATE-001 | Local snapshot persistence and revisioned assignment/resource/study/event/grade/draft commands exist; deterministic initial seeding, two-sided cross-tab conflict preservation and explicit conflict-export acknowledgement passed CI/browser qualification. | Durable multi-device recovery, binary attachment backup/restore, storage quota/corruption and interrupted-write recovery; no provider write queue is in scope. |
| NS-ACAD-001 | Dashboard calculates completion, overdue/upcoming counts, course pulse and a priority queue from the shared snapshot. | Priority-rule tests, richer semester calculations and end-to-end verification. |
| NS-ACAD-002 | Assignment create/edit/delete, search, course/status filters, notes, personal priority/due date/estimates and shared dashboard/calendar projections are implemented. Submitted/Graded are display-only; no local turn-in or Canvas submit action exists in the new app. | File/artifact lifecycle, full cross-workspace conflict/recovery and E2E; external Canvas workflows remain authoritative. |
| NS-ACAD-003 | Courses include detail hubs and course editor; Calendar projects deadlines; Study Lab uses flashcards/spaced repetition without a quiz engine; Gradebook shows assignment-based progress; Resources supports local CRUD and HTTPS-only references; Review Center has local writing checks and persistent drafts. | Calendar event authoring, authoritative score/feedback data, richer learning/review paths and full end-to-end workspace synchronization. |
| NS-QUAL-001 | Development-branch GitHub Actions workflow uses clean npm install, typecheck, production dependency audit, domain tests, production build and Playwright browser qualification; run 45744506192 passed 17 steps, 61 domain tests and 13 browser journeys. | Lint, component/integration coverage, broader accessibility/security/performance, physical iPad and release acceptance. |

These entries are implementation progress only. No live Canvas/AI integration, physical iPad qualification, or release acceptance is implied.


### Resource and PWA implementation extension — 2026-11-25

- NS-DATA-001: extended the shared snapshot with course-linked resource records while preserving compatibility with existing version-1 snapshots that do not yet contain a resource collection.
- NS-STATE-001: resource create/update/delete commands use the same academic snapshot revision and browser persistence mechanism as assignments.
- NS-ACAD-003: Resources now supports local notes, references and HTTPS-only external links, with search, course filtering and edit/delete actions.
- NS-ARCH-001 / NS-UX-001: added web app manifest, SVG app icon, production service-worker registration, and conservative app-shell/static-asset caching.
- NS-QUAL-001: added initial resource lifecycle and HTTPS URL validation tests; added production-dependency audit to the development qualification workflow.

Acceptance remains pending for the latest code commit until the corresponding workflow completes. PWA/offline and physical iPad behavior remain unverified on target devices.


### Writing Review persistence extension — 2026-11-25

- NS-STATE-001: added revisioned local writing drafts in the shared academic snapshot, with save/update/delete and optional assignment association.
- NS-ACAD-002 / NS-ACAD-003: Review Center now saves named drafts, resumes them, lists saved work, allows association to an assignment, and preserves the writing as an independent draft if that assignment is removed.
- NS-SEC-001: the interface and application README explicitly disclose that browser-local drafts are not encrypted, synchronized or sent to a provider; users are warned not to store credentials or highly sensitive content.
- NS-QUAL-001: repository tests cover draft creation, revision, preservation after assignment deletion, and deletion. The corresponding GitHub Actions qualification run is pending.

This remains a local/demo capability; no cloud document service, AI review, plagiarism service or official assignment submission is connected.


### Writing, study, course, and qualification evidence extension — 2026-11-25

- NS-ACAD-002: assignments link directly to a saved writing-draft workspace; draft association is optional and draft content survives deletion of its linked assignment as an independent local draft.
- NS-ACAD-003: course detail hubs project assignments, resources and study cards from the shared snapshot; Study Lab supports authoring and spaced-repetition ratings; Resources supports local notes/references/HTTPS links.
- NS-STATE-001: writing drafts use the same revisioned local academic snapshot and are explicitly saved/resumed from Review Center.
- NS-QUAL-001: Vitest 4.1.11 is in use; npm 11.6.2 CI install, production audit, full dependency advisory report, repository tests, typecheck and build gates are configured. A successful run on the writing-draft model/test commits reported all gates passing and zero dependency advisories. The latest assignment-to-draft navigation addition remains pending its own run.


### Backup and recovery progress — 2026-11-25

- NS-DATA-003 / NS-DATA-005: a versioned local backup envelope now exports the full academic snapshot and validates it on restore; malformed and unsupported versions are rejected.
- NS-STATE-001: Settings supports explicit backup export and confirmation-gated restore, preserving resources, study cards and writing drafts in the same canonical snapshot.
- Verification: unit tests cover complete snapshot round-trip and invalid backup rejection. Full recovery qualification, interrupted writes, browser quota failure, encryption, cloud backup and offline conflict recovery remain open.


### Calendar, Gradebook and AI Workspace progress — 2026-11-25

- NS-ACAD-003: Calendar now combines assignment due dates with separate class/study/reminder/personal events; Gradebook uses explicit grade-item records and points-based summaries, excluding pending/missing records.
- NS-DATA-001: event and grade records are validated against course/assignment relationships; deleting an assignment detaches related independent drafts, events and grade items instead of destroying them.
- NS-ACAD-005 / NS-AI-001: AI Workspace is now a provider-free co-pilot simulation with on/off, standing-by status, simulated request state, notifications and a local academic context preview. No AI call or external transfer is made.
- NS-QUAL-001: current successful workflow evidence includes strict TypeScript, dependency audit, repository tests and production build; the Calendar/Gradebook/AI UI additions are awaiting their latest run.


### Assignment submission simulation and co-pilot surface — 2026-11-25

- NS-ACAD-002: added a confirmation-gated local turn-in action, status propagation and animated confirmation. UI explicitly states no Canvas/institution transport occurred.
- NS-AI-001: AI Workspace is a provider-free simulation only; on/off, standing-by, sample action preparation and notification state are UI behavior, not AI execution.
- Both are implementation progress; they do not satisfy live submission integration or AI-provider acceptance criteria.


### Deterministic dependency installation evidence — 2026-11-25

- NS-QUAL-001: `apps/web/package-lock.json` is now committed (npm lockfile v3), and CI performs clean `npm ci` with read-only repository permissions.
- A clean lockfile install completed successfully in the workflow before the lockfile commit; subsequent CI runs use the committed lock as the reproducible dependency source.


### Theme and dashboard integration extension — 2026-11-25

- NS-UX-001: Settings now provides persistent Midnight and Light theme selection. Midnight is the default; the preference is stored under `northstar-theme` in the current browser and applied to the application shell and shared workspace surfaces.
- NS-ACAD-001: sidebar term progress uses term dates; Dashboard derives course completion, recorded-points summary, next upcoming calendar event and latest saved writing draft from the shared academic snapshot. Priority ranking now separates missing/overdue, due-today, urgent/high and ordinary open work.
- NS-QUAL-001: `apps/web/package-lock.json` is committed. A successful clean-lockfile `npm ci`, typecheck, dependency-audit, domain-test and production-build run is recorded. A later workflow change removed automatic repository mutation and uses read-only contents permissions.
- Remaining: latest dashboard/theme qualification, lint, component/integration/E2E and accessibility audits, plus visual and touch acceptance on the target iPad.

The user has explicitly authorized bounded local/demo implementation on the development branch. Earlier planning-only approvals are superseded for this work. Live Canvas/provider access, real credentials, destructive legacy retirement, production deployment and release promotion remain separately gated.


### Study Lab practice attempt evidence — 2026-11-25

- NS-ACAD-004: Study Lab now has Answer, Learn, Practice and Review modes. The demo bank contains 12 validated multiple-choice prompts (three per course); timed practice supports 5/10/15-minute attempts, course/question navigation, flagging, autosave, reload resume, automatic time-expiry submission, score calculation and per-question explanations.
- NS-STATE-001: attempts are revisioned local snapshot records; duration, answers, flags, elapsed time and completion result persist in browser storage. Practice data remains separate from official Gradebook score records.
- NS-QUAL-001: repository tests cover attempt creation/resume, selected duration validation, answer/flag persistence, completion scoring, invalid/cross-course answers and three-question-per-course demo content.
- Acceptance remains limited to the seeded demo question bank and local browser behavior; instructor-authored quiz/test imports, comprehensive learning-content coverage, browser/iPad end-to-end behavior and accessibility review remain open.


### Global workspace shell and notification intelligence — 2026-11-25

- NS-UX-002: the shared top bar now provides a global command palette. The `⌘/Ctrl + K` shortcut opens it; search spans workspaces, courses, assignments, calendar events, resources and saved writing. Arrow keys change the selected result, Enter opens it and Escape closes the overlay. Input and results use combobox/listbox semantics.
- NS-STATE-001 / NS-ACAD-001: a global notification center derives missing/overdue and due-today assignments, upcoming seven-day events, due study cards and pending grades from the canonical local snapshot. The badge and list share the same selector; actions navigate to their destination workspace.
- NS-QUAL-001: deterministic selector tests cover search matching, result limiting, cross-record categories, alert categories, destination paths, terminal assignment suppression and empty/capped states.
- Boundary: reminders are local in-app signals. No operating-system push channel, server notification, email or external service is connected.


### Assignment detail and record-integrity evidence — 2026-11-25

- NS-ACAD-002: assignment list rows and global search open a dedicated detail workspace. The detail view reads the canonical assignment, course, local grade item, calendar events and saved writing draft; workflow status changes use the same canonical mutation handler. Assignment deletion preserves linked drafts, calendar events and grade records while detaching only the assignment association; a dedicated repository test verifies preservation and snapshot validity.
- NS-ACAD-002 / NS-STATE-001: editing can be opened directly from the detail surface. Assignment create/update reject invalid course references, empty titles, invalid dates, non-finite/negative numeric fields, invalid priorities and invalid workflow statuses before changing snapshot revision.
- NS-STATE-001: deleting an assignment preserves linked independent writing drafts, calendar events and grade records while removing only their assignment association. Tests verify retained records and snapshot validity.
- Qualification evidence: latest completed run for the assignment detail route passed typecheck, dependency audit, domain tests and production build. The cross-record deletion test passed in workflow run 45678434370 together with strict typecheck, dependency audits and production build.
- Boundary: all records and status actions remain local browser workflow data; no Canvas read/write, official grade update, or submission transport is claimed.


### Canonical relationship validation — 2026-11-25

- NS-DATA-001 / NS-STATE-001: browser snapshot and backup validation now rejects courses outside the active term, events linked to assignments from a different course, and practice attempts with no valid course question.
- Term date ranges are validated for correct ordering.
- Tests for the added relationship constraints passed the domain-test step in workflow run 45678635747; the production build step was still running at the time this traceability note was written.
- The validation is local snapshot integrity only; it is not external source reconciliation or Canvas provenance verification.


### Course management implementation evidence — 2026-11-25

- NS-ACAD-003: Courses workspace supports local course creation and metadata editing. Course records are assigned to the active term; code uniqueness, required metadata and 0–100 progress are validated.
- NS-DATA-001 / NS-STATE-001: course metadata edits preserve course identity, so linked assignments, resources, study cards, events and grade records continue to resolve to the same course.
- NS-QUAL-001: course create/update tests, strict TypeScript, dependency audits, domain tests and production build passed in workflow run 45679429881.
- Remaining: course archive/retirement policy, institution course import, and device/browser acceptance remain open.


### Unified course progress evidence — 2026-11-25

- NS-ACAD-001 / NS-ACAD-003: Dashboard course pulse, Courses cards and Course Detail now use one shared selector. Completion is derived from submitted/graded assignments; the course baseline is used only when no assignments are tracked.
- NS-STATE-001: one deterministic projection prevents different workspaces from showing conflicting course completion values.
- NS-QUAL-001: selector implementation and its dedicated completion/fallback tests passed strict typecheck, dependency audits, domain tests and production build in workflow runs 45679641805 and 45679696914.


### Assignment queue sorting evidence — 2026-11-25

- NS-ACAD-002: assignment queue supports due-date, priority and recently-updated ordering in addition to query, status and course filtering.
- NS-STATE-001: the ordering selector returns a sorted projection without mutating canonical assignment order.
- NS-QUAL-001: strict typecheck, production dependency audit, domain tests and production build passed in workflow run 45680510214, including the sort-mode ordering/immutability test.


### Course record provenance evidence — 2026-11-25

- NS-DATA-001 / NS-DATA-002: course records now carry optional origin and update timestamp metadata. Seeded course records are marked demo-origin; new and edited courses are marked NORTHSTAR-origin. Older version-1 snapshots remain valid when the optional metadata is absent.
- Snapshot validation rejects unsupported origin values and invalid update timestamps. Tests verify local create/update origin transitions.
- Canvas source IDs, per-field authority and external conflict resolution are not implemented by this local metadata foundation.


### Provider-neutral assistant boundary evidence — 2026-11-25

- NS-AI-001: introduced a typed AcademicAssistantService contract and simulation implementation; AI Workspace actions now call the service boundary. The simulation exposes providerConnected=false and only prepares labeled placeholder actions from a local academic context summary.
- NS-AI-002 / NS-SEC-001: context summary currently reports aggregate counts only; live context assembly, course-boundary enforcement, permissions, citations, secrets and server-side provider calls remain unimplemented and separately gated.
- NS-QUAL-001: service UI strict typecheck, domain tests, dependency audits and production build passed in workflow run 45681168275. The dedicated service-contract test is running in workflow run 45681191087.


### Canvas adapter boundary evidence — 2026-11-25

- NS-CAN-001: added typed CanvasAdapter operations for connection status, course/assignment/grade reads and assignment submission, plus a Settings-linked readiness workspace.
- Current implementation is explicitly unconfigured: no endpoint, token, credential, network request, institution data or write capability exists. Every operation returns not_configured; the UI exposes no connect or submit action.
- NS-SEC-001: the workspace documents the approved server-side Worker, authorization, capability and conflict safeguards required before a live adapter can be enabled.
- NS-QUAL-001: adapter contract tests, strict typecheck, dependency audits, domain tests and build passed in workflow run 45681344308. The Canvas status UI qualification is tracked by workflow run 45681383834.


### Review Center autosave evidence — 2026-11-25

- NS-STATE-001 / NS-ACAD-003: Review Center now debounces edits and persists title, body and assignment association to the shared local writing-draft collection after 900 ms of inactivity. Manual Save remains available; switching drafts resets dirty state.
- NS-QUAL-001: autosave UI passed strict typecheck, dependency audits, domain tests and production build in workflow run 45681625462.
- Boundary: this is browser-local persistence, not cloud synchronization or AI/provider review.


### Assignment local artifact evidence — 2026-11-25

- NS-ACAD-002 / NS-STATE-001: assignment detail supports local file attach/download/remove. Binary bytes are stored in a dedicated IndexedDB object store; validated artifact metadata and assignment relationship are persisted in the canonical snapshot.
- Assignment deletion and reset remove associated file bytes. JSON backup export and restore intentionally omit attachment metadata and binary bytes to avoid false recovery claims; Settings explains the separate download requirement.
- NS-QUAL-001: artifact metadata, deletion cleanup and backup-exclusion tests passed with strict typecheck, dependency audits and production build in workflow run 45682291959.
- Boundary: no Canvas upload or institution submission is performed. IndexedDB file bytes are local and are not encrypted by this feature.


### Offline PWA shell evidence — 2026-11-25

- NS-PLAT-001 / NS-STATE-001: production service worker precaches the app shell, provides network-first navigation fallback, and caches same-origin static assets. It ignores cross-origin requests and non-GET operations. Registration uses the configured Vite base path and is production-only.
- Top-bar connectivity state reflects browser online/offline events. Academic data remains local-first through localStorage and IndexedDB; no remote synchronization is claimed.
- NS-QUAL-001: service-worker registration and app shell typecheck/build passed in workflow run 45682659060; connectivity indicator typecheck, tests and build passed in workflow run 45682719412.
- Remaining: real iPad Safari installation/offline/restore, storage quota, browser eviction and performance acceptance tests.


## Implementation evidence update — 2026-11-25

- Latest successful qualification: [GitHub Actions #45695099527](https://github.com/s0ndvyr/NORTHSTAR-2.0/actions/runs/45695099527). Typecheck, production dependency audit, 51 domain tests, production build and all 13 Playwright browser journeys passed; the multi-tab test parses the downloaded bundle and verifies both competing snapshots are present.
- Browser journeys include navigation/focus, assignment create/status/reload, calendar create/edit, course create/hub, resource create, explicit grade entry, writing draft/review, timed Study Lab practice, theme persistence, AI/Canvas non-connection boundaries, 1024 × 1366 iPad Pro portrait layout and offline cached-shell reload.
- The provenance UI change displays DEMO/PERSONAL origin labels across assignments, courses, calendar items, grade records and Study Lab flashcards. Dedicated browser assertions passed in [GitHub Actions #45692975729](https://github.com/s0ndvyr/NORTHSTAR-2.0/actions/runs/45692975729). Full field-level source authority, Canvas precedence and conflict-resolution tests remain open.
- Local concurrent-edit protection uses academic snapshot revisions, preserves both competing snapshots in a separate conflict log, blocks further primary writes while unresolved, exports both versions, then reloads the saved snapshot. This is not a substitute for remote Canvas/provider reconciliation.
- No Canvas connection, AI provider, cloud sync, remote data authority, physical iPad Safari, or production release is claimed by this evidence.


## Product-scope clarification and supersession — 2026-11-25

The owner clarified that NORTHSTAR is not to become a Canvas/LMS replacement. Academic workspaces and course-editor development remain approved. A native quiz/test engine, assignment-submission/turn-in workflow and general-purpose document editor are excluded from the NORTHSTAR 5.0 application. Canvas/external services retain those workflows.

This is recorded as **NS-SCOPE-001**. It supersedes conflicting earlier implementation annotations that described a timed graded Study Lab practice engine or local assignment “turn in” simulation. Those annotations remain as historical evidence of what existed at the inspected commit; they are not current acceptance criteria. The new app must remove or reshape those affordances. A typed Canvas `submitAssignment` interface method is also outside current scope and must not be exposed as an available 5.0 operation.

**NS-CAI-009** is retained as a historical approved security requirement, but its provider-write/submission portion is restricted by NS-SCOPE-001. Its least-privilege, secret-isolation, permission and revocation principles remain applicable to any separately approved provider capability. No historical requirement or decision is deleted.

Legacy root files such as `scripts/submissions.js`, quiz-related code and `scripts/document-editor.js` are not deleted by this clarification. They remain under the preservation rule until complete dependency/data mapping and separate retirement approval.


## Current Canvas policy and read-only scope evidence — 2026-11-25

NS-CAN-011 was added after reviewing the current Instructure Canvas API Policy (effective 2026-11-25). The policy states API use must be authorized by Instructure and describes an Integration Tier Partnership subscription or express permission restriction. The repository does not establish NORTHSTAR's applicable Customer/User classification or written permission. This is a blocker for live Canvas access, not a reason to stop public documentation research or local/demo work.

The Canvas capability matrix now records official public documentation for course, assignment, enrollment/grade, calendar, file, page and module reads; OAuth/developer-key scope handling; pagination; throttling; and the current product restriction to read-only provider operations. No target-tenant request has been made. See [CANVAS-CAPABILITY-AND-AUTHORITY-MATRIX.md](CANVAS-CAPABILITY-AND-AUTHORITY-MATRIX.md) and the task/evidence record in [EXECUTION-PLAN-AND-EVIDENCE-REGISTER.md](EXECUTION-PLAN-AND-EVIDENCE-REGISTER.md).


| NS-CAN-012 | Legacy Canvas Worker routes and legacy UI capabilities are fully mapped and isolated from the NORTHSTAR 5.0 app; no excluded quiz, submission, file-upload or discussion-write route is invoked by the new app | P0 | NS-CAN-005, NS-SCOPE-001, NS-MIG-005 | Route-to-test-to-UI call graph; no 5.0 call site; owner disposition of legacy runtime; deployment evidence only if separately authorized | Register 2026-11-29 (Phase 5.0.0 closed): Verified for 5.0.0 (frozen and isolated; no legacy file changed); retirement **deferred to 5.0.6** (NSX-028, owner-approved) (previously: In progress — legacy route families identified; full call graph and owner disposition open) |

## Legacy provider-route scope reconciliation — 2026-11-25

Static inspection confirms the legacy `canvas-bridge/worker.js` and `tests/bridge.test.mjs` are byte-identical on the audited stabilization branch and current 5.0 development branch. The Worker source and tests include assignment submissions, quiz attempts/answers/flags/completion, assignment/quiz file uploads and discussion writes. Legacy `scripts/submissions.js` and PDF/document editor/storage files remain present.

These are not part of the new `apps/web/` target scope. The new app's Canvas adapter has no submission operation and remains unconfigured. Legacy source is preserved; no deployment state is claimed. NS-CAN-012 and NSX-028 track the remaining call-graph, deployment-evidence and owner-disposition work. No legacy route has been disabled or removed.


| NS-DATA-007 | User-created assignment attachment bytes and metadata have explicit, consistent backup/restore, conflict-export, deletion and orphan-recovery semantics across localStorage and IndexedDB | P1 | NS-DATA-005, NS-CAI-007, NS-QUAL-003 | Attachment manifest/archive round trip; quota/abort/interrupted-operation tests; orphan scan and user-visible recovery evidence | Register 2026-11-29 (Phase 5.0.0 closed): Verified (A-1, `c9ea27f`) for the 5.0.0 part (audit, cleanup, safe release; ownership protocol **accepted** by owner, NSX-029); archive/restore **deferred to 5.0.2** (previously: Partial — conflict bundle now carries attachment metadata and requires explicit save acknowledgement; binary archive/restore and cross-store recovery remain open) |



| NS-DATA-008 | Personal assignment workflow state is distinct from provider-owned Submitted/Graded state; local actions cannot create or mutate provider-owned completion/submission facts | P0 | NS-SCOPE-001, NS-DATA-001, NS-CAN-005 | Type-safe personal status API, runtime guard, read-only display behavior, migration/schema mapping and domain/E2E tests | Register 2026-11-29 (Phase 5.0.0 closed): Verified (A-1, `c9ea27f`) for the 5.0.0 part (v1 guards); schema split and `completed` **deferred to 5.0.2** (O-2, owner-approved) (previously: Partial — type/runtime guard and read-only display tests passed CI; `updateAssignment` hole closed in `36e0ffa` (local test run only, CI pending) |
| NS-SCOPE-001 | NORTHSTAR is an academic organizer, not an LMS replacement: no native quiz/test engine, no native assignment submission, no general-purpose document editor, no false claims of provider connectivity | P0 | Owner clarification 2026-11-25 (execution plan §1.1.5) | Scope guard in `apps/web/scripts/check-architecture.mjs`; journeys 8 and 10; `canvas-adapter.test.ts`. Row added 2026-11-27 (NSX-017): the ID was cited in 16 documents but missing from this catalogue | Register 2026-11-29 (Phase 5.0.0 closed): Verified (A-1, `c9ea27f`) (previously: Implemented, unverified (CI pending) |



## Traceability scope reconciliation — current 5.0 product boundary

The implementation-history entries above are historical evidence and may describe earlier local quiz/submission or adapter designs. They do not authorize those capabilities in the target 5.0 product. NS-SCOPE-001 supersedes them for current acceptance. The new app now uses a non-assessment Study Lab, no turn-in UI, a read-only/unconfigured Canvas adapter and a personal-status updater that excludes Submitted/Graded. Legacy Worker and root-app capabilities remain separately inventoried under NS-CAN-012 and NSX-028.

NS-CAI-001–010 remain derived from the five approved CAI decisions. Their planning interpretations and verification methods are preserved; the detailed schema, provider mapping, read-only sync contract, current API Policy gate and outstanding work are recorded in the CAI planning document and execution plan. No requirement is marked implemented merely because a specification exists.

## Work package 4 evidence updates (2026-11-27)

No requirement is marked complete. Evidence classes are defined in `TEST-EVIDENCE-MAP.md`.

| Requirement | New evidence | Still required |
|---|---|---|
| NS-DATA-007 | Safe byte release and confirmed cleanup; journeys 16–19, 22–23 (PW-Q); 12 SHIM tests | CI; binary archive/restore (approval-gated); cross-store atomicity |
| NS-DATA-005 | Real `QuotaExceededError` journey 21; archived copies journey 15 (PW-Q) | CI; device storage eviction behavior |
| NS-ARCH-001 | Deep-link defect fixed (`eff63db`); journey 20 (PW-Q) | CI with real Vite output |
| NS-DATA-008 | v1 rules centralized (`f05a41c`); 2 SHIM tests | O-2; v2 schema; CI |
| NS-SEC-001 | Opt-in CSP with violation journey 24 and negative control (PW-Q); 4 SHIM tests | CI with real libraries; default-on decision; response headers (host) |
| NS-QUAL-003/004 | `TEST-EVIDENCE-MAP.md` | Failure matrix for unevidenced requirements |
| NS-SCOPE-001 | Finding only: cited in 16 documents, no catalogue row | NSX-017 reconciliation |

