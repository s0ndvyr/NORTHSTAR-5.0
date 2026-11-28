# Phase 5.0.0 — Product & Architecture Foundation: Completion Register

**Authority:** This is the single authoritative register for Phase 5.0.0 completion (owner governance change, 2026-11-27). Task detail stays in `EXECUTION-PLAN-AND-EVIDENCE-REGISTER.md` (NSX-xxx). Requirement wording stays in `REQUIREMENTS-TRACEABILITY.md`. Test-level evidence stays in `TEST-EVIDENCE-MAP.md`. Where those documents disagree with this register on Phase 5.0.0 status, this register is current and the others are corrected to match.

**Baseline verified 2026-11-27:**
- **Historical register-creation baseline (not current):** HEAD `808be0a` when the register was created, on top of the supplied `433e7d8` (tree `82889df`, 31 commits over `71dced0`).
- **Current verified baseline (2026-11-27):**
  - Branch `northstar-5.0.0-development`.
  - Handoff commit `f919dcfe8fbd32ce564488225b253c07a50d9f3b`, tree `ded992b3aee234d0c52bb43c977d12376bcc3e6a`, 50 commits over `71dced0`.
  - Verified before this revision: the bundle, the patches applied onto `de506b4` and the source ZIP all reconstruct `ded992b`, and the working tree is clean.
  - Commits after it are listed in the current change report.
- The supplied history, bundle and tree hash were re-checked against the repository before any change.

**Phase state: OPEN.** The completion gate (§6) is not satisfied. No requirement below is called *Verified* on the strength of local runs.

## 1. How scope was determined (confirmed by the owner 2026-11-27 — decision D-1 resolved)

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
| ENV-1 | The npm registry is unreachable from the work environment (re-tested 2026-11-28T01:58Z: `npm ping` returns ENOTFOUND for `registry.npmjs.org`, directly and through the configured proxy `127.0.0.1:32901`; no `.npmrc` mirror; no npm cache; the GitHub CLI token is invalid, and GitHub access is out of scope by owner instruction), so there is no `npm ci`. Real Vitest, `tsc -b`, `vite build`, `npm audit`, bundle budget, the real router, framer-motion and lucide-react, and CI cannot run | Environment | A run of `northstar-web-qualification.yml` on HEAD, or a workspace with registry access |
| ENV-2 | Physical iPad Safari testing (NSX-023) | Environment | Owner-side device session |
| ENV-3 | Manual assistive-technology review: VoiceOver, 200–400% zoom, Switch/keyboard on iPad | Environment | Owner-side or tester session |
| O-2 | Authorize the v1→v2 persisted migration | Owner | Decision |
| O-NSX029 | Scope for binary attachment archive/restore and cross-store transactions | Owner | Decision |
| WC-03 | Meaning of the editable course progress field | Owner | Decision |
| WC-04 | Course deletion and its cascade | Owner | Decision |
| WC-05 | Wording of Gradebook "graded" versus provider Graded | Owner | Decision (a rename needs O-2) |
| D-1 | Confirm the phase-scope rule in §1 | Owner | **Resolved 2026-11-27**: owner operating rule (foundation owns common engineering, architecture, shared data, persistence, shell, design-system foundation, cross-workspace rules, client security, governance and foundation-level verification; later phases own feature depth; unfinished foundation work may not be moved to close 5.0.0) |
| D-2 | Accept the seven workspace integration contracts (NS-INT-001..003) | Owner | Acceptance (previously "owner acceptance pending") |
| D-3 | **Resolved 2026-11-27, implemented `d1b8586`:** demo records editable and labelled DEMO; provider official fields read-only; personal overlay editable. Original question: whether official fields of demo records (title, due date, points, course), which stand in for provider data, become read-only like provider Submitted/Graded under CAI-DEC-03. Today any assignment can be edited (finding F-1) | Owner | Decision (**new**). Recommendation: yes for `source: "demo"` records once provider sync exists; until then keep editable and label them DEMO |
| D-4 | Hosting target: decides response headers (`frame-ancestors`, reporting) and the hosting part of NS-ARCH-005 | Owner | Decision (recorded earlier in the CSP assessment) |
| D-5 | Review of the Cross-Application Intelligence package (NSX-019, NS-GOV-001) | Owner | Review |
| D-6 | Run the physical iPad and manual AT checklists now, or formally defer them to 5.0.6 | Owner | Decision (**new**; `DEVICE-AND-ACCESSIBILITY-QUALIFICATION-CHECKLISTS.md`) |
| A-1 | Run `apps/web/scripts/qualify.sh` (or the CI workflow) on the final commit and return the log or run ID | Owner action | Mandatory; not deferrable |

