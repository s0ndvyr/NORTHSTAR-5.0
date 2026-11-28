# Phase 5.0.0 — Product & Architecture Foundation: Completion Register

**Authority:** This is the single authoritative register for Phase 5.0.0 completion (owner governance change, 2026-11-27). Task detail stays in `EXECUTION-PLAN-AND-EVIDENCE-REGISTER.md` (NSX-xxx). Requirement wording stays in `REQUIREMENTS-TRACEABILITY.md`. Test-level evidence stays in `TEST-EVIDENCE-MAP.md`. Where those documents disagree with this register on Phase 5.0.0 status, this register is current and the others are corrected to match.

**Baseline verified 2026-11-27:**
- Branch `northstar-5.0.0-development`, HEAD at register creation `808be0a`; updated through the commit that adds this revision (on top of the supplied `433e7d8`: tree `82889df`, 31 commits over `71dced0`).
- The supplied history, bundle and tree hash were re-checked against the repository before any change.

**Phase state: OPEN.** The completion gate (§6) is not satisfied. No requirement below is called *Verified* on the strength of local runs.

## 1. How scope was determined (needs owner confirmation — decision D-1)

No approved document assigns the 65 catalogue requirements to product phases. This register applies a derived rule.
- **Sources:**
  - Product phase names from `README.md`.
  - Stage exit gates from `IMPLEMENTATION-ROADMAP.md`.
  - The authorization ledger and NSX register in the execution plan.
- **In Phase 5.0.0:** the engineering foundation (roadmap Stage 1), shared data and persistence (Stage 2), the application shell and design system (Stage 3), the cross-workspace data rules (CAI decisions), governance, security of the client, the product-scope guardrail, and legacy/integration evidence (Module 1 and 2 planning work). For requirements that span phases, Phase 5.0.0 owns the local/foundation part.
- **Not in Phase 5.0.0:**

| Later phase | Its requirements |
|---|---|
| 5.0.1 | Canvas implementation, provider sync and freshness, BFF and Worker security |
| 5.0.2–5.0.4 | Workspace feature depth: Assignments, Courses/Calendar/Resources, Dashboard Studio |
| 5.0.5 | AI |
| 5.0.6 | Physical-device and performance qualification, release |

Their already-implemented foundation slices still take part in the 5.0.0 integration checks.

If the owner assigns requirements differently, only the "Phase" column changes. Statuses and evidence do not.

## 2. Status classes and evidence classes

**Status classes** (exactly one per requirement):
- **Not started**
- **In progress**
- **Implemented, unverified**
- **Verified**
- **Blocked by owner decision**
- **Blocked by environment**
- **Excluded/superseded**

*Verified* means one of:
- the requirement's acceptance evidence is repository evidence and that evidence exists; or
- automated acceptance passed on the **current** commit in project CI.

No commit after `71dced0` has CI evidence. So every automated requirement is at most *Implemented, unverified*.

**Evidence classes**, defined in `TEST-EVIDENCE-MAP.md`:

| Class | What it is |
|---|---|
| CI | Project CI on the exact commit |
| PW-Q | Real Playwright Test runner and real Chromium on the repository journeys, against an esbuild bundle of the real source, with labelled stand-ins for three UI libraries |
| NODE | A repository check run with real Node, such as `npm run check:architecture` |
| SHIM | Domain tests under a vitest-compatible shim |
| STATIC | Static analysis |
| DOC | Document evidence |
| REPO | Repository evidence |

## 3. Blockers and decisions (referenced by ID below)

