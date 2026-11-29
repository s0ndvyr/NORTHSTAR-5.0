# Phase 5.0.1 — Entry, Baseline and Authorization Record

**Phase:** NORTHSTAR 5.0.1 — Academic Data & Canvas Intelligence
**Opened:** 2026-11-29 on the owner's written instruction ("NORTHSTAR 5.0.1 — Master Implementation Prompt")
**Branch:** `claude/northstar-5-0-1-impl-re525z`

## 1. Phase 5.0.0 closure prerequisite: verified, not re-performed

Phase 5.0.0 was formally closed on 2026-11-29 before this phase began. This phase did not re-run, re-decide or re-close anything in 5.0.0; it verified the closure from the repository and the owner's closure bundle (`NORTHSTAR-5.0.0-closure-c4b0442.zip`, uploaded with the instruction).

| Check | Evidence | Result |
|---|---|---|
| Closure bundle integrity | `git bundle verify northstar-5.0.0-development-full.bundle`: "is okay", complete history, one ref `refs/heads/northstar-5.0.0-development` = `c4b0442c22e66bc3d27ba7ff0c53fd2807508247` | Pass |
| Qualifying commit and tree | `git rev-parse c9ea27fb0f6219ddf60f0bfa9050b81a27d3e0f7^{tree}` = `e217e1de094cbd0bfa3cb8488faa6df13d898c6c` | Pass (matches the A-1 run 2 RESULT line) |
| Closure commit | `c4b0442` (tree `9b6ca81b343f3b6c8247e56281ba6084bb13eeb2`) is a descendant of `c9ea27f`; it changes only `docs/` (closure record §3) | Pass |
| Remote 5.0.0 branch | `origin/northstar-5.0.0-development` is at `71dced0`, an ancestor of `c4b0442` (64 commits behind). It was **not** updated or force-pushed by this phase | Preserved |
| Closure record and gate review | `docs/5.0.0/PHASE-5.0.0-CLOSURE-RECORD.md`; completion register §6 (10/10 criteria) | Recorded |
| Eleven owner decisions | Decision packet §1: O-2, NSX-029, WC-03, WC-04, WC-05, D-2, D-4, D-5, ADR-0001, NSX-028, D-6 — all approved 2026-11-28 | Recorded accurately |
| D-6 deferral | Physical iPad and manual assistive-technology checklists A (15) and B (11) assigned to **5.0.6** | Confirmed; nothing in 5.0.1 claims device evidence |
| WC-03 / WC-05 present | `selectCourseProgress` (derived progress, `workspace-intelligence.ts`); `GRADE_ITEM_STATUS_LABELS.graded = "Scored"` (`academic.ts`); tests `course-progress-and-grade-labels.test.ts`; journeys J43, J44 | Present and still passing in 5.0.1 |
| Legacy 4.4 frozen (NSX-028) | `python3 -I docs/5.0.0/tooling/check-legacy-persistence-lifecycle.py`: "90 storage call sites in 8 legacy files … legacy runtime unchanged since 71dced0" | Pass, before and after 5.0.1 work |
| Baseline reproduces in this environment | `npm ci`; `tsc -b`; architecture guard ("20 source files (15 domain), 7 persistent names"); Vitest 146/146; Playwright 45 passed, 1 expected CSP skip (one 320 px reflow check was timing-flaky once in this container and passed on immediate re-run) | Pass (development check, not A-1) |

## 2. Branch establishment

The 5.0.1 branch name was assigned by the session. Its remote pointer pre-existed at `82017f4` (the legacy `main` line), which is not an ancestor of the 5.0.0 closure commit. To start from the accepted baseline without force-pushing, commit `7bb3cfa` merges that pointer with the **ours** strategy: its tree is byte-identical to `c4b0442` (`9b6ca81…`) and takes no file from `main`. Every 5.0.1 commit descends from `7bb3cfa`. The historical 5.0.0 branch and the qualifying commit are untouched.

## 3. What the owner's instruction authorizes, and what remains gated

| Item | Disposition in 5.0.1 |
|---|---|
| Start of Phase 5.0.1 implementation | **Authorized** by the owner's instruction of 2026-11-29 |
| Read-only provider architecture, BFF, adapters, sync engine, deterministic fixtures, development tests | **Implemented** (this phase). Public documentation and mock contract tests were always permitted (execution plan, NSX-027 row) |
| Read-only display of the student's own provider submission status, score, feedback and rubric | **Authorized** by the instruction (workstream D). This is the "separately authorized and necessary" condition in CANONICAL-ACADEMIC-DATA-MODEL.md §9 and the capability matrix §2. It is read-only and permission-dependent; no submission action exists (OD-501-01) |
| **Live** Canvas access (any request to a real tenant) | **Still gated by NSX-027 / NS-CAN-011.** The instruction does not establish the Instructure API Policy classification or a written institution/Instructure permission. The BFF enforces the gate: in `canvas` mode it refuses OAuth and every read until `NORTHSTAR_CANVAS_AUTHORIZATION_RECORD` names the written authorization (see CANVAS-AUTHORIZATION-PROCEDURE.md) |
| Provider writes, submission, quiz engine, discussion posting, document editing | Excluded (NS-SCOPE-001), unchanged |
| v1 → v2 persisted-data migration | Still deferred to 5.0.2 (O-2). 5.0.1 adds a separate, additive store and changes no stored v1 data |
| Hosting, production deployment, headers, CSP default-on | Still deferred to 5.0.6 (D-4). The BFF is host-neutral; nothing was deployed |
| Physical iPad / manual AT qualification | Still deferred to 5.0.6 (D-6) |
| Legacy 4.4 runtime | Frozen (NSX-028); not modified |