All owner items are consolidated, with recommendations, in `PHASE-5.0.0-OWNER-DECISION-PACKET.md`.

## 4. Requirement register

Abbreviations:
- "Impl/unverif." = Implemented, unverified.
- File paths are relative to `apps/web/` unless they start with `docs/`.
- Journey numbers (J1–J37) are in `TEST-EVIDENCE-MAP.md`.

### 4.1 In Phase 5.0.0

| ID | Requirement | Source / approval | Status | Verification (separate from implementation) | Depends on | Source files / integration | Verification criteria | Evidence now | Open defects / blockers | Acceptance | Gate class | Evidence required to close |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| NS-ARCH-001 | React+TS+Vite iPad-first PWA | Phase 0 Q4 A; transition authorization | Impl/unverif. | Local only (PW-Q/SHIM/NODE); **not CI-verified** | — | `src/`, `public/sw.js`, `vite.config.ts`, manifest. SW precaches the shell and entry assets | Clean install, typecheck, build, journeys, offline shell, deep links | PW-Q J12, J20, J25, J26 (WP5 fixes: `eff63db` deep links, `b62943c` offline after update); CI last on `d6622c8d` (older code) | ENV-1 (real Vite output) | Not accepted | Implemented, not yet verified | A-1 CI run green on the final commit |
| NS-ARCH-002 | Workspace/domain boundaries | Phase 0 Q4 A | Impl/unverif. | Local only (PW-Q/SHIM/NODE); **not CI-verified** | ARCH-001 | `scripts/check-architecture.mjs` enforces a framework-free domain, persistence owners, scope and sinks | Dependency-boundary test | NODE pass; 5 negative controls fail as expected (`f2b2eb5`) | NODE: `npm run check:architecture` output on `f919dcf`: "Architecture check passed over 18 source files (13 domain), 7 persistent names." Negative controls fail as expected (`f2b2eb5`, `20ad829`, `c7e0ea3`) | Not accepted | Implemented, not yet verified | A-1 CI run green on the final commit |
| NS-ARCH-003 | Integrated architecture spec governs | CAI decisions | **Blocked by owner decision** (review) | Document evidence only; owner review pending | NSX-019 | `docs/5.0.0/INTEGRATED-CROSS-APPLICATION-DATA-ARCHITECTURE.md` (draft) | Final spec review | DOC | D-5 | D-5 (review). Spec header and §17 now state the current implementation boundary (`1f325c4`) | Awaiting owner decision (D-5) | D-5 accepted |
| NS-ARCH-004 | Toolchain choices documented with rationale (ADR) | EFP-DEC-23 | **Blocked by owner decision** (review) | Document evidence only; owner review pending | ENG-001 | `docs/5.0.0/ADR-0001-WEB-TOOLCHAIN.md` (`5993af1`) | ADR present and reviewed | DOC: ADR with locked versions, rationale, alternatives | Owner review of the ADR | Not accepted | Awaiting owner decision (ADR-0001) | ADR-0001 accepted |
| NS-ARCH-005 | App isolated in `apps/web/` with defined boundaries | EFP-DEC-22 | **Blocked by owner decision** (hosting) | Repository evidence; not CI-verified | — | `apps/web/`; legacy untouched | Isolation, dependency, hosting and native boundaries | REPO (isolation) | D-4 (hosting part) | D-4 (hosting part); isolation itself is repository evidence | Awaiting owner decision (D-4; deferral proposed to 5.0.6) | D-4 answered or deferred |
| NS-ENG-001 | React/TS/Vite/npm, lockfile, strict CI | EFP-DEC-23 | Impl/unverif. | Repository evidence; not CI-verified | — | `package.json`, `package-lock.json`, `tsconfig.json`, workflow; ADR-0001 | Reproducible install, typecheck, build | REPO; STATIC stubbed typecheck 0 errors | ENV-1 | Not accepted | Implemented, not yet verified | A-1 CI run green on the final commit |
| NS-QUAL-001 | Automated build, type, unit, regression gates | Module 2 | Impl/unverif. | None | ENG-001 | `.github/workflows/northstar-web-qualification.yml`: typecheck, architecture, audit, tests, build, Playwright, Playwright with CSP | Green CI on HEAD | None on HEAD | ENV-1 | Not accepted | Implemented, not yet verified | A-1 CI run green on the final commit |
| NS-QUAL-003 | Requirement-linked verification blueprint, including failure cases | DAP-DEC-05 | Impl/unverif. | Document evidence only; owner review pending | QUAL-004 | `docs/5.0.0/DATA-ARCHITECTURE-VERIFICATION-BLUEPRINT.md`, `TEST-EVIDENCE-MAP.md` | Every in-scope requirement has a mapped failure case | DOC: `TEST-EVIDENCE-MAP.md` maps all **42 journeys** (38 test declarations, with the accessibility file generating 8 tests from 4 declarations) and **14 domain test files / 132 cases** (123 `it` declarations plus one 9-case `it.each`); `FAILURE-CASE-MATRIX.md` covers every in-scope requirement | DOC: `TEST-EVIDENCE-MAP.md` (42 journeys), `FAILURE-CASE-MATRIX.md` (every in-scope requirement) | ENV-1 for the cited tests | Implemented, not yet verified | A-1 CI run green on the final commit |
| NS-QUAL-004 | Quality strategy across all test layers | Module 2 | **Blocked by environment** | Local only (PW-Q/SHIM/NODE); **not CI-verified** | — | As above, plus `e2e/accessibility.pw.mjs` | Strategy covers every layer, with evidence per layer | DOC; PW-Q accessibility, security, offline layers | Performance layer not exercised (needs real build, ENV-1); device layer ENV-2 | Performance layer needs the real build (ENV-1); device layer ENV-2; every other layer has evidence | Blocked by environment (ENV-1 performance layer; D-6 device layer) | A-1 CI run (bundle budget), and checklist A or D-6 deferral |
| NS-DATA-001 | Canonical shared data model | CAI-DEC-01 | Impl/unverif. | Local only (PW-Q/SHIM/NODE); **not CI-verified** | — | `src/domain/academic.ts`, `academic-repository.ts` (validator) | Validation and round-trip tests | SHIM `academic-repository.test.ts`; PW-Q J2–J7 | ENV-1 | Not accepted | Implemented, not yet verified | A-1 CI run green on the final commit |
| NS-DATA-002 | Field ownership, provenance, source authority | CAI-DEC-03 | Impl/unverif. | Local only (PW-Q/SHIM/NODE); **not CI-verified** | DATA-001 | `source` origin labels; provider-owned status guard (`isProviderOwnedStatus`) | Field-authority and conflict tests | SHIM status-authority tests; PW-Q J2 | SHIM `field-authority.test.ts` (negative control); PW-Q J2, J38 | F-1 resolved by owner direction (D-3): rule implemented (`d1b8586`); provider records arrive in 5.0.1; ENV-1 | Implemented, not yet verified | A-1 CI run green on the final commit |
| NS-DATA-003 | Versioned migration, backup, restore, recovery | DAP-DEC-02 | Impl/unverif. (backup, restore, recovery); **Blocked by owner decision** (migration) | Local only (PW-Q/SHIM/NODE); **not CI-verified** | DATA-001 | Backup envelope; WC-09 recovery; unwired `migration-procedure.ts` | Round-trip, recovery and migration tests | SHIM recovery 18, migration 10; PW-Q J14, J15, J21 | O-2; ENV-1 | Not accepted | Partially implemented (migration awaiting O-2) | A-1 CI run, and O-2 answered (deferral to 5.0.2 recommended) |
| NS-DATA-004 | Field-level entity catalogue | DAP-DEC-01 | Impl/unverif. (owner review) | Document evidence only; owner review pending | NSX-008 | `docs/5.0.0/CANONICAL-ACADEMIC-DATA-MODEL.md` | Catalogue mapped to the implemented types | DOC | DOC: `ENTITY-IMPLEMENTATION-MAPPING.md` (`5a59d64`) | Four required-field gaps recorded; fixes needing schema change wait for O-2 | Implemented, not yet verified | Owner review of the entity mapping (included in D-5) |
| NS-DATA-005 | Cache, quota, retention, backup, recovery policy | DAP-DEC-03 | Impl/unverif. (local) | Local only (PW-Q/SHIM/NODE); **not CI-verified** | DATA-003 | Bounded SW cache; quota-safe recovery; Settings recovery copies | Quota, eviction and restore tests | PW-Q J21 (real `QuotaExceededError`), J15, J26 | ENV-1; ENV-2 (Safari eviction); O-NSX029 (attachment archive) | Not accepted | Implemented, not yet verified | A-1 CI run green on the final commit |
| NS-DATA-006 | Every persistence lifecycle traced to its call sites | EFP-DEC-17 | Impl/unverif. (5.0 app) | Local only (PW-Q/SHIM/NODE); **not CI-verified** | MIG-004 | Call-site lifecycle table in the inventory (`20ad829`); the check fails if a storage-touching function is missing | Per-key reader/writer/delete/expiry table matches source | NODE (negative control fails as expected) | ENV-1 (CI); legacy lifecycle is NS-MIG work | Not accepted | Implemented, not yet verified | A-1 CI run green on the final commit |
| NS-DATA-007 | Attachment bytes and metadata lifecycle | NSX-029 | Impl/unverif. (audit, cleanup, safe release); **Blocked by owner decision** (archive/restore) | Local only (PW-Q/SHIM/NODE); **not CI-verified** | DATA-005 | `artifact-audit.ts`, `StorageHealthPanel.tsx`, `releaseArtifactBytes` | Orphan, race and ownership tests | SHIM 12; PW-Q J16–J19, J22, J23 with negative controls | O-NSX029; ENV-1 | Not accepted | Partially implemented (archive/restore awaiting NSX-029) | A-1 CI run, and NSX-029 answered (deferral to 5.0.2 recommended) |
| NS-DATA-008 | Personal versus provider-owned status | Owner O-1 (2026-11-27) | Impl/unverif. (v1 guards); **Blocked by owner decision** (schema split and `completed`) | Local only (PW-Q/SHIM/NODE); **not CI-verified** | DATA-002 | `isProviderOwnedStatus`/`isAssignmentClosed`; unwired v2 | Local commands cannot change provider state; v2 round-trip | SHIM 14; PW-Q J2 | O-2; ENV-1 | Not accepted | Partially implemented (schema split awaiting O-2) | A-1 CI run, and O-2 answered |
| NS-STATE-001 | Centralized state, persistence, autosave, drafts | Module 2 | Impl/unverif. | Local only (PW-Q/SHIM/NODE); **not CI-verified** | DATA-001 | `App.tsx` snapshot state; revisioned saves; conflicts | Persistence and conflict tests | SHIM; PW-Q J2, J7, J13 | ENV-1 | Not accepted | Implemented, not yet verified | A-1 CI run green on the final commit |
| NS-UX-001 | Unified authoritative design system | Phase 0 Q4 A | Impl/unverif. | Local only (PW-Q/SHIM/NODE); **not CI-verified** | ARCH-001 | `styles.css`, `workspaces.css`. WP5 filled Light-theme gaps (`d243477`) | Token-based system and component inventory | PW-Q visual-contrast journeys J27, J28 | NODE: single token source enforced (negative controls); computed-style diff ΔE ≤ 1.88; PW-Q J27/J28 | Palette consolidation recorded as a 5.0.6 refinement input (`DESIGN-TOKENS.md`); ENV-1 | Implemented, not yet verified | A-1 CI run green on the final commit |
| NS-UX-002 | iPad-first touch, orientation, layouts | Phase 0 Q4 A | Impl/unverif. (emulated layouts, 5.0.0 part); **Blocked by environment** (device) | Local only (PW-Q/SHIM/NODE); **not CI-verified** | UX-001 | Responsive CSS; 24 px target floor (`808be0a`) | Stage 1/3 gates: iPad layout checks; physical acceptance belongs to 5.0.6 | PW-Q J11, J30–J33 (320 px, iPad mini, iPad Pro portrait and landscape) | ENV-2 | Not accepted | Implemented, not yet verified (device part: D-6) | A-1 CI run, and checklist A passed or D-6 deferral |
| NS-UX-003 | Reduced motion and accessible interaction | Module 2 | Impl/unverif. (automatable part); **Blocked by environment** (manual AT review) | Local only (PW-Q/SHIM/NODE); **not CI-verified** | UX-001 | Skip link, focus styles, contrast fixes, targets, `MotionConfig reducedMotion="user"` (`c26915e`) | Names, contrast, keyboard, reflow, reduced motion; screen reader | PW-Q J1, J27–J34 | ENV-3. **F-2:** real framer-motion under reduced motion is unverified (the stand-in never animates); needs ENV-1 | Not accepted | Implemented, not yet verified (manual AT part: D-6) | A-1 CI run (including J34 with the real framer-motion, F-2), and checklist B passed or D-6 deferral |
| NS-CAI-001 | One canonical data layer with projections | CAI-DEC-01 | Impl/unverif. | Local only (PW-Q/SHIM/NODE); **not CI-verified** | DATA-001 | A single snapshot that every workspace projects from | Cross-workspace consistency | PW-Q J3–J7 | ENV-1 | Not accepted | Implemented, not yet verified | A-1 CI run green on the final commit |
| NS-CAI-002 | Typed, versioned, idempotent internal events | CAI-DEC-02 | Impl/unverif. | Local only (PW-Q/SHIM/NODE); **not CI-verified** | Contract section 4 | `src/domain/academic-events.ts`; App publishes on BroadcastChannel after a confirmed save; safe adoption or Reload-latest fallback (`5a7e3cc`) | Envelope, duplicate, stale, ordering tests; cross-tab journey | SHIM 5; PW-Q J35–J37; negative control (previous App fails J35); race found and fixed | ENV-1. Provider event sources belong to 5.0.1 | Not accepted | Implemented, not yet verified | A-1 CI run green on the final commit |
| NS-CAI-004 | Field-level authority and durable provenance | CAI-DEC-03 | Impl/unverif. | None | DATA-002 | As NS-DATA-002 | As NS-DATA-002 | As NS-DATA-002 | As NS-DATA-002 | As NS-DATA-002 | Implemented, not yet verified | A-1 CI run green on the final commit |
| NS-CAI-005 | Conflict preservation; no silent last-write-wins | CAI-DEC-04 | Impl/unverif. (local) | Local only (PW-Q/SHIM/NODE); **not CI-verified** | STATE-001 | `preserveSnapshotConflict`, conflict banner and bundle | Two-tab and ownership tests | PW-Q J13, J17, J23; SHIM | Provider conflicts belong to 5.0.1; ENV-1 | Not accepted | Implemented, not yet verified | A-1 CI run green on the final commit |
| NS-CAI-007 | Durable local writes and safe local recovery | CAI-DEC-05 | Impl/unverif. (local) | Local only (PW-Q/SHIM/NODE); **not CI-verified** | STATE-001 | Synchronous persisted saves; WC-09; archive-first | Interruption, quota and recovery tests | PW-Q J14, J21, J22; SHIM | Provider queue and replay belong to 5.0.1; ENV-1 | Not accepted | Implemented, not yet verified | A-1 CI run green on the final commit |
| NS-CAI-010 | Cross-workspace consistency and recovery verification | CAI decisions | Impl/unverif. | Local only (PW-Q/SHIM/NODE); **not CI-verified** | CAI-001 | — | Journeys spanning workspaces | PW-Q J2–J7, J13 | ENV-1 | Not accepted | Implemented, not yet verified | A-1 CI run green on the final commit |
| NS-OFF-002 | Offline limits derived from measured platform constraints | DAP-DEC-03 | **Blocked by environment** | Local only (PW-Q/SHIM/NODE); **not CI-verified** | DATA-005 | `docs/5.0.0/OFFLINE-CACHE-RETENTION-AND-RECOVERY-POLICY.md`; 60-entry cache bound | Measured Safari/iPad quota and eviction | PW-Q (Chromium only) | ENV-2 | — | Blocked by environment (device measurement: D-6) | Checklist A15 measurement, or D-6 deferral |
| NS-SEC-001 | Secret isolation, least privilege, secure boundaries | Phase 0 / Module 2 | Impl/unverif. (client) | Local only (PW-Q/SHIM/NODE); **not CI-verified** | — | HTTPS link validation; opt-in CSP; no network clients or sinks (enforced) | CSP without violations; no sinks; URL validation | CI (URL validation, older commit); PW-Q J24 under CSP; NODE guard | ENV-1 (real-library CSP, then default-on); D-4 (headers) | Not accepted | Implemented, not yet verified | A-1 CI run, including the CSP-enforced suite (headers: D-4) |
| NS-SCOPE-001 | No LMS replacement: no quiz engine, submission or general document editor; no false connectivity claims | Owner clarification 2026-11-25 (plan §1.1.5) | Impl/unverif. | Local only (PW-Q/SHIM/NODE); **not CI-verified** | — | Scope guard in `check-architecture.mjs`; demo labels | Negative-scope checks | NODE; PW-Q J8, J10; SHIM `canvas-adapter.test.ts` | ENV-1. **Catalogue row was missing; added 2026-11-27** | Not accepted | Implemented, not yet verified | A-1 CI run green on the final commit |
| NS-INT-001 / 002 / 003 | Seven workspace integration contracts | EFP-DEC-19 | **Blocked by owner decision** (acceptance) | Local only (PW-Q/SHIM/NODE); **not CI-verified** | NSX-008..013 | `docs/5.0.0/WORKSPACE-INTEGRATION-CONTRACTS.md`; WC-01, 02, 06, 09–12 addressed | Contracts accepted; defects closed | DOC; PW-Q per workspace | D-2; WC-03/04/05 | Not accepted | Awaiting owner decision (D-2, WC-03/04/05) | D-2 accepted, WC-03/04/05 answered, A-1 CI run |
| NS-GOV-001 | CAI planning sign-off needs a complete specification | Governance | **Blocked by owner decision** | Document evidence only; owner review pending | NSX-019 | — | Owner sign-off | DOC | D-5 | — | Awaiting owner decision (D-5) | D-5 accepted |
| NS-GOV-002 | Planning continues without unauthorized implementation | Governance | Verified (REPO) | Verified (repository evidence) | — | No provider, BFF or migration code. Excluded capabilities are guarded by `check-architecture.mjs` | Repository evidence | REPO; NODE scope guard | — | — | Implemented and verified (REPO) | None (verified) |
| NS-GOV-003 | Inventory findings reconciled to requirements and risks | Governance | Impl/unverif. (owner review) | Document evidence only; owner review pending | NSX-017/018 | This register; `PHASE-PROGRESS.md` risks | Reconciled register | DOC | DOC: `RISK-REGISTER.md` (27 risks), catalogue reconciled to this register (U-3) | Owner review | Implemented, not yet verified | Owner review (included in D-5) |
| NS-GOV-004 | Sign-off needs exact-source reconciliation | Governance | In progress | Document evidence only; owner review pending | All | This register §6; deliverable cross-checks | Gate review passes | DOC | Gate unmet | — | In progress (this gate review) | All of the above |
| NS-GOV-005 | Dedicated development branch; production protected | EFP-DEC-21 | Verified (REPO) | Verified (repository evidence) | — | `northstar-5.0.0-development`. No production, workflow-branch or deploy changes; the CI edits are on the development workflow only | Repository evidence | REPO (`git log 71dced0..HEAD`: every commit is on the development branch; the count is stated in the current change report) | — | — | Implemented and verified (REPO) | None (verified) |
| NS-GOV-006 | Planning-module format rule | Owner rule | Verified (REPO, process) | Verified (repository evidence) | — | Process rule | Applied to planning modules | REPO | — | — | Implemented and verified (REPO, process) | None (verified) |
| NS-MIG-001 | Capability-led legacy mapping | DAP-DEC-04 | Impl/unverif. (owner review) | Document evidence only; owner review pending | NSX-015 | `docs/5.0.0/LEGACY-CAPABILITY-AND-DATA-MIGRATION-MAP.md` | Full parity map | DOC | DOC: legacy map §12 (screens, workflows, storage, destinations) | Legacy import needs an owner decision; NSX-028 | Implemented, not yet verified | NSX-028 answered; owner review |
| NS-MIG-002 / 003 / 005 | Complete legacy source inventory | EFP-DEC-16 | Impl/unverif. (owner review) | Document evidence only; owner review pending | NSX-004 | `docs/5.0.0/SOURCE-TREE-AND-PERSISTENCE-INVENTORY.md` | Every tracked legacy file classified | DOC | DOC: legacy map §12 (all tracked legacy files and keys, verified against source) | NSX-028 | Implemented, not yet verified | NSX-028 answered; owner review |
| NS-MIG-004 | Every browser persistence mechanism inventoried | EFP-DEC-17 | Impl/unverif. (5.0 app); In progress (legacy) | Local only (PW-Q/SHIM/NODE); **not CI-verified** | — | Inventory plus enforcing check | Inventory matches source | NODE (`f2b2eb5`; found and fixed the missing recovery key) | Legacy call-site lifecycle (U-6) | — | Implemented, not yet verified | A-1 CI run green on the final commit |
| NS-CAN-012 | Legacy Worker routes and UI capabilities mapped and isolated | NSX-028 | **Blocked by owner decision** | Document evidence only; owner review pending | NSX-006 | Legacy files untouched | Complete map and owner disposition | DOC | DOC: legacy map §11.2 and §12 | NSX-028 disposition | Awaiting owner decision (NSX-028) | NSX-028 answered |