| ID | Blocker or decision | Type | What unblocks it |
|---|---|---|---|
| ENV-1 | The npm registry is unreachable from the work environment, so there is no `npm ci`. Real Vitest, `tsc -b`, `vite build`, `npm audit`, bundle budget, the real router, framer-motion and lucide-react, and CI cannot run | Environment | A run of `northstar-web-qualification.yml` on HEAD, or a workspace with registry access |
| ENV-2 | Physical iPad Safari testing (NSX-023) | Environment | Owner-side device session |
| ENV-3 | Manual assistive-technology review: VoiceOver, 200–400% zoom, Switch/keyboard on iPad | Environment | Owner-side or tester session |
| O-2 | Authorize the v1→v2 persisted migration | Owner | Decision |
| O-NSX029 | Scope for binary attachment archive/restore and cross-store transactions | Owner | Decision |
| WC-03 | Meaning of the editable course progress field | Owner | Decision |
| WC-04 | Course deletion and its cascade | Owner | Decision |
| WC-05 | Wording of Gradebook "graded" versus provider Graded | Owner | Decision (a rename needs O-2) |
| D-1 | Confirm the phase-scope rule in §1 | Owner | Decision (**new**) |
| D-2 | Accept the seven workspace integration contracts (NS-INT-001..003) | Owner | Acceptance (previously "owner acceptance pending") |
| D-3 | Whether official fields of demo records (title, due date, points, course), which stand in for provider data, become read-only like provider Submitted/Graded under CAI-DEC-03. Today any assignment can be edited (finding F-1) | Owner | Decision (**new**). Recommendation: yes for `source: "demo"` records once provider sync exists; until then keep editable and label them DEMO |
| D-4 | Hosting target: decides response headers (`frame-ancestors`, reporting) and the hosting part of NS-ARCH-005 | Owner | Decision (recorded earlier in the CSP assessment) |
| D-5 | Review of the Cross-Application Intelligence package (NSX-019, NS-GOV-001) | Owner | Review |

## 4. Requirement register

Abbreviations:
- "Impl/unverif." = Implemented, unverified.
- File paths are relative to `apps/web/` unless they start with `docs/`.
- Journey numbers (J1–J37) are in `TEST-EVIDENCE-MAP.md`.

### 4.1 In Phase 5.0.0

