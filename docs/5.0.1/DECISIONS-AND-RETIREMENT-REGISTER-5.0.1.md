# Phase 5.0.1 — Decisions and Retirement Register

Deliverable 16. The 5.0.0 owner decisions remain the baseline and are unchanged:
- CAI-DEC-01..05;
- O-2 (v1→v2 migration, 5.0.2) and NSX-029 (attachment archive/restore, 5.0.2);
- WC-03 and WC-05 (implemented), WC-04 (course archive/hide, 5.0.3);
- D-2, D-5 and ADR-0001 (accepted);
- D-4 (hosting and headers, 5.0.6), NSX-028 (4.4 frozen; retirement decided at 5.0.6) and D-6 (device and assistive-technology checklists, 5.0.6).

See `docs/5.0.0/PHASE-5.0.0-OWNER-DECISION-PACKET.md`. Nothing in 5.0.1 reverses or reopens them (owner decision D, 2026-11-30).

## 1. Owner decisions for Phase 5.0.1

| ID | Decision (as approved) | Status | Implemented / respected — evidence |
|---|---|---|---|
| **OD-501-01** | Read-only display of the student's own Canvas submission status, score, feedback and rubric | **Approved** (2026-11-29 instruction, workstream D) | `submission-state` entity, `AssignmentOfficialPanel`; no submission action (architecture guard NS-SCOPE-001); J49 |
| **OD-501-02** | Live Canvas access requires the written authorization (NSX-027 / NS-CAN-011) | **Open — external.** No authorization reference has been recorded | BFF gate (`gateOf`) refuses OAuth and reads without `NORTHSTAR_CANVAS_AUTHORIZATION_RECORD`; test "without a written authorization record the gate is closed" |
| **OD-501-03 = Decision A** | Academic data defaults: freshness current 6 h; aging 24 h; automatic refresh 30 minutes; history 400 records; sync-run retention 30 runs; session duration 30 days; maximum text length 20,000 characters. Boundaries: current = age ≤ 6 h; aging = 6 h < age ≤ 24 h; stale = age > 24 h | **Approved 2026-11-30** | `FRESHNESS_POLICY`, `freshnessForAge`, `scopeFreshness` (age from the last successful read; missing → unknown; not connected → stale; negative age → 0; a failed refresh does not change the class and is shown as "last refresh did not complete"); `emptyProviderState().settings.autoRefreshMinutes = 30`; `MAX_HISTORY = 400`; `MAX_RUNS = 30`; `sessionMaxAgeSeconds = 30 × 86 400`; `MAX_PROVIDER_TEXT_CHARS = 20000`. Tests: `provider-store.test.ts` "freshness boundaries…", "freshness special cases…", "approved academic data defaults…". Semantics documented in SYNCHRONIZATION-STATE-MACHINES.md §6 |
| **OD-501-05 = Decision B** | Canvas announcements stay **link-only in 5.0.1**; announcement content retrieval is **deferred for consideration in Phase 5.0.3 — Courses, Calendar & Resources**; not implemented in 5.0.1 | **Approved 2026-11-30 (deferral)** | Coverage matrix row "Announcements: Opens in Canvas" (generated, drift-tested); no announcements resource in `canvas-resources.ts` or the BFF allowlist. **This is an approved deferral, not an unfinished 5.0.1 requirement** |
| **Decision C** | Preserve simulated Canvas for development and testing; a real Canvas connection is an intended product capability; preserve the 5.0 architecture; compare and evaluate API-token authentication alongside OAuth; do not claim real Canvas verification without an authorized live test | **Approved 2026-11-30** | Simulated mode retained and labelled. Comparison: CANVAS-AUTHENTICATION-ARCHITECTURE-REVIEW.md. No real verification is claimed (V-501-01..05 open) |
| **OD-501-06** | Bundle budgets: JavaScript uncompressed **800 KiB**; JavaScript gzip **250 KiB**; CSS uncompressed **125 KiB**; combined JavaScript + CSS gzip **300 KiB** | **Approved** (implementation deferred until development resumed); **implemented 2026-11-30** | `scripts/bundle-budget.mjs` (authoritative), checker, Vite chunk warning aligned (819 kB), `scripts/bundle-budget.test.mjs` (each limit exceeded fails; the real checker exits 1) |
| **Decision D** | Preserve the existing 5.0.0 and 5.0.1 owner-decision baseline; do not silently reverse previous decisions | **Approved 2026-11-30** | This register; no 5.0.0 decision changed |

## 2. Decisions still requiring owner input