**§4.1 summary by gate class (41 rows; some rows group related IDs), 2026-11-27:**

| Gate class | Rows | What moves them |
|---|---|---|
| Implemented and verified | 3 (NS-GOV-002, NS-GOV-005, NS-GOV-006; repository evidence) | — |
| Implemented, not yet verified | 26 | A-1 (CI on the final commit); for NS-UX-002/003 also D-6 |
| Partially implemented | 3 (NS-DATA-003, NS-DATA-007, NS-DATA-008) | O-2 and NSX-029 answers (deferral to 5.0.2 recommended) |
| Awaiting owner decision | 6 (NS-ARCH-003, NS-ARCH-004, NS-ARCH-005, NS-INT-001..003, NS-GOV-001, NS-CAN-012) | D-5, ADR-0001, D-4, D-2 with WC-03/04/05, NSX-028 |
| Blocked by environment | 2 (NS-OFF-002, NS-QUAL-004) | A-1 and D-6 |
| Explicitly deferred to a later phase | 0 so far. Proposed deferrals are in the decision packet; none counts until you approve it | Your answers |
| Not applicable | 0 | — |
| In progress | 1 (NS-GOV-004: this gate review) | All of the above |

### 4.2 Outside Phase 5.0.0 (per §1; their foundation slices still take part in 5.0.0 integration checks)

