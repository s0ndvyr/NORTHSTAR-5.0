# Phase 5.0.1 — Completion Register

Deliverable 20. **Status at 2026-11-30: all mandatory closure criteria have passed. Phase 5.0.1 remains OPEN until the owner approves formal closure** (PHASE-5.0.1-CLOSURE-REPORT.md §8).

## 1. Identity

| | |
|---|---|
| Starting baseline | Phase 5.0.0 closure `c4b0442c22e66bc3d27ba7ff0c53fd2807508247` (tree `9b6ca81…`) |
| Implementation-complete handoff | `4b000de7a1f75c9e755052d1b4c9e6fc5aee1ee2` (tree `214b711…`) — owner qualification: all steps passed except J48 (CSP suite) |
| **Qualified commit** | **`412f9552a1a15b9b38731da715b2c3f7728d2b94`**, tree **`3e8367db6c37168d08c9d49a1341348ab97f0d0b`** |
| Later commits | Documentation and evidence only (`docs/`); `apps/`, `.github/` and the legacy runtime are byte-identical to `412f955` (verified with `git diff --name-only 412f955 HEAD`) |
| Branch | `claude/northstar-5-0-1-impl-re525z`; not pushed (owner instruction: no push); not deployed |

## 2. Requirements completion register

Result column = outcome in the final qualification run (§3). "Dev-verified (simulated)" means verified against the simulated provider; no requirement is verified against a real Canvas tenant (V-501-01..05, gated by NSX-027).

