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
- **Baseline verified 2026-11-28 (owner-decisions batch):** handoff commit `e4f31cc32cd7ec0f61941e239a8c482373cb3983`, tree `d4c05957d7a696e9da2a744c63e1893288eab6aa`, 54 commits over `71dced0`. Re-verified on 2026-11-28 against the unchanged `e4f31cc` handoff files: the cumulative bundle (`71dced0..e4f31cc`), the patches applied onto `f919dcf` and the source ZIP each reconstruct tree `d4c0595`. This batch was built on `e4f31cc`. Commits after it are listed in the current change report.

**Phase state: OPEN.** All owner decisions were approved on 2026-11-28 and are applied below. The completion gate (§6) now waits only on **A-1**, the mandatory qualification run on the final commit. No requirement below is called *Verified* on the strength of local runs.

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
| ENV-2 | Physical iPad Safari testing (NSX-023) | Environment | **Deferred to 5.0.6 by owner decision D-6 (2026-11-28).** Not a 5.0.0 blocker; a 5.0.6 entry criterion |
| ENV-3 | Manual assistive-technology review: VoiceOver, 200–400% zoom, Switch/keyboard on iPad | Environment | **Deferred to 5.0.6 by owner decision D-6 (2026-11-28).** Not a 5.0.0 blocker; a 5.0.6 entry criterion |
| O-2 | Authorize the v1→v2 persisted migration | Owner | **Approved 2026-11-28: deferred to 5.0.2.** Not executed; no persisted data modified. 5.0.2 entry criterion: written authorization plus T-M5..T-M15 green in CI |
| O-NSX029 | Scope for binary attachment archive/restore and cross-store transactions | Owner | **Approved 2026-11-28:** current ownership protocol accepted; binary archive/restore and cross-store atomicity deferred to 5.0.2 (entry criterion). R-07 accepted residual risk until then |
| WC-03 | Meaning of the editable course progress field | Owner | **Approved 2026-11-28 and implemented:** manual field removed; progress always derived (0% with no assignments); stored value kept, no migration |
| WC-04 | Course deletion and its cascade | Owner | **Approved 2026-11-28: no deletion in 5.0.0 (by design); archive/hide deferred to 5.0.3** (entry criterion, with the no-orphan rule) |
| WC-05 | Wording of Gradebook "graded" versus provider Graded | Owner | **Approved 2026-11-28 and implemented:** displayed as "Scored"; stored value `graded` unchanged; provider "Graded" unchanged |
| D-1 | Confirm the phase-scope rule in §1 | Owner | **Resolved 2026-11-27**: owner operating rule (foundation owns common engineering, architecture, shared data, persistence, shell, design-system foundation, cross-workspace rules, client security, governance and foundation-level verification; later phases own feature depth; unfinished foundation work may not be moved to close 5.0.0) |
| D-2 | Accept the seven workspace integration contracts (NS-INT-001..003) | Owner | **Accepted 2026-11-28**, incorporating WC-03/04/05 |
| D-3 | **Resolved 2026-11-27, implemented `d1b8586`:** demo records editable and labelled DEMO; provider official fields read-only; personal overlay editable. Original question: whether official fields of demo records (title, due date, points, course), which stand in for provider data, become read-only like provider Submitted/Graded under CAI-DEC-03. Today any assignment can be edited (finding F-1) | Owner | Decision (**new**). Recommendation: yes for `source: "demo"` records once provider sync exists; until then keep editable and label them DEMO |
| D-4 | Hosting target: decides response headers (`frame-ancestors`, reporting) and the hosting part of NS-ARCH-005 | Owner | **Approved 2026-11-28: deferred to 5.0.6** (entry criterion). Nothing is deployed to production |
| D-5 | Review of the Cross-Application Intelligence package (NSX-019, NS-GOV-001) | Owner | **Accepted 2026-11-28** as the 5.0.0 architecture baseline (includes the entity mapping and risk register) |
| ADR-0001 | Toolchain decision record (NS-ARCH-004) | Owner | **Accepted 2026-11-28** |
| NSX-028 | Legacy 4.4 application disposition (NS-CAN-012, NS-MIG-*) | Owner | **Approved 2026-11-28: frozen and unchanged**; retirement decision owned by 5.0.6 |
| D-6 | Run the physical iPad and manual AT checklists now, or formally defer them to 5.0.6 | Owner | **Approved 2026-11-28: deferred to 5.0.6.** Future verification: checklists A (15) and B (11) in `DEVICE-AND-ACCESSIBILITY-QUALIFICATION-CHECKLISTS.md` on a physical iPad |
| A-1 | Run `apps/web/scripts/qualify.sh` (or the CI workflow) on the final commit and return the log or run ID | Owner action | **Open.** Mandatory; not deferrable. Codespaces steps: `CODESPACES-IPAD-SETUP-GUIDE.md` §7. Run 1 failed (next row); a new run on the remediation's final commit is required |
| A-1 run 1 | Owner, GitHub Codespace, 2026-11-29, on `e17c252cea9c39e93061304219be2d889faf3f94` / tree `39814fd7d0263d6aff7e9602469185ad72461805` | Evidence | **FAILED.** Passed with the real toolchain: `tsc -b`, architecture guard, production audit (0 vulnerabilities), Vitest 141/141, `vite build`, bundle budget, CSP build. Failed in **both** browser suites: J34 reduced motion (`matrix(1, 0, 0, 1, 0, 7)` and `(…, -5)`) and J25 service-worker update (expected `northstar-shell-v5.0.1`, got `v5.0.0`). Environment: ran on Node v24.22.2 (an earlier `nvm use 22` did not carry over), and the clean-tree check failed on the generated `apps/web/tsconfig.tsbuildinfo`. Root causes and fixes: §5 PV-5..PV-7 (`c97374d`). It counts for nothing on the final commit |