| ID(s) | Phase | Status | Note |
|---|---|---|---|
| NS-CAN-001..005, NS-CAN-011, NS-CAI-003, NS-CAI-006 (provider freshness), NS-CAI-008, NS-CAI-009, NS-SEC-002, NS-SEC-003 | 5.0.1 | Blocked by owner decision (NSX-027 written authorization) | Planning evidence only; the adapter stays unconfigured and labelled |
| NS-ACAD-002 | 5.0.2 | Impl/unverif. (foundation slice) | |
| NS-ACAD-003 | 5.0.3 | Impl/unverif. (foundation slice) | WC-03/04/05 |
| NS-ACAD-001 | 5.0.4 | Impl/unverif. (foundation slice) | |
| NS-AI-001..003 | 5.0.5 | NS-AI-001 boundary implemented as a simulation; NS-AI-002/003 not started | No provider authorized |
| NS-QUAL-002, NS-REL-001, physical part of NS-UX-002 | 5.0.6 | Blocked by environment / owner | ENV-2; release authorization |

## 5. Remaining unblocked Phase 5.0.0 work (execution queue)

| Queue | Work | Status |
|---|---|---|
| U-1 | Typed internal events (NS-CAI-002) | Done `5a7e3cc` |
| U-2 | Toolchain ADR | Done `5993af1`; owner review |
| U-3 | Catalogue reconciled to this register | Done (this revision) |
| U-4 | Failure-case matrix and FC journeys | Done `565ee9e`, `909088a` (one defect found and fixed) |
| U-5 | Legacy parity and data-preservation map | Done `5a59d64` |
| U-6 | Call-site persistence lifecycle | Done `20ad829` |
| U-7 | Design-token layer | Done `c7e0ea3` |
| U-8 | Consolidated risk register | Done `565ee9e` |
| U-9 | Entity-to-implementation mapping | Done `5a59d64` |
| D-3 | Field-authority rule and DEMO labels | Done `d1b8586` |