| ID | Question | Recommendation | Blocks 5.0.1 closure? |
|---|---|---|---|
| **OD-501-07** | Add a personal-access-token BFF mode (the 4.4 credential type) under the conditions in CANVAS-AUTHENTICATION-ARCHITECTURE-REVIEW.md §5, in the phase that enables a real connection | Approve for a later phase; OAuth stays primary | No |
| **OD-501-08** | CSS gzip budget: it was not part of the approved change and stays 30 KiB. With it, the approved combined 300 KiB limit cannot fail on its own (250 + 30 = 280). Keep 30 (combined limit is a backstop), or raise or remove the CSS gzip limit so the combined limit governs? | Keep 30 KiB (current usage 17.8 KiB); revisit with 5.0.6 visual refinement | No |
| **Closure acceptance** | Accept Phase 5.0.1 closure with live-tenant verification recorded as an explicitly gated item (OD-501-02), like the D-6 deferral in 5.0.0 | See PHASE-5.0.1-CLOSURE-REPORT.md | **Yes — this is the closure decision** |

## 3. Engineering decisions taken within the approved architecture

| ID | Decision | Basis | Reversible |
|---|---|---|---|
| ED-501-01 | Provider data lives in a new, additive IndexedDB store (`northstar-5-provider-v1`) with personal overlays; the v1 snapshot schema is not changed | CAI-DEC-01/03; O-2 defers v1 migration | Yes (store can be deleted; v1 untouched) |
| ED-501-02 | One unified, rebuildable projection feeds every workspace; provider records appear with `source: "canvas"`; the v1 validator still rejects them, so they cannot be saved into v1 | CAI-DEC-01 | Yes |
| ED-501-03 | v1 validators accept canonical provider references (`ns-crs-…`, `ns-asg-…`) for course/assignment links; attachments stay local-only | NS-CAI-010 integration; NSX-029 unchanged | Yes |
| ED-501-04 | BFF is a host-neutral Web-standard handler; mounted only on dev/preview by `NORTHSTAR_BFF`; no host chosen | Integrated architecture §13; D-4 | Yes |
| ED-501-05 | A deterministic simulated upstream (fixtures) exercises the real BFF and client paths in development and tests; labelled "not Canvas" everywhere. Since 2026-11-30 it keeps independent grants per authorization | Instruction §11; decision C | Yes |
| ED-501-06 | Sessions and tokens are held in BFF memory (sealed); a durable server-side store is part of the hosting decision | D-4 | Yes |
| ED-501-07 | Sequential reads, 3 attempts, 1 s base, 30 s cap with jitter; tombstone after 2 complete absences; calendar window −14 d … +120 d | Approved contract §14 | Yes (constants) |
| ED-501-08 | No new runtime or development dependency was added | Dependency discipline | — |
| ED-501-09 | The 5.0.1 branch was attached to its pre-existing remote pointer with an "ours" merge (tree unchanged) instead of a force-push | Repository governance | — |
| ED-501-10 | Sync lease 60 s, renewed per page; interrupted runs cancelled; BroadcastChannel liveness probe (`northstar-provider-lease-v1`) takes over a lease whose holder no longer answers | J48 root cause D2 (2026-11-30) | Yes |
| ED-501-11 | "Remove all Canvas data" removes provider-sourced data only; personal plans are kept (re-attach on reconnect) and are deleted only by a separate confirmed action | Acceptance test B; data-protection rule (approved policy §7) | Yes |
| ED-501-12 | An unreadable provider store is never written; it can be replaced only after its raw download and an explicit confirmation | Acceptance test A; approved policy §6 | Yes |
| ED-501-13 | App version `5.0.1`; browser tests read the version from package.json | Build identity | Yes |

## 4. Retirement register

| Item | Disposition | Replacement / evidence |
|---|---|---|
| `apps/web/src/domain/canvas-adapter.ts` and its test (5.0.0 unconfigured adapter) | **Retired** in 5.0.1 (commit 0858ef5) | Bridge probe + sync engine; no-write guarantee enforced by the architecture guard and `bff-security.test.ts` |
| Static "Canvas — not connected" page (`CanvasIntegration`) | **Replaced** | `CanvasConnectionPage` (keeps the not-connected wording) |
| Bundle budget constants inside `check-bundle-budget.mjs` | **Moved** | `scripts/bundle-budget.mjs` (authoritative) |
| Legacy 4.4 Canvas Worker and UI | Unchanged, frozen (NSX-028) | Retirement decision at 5.0.6 |