All owner decisions, their authorization date, disposition and future-phase dependency are in `PHASE-5.0.0-OWNER-DECISION-PACKET.md` §1. **No owner decision is open.**

## 4. Requirement register

Abbreviations:
- "Impl/unverif." = Implemented, unverified.
- File paths are relative to `apps/web/` unless they start with `docs/`.
- Journey numbers (J1–J45) are in `TEST-EVIDENCE-MAP.md`.

### 4.1 In Phase 5.0.0

| ID | Requirement | Source / approval | Status | Verification (separate from implementation) | Depends on | Source files / integration | Verification criteria | Evidence now | Open defects / blockers | Acceptance | Gate class | Evidence required to close |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| NS-ARCH-001 | React+TS+Vite iPad-first PWA | Phase 0 Q4 A; transition authorization | Impl/unverif. | Local only (PW-Q/SHIM/NODE); **not CI-verified** | — | `src/`, `public/sw.js`, `vite.config.ts`, manifest. SW precaches the shell and entry assets | Clean install, typecheck, build, journeys, offline shell, deep links | PW-Q J12, J20, J25, J26, J46 (WP5 fixes: `eff63db` deep links, `b62943c` offline after update; `c97374d` per-build worker so updates actually install). A-1 run 1 on `e17c252`: `tsc -b` and `vite build` passed with the real toolchain; J25 failed and is remediated. CI last on `d6622c8d` (older code) | Service-worker update defect found by A-1 run 1, fixed in `c97374d`; the next A-1 confirms it | Not accepted | Implemented, not yet verified | A-1 CI run green on the final commit |
| NS-ARCH-002 | Workspace/domain boundaries | Phase 0 Q4 A | Impl/unverif. | Local only (PW-Q/SHIM/NODE); **not CI-verified** | ARCH-001 | `scripts/check-architecture.mjs` enforces a framework-free domain, persistence owners, scope and sinks | Dependency-boundary test | NODE pass; 5 negative controls fail as expected (`f2b2eb5`) | NODE: `npm run check:architecture` output on the final commit: "Architecture check passed over 20 source files (15 domain), 7 persistent names." (the files added in Phase 5.0.0 batches since `f919dcf` are `src/domain/build-info.ts` and `src/domain/route-transition.ts`). Negative controls fail as expected (`f2b2eb5`, `20ad829`, `c7e0ea3`) | Not accepted | Implemented, not yet verified | A-1 CI run green on the final commit |
| NS-ARCH-003 | Integrated architecture spec governs | CAI decisions | Verified (owner acceptance D-5, 2026-11-28) | Owner review complete: accepted 2026-11-28 (D-5) | NSX-019 | `docs/5.0.0/INTEGRATED-CROSS-APPLICATION-DATA-ARCHITECTURE.md` (draft) | Final spec review | DOC | None. Live-provider sections remain planning for 5.0.1 (NSX-027) | Accepted by owner 2026-11-28 (D-5) | Implemented and verified (owner acceptance) | None (verified: the criterion is the owner review) |
| NS-ARCH-004 | Toolchain choices documented with rationale (ADR) | EFP-DEC-23 | Verified (owner acceptance ADR-0001, 2026-11-28) | Owner review complete: accepted 2026-11-28 | ENG-001 | `docs/5.0.0/ADR-0001-WEB-TOOLCHAIN.md` (`5993af1`) | ADR present and reviewed | DOC: ADR with locked versions, rationale, alternatives | None | Accepted by owner 2026-11-28 (ADR-0001) | Implemented and verified (owner acceptance) | None (verified: the criterion is the owner review) |
| NS-ARCH-005 | App isolated in `apps/web/` with defined boundaries | EFP-DEC-22 | Verified (isolation, REPO); hosting part **deferred to 5.0.6** (D-4, owner-approved 2026-11-28) | Repository evidence for isolation; hosting part deferred | — | `apps/web/`; legacy untouched | Isolation, dependency, hosting and native boundaries | REPO (isolation) | Hosting part: 5.0.6 entry criterion (D-4) | Isolation: repository evidence. Hosting: deferred by owner 2026-11-28 | Verified for 5.0.0 scope; remainder deferred (owner-approved) | None for 5.0.0. 5.0.6: hosting target and headers |
| NS-ENG-001 | React/TS/Vite/npm, lockfile, strict CI | EFP-DEC-23 | Impl/unverif. | Repository evidence; not CI-verified | — | `package.json`, `package-lock.json`, `tsconfig.json`, workflow; ADR-0001 | Reproducible install, typecheck, build | REPO; STATIC stubbed typecheck 0 errors | ENV-1 | Not accepted | Implemented, not yet verified | A-1 CI run green on the final commit |
| NS-QUAL-001 | Automated build, type, unit, regression gates | Module 2 | Impl/unverif. | None | ENG-001 | `.github/workflows/northstar-web-qualification.yml`: typecheck, architecture, audit, tests, build, Playwright, Playwright with CSP | Green CI on HEAD | A-1 run 1 (`e17c252`): typecheck, architecture, audit, Vitest, build and bundle budget passed; both browser suites failed (J34, J25). Remediated in `c97374d`; no passing run on the final commit yet | ENV-1 | Not accepted | Implemented, not yet verified | A-1 CI run green on the final commit |
| NS-QUAL-003 | Requirement-linked verification blueprint, including failure cases | DAP-DEC-05 | Impl/unverif. | Blueprint accepted by the owner (D-5, 2026-11-28); the cited tests are not CI-verified | QUAL-004 | `docs/5.0.0/DATA-ARCHITECTURE-VERIFICATION-BLUEPRINT.md`, `TEST-EVIDENCE-MAP.md` | Every in-scope requirement has a mapped failure case | DOC: `TEST-EVIDENCE-MAP.md` maps all **46 journeys** (42 test declarations, with the accessibility file generating 8 tests from 4 declarations) and **17 domain test files / 146 cases** (137 `it` declarations plus one 9-case `it.each`); `FAILURE-CASE-MATRIX.md` covers every in-scope requirement | DOC: `TEST-EVIDENCE-MAP.md` (46 journeys), `FAILURE-CASE-MATRIX.md` (every in-scope requirement) | ENV-1 for the cited tests | Implemented, not yet verified | A-1 CI run green on the final commit |
| NS-QUAL-004 | Quality strategy across all test layers | Module 2 | Impl/unverif. (all layers except device); device layer **deferred to 5.0.6** (D-6, owner-approved) | Local only (PW-Q/SHIM/NODE); **not CI-verified** | — | As above, plus `e2e/accessibility.pw.mjs` | Strategy covers every layer, with evidence per layer | DOC; PW-Q accessibility, security, offline layers | Performance layer needs the real build (A-1 bundle budget). Device layer: 5.0.6 entry criterion (D-6) | Device layer deferred by owner 2026-11-28 | Implemented for 5.0.0 scope, not yet verified; remainder deferred (owner-approved) | A-1 CI run green on the final commit (includes the bundle budget). 5.0.6: checklist A |
| NS-DATA-001 | Canonical shared data model | CAI-DEC-01 | Impl/unverif. | Local only (PW-Q/SHIM/NODE); **not CI-verified** | — | `src/domain/academic.ts`, `academic-repository.ts` (validator) | Validation and round-trip tests | SHIM `academic-repository.test.ts`; PW-Q J2–J7 | ENV-1 | Not accepted | Implemented, not yet verified | A-1 CI run green on the final commit |
| NS-DATA-002 | Field ownership, provenance, source authority | CAI-DEC-03 | Impl/unverif. | Local only (PW-Q/SHIM/NODE); **not CI-verified** | DATA-001 | `source` origin labels; provider-owned status guard (`isProviderOwnedStatus`) | Field-authority and conflict tests | SHIM status-authority tests; PW-Q J2 | SHIM `field-authority.test.ts` (negative control); PW-Q J2, J38 | F-1 resolved by owner direction (D-3): rule implemented (`d1b8586`); provider records arrive in 5.0.1; ENV-1 | Implemented, not yet verified | A-1 CI run green on the final commit |
| NS-DATA-003 | Versioned migration, backup, restore, recovery | DAP-DEC-02 | Impl/unverif. (backup, restore, recovery); migration **deferred to 5.0.2** (O-2, owner-approved; not executed) | Local only (PW-Q/SHIM/NODE); **not CI-verified** | DATA-001 | Backup envelope; WC-09 recovery; unwired `migration-procedure.ts` | Round-trip, recovery and migration tests | SHIM recovery 18, migration 10; PW-Q J14, J15, J21 | Migration: 5.0.2 entry criterion (O-2 authorization, T-M5..T-M15 in CI); ENV-1 | Migration deferred by owner 2026-11-28 | Implemented for 5.0.0 scope, not yet verified; remainder deferred (owner-approved) | A-1 CI run green on the final commit. 5.0.2: migration authorization and CI evidence |
| NS-DATA-004 | Field-level entity catalogue | DAP-DEC-01 | Verified (owner acceptance under D-5, 2026-11-28); schema-change gaps **deferred to 5.0.2** (O-2) | Owner review complete: entity mapping accepted with D-5 | NSX-008 | `docs/5.0.0/CANONICAL-ACADEMIC-DATA-MODEL.md` | Catalogue mapped to the implemented types | DOC | Four required-field gaps recorded; those needing a schema change are 5.0.2 entry criteria (O-2) | Accepted by owner 2026-11-28 (D-5) | Verified for 5.0.0 scope; remainder deferred (owner-approved) | None for 5.0.0. 5.0.2: schema-change gaps |
| NS-DATA-005 | Cache, quota, retention, backup, recovery policy | DAP-DEC-03 | Impl/unverif. (local); attachment archive **deferred to 5.0.2** (NSX-029) and Safari eviction measurement **deferred to 5.0.6** (D-6) | Local only (PW-Q/SHIM/NODE); **not CI-verified** | DATA-003 | Bounded SW cache; quota-safe recovery; Settings recovery copies | Quota, eviction and restore tests | PW-Q J21 (real `QuotaExceededError`), J15, J25, J26, J46 | ENV-1. Attachment archive: 5.0.2 entry criterion. Safari eviction: 5.0.6 entry criterion | Deferred parts approved by owner 2026-11-28 | Implemented for 5.0.0 scope, not yet verified; remainder deferred (owner-approved) | A-1 CI run green on the final commit |
| NS-DATA-006 | Every persistence lifecycle traced to its call sites | EFP-DEC-17 | Impl/unverif. (5.0 app) | Local only (PW-Q/SHIM/NODE); **not CI-verified** | MIG-004 | Call-site lifecycle table in the inventory (`20ad829`); the check fails if a storage-touching function is missing | Per-key reader/writer/delete/expiry table matches source | NODE (negative control fails as expected) | ENV-1 (CI); legacy lifecycle is NS-MIG work | Not accepted | Implemented, not yet verified | A-1 CI run green on the final commit |
| NS-DATA-007 | Attachment bytes and metadata lifecycle | NSX-029 | Impl/unverif. (audit, cleanup, safe release; ownership protocol **accepted** by owner, NSX-029); archive/restore **deferred to 5.0.2** | Local only (PW-Q/SHIM/NODE); **not CI-verified** | DATA-005 | `artifact-audit.ts`, `StorageHealthPanel.tsx`, `releaseArtifactBytes` | Orphan, race and ownership tests | SHIM 12; PW-Q J16–J19, J22, J23 with negative controls | Archive/restore and cross-store atomicity: 5.0.2 entry criterion; R-07 accepted residual risk; ENV-1 | Protocol accepted by owner 2026-11-28 (NSX-029); archive/restore deferred | Implemented for 5.0.0 scope, not yet verified; remainder deferred (owner-approved) | A-1 CI run green on the final commit |
| NS-DATA-008 | Personal versus provider-owned status | Owner O-1 (2026-11-27) | Impl/unverif. (v1 guards); schema split and `completed` **deferred to 5.0.2** (O-2, owner-approved) | Local only (PW-Q/SHIM/NODE); **not CI-verified** | DATA-002 | `isProviderOwnedStatus`/`isAssignmentClosed`; unwired v2 | Local commands cannot change provider state; v2 round-trip | SHIM 14; PW-Q J2 | Schema split: 5.0.2 entry criterion (O-2); ENV-1 | Schema split deferred by owner 2026-11-28 | Implemented for 5.0.0 scope, not yet verified; remainder deferred (owner-approved) | A-1 CI run green on the final commit |
| NS-STATE-001 | Centralized state, persistence, autosave, drafts | Module 2 | Impl/unverif. | Local only (PW-Q/SHIM/NODE); **not CI-verified** | DATA-001 | `App.tsx` snapshot state; revisioned saves; conflicts | Persistence and conflict tests | SHIM; PW-Q J2, J7, J13 | ENV-1 | Not accepted | Implemented, not yet verified | A-1 CI run green on the final commit |
| NS-UX-001 | Unified authoritative design system | Phase 0 Q4 A | Impl/unverif. | Local only (PW-Q/SHIM/NODE); **not CI-verified** | ARCH-001 | `styles.css`, `workspaces.css`. WP5 filled Light-theme gaps (`d243477`) | Token-based system and component inventory | PW-Q visual-contrast journeys J27, J28 | NODE: single token source enforced (negative controls); computed-style diff ΔE ≤ 1.88; PW-Q J27/J28 | Palette consolidation recorded as a 5.0.6 refinement input (`DESIGN-TOKENS.md`); ENV-1 | Implemented, not yet verified | A-1 CI run green on the final commit |
| NS-UX-002 | iPad-first touch, orientation, layouts | Phase 0 Q4 A | Impl/unverif. (emulated layouts, 5.0.0 part); device part **deferred to 5.0.6** (D-6, owner-approved) | Local only (PW-Q/SHIM/NODE); **not CI-verified** | UX-001 | Responsive CSS; 24 px target floor (`808be0a`) | Stage 1/3 gates: iPad layout checks; physical acceptance belongs to 5.0.6 | PW-Q J11, J30–J33 (320 px, iPad mini, iPad Pro portrait and landscape) | ENV-1. Device part: 5.0.6 entry criterion (checklist A) | Device part deferred by owner 2026-11-28 | Implemented for 5.0.0 scope, not yet verified; remainder deferred (owner-approved) | A-1 CI run green on the final commit. 5.0.6: checklist A on a physical iPad |
| NS-UX-003 | Reduced motion and accessible interaction | Module 2 | Impl/unverif. (automatable part); manual AT review **deferred to 5.0.6** (D-6, owner-approved) | Local only (PW-Q/SHIM/NODE); **not CI-verified** | UX-001 | Skip link, focus styles, contrast fixes, targets, `MotionConfig reducedMotion="user"` (`c26915e`) | Names, contrast, keyboard, reflow, reduced motion; screen reader | PW-Q J1, J27–J34 (J34 now with a stand-in that applies transforms as the real library does); SHIM `route-transition.test.ts`. **A-1 run 1 (`e17c252`, real framer-motion): J34 FAILED**; fixed in `c97374d` | **F-2 answered by A-1 run 1: a real defect** (transforms applied under reduced motion), fixed in `c97374d` and reproduced and passing locally. The fix is not yet confirmed with the real library: that is the next A-1. Manual AT: 5.0.6 entry criterion (checklist B) | Manual AT part deferred by owner 2026-11-28 | Implemented for 5.0.0 scope, not yet verified; remainder deferred (owner-approved) | A-1 CI run green on the final commit, including J34 with the real framer-motion (F-2). 5.0.6: checklist B |
| NS-CAI-001 | One canonical data layer with projections | CAI-DEC-01 | Impl/unverif. | Local only (PW-Q/SHIM/NODE); **not CI-verified** | DATA-001 | A single snapshot that every workspace projects from | Cross-workspace consistency | PW-Q J3–J7 | ENV-1 | Not accepted | Implemented, not yet verified | A-1 CI run green on the final commit |
| NS-CAI-002 | Typed, versioned, idempotent internal events | CAI-DEC-02 | Impl/unverif. | Local only (PW-Q/SHIM/NODE); **not CI-verified** | Contract section 4 | `src/domain/academic-events.ts`; App publishes on BroadcastChannel after a confirmed save; safe adoption or Reload-latest fallback (`5a7e3cc`) | Envelope, duplicate, stale, ordering tests; cross-tab journey | SHIM 5; PW-Q J35–J37; negative control (previous App fails J35); race found and fixed | ENV-1. Provider event sources belong to 5.0.1 | Not accepted | Implemented, not yet verified | A-1 CI run green on the final commit |
| NS-CAI-004 | Field-level authority and durable provenance | CAI-DEC-03 | Impl/unverif. | None | DATA-002 | As NS-DATA-002 | As NS-DATA-002 | As NS-DATA-002 | As NS-DATA-002 | As NS-DATA-002 | Implemented, not yet verified | A-1 CI run green on the final commit |
| NS-CAI-005 | Conflict preservation; no silent last-write-wins | CAI-DEC-04 | Impl/unverif. (local) | Local only (PW-Q/SHIM/NODE); **not CI-verified** | STATE-001 | `preserveSnapshotConflict`, conflict banner and bundle | Two-tab and ownership tests | PW-Q J13, J17, J23; SHIM | Provider conflicts belong to 5.0.1; ENV-1 | Not accepted | Implemented, not yet verified | A-1 CI run green on the final commit |
| NS-CAI-007 | Durable local writes and safe local recovery | CAI-DEC-05 | Impl/unverif. (local) | Local only (PW-Q/SHIM/NODE); **not CI-verified** | STATE-001 | Synchronous persisted saves; WC-09; archive-first | Interruption, quota and recovery tests | PW-Q J14, J21, J22; SHIM | Provider queue and replay belong to 5.0.1; ENV-1 | Not accepted | Implemented, not yet verified | A-1 CI run green on the final commit |
| NS-CAI-010 | Cross-workspace consistency and recovery verification | CAI decisions | Impl/unverif. | Local only (PW-Q/SHIM/NODE); **not CI-verified** | CAI-001 | — | Journeys spanning workspaces | PW-Q J2–J7, J13 | ENV-1 | Not accepted | Implemented, not yet verified | A-1 CI run green on the final commit |
| NS-OFF-002 | Offline limits derived from measured platform constraints | DAP-DEC-03 | Impl/unverif. (policy and bounded cache, Chromium); measured Safari/iPad quota and eviction **deferred to 5.0.6** (D-6, owner-approved) | Local only (PW-Q/SHIM/NODE); **not CI-verified** | DATA-005 | `docs/5.0.0/OFFLINE-CACHE-RETENTION-AND-RECOVERY-POLICY.md`; 60-entry cache bound | Measured Safari/iPad quota and eviction | PW-Q (Chromium only): J25, J26, J46 | Device measurement: 5.0.6 entry criterion (checklist A15) | Device measurement deferred by owner 2026-11-28 | Implemented for 5.0.0 scope, not yet verified; remainder deferred (owner-approved) | A-1 CI run green on the final commit (J26 bounded cache). 5.0.6: checklist A15 |
| NS-SEC-001 | Secret isolation, least privilege, secure boundaries | Phase 0 / Module 2 | Impl/unverif. (client); response headers **deferred to 5.0.6** (D-4, owner-approved) | Local only (PW-Q/SHIM/NODE); **not CI-verified** | — | HTTPS link validation; opt-in CSP; no network clients or sinks (enforced) | CSP without violations; no sinks; URL validation | CI (URL validation, older commit); PW-Q J24 under CSP; NODE guard | ENV-1 (real-library CSP, then default-on). Headers: 5.0.6 entry criterion (R-11) | Headers deferred by owner 2026-11-28 | Implemented for 5.0.0 scope, not yet verified; remainder deferred (owner-approved) | A-1 CI run, including the CSP-enforced suite |
| NS-SCOPE-001 | No LMS replacement: no quiz engine, submission or general document editor; no false connectivity claims | Owner clarification 2026-11-25 (plan §1.1.5) | Impl/unverif. | Local only (PW-Q/SHIM/NODE); **not CI-verified** | — | Scope guard in `check-architecture.mjs`; demo labels | Negative-scope checks | NODE; PW-Q J8, J10; SHIM `canvas-adapter.test.ts` | ENV-1. **Catalogue row was missing; added 2026-11-27** | Not accepted | Implemented, not yet verified | A-1 CI run green on the final commit |
| NS-INT-001 / 002 / 003 | Seven workspace integration contracts | EFP-DEC-19 | Impl/unverif. (contracts **accepted** D-2; WC-03 and WC-05 implemented 2026-11-28); WC-04 course archive/hide **deferred to 5.0.3** | Local only (PW-Q/SHIM/NODE); **not CI-verified**. Owner acceptance complete (D-2) | NSX-008..013 | `docs/5.0.0/WORKSPACE-INTEGRATION-CONTRACTS.md`; WC-01, 02, 06, 09–12 addressed | Contracts accepted; defects closed | DOC; PW-Q per workspace; WC-03 J43, WC-05 J44 (both fail on the previous App: negative controls); SHIM `course-progress-and-grade-labels.test.ts` | WC-04: 5.0.3 entry criterion; ENV-1 | Contracts accepted by owner 2026-11-28 (D-2) | Implemented for 5.0.0 scope, not yet verified; remainder deferred (owner-approved) | A-1 CI run green on the final commit |
| NS-GOV-001 | CAI planning sign-off needs a complete specification | Governance | Verified (owner sign-off D-5, 2026-11-28) | Owner sign-off complete | NSX-019 | — | Owner sign-off | DOC | None | Accepted by owner 2026-11-28 (D-5) | Implemented and verified (owner acceptance) | None (verified) |
| NS-GOV-002 | Planning continues without unauthorized implementation | Governance | Verified (REPO) | Verified (repository evidence) | — | No provider, BFF or migration code. Excluded capabilities are guarded by `check-architecture.mjs` | Repository evidence | REPO; NODE scope guard | — | — | Implemented and verified (REPO) | None (verified) |
| NS-GOV-003 | Inventory findings reconciled to requirements and risks | Governance | Verified (owner review under D-5, 2026-11-28) | Owner review complete (risk register and reconciliation accepted with D-5) | NSX-017/018 | This register; `PHASE-PROGRESS.md` risks | Reconciled register | DOC | None | Accepted by owner 2026-11-28 (D-5) | Implemented and verified (owner acceptance) | None (verified) |
| NS-GOV-004 | Sign-off needs exact-source reconciliation | Governance | In progress | Document evidence; closes with the gate after A-1 | All | This register §6; deliverable cross-checks | Gate review passes | DOC | Gate unmet: A-1 only | — | In progress (this gate review) | A-1 passing on the final commit |
| NS-GOV-005 | Dedicated development branch; production protected | EFP-DEC-21 | Verified (REPO) | Verified (repository evidence) | — | `northstar-5.0.0-development`. No production, workflow-branch or deploy changes; the CI edits are on the development workflow only | Repository evidence | REPO (`git log 71dced0..HEAD`: every commit is on the development branch; the count is stated in the current change report) | — | — | Implemented and verified (REPO) | None (verified) |
| NS-GOV-006 | Planning-module format rule | Owner rule | Verified (REPO, process) | Verified (repository evidence) | — | Process rule | Applied to planning modules | REPO | — | — | Implemented and verified (REPO, process) | None (verified) |
| NS-MIG-001 | Capability-led legacy mapping | DAP-DEC-04 | Verified for 5.0.0 (legacy frozen, NSX-028 approved; map complete against the repository); legacy import and retirement **deferred to 5.0.6** | Repository evidence (map checked against tracked legacy files and keys) and owner disposition NSX-028 | NSX-015 | `docs/5.0.0/LEGACY-CAPABILITY-AND-DATA-MIGRATION-MAP.md` | Full parity map | DOC | Legacy import and retirement: 5.0.6 entry criterion (NSX-028) | Disposition approved by owner 2026-11-28 (NSX-028: frozen) | Verified for 5.0.0 scope; remainder deferred (owner-approved) | None for 5.0.0 |
| NS-MIG-002 / 003 / 005 | Complete legacy source inventory | EFP-DEC-16 | Verified for 5.0.0 (inventory complete against the repository; legacy frozen, NSX-028 approved); retirement **deferred to 5.0.6** | Repository evidence and owner disposition NSX-028 | NSX-004 | `docs/5.0.0/SOURCE-TREE-AND-PERSISTENCE-INVENTORY.md` | Every tracked legacy file classified | DOC | Retirement: 5.0.6 (NSX-028) | Disposition approved by owner 2026-11-28 (NSX-028: frozen) | Verified for 5.0.0 scope; remainder deferred (owner-approved) | None for 5.0.0 |
| NS-MIG-004 | Every browser persistence mechanism inventoried | EFP-DEC-17 | Impl/unverif. (5.0 app); In progress (legacy) | Local only (PW-Q/SHIM/NODE); **not CI-verified** | — | Inventory plus enforcing check | Inventory matches source | NODE (`f2b2eb5`; found and fixed the missing recovery key) | Legacy call-site lifecycle (U-6) | — | Implemented, not yet verified | A-1 CI run green on the final commit |
| NS-CAN-012 | Legacy Worker routes and UI capabilities mapped and isolated | NSX-028 | Verified for 5.0.0 (frozen and isolated; no legacy file changed); retirement **deferred to 5.0.6** (NSX-028, owner-approved) | Repository evidence (legacy blob hashes unchanged) and owner disposition | NSX-006 | Legacy files untouched | Complete map and owner disposition | DOC | Retirement decision: 5.0.6 entry criterion | Approved by owner 2026-11-28 (NSX-028: frozen) | Verified for 5.0.0 scope; remainder deferred (owner-approved) | None for 5.0.0 |