**No unblocked implementation work remains in Phase 5.0.0** that does not depend on ENV-1, ENV-2, ENV-3 or an owner decision. One unblocked task remains: re-running the full qualification the moment ENV-1 clears, and fixing whatever it finds. The CI workflow and exact commands are ready.

## 6. Completion gate review (updated 2026-11-27)

| # | Criterion | Result | Evidence or reason |
|---|---|---|---|
| 1 | Every in-scope requirement has an accurate final disposition | **Unmet** | Dispositions are accurate and complete (§4.1); 29 are "Implemented, unverified" and cannot become final without CI. Scope rule confirmed by the owner (2026-11-27 operating rule) |
| 2 | All required implementation is present | **Met, except owner-gated items** | Every unblocked requirement is implemented (§5). Owner-gated: O-2 (migration, personal `completed`), O-NSX029 (attachment archive/restore, cross-store atomicity), WC-03/04/05 |
| 3 | Cross-workspace and system integration verified | **Unmet** | 42 journeys pass locally (PW-Q), not in CI (ENV-1) |
| 4 | Required automated tests pass | **Unmet** | They pass locally (PW-Q, SHIM 132, NODE); no project CI run (ENV-1) |
| 5 | Required technical checks and CI pass | **Unmet** | ENV-1: Vitest, `tsc -b`, `vite build`, `npm audit`, bundle budget and Playwright with the real libraries have not run |
| 6 | Security, privacy, recovery and data preservation satisfied | **Unmet** | Implemented with local evidence; CSP default-on waits on CI; headers wait on D-4; Safari quota waits on ENV-2; real framer-motion reduced motion (F-2) waits on ENV-1 |
| 7 | Documentation and traceability match the implementation | **Met (local)** | Catalogue reconciled (U-3); cross-document reference check passes (every cited commit, blob and path resolves) |
| 8 | No unresolved defects or blockers concealed | **Met** | §3, `RISK-REGISTER.md`, `FAILURE-CASE-MATRIX.md` |
| 9 | All acceptance criteria have evidence | **Unmet** | CI, device and AT evidence missing (ENV-1..3); owner acceptances D-2, D-5 and ADR review pending |
| 10 | Source and history consistent and reproducible | **Met for the deliverables** | Bundle, patches and ZIP cross-checked to one tree. Reproducibility of the real build is unproven until ENV-1 |

**Decision:** Phase 5.0.0 remains **OPEN**. Phase 5.0.1 has not started.

**Exactly what closes it (all owner-side items are in `PHASE-5.0.0-OWNER-DECISION-PACKET.md`):**
1. **A-1:** `bash apps/web/scripts/qualify.sh` (the same sequence as `northstar-web-qualification.yml`) green on the final commit, or a green run of that workflow, with any failures fixed and the run repeated on the fixing commit.
2. **Decisions:** O-2, NSX-029, WC-03, WC-04, WC-05, D-2, D-4, D-5, ADR-0001, NSX-028, D-6. Each can be answered in one review; approved deferrals become entry criteria of the named phase.
3. **D-6:** the physical iPad and manual AT checklists passed (`DEVICE-AND-ACCESSIBILITY-QUALIFICATION-CHECKLISTS.md`), or formally deferred to 5.0.6.

Once those arrive, the remaining work is mine: implement the accepted WC-03/WC-05 changes, re-run qualification on the resulting commit (one more A-1 if code changed), update this register, and close the phase.
