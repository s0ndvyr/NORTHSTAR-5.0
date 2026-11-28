# NORTHSTAR 5.0 — Phase Progress (product phases × engineering stages)

**Date:** 2026-11-27 · **Controls:** this file reports progress only. Task status lives in `EXECUTION-PLAN-AND-EVIDENCE-REGISTER.md`; requirement status lives in `REQUIREMENTS-TRACEABILITY.md`. It uses the existing product phases (`README.md`) and the existing seven engineering stages (`IMPLEMENTATION-ROADMAP.md`); it is not a second roadmap.

**Authoritative Phase 5.0.0 status:** `PHASE-5.0.0-COMPLETION-REGISTER.md` (gate review: OPEN). **No phase or stage is complete.** None has CI evidence on the current commits, and NSX-023 (physical iPad) is blocked.

## Mapping

| Product phase | Engineering stages | Status |
|---|---|---|
| Phase 0 — Setup & Repository Readiness | — | **Closed** (not reopened) |
| 5.0.0 — Product & Architecture Foundation | 1 Engineering foundation · 2 Shared data and persistence · 3 Shell and design system | **In progress.** Stage 1: toolchain and CI defined; a CSP-enforced CI step was added and not yet run; CI on `71dced0..HEAD` is outstanding. Stage 2: WC-09 recovery, archive-first replace, conflict preservation, attachment audit, safe byte release and the unwired migration procedure are implemented with PW-Q/SHIM evidence. The v1→v2 schema is blocked on O-2. Stage 3: shell, navigation and themes exist; deep-link/offline defect fixed; accessibility review and the device gate remain |
| 5.0.1 — Academic Data & Canvas Intelligence | 2 (data authority) · 5 Integration adapters | Planning closed and approved. **Implementation not authorized.** The adapter is unconfigured and labelled; NSX-027 is blocked on written authorization |
| 5.0.2 — Assignment & Coursework | 4 Core workspaces (Assignments, Review Center) | Implemented locally (CRUD, detail, attachments, drafts). The personal `completed` state is specified but gated on O-2. Provider-owned status protection is centralized (`f05a41c`) |
| 5.0.3 — Courses, Calendar & Resources | 4 Core workspaces | Implemented locally. Open owner decisions: WC-03 (progress field), WC-04 (course deletion), WC-05 (grade-status wording) |
| 5.0.4 — Dashboard Studio & Personalization | 3, 4 | The dashboard exists. Studio/personalization implementation **not started**; it depends on 5.0.0 foundation exit |
| 5.0.5 — AI & Academic Assistance | 6 AI Workspace | Simulation and provider-neutral boundary only. No provider is connected or authorized |
| 5.0.6 — Visual Refinement & Release | 7 Qualification and release | Not started as a phase. Inputs exist: the evidence map (`TEST-EVIDENCE-MAP.md`) and the CSP rollout. Blocked on CI, device and release authorization |

## Why work stays in 5.0.0

Dependency order (plan §4) puts NSX-022/029 qualification and CI evidence ahead of new product-phase features. Starting 5.0.4 features before the foundation has CI evidence would build on unqualified persistence. The next unblocked product work after the CI run is 5.0.2/5.0.3 contract defects that need no owner decision, then 5.0.4.

## Risk review additions (NSX-018 input, 2026-11-27; superseded by `RISK-REGISTER.md`, which consolidates these as R-02..R-04, R-07 and R-12)

| ID | Risk | Status |
|---|---|---|
| R-WP4-1 | A relative Vite `base` broke deep links and offline deep links; no journey caught it because all journeys started at `/` | Fixed `eff63db`; journey 20 guards it |
| R-WP4-2 | Attachment bytes were deleted before ownership was settled | Fixed `4e833b7`; journeys 22–23 guard it |
| R-WP4-3 | Local qualification uses stand-ins for three UI libraries; behavior of the real libraries (routing ranking, animation exit timing, icon markup under CSP) is untested here | Open until CI |
| R-WP4-4 | Local Playwright is 1.63; CI pins 1.56.1 | Open until CI |
| R-WP4-5 | Bundle-budget check not meaningful without the real dependencies | Open until CI |