**§4.1 summary by gate class (41 rows; some rows group related IDs), recalculated from the table above on 2026-11-28 after the owner decisions:**

| Gate class | Rows | Which | What moves them |
|---|---|---|---|
| Implemented and verified | 7 | NS-GOV-002, NS-GOV-005, NS-GOV-006 (repository evidence); NS-ARCH-003, NS-ARCH-004, NS-GOV-001, NS-GOV-003 (the criterion is an owner review, accepted 2026-11-28) | — |
| Verified for 5.0.0 scope; remainder deferred (owner-approved) | 5 | NS-ARCH-005 (hosting → 5.0.6), NS-DATA-004 (schema gaps → 5.0.2), NS-MIG-001, NS-MIG-002/003/005, NS-CAN-012 (retirement and import → 5.0.6) | — (the deferred parts are entry criteria of their phases) |
| Implemented, not yet verified | 18 | NS-ARCH-001, NS-ARCH-002, NS-ENG-001, NS-QUAL-001, NS-QUAL-003, NS-DATA-001, NS-DATA-002, NS-DATA-006, NS-STATE-001, NS-UX-001, NS-CAI-001, NS-CAI-002, NS-CAI-004, NS-CAI-005, NS-CAI-007, NS-CAI-010, NS-SCOPE-001, NS-MIG-004 | A-1 → "Implemented and verified" |
| Implemented for 5.0.0 scope, not yet verified; remainder deferred (owner-approved) | 10 | NS-QUAL-004, NS-DATA-003, NS-DATA-005, NS-DATA-007, NS-DATA-008, NS-UX-002, NS-UX-003, NS-OFF-002, NS-SEC-001, NS-INT-001..003 | A-1 → "Verified for 5.0.0 scope; remainder deferred" |
| Partially implemented (awaiting a decision) | 0 | (was 3: NS-DATA-003/007/008; their open parts are now owner-approved deferrals) | — |
| Awaiting owner decision | 0 | (was 6) | — |
| Blocked by environment | 0 | (was 2: NS-OFF-002, NS-QUAL-004; their device parts are deferred by D-6, their remaining parts wait only on A-1) | — |
| Not applicable | 0 | — | — |
| In progress | 1 | NS-GOV-004 (this gate review) | A-1, then the formal closure |
| **Total** | **41** | | |