| ID | Requirement | Source / approval | Status | Depends on | Source files / integration | Verification criteria | Evidence now | Open defects / blockers | Acceptance |
|---|---|---|---|---|---|---|---|---|---|
| NS-ARCH-001 | React+TS+Vite iPad-first PWA | Phase 0 Q4 A; transition authorization | Impl/unverif. | — | `src/`, `public/sw.js`, `vite.config.ts`, manifest. SW precaches the shell and entry assets | Clean install, typecheck, build, journeys, offline shell, deep links | PW-Q J12, J20, J25, J26 (WP5 fixes: `eff63db` deep links, `b62943c` offline after update); CI last on `d6622c8d` (older code) | ENV-1 (real Vite output) | Not accepted |
| NS-ARCH-002 | Workspace/domain boundaries | Phase 0 Q4 A | Impl/unverif. | ARCH-001 | `scripts/check-architecture.mjs` enforces a framework-free domain, persistence owners, scope and sinks | Dependency-boundary test | NODE pass; 5 negative controls fail as expected (`f2b2eb5`) | ENV-1 (CI step added, not run) | Not accepted |
| NS-ARCH-003 | Integrated architecture spec governs | CAI decisions | In progress | NSX-019 | `docs/5.0.0/INTEGRATED-CROSS-APPLICATION-DATA-ARCHITECTURE.md` (draft) | Final spec review | DOC | D-5 | Not accepted |
| NS-ARCH-004 | Toolchain choices documented with rationale (ADR) | EFP-DEC-23 | **Blocked by owner decision** (review) | ENG-001 | `docs/5.0.0/ADR-0001-WEB-TOOLCHAIN.md` (`5993af1`) | ADR present and reviewed | DOC: ADR with locked versions, rationale, alternatives | Owner review of the ADR | Not accepted |
| NS-ARCH-005 | App isolated in `apps/web/` with defined boundaries | EFP-DEC-22 | In progress | — | `apps/web/`; legacy untouched | Isolation, dependency, hosting and native boundaries | REPO (isolation) | D-4 (hosting part) | Not accepted |
| NS-ENG-001 | React/TS/Vite/npm, lockfile, strict CI | EFP-DEC-23 | Impl/unverif. | — | `package.json`, `package-lock.json`, `tsconfig.json`, workflow; ADR-0001 | Reproducible install, typecheck, build | REPO; STATIC stubbed typecheck 0 errors | ENV-1 | Not accepted |
| NS-QUAL-001 | Automated build, type, unit, regression gates | Module 2 | Impl/unverif. | ENG-001 | `.github/workflows/northstar-web-qualification.yml`: typecheck, architecture, audit, tests, build, Playwright, Playwright with CSP | Green CI on HEAD | None on HEAD | ENV-1 | Not accepted |
| NS-QUAL-003 | Requirement-linked verification blueprint, including failure cases | DAP-DEC-05 | In progress | QUAL-004 | `docs/5.0.0/DATA-ARCHITECTURE-VERIFICATION-BLUEPRINT.md`, `TEST-EVIDENCE-MAP.md` | Every in-scope requirement has a mapped failure case | DOC (34 journeys and 12 test files mapped) | Failure matrix for unevidenced requirements (queue U-4) | — |
| NS-QUAL-004 | Quality strategy across all test layers | Module 2 | In progress | — | As above, plus `e2e/accessibility.pw.mjs` | Strategy covers every layer, with evidence per layer | DOC; PW-Q accessibility, security, offline layers | Performance layer not exercised (needs real build, ENV-1); device layer ENV-2 | — |
| NS-DATA-001 | Canonical shared data model | CAI-DEC-01 | Impl/unverif. | — | `src/domain/academic.ts`, `academic-repository.ts` (validator) | Validation and round-trip tests | SHIM `academic-repository.test.ts`; PW-Q J2–J7 | ENV-1 | Not accepted |
| NS-DATA-002 | Field ownership, provenance, source authority | CAI-DEC-03 | In progress | DATA-001 | `source` origin labels; provider-owned status guard (`isProviderOwnedStatus`) | Field-authority and conflict tests | SHIM status-authority tests; PW-Q J2 | **F-1:** official fields of demo records are locally editable; the decision is D-3 | — |
| NS-DATA-003 | Versioned migration, backup, restore, recovery | DAP-DEC-02 | Impl/unverif. (backup, restore, recovery); **Blocked by owner decision** (migration) | DATA-001 | Backup envelope; WC-09 recovery; unwired `migration-procedure.ts` | Round-trip, recovery and migration tests | SHIM recovery 18, migration 10; PW-Q J14, J15, J21 | O-2; ENV-1 | Not accepted |
| NS-DATA-004 | Field-level entity catalogue | DAP-DEC-01 | In progress | NSX-008 | `docs/5.0.0/CANONICAL-ACADEMIC-DATA-MODEL.md` | Catalogue mapped to the implemented types | DOC | Implementation mapping open (queue U-9) | — |
| NS-DATA-005 | Cache, quota, retention, backup, recovery policy | DAP-DEC-03 | Impl/unverif. (local) | DATA-003 | Bounded SW cache; quota-safe recovery; Settings recovery copies | Quota, eviction and restore tests | PW-Q J21 (real `QuotaExceededError`), J15, J26 | ENV-1; ENV-2 (Safari eviction); O-NSX029 (attachment archive) | Not accepted |
| NS-DATA-006 | Every persistence lifecycle traced to its call sites | EFP-DEC-17 | Impl/unverif. (5.0 app) | MIG-004 | Call-site lifecycle table in the inventory (`20ad829`); the check fails if a storage-touching function is missing | Per-key reader/writer/delete/expiry table matches source | NODE (negative control fails as expected) | ENV-1 (CI); legacy lifecycle is NS-MIG work | Not accepted |
| NS-DATA-007 | Attachment bytes and metadata lifecycle | NSX-029 | Impl/unverif. (audit, cleanup, safe release); **Blocked by owner decision** (archive/restore) | DATA-005 | `artifact-audit.ts`, `StorageHealthPanel.tsx`, `releaseArtifactBytes` | Orphan, race and ownership tests | SHIM 12; PW-Q J16–J19, J22, J23 with negative controls | O-NSX029; ENV-1 | Not accepted |
| NS-DATA-008 | Personal versus provider-owned status | Owner O-1 (2026-11-27) | Impl/unverif. (v1 guards); **Blocked by owner decision** (schema split and `completed`) | DATA-002 | `isProviderOwnedStatus`/`isAssignmentClosed`; unwired v2 | Local commands cannot change provider state; v2 round-trip | SHIM 14; PW-Q J2 | O-2; ENV-1 | Not accepted |
| NS-STATE-001 | Centralized state, persistence, autosave, drafts | Module 2 | Impl/unverif. | DATA-001 | `App.tsx` snapshot state; revisioned saves; conflicts | Persistence and conflict tests | SHIM; PW-Q J2, J7, J13 | ENV-1 | Not accepted |
| NS-UX-001 | Unified authoritative design system | Phase 0 Q4 A | In progress | ARCH-001 | `styles.css`, `workspaces.css`. WP5 filled Light-theme gaps (`d243477`) | Token-based system and component inventory | PW-Q visual-contrast journeys J27, J28 | **Colors are hard-coded per rule, with no shared token layer**; component inventory open (queue U-7) | — |
| NS-UX-002 | iPad-first touch, orientation, layouts | Phase 0 Q4 A | Impl/unverif. (emulated layouts, 5.0.0 part); **Blocked by environment** (device) | UX-001 | Responsive CSS; 24 px target floor (`808be0a`) | Stage 1/3 gates: iPad layout checks; physical acceptance belongs to 5.0.6 | PW-Q J11, J30–J33 (320 px, iPad mini, iPad Pro portrait and landscape) | ENV-2 | Not accepted |
| NS-UX-003 | Reduced motion and accessible interaction | Module 2 | Impl/unverif. (automatable part); **Blocked by environment** (manual AT review) | UX-001 | Skip link, focus styles, contrast fixes, targets, `MotionConfig reducedMotion="user"` (`c26915e`) | Names, contrast, keyboard, reflow, reduced motion; screen reader | PW-Q J1, J27–J34 | ENV-3. **F-2:** real framer-motion under reduced motion is unverified (the stand-in never animates); needs ENV-1 | Not accepted |
| NS-CAI-001 | One canonical data layer with projections | CAI-DEC-01 | Impl/unverif. | DATA-001 | A single snapshot that every workspace projects from | Cross-workspace consistency | PW-Q J3–J7 | ENV-1 | Not accepted |
| NS-CAI-002 | Typed, versioned, idempotent internal events | CAI-DEC-02 | Impl/unverif. | Contract section 4 | `src/domain/academic-events.ts`; App publishes on BroadcastChannel after a confirmed save; safe adoption or Reload-latest fallback (`5a7e3cc`) | Envelope, duplicate, stale, ordering tests; cross-tab journey | SHIM 5; PW-Q J35–J37; negative control (previous App fails J35); race found and fixed | ENV-1. Provider event sources belong to 5.0.1 | Not accepted |
| NS-CAI-004 | Field-level authority and durable provenance | CAI-DEC-03 | In progress | DATA-002 | As NS-DATA-002 | As NS-DATA-002 | As NS-DATA-002 | F-1 / D-3 | — |
| NS-CAI-005 | Conflict preservation; no silent last-write-wins | CAI-DEC-04 | Impl/unverif. (local) | STATE-001 | `preserveSnapshotConflict`, conflict banner and bundle | Two-tab and ownership tests | PW-Q J13, J17, J23; SHIM | Provider conflicts belong to 5.0.1; ENV-1 | Not accepted |
| NS-CAI-007 | Durable local writes and safe local recovery | CAI-DEC-05 | Impl/unverif. (local) | STATE-001 | Synchronous persisted saves; WC-09; archive-first | Interruption, quota and recovery tests | PW-Q J14, J21, J22; SHIM | Provider queue and replay belong to 5.0.1; ENV-1 | Not accepted |
| NS-CAI-010 | Cross-workspace consistency and recovery verification | CAI decisions | Impl/unverif. | CAI-001 | — | Journeys spanning workspaces | PW-Q J2–J7, J13 | ENV-1 | Not accepted |
| NS-OFF-002 | Offline limits derived from measured platform constraints | DAP-DEC-03 | **Blocked by environment** | DATA-005 | `docs/5.0.0/OFFLINE-CACHE-RETENTION-AND-RECOVERY-POLICY.md`; 60-entry cache bound | Measured Safari/iPad quota and eviction | PW-Q (Chromium only) | ENV-2 | — |
| NS-SEC-001 | Secret isolation, least privilege, secure boundaries | Phase 0 / Module 2 | Impl/unverif. (client) | — | HTTPS link validation; opt-in CSP; no network clients or sinks (enforced) | CSP without violations; no sinks; URL validation | CI (URL validation, older commit); PW-Q J24 under CSP; NODE guard | ENV-1 (real-library CSP, then default-on); D-4 (headers) | Not accepted |
| NS-SCOPE-001 | No LMS replacement: no quiz engine, submission or general document editor; no false connectivity claims | Owner clarification 2026-11-25 (plan §1.1.5) | Impl/unverif. | — | Scope guard in `check-architecture.mjs`; demo labels | Negative-scope checks | NODE; PW-Q J8, J10; SHIM `canvas-adapter.test.ts` | ENV-1. **Catalogue row was missing; added 2026-11-27** | Not accepted |
| NS-INT-001 / 002 / 003 | Seven workspace integration contracts | EFP-DEC-19 | **Blocked by owner decision** (acceptance) | NSX-008..013 | `docs/5.0.0/WORKSPACE-INTEGRATION-CONTRACTS.md`; WC-01, 02, 06, 09–12 addressed | Contracts accepted; defects closed | DOC; PW-Q per workspace | D-2; WC-03/04/05 | Not accepted |
| NS-GOV-001 | CAI planning sign-off needs a complete specification | Governance | **Blocked by owner decision** | NSX-019 | — | Owner sign-off | DOC | D-5 | — |
| NS-GOV-002 | Planning continues without unauthorized implementation | Governance | Verified (REPO) | — | No provider, BFF or migration code. Excluded capabilities are guarded by `check-architecture.mjs` | Repository evidence | REPO; NODE scope guard | — | — |
| NS-GOV-003 | Inventory findings reconciled to requirements and risks | Governance | In progress | NSX-017/018 | This register; `PHASE-PROGRESS.md` risks | Reconciled register | DOC | Queue U-3, U-8 | — |
| NS-GOV-004 | Sign-off needs exact-source reconciliation | Governance | In progress | All | This register §6; deliverable cross-checks | Gate review passes | DOC | Gate unmet | — |
| NS-GOV-005 | Dedicated development branch; production protected | EFP-DEC-21 | Verified (REPO) | — | `northstar-5.0.0-development`. No production, workflow-branch or deploy changes; the CI edits are on the development workflow only | Repository evidence | REPO (`git log 71dced0..HEAD`: every commit is on the development branch; the count is stated in the current change report) | — | — |
| NS-GOV-006 | Planning-module format rule | Owner rule | Verified (REPO, process) | — | Process rule | Applied to planning modules | REPO | — | — |
| NS-MIG-001 | Capability-led legacy mapping | DAP-DEC-04 | In progress | NSX-015 | `docs/5.0.0/LEGACY-CAPABILITY-AND-DATA-MIGRATION-MAP.md` | Full parity map | DOC | Queue U-5 | — |
| NS-MIG-002 / 003 / 005 | Complete legacy source inventory | EFP-DEC-16 | In progress | NSX-004 | `docs/5.0.0/SOURCE-TREE-AND-PERSISTENCE-INVENTORY.md` | Every tracked legacy file classified | DOC | Queue U-5 | — |
| NS-MIG-004 | Every browser persistence mechanism inventoried | EFP-DEC-17 | Impl/unverif. (5.0 app); In progress (legacy) | — | Inventory plus enforcing check | Inventory matches source | NODE (`f2b2eb5`; found and fixed the missing recovery key) | Legacy call-site lifecycle (U-6) | — |
| NS-CAN-012 | Legacy Worker routes and UI capabilities mapped and isolated | NSX-028 | In progress | NSX-006 | Legacy files untouched | Complete map and owner disposition | DOC | NSX-028 disposition is the owner's | — |