| ID | Required behaviour (approved wording, short) | Implementation status | Code / documentation evidence | Test evidence | Result | Outstanding gap |
|---|---|---|---|---|---|---|
| NS-CAI-001 | One canonical academic data layer with domain ownership and workspace projections | Complete | `provider-model.ts`, `provider-store.ts`, `academic-projection.ts`; CANONICAL-SCHEMA-AND-ENTITY-CATALOGUE.md | `academic-projection.test.ts`, `provider-sync.test.ts`; J47 | Pass | None in scope (v1 schema unchanged by O-2) |
| NS-CAI-002 | Typed, versioned, idempotent internal event propagation | Complete | `provider-events.ts`, `academic-events.ts` (generic consumer), `useProviderStore.ts` | event dedupe/stale test; J53 | Pass | — |
| NS-CAI-003 | Provider-aware external updates: supported webhooks/polling and manual refresh fallback | Complete (no webhooks assumed) | `provider-sync.ts`; SYNCHRONIZATION-STATE-MACHINES.md | sync tests (429, cursor resume, offline queue, D1/D2); J48, J51, J56 | Pass | Live throttling unverified (V-501-04) |
| NS-CAI-004 | Field-level source authority and durable provenance | Complete | `field-authority-matrix.ts` (generated doc), overlay validation, `fieldProvenance` | matrix completeness, overlay authority, provenance tests; drift test; J48 | Pass | — |
| NS-CAI-005 | Conflict preservation, review and auditable resolution; no universal last-write-wins | Complete | `provider-store.ts`; CONFLICT-AND-RECONCILIATION.md | store/lifecycle conflict tests; J52 | Pass | — |
| NS-CAI-006 | Offline cached reads with freshness indicators and bounded cache policy | Complete | IndexedDB store; `freshnessForAge`/`scopeFreshness` (decision A); eviction | freshness boundary and special-case tests, eviction test; J51, J54 | Pass | Physical iPad quota measurement (D-6, 5.0.6) |
| NS-CAI-007 | Durable offline local writes and safe local recovery; resumable read-only provider refresh when authorized | Complete | overlay operations, checkpoints, `cancelInterruptedRuns`, export/restore, raw recovery | store/lifecycle/sync tests; J51, J56, J57 | Pass | — |
| NS-CAI-008 | Visible synchronization lifecycle, error, retry and recovery status | Complete | indicator, Canvas page, source notes (incl. "last refresh did not complete") | D1 regression; J47, J48, J54, J56 | Pass | — |
| NS-CAI-009 | Permission-aware adapter and domain-service boundaries for provider operations | Complete | `server/bff/*`, guard rules; SECURITY-PRIVACY-AND-PERMISSIONS.md | `bff-security.test.ts` (15); guard negative controls; J54 | Pass | Live permissions unverified (V-501-01/03/05) |
| NS-CAI-010 | Cross-workspace consistency and recovery verification | Complete | projection in every workspace; recovery paths | J47–J58 + the 46 5.0.0 journeys | Pass | — |
| NS-CAN-001 | Read-only Canvas adapter and authoritative source mapping | Complete (simulated) | `canvas-mapping.ts`, allowlist | mapping and sync tests | Pass | Live mapping (V-501-02) |
| NS-CAN-002 | Read-only sync retry/checkpoint, local conflict preservation, visible freshness/error | Complete | `provider-sync.ts`, store, UI | sync tests; J48, J56 | Pass | — |
| NS-CAN-003 | Canvas capability matrix incl. permissions, limitations, versioning, evidence class | Complete | CANVAS-CAPABILITY-AND-FIELD-MAPPING.md; COURSE-CONTENT-COVERAGE-MATRIX.md (generated) | drift test | Pass | Tenant record gated |
| NS-CAN-004 | Claims supported by dated official documentation; tenant verification separately gated | Complete | evidence classes (2026-11-25 research) | review | Pass | Tenant verification gated |
| NS-CAN-005 | Every provider route/operation mapped (method, validation, permission, upstream, errors, boundary) | Complete for the 5.0 BFF | PROVIDER-INTEGRATION-ARCHITECTURE.md §3 | `bff-security.test.ts`; guard | Pass | Legacy Worker frozen (NS-CAN-012, NSX-028) |
| NS-CAN-011 | No live API access until written permission/partnership status is established | Enforced in code | `gateOf`; CANVAS-AUTHORIZATION-PROCEDURE.md | gate-closed test | Pass (enforcement) | **External: written authorization not yet obtained** |
| NS-SEC-002 | Privileged provider operations through a narrowly scoped server-side BFF | Complete | `server/bff` | `bff-security.test.ts` | Pass | Production host and durable sessions (D-4, R-501-06) |
| NS-SEC-003 | Every Canvas route documented with method, path, validation, permission, upstream, errors, boundary | Complete for the 5.0 BFF | PROVIDER-INTEGRATION-ARCHITECTURE.md §3 | review + tests | Pass | — |
| CL-01 (closure) | J48 resolved with root cause and regression coverage | Complete | J48-ROOT-CAUSE.md | D1/D2/D3 regressions; J48 ×15 and J56 ×8 both builds | Pass | — |
| CL-02 (closure) | Approved bundle budgets implemented with negative tests | Complete | `scripts/bundle-budget.mjs` | `bundle-budget.test.mjs` (10) | Pass | OD-501-08 note |
| CL-03 (closure) | Recovery acceptance test A (raw recovery) | Complete | §5 | J57 | Pass | — |
| CL-04 (closure) | Recovery acceptance test B (remove all Canvas data) | Complete | §5 | J58 | Pass | — |
| CL-05 (closure) | Canvas authentication comparison | Complete | CANVAS-AUTHENTICATION-ARCHITECTURE-REVIEW.md | — (analysis) | Done | OD-501-07 |
| CL-06 (closure) | Owner decisions A–D recorded and respected | Complete | DECISIONS-AND-RETIREMENT-REGISTER-5.0.1.md | freshness/default tests; coverage drift test | Pass | — |

## 3. Final technical qualification (`bash apps/web/scripts/qualify.sh`, unmodified)

Log: `docs/5.0.1/evidence/qualification-412f955.log` (399 lines, SHA-256 `bd7437d1…c1bf7`). Environment: Claude Code cloud container, Linux x86_64, Node v22.23.5, npm 11.6.2, 2026-11-30T03:29:37Z–03:33:17Z.