**Rows that wait only on A-1:** 18 + 10 = **28**. No row waits on an owner decision or on ENV-2/ENV-3.

**Reconciliation of the earlier 26 / 29 figures (2026-11-27 revision).** Both figures were correct counts of different columns:
- **26** was the *Gate class* count "Implemented, not yet verified" (§4.1 summary).
- **29** (gate review criterion 1) counted the *Status* column cells beginning "Impl/unverif.". That is the same 26 rows plus the 3 "Partially implemented" rows (NS-DATA-003, NS-DATA-007, NS-DATA-008), whose Status cells also begin "Impl/unverif." because their implemented part was unverified.
- The gate review now cites gate classes only, so the two views cannot drift again. On the current table the equivalent figures are 18 and 28 (18 + 10).

### 4.2 Outside Phase 5.0.0 (per §1; their foundation slices still take part in 5.0.0 integration checks)

| ID(s) | Phase | Status | Note |
|---|---|---|---|
| NS-CAN-001..005, NS-CAN-011, NS-CAI-003, NS-CAI-006 (provider freshness), NS-CAI-008, NS-CAI-009, NS-SEC-002, NS-SEC-003 | 5.0.1 | Blocked by owner decision (NSX-027 written authorization) | Planning evidence only; the adapter stays unconfigured and labelled |
| NS-ACAD-002 | 5.0.2 | Impl/unverif. (foundation slice) | |
| NS-ACAD-003 | 5.0.3 | Impl/unverif. (foundation slice) | WC-03 and WC-05 implemented in 5.0.0 (2026-11-28); WC-04 archive/hide is a 5.0.3 entry criterion |
| NS-ACAD-001 | 5.0.4 | Impl/unverif. (foundation slice) | |
| NS-AI-001..003 | 5.0.5 | NS-AI-001 boundary implemented as a simulation; NS-AI-002/003 not started | No provider authorized |
| NS-QUAL-002, NS-REL-001, physical part of NS-UX-002, manual AT part of NS-UX-003, device measurement of NS-OFF-002 | 5.0.6 | Deferred by owner decision D-6 (2026-11-28) / release authorization | Checklists A and B (`DEVICE-AND-ACCESSIBILITY-QUALIFICATION-CHECKLISTS.md`); hosting and headers (D-4); legacy retirement (NSX-028) |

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
| WC-03 | Derived course progress; manual field removed | Done 2026-11-28 (commit in the current change report); J43, SHIM |
| WC-05 | Gradebook "Scored" label; stored value unchanged | Done 2026-11-28; J44, SHIM |
| PV-1 | Preview identity (version, commit, "development preview — not production") on every screen and in Settings | Done 2026-11-28; J45, SHIM `build-info.test.ts` |
| PV-2 | Codespaces development container, iPad Codespaces guide, live preview guide, Cloudflare Pages isolated preview guide | Done 2026-11-28 |
| PV-4 | Import script fails closed when GitHub cannot be queried or fetched, and never force-updates a local branch (owner review 2026-11-28); 13-scenario test `docs/5.0.0/tooling/test-import-bundle-into-codespace.sh` | Done 2026-11-28; the previous script fails 5 scenarios (negative control) |
| PV-5 | **A-1 run 1, J34 (product defect, F-2 answered):** under `MotionConfig reducedMotion="user"` the real framer-motion 12 applies the route wrapper's transform values instead of animating them, so the page jumped (+7px on entry, −5px during the exit fade). Fix: `routeTransition()` (`src/domain/route-transition.ts`) has no transform at all under reduced motion, only an opacity fade; `App.tsx` uses `useReducedMotion()`. The framer-motion stand-in now applies `initial`/`animate` transforms as the real library did, so the old App fails J34 locally with A-1's `matrix(1, 0, 0, 1, 0, 7)` | Done `c97374d`. SHIM `route-transition.test.ts` (3); PW-Q J34 passes in both modes; reproduction on the `e17c252` App fails. Not CI |
| PV-6 | **A-1 run 1, J25 (product defect plus invalid fixture):** `sw.js` and its registration URL were identical in every deployment, so a real deployment never installed a new worker: the install-time precache of new entry assets (`b62943c`) and the old-cache cleanup never ran. The fixture faked a deployment by routing a rewritten worker script, which the pinned Playwright 1.56.1 did not apply to the worker's own script fetch (the real `v5.0.0` was installed). Fix: each build registers `sw.js?v=<build id>` (`serviceWorkerBuildId`); `sw.js` names its cache `northstar-shell-<build id>`, rejects malformed IDs, and on activate deletes every other `northstar-shell-*` cache, including the legacy `northstar-shell-v5.0.0`. J25 uses the real file on the real server under a new `?v=`; new J46 checks malformed IDs | Done `c97374d`. SHIM `build-info.test.ts` (+2); PW-Q J25, J26, J46 pass in both modes; the `e17c252` sw.js fails J25/J46 with A-1's symptom. Inventory and architecture guard updated. Not CI |
| PV-7 | **A-1 run 1, environment:** Node 24 and a dirty tree. `qualify.sh` now switches the whole run to Node 22 through nvm when needed and logs it, or stops before any step with the fix (`apps/web/.nvmrc` = 22). Preconditions (Node 22, generated outputs ignored, clean tree) stop the run. `apps/web/*.tsbuildinfo` is ignored; every other tracked or untracked change, including files in new directories, still fails | Done `c97374d`. `scripts/test-qualify-lib.sh` (26 cases, with negative controls and end-to-end runs of `qualify.sh`) passes; CI and `qualify.sh` run it as a step |
| PV-3 | `qualify.sh` aligned with CI (`--with-deps`, npm 11.6.2, Node 22, clean-tree checks, expected-commit check) | Done 2026-11-28 |