**§4.1 summary (41 rows; some rows group related IDs):**

| Class | Rows |
|---|---|
| Implemented, unverified | 21 (mostly waiting on ENV-1) |
| In progress | 13 |
| Blocked by owner decision | 3 (NS-ARCH-004, NS-INT-001..003, NS-GOV-001), plus the owner-blocked parts of NS-DATA-003, NS-DATA-007 and NS-DATA-008 |
| Blocked by environment | 1 (NS-OFF-002), plus the device and AT parts of NS-UX-002 and NS-UX-003 |
| Verified (repository evidence) | 3 (NS-GOV-002, NS-GOV-005, NS-GOV-006) |
| Not started | 0 |

### 4.2 Outside Phase 5.0.0 (per §1; their foundation slices still take part in 5.0.0 integration checks)

| ID(s) | Phase | Status | Note |
|---|---|---|---|
| NS-CAN-001..005, NS-CAN-011, NS-CAI-003, NS-CAI-006 (provider freshness), NS-CAI-008, NS-CAI-009, NS-SEC-002, NS-SEC-003 | 5.0.1 | Blocked by owner decision (NSX-027 written authorization) | Planning evidence only; the adapter stays unconfigured and labelled |
| NS-ACAD-002 | 5.0.2 | Impl/unverif. (foundation slice) | |
| NS-ACAD-003 | 5.0.3 | Impl/unverif. (foundation slice) | WC-03/04/05 |
| NS-ACAD-001 | 5.0.4 | Impl/unverif. (foundation slice) | |
| NS-AI-001..003 | 5.0.5 | NS-AI-001 boundary implemented as a simulation; NS-AI-002/003 not started | No provider authorized |
| NS-QUAL-002, NS-REL-001, physical part of NS-UX-002 | 5.0.6 | Blocked by environment / owner | ENV-2; release authorization |