| # | Step (as in CI) | Result | Detail |
|---|---|---|---|
| P1 | Node.js 22 | PASS | v22.23.5 |
| P2 | Generated outputs ignored by Git | PASS | |
| P3 | Working tree clean (before) | PASS | |
| 1 | npm 11.6.2 | PASS | |
| 2 | `npm ci` | PASS | 104 packages |
| 3 | Typecheck (`tsc -b`, app + server) | PASS | |
| 4 | Architecture, persistence-boundary and scope guard | PASS | "36 source files (29 domain), 8 server files, 8 persistent names" |
| 5 | Qualification tooling self-test | PASS | 26 passed, 0 failed |
| 6 | Production dependency audit | PASS | 0 vulnerabilities (development audit also 0) |
| 7 | Domain tests (Vitest 4.1.12) | PASS | **25 files, 246 tests** |
| 8 | Production build | PASS | 2023 modules; no chunk-size warning (limit aligned to the budget) |
| 9 | Bundle budget (new limits) | PASS | JS raw **655.23 / 800 KiB**; JS gzip **196.36 / 250**; CSS raw **95.69 / 125**; CSS gzip 17.77 / 30; total gzip **214.13 / 300** |
| 10 | Ephemeral `@playwright/test@1.56.1` | PASS | |
| 11 | Chromium (build v1194) and system dependencies | PASS | Primary CDN `cdn.playwright.dev` refused by the network policy; Playwright's fallback mirror (allowlisted) used |
| 12 | Browser qualification, default build | PASS | **57 passed, 1 skipped** (the CSP journey, which skips without a policy by design) |
| 13 | Build with the opt-in CSP | PASS | `index.html` 1.24 kB (policy present) |
| 14 | Browser qualification, CSP enforced | PASS | **58 passed, 0 skipped** |
| 15 | Working tree clean (after) | PASS | |
| — | **RESULT** | **ALL STEPS PASSED** | commit `412f955…`, tree `3e8367d…` |
| + | Legacy 4.4 preservation (`docs/5.0.0/tooling/check-legacy-persistence-lifecycle.py`) | PASS | 90 call sites, 8 legacy files; legacy runtime unchanged since `71dced0`; 0 legacy files changed since `c4b0442` |

Earlier attempt on the same commit: identical results for every non-browser step; browser steps failed only because the container could not download Chromium (network policy). After an owner-approved allowlist entry for the Playwright download host, the unchanged script was re-run (above). No test, assertion or qualification step was modified.

Additional targeted stress runs (development evidence): J48 ×15 → 15/15 on both builds; J48 ×8 + J56 ×8 → 16/16 on both builds; J57/J58 ×3 → 6/6.

## 4. Closure gate (assignment §9)

The ten criteria of the closure assignment §9, one row each (corrected 2026-11-30: the two recovery tests were previously listed as two rows, which gave 11 rows for 10 criteria).

| Criterion | Result | Evidence |
|---|---|---|
| J48 resolved and regression-tested | **Pass** | J48-ROOT-CAUSE.md (product defects D1, D2; fixture defect D3); regressions fail on pre-fix code |
| Full qualification passes | **Pass** | §3 |
| New bundle budgets implemented and tested | **Pass** | `scripts/bundle-budget.mjs`; 10 tests; step 9 |
| Both recovery acceptance tests pass (A: raw recovery; B: remove all Canvas data) | **Pass** | A: J57; B: J58; PHASE-5.0.1-CLOSURE-REPORT.md §4 |
| Canvas authentication comparison documented | **Pass** | CANVAS-AUTHENTICATION-ARCHITECTURE-REVIEW.md |
| Owner decisions recorded and respected | **Pass** | DECISIONS-AND-RETIREMENT-REGISTER-5.0.1.md §1 |
| Requirements traceability complete | **Pass** | §2 |
| Risks and deferrals explicit and classified | **Pass** | RISK-REGISTER-5.0.1.md |
| Documentation matches the implementation | **Pass** | reconciled 2026-11-30; generated tables drift-tested |
| No unresolved blocker compromises safe or correct operation | **Pass** | Open items (live Canvas authorization, R-501-05/06/07) do not affect current operation; see risk register |

## 5. Open items carried (not closure blockers)

| Item | Type | Owner | Target |
|---|---|---|---|
| NSX-027 / NS-CAN-011 written authorization; V-501-01..05 live verification | External authorization | Owner / institution | Phase enabling the real connection |
| OD-501-07 personal-access-token mode | Owner decision | Owner | Same |
| OD-501-08 CSS gzip vs combined budget | Owner decision (minor) | Owner | 5.0.6 |
| R-501-05 transition input loss; R-501-06 durable BFF sessions; R-501-07 at-rest security review | Deferred risks | Engineering / owner | 5.0.6 |
| Announcement content retrieval | Approved deferral (decision B) | — | 5.0.3 |
| Carried 5.0.0 deferrals: O-2 & NSX-029 (5.0.2), WC-04 (5.0.3), D-4 & D-6 & NSX-028 (5.0.6) | Approved deferrals | — | as listed |
| Push to GitHub | Owner action (not requested now) | Owner | — |

<!-- The 2026-11-29 implementation-complete version of this register is in git history at 4b000de. -->