**No unblocked implementation work remains in Phase 5.0.0.** The one remaining task is A-1 on the final commit, and fixing whatever it finds (with regression coverage and a new A-1 on the fixing commit).

## 6. Completion gate review (updated 2026-11-29, after A-1 run 1 and its remediation)

| # | Criterion | Result | Evidence or reason |
|---|---|---|---|
| 1 | Every in-scope requirement has an accurate final disposition | **Unmet (A-1 only)** | Every row has an accurate disposition and no row awaits a decision (§4.1 summary). 28 rows are implemented but not yet CI-verified and become final only with A-1 |
| 2 | All required implementation is present | **Met** | All owner-directed changes are implemented (WC-03, WC-05). Everything else outside 5.0.0 is an owner-approved deferral recorded as an entry criterion of its phase (decision packet §3), not as completed work |
| 3 | Cross-workspace and system integration verified | **Unmet (A-1 only)** | A-1 run 1 (`e17c252`) failed J34 and J25 with the real libraries. After the remediation, all 46 journeys pass locally (PW-Q) on the final commit; not yet with the real libraries |
| 4 | Required automated tests pass | **Unmet (A-1 only)** | Real Vitest passed 141/141 on `e17c252` (A-1 run 1); the final commit has 146 cases (SHIM 146/146 here). Playwright with the real libraries failed 2 journeys on `e17c252`; after the fix PW-Q passes 45 + 1 policy-only skip (default) and 46 (CSP). The final commit has no real-library browser result yet |
| 5 | Required technical checks and CI pass | **Unmet (A-1 only)** | On `e17c252` (A-1 run 1) `tsc -b`, the architecture guard, the audit (0 vulnerabilities), Vitest, `vite build` and the bundle budget passed, but the run failed overall, ran on Node 24, and the clean-tree check failed. The final commit changes application code, so none of that carries over. ENV-1 here still prevents these checks locally |
| 6 | Security, privacy, recovery and data preservation satisfied | **Unmet (A-1 only)** | F-2 is answered: the real framer-motion moved content under reduced motion; fixed. The service-worker update path, which offline recovery after an update depends on, never ran in a real deployment; fixed. Both still need confirming with the real libraries on the final commit. Headers (D-4) and Safari quota (D-6) are owner-approved deferrals to 5.0.6 |
| 7 | Documentation and traceability match the implementation | **Met (local)** | Decisions recorded in every authoritative document; consistency check passes |
| 8 | No unresolved defects or blockers concealed | **Met** | §3, `RISK-REGISTER.md`, `FAILURE-CASE-MATRIX.md` |
| 9 | All acceptance criteria have evidence | **Unmet (A-1 only)** | Owner acceptances complete (D-2, D-5, ADR-0001, NSX-028). Device and manual AT evidence are deferred to 5.0.6 by D-6, so they are not 5.0.0 acceptance criteria. CI evidence is missing until A-1 |
| 10 | Source and history consistent and reproducible | **Met for the deliverables** | Self-contained bundle, patches and source archive cross-checked to one tree. Reproducibility of the real build is proven by A-1 |

**Decision:** Phase 5.0.0 remains **OPEN**. **No owner decision is outstanding.** Phase 5.0.1 has not started.

**Exactly what closes it:**
1. **A-1:** `bash apps/web/scripts/qualify.sh` ending with `RESULT: ALL STEPS PASSED for commit <final commit> tree <final tree>`, run in a GitHub Codespace (`CODESPACES-IPAD-SETUP-GUIDE.md` §7) or any machine with npm registry access; or a green `NORTHSTAR Web Qualification` run on that commit.
2. If anything fails: I fix it within 5.0.0 scope with regression coverage, and A-1 is repeated on the fixing commit. **This has now happened once:** A-1 run 1 on `e17c252` failed, the causes are fixed in `c97374d` (§5 PV-5..PV-7), and the next A-1 must run on the final remediation commit named in the current change report.
3. Then this register moves the 28 rows to their verified classes, NS-GOV-004 closes, and Phase 5.0.0 is formally closed.