## 5. Remaining unblocked Phase 5.0.0 work (execution queue, in dependency order)

| Queue | Work | Requirements |
|---|---|---|
| U-1 | **Done (`5a7e3cc`)**, pending CI: complete the NSX-010 typed event contract (envelope, versioning, ordering, idempotency); then implement in-app typed events for same-tab and cross-tab propagation, replacing the reload prompt where safe; tests for ordering and duplicate delivery | NS-CAI-002 |
| U-2 | **Done (`5993af1`)**, pending owner review: toolchain ADR with rationale and alternatives | NS-ARCH-004, NS-ENG-001 |
| U-3 | Reconcile the remaining catalogue statuses to this register (stale "13 journeys", "Planned" rows) | NS-GOV-003, NSX-017 |
| U-4 | Failure-case matrix for every in-scope requirement without automated evidence | NS-QUAL-003, NSX-016 |
| U-5 | Legacy parity and preservation map completion (no deletion) | NS-MIG-001/002/003/005, NSX-024 |
| U-6 | **Done (`20ad829`)**, enforced by the architecture check: per-key, per-call-site lifecycle table: reader, writer, delete, expiry | NS-DATA-006, NS-MIG-004 |
| U-7 | Design tokens: move hard-coded theme colors to a shared token layer while keeping the measured contrast (journeys J27/J28 guard it) | NS-UX-001 |
| U-8 | Consolidated risk register | NSX-018 |
| U-9 | Map the entity catalogue to the implemented types | NS-DATA-004 |

## 6. Completion gate review (2026-11-27)

| # | Criterion | Result | Why |
|---|---|---|---|
| 1 | Every in-scope requirement has an accurate final disposition | **Unmet** | Dispositions are accurate but not final: 13 rows are In progress (§4 summary), and the scope rule awaits D-1 |
| 2 | All required implementation is present | **Unmet** | The design-token layer (U-7) and the remaining documentation reconciliations (U-3, U-4, U-5, U-8, U-9) are open; the migration (O-2) and attachment archive/restore (O-NSX029) await decisions |
| 3 | Cross-workspace and system integration verified | **Unmet** | PW-Q only; no CI on HEAD (ENV-1) |
| 4 | Required automated tests pass | **Unmet** | They pass locally (PW-Q 36 + 1 skipped / 37 with CSP; SHIM 127; NODE), but not as project tests (ENV-1) |
| 5 | Required technical checks and CI pass | **Unmet** | ENV-1 |
| 6 | Security, privacy, recovery and data-preservation criteria satisfied | **Unmet** | CSP default-off pending CI with the real libraries; headers need D-4; Safari quota and eviction need ENV-2 |
| 7 | Documentation and traceability match the implementation | Partially met | Corrected in this register; U-3 remains |
| 8 | No unresolved defects or blockers concealed | **Met** | All are listed in §3–§5 |
| 9 | All acceptance criteria have evidence | **Unmet** | ENV-1, ENV-2, ENV-3 |
| 10 | Source and cumulative history consistent and reproducible | Met for the delivered bundle, patches and ZIP (cross-checked) | Reproducibility of the real build is unproven until ENV-1 clears |

**Decision:** Phase 5.0.0 remains **OPEN**. Phase 5.0.1 has not started.
