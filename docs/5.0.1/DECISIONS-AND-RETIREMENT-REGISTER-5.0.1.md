# Phase 5.0.1 — Decisions and Retirement Register

Deliverable 16. Owner decisions from 5.0.0 (CAI-DEC-01..05, O-2, NSX-029, WC-03/04/05, D-2, D-4, D-5, ADR-0001, NSX-028, D-6) are unchanged and not repeated here; see `docs/5.0.0/DECISIONS-AND-RETIREMENT-REGISTER.md` and the 5.0.0 decision packet.

## 1. Engineering decisions taken within the approved architecture

| ID | Decision | Basis | Reversible |
|---|---|---|---|
| ED-501-01 | Provider data lives in a new, additive IndexedDB store (`northstar-5-provider-v1`) with personal overlays; the v1 snapshot schema is not changed | CAI-DEC-01/03; O-2 defers v1 migration | Yes (store can be deleted; v1 untouched) |
| ED-501-02 | One unified, rebuildable projection feeds every workspace; provider records appear with `source: "canvas"`; the v1 validator still rejects them, so they cannot be saved into v1 | CAI-DEC-01 | Yes |
| ED-501-03 | v1 validators accept canonical provider references (`ns-crs-…`, `ns-asg-…`) for course/assignment links; attachments stay local-only | NS-CAI-010 integration; NSX-029 unchanged | Yes |
| ED-501-04 | BFF is a host-neutral Web-standard handler; mounted only on dev/preview by `NORTHSTAR_BFF`; no host chosen | Integrated architecture §13; D-4 | Yes |
| ED-501-05 | A deterministic simulated upstream (fixtures) exercises the real BFF and client paths in development and tests; labelled "not Canvas" everywhere | Instruction §11 | Yes |
| ED-501-06 | Sessions and tokens are held in BFF memory (sealed); a durable server-side store is part of the hosting decision | D-4 | Yes |
| ED-501-07 | Sequential reads, 3 attempts, 1 s base, 30 s cap with jitter; tombstone after 2 complete absences; calendar window −14 d … +120 d | Approved contract §14; conservative defaults | Yes (constants) |
| ED-501-08 | No new runtime or development dependency was added (Web Crypto, IndexedDB, fetch, BroadcastChannel only) | Instruction §9 (dependency discipline) | — |
| ED-501-09 | The 5.0.1 branch was attached to its pre-existing remote pointer with an "ours" merge (tree unchanged) instead of a force-push | Repository governance | — |
| ED-501-10 | Bundle budgets unchanged (JS 648.6 / 650 KiB raw, 194.5 / 200 gzip at the final build); the margin is a risk and an owner decision, not a silent budget change | 5.0.0 closure advisory | — |
| ED-501-11 | App version `5.0.1` in package.json; browser tests read the version from package.json | Build identity | Yes |

## 2. Owner decisions — authorized by the 2026-11-29 instruction or proposed

| ID | Question | Status | Recommendation / effect |
|---|---|---|---|
| OD-501-01 | Read-only display of the student's own Canvas submission status, score, feedback and rubric (the "separately authorized and necessary" condition of the data model §9) | **Authorized** by the instruction (workstream D) | Implemented read-only; no submission action |
| OD-501-02 | Live Canvas access | **Open — external (NSX-027 / NS-CAN-011)** | Obtain written authorization; record its reference here, then follow CANVAS-AUTHORIZATION-PROCEDURE.md |
| OD-501-03 | Confirm provisional numeric defaults: freshness 6 h current / 24 h aging; auto-refresh default 30 min; history 400; runs 30; session 30 days; text bound 20 000 chars | Proposed (non-blocking) | Keep as defaults; revisit with D-6 measurements |
| OD-501-04 | Production host and durable BFF session/token store | Deferred to 5.0.6 (D-4) | No action in 5.0.1 |
| OD-501-06 | JavaScript budget for 5.0.2 onward: raise the 650 KiB raw / 200 KiB gzip budget, or require code-splitting/trimming first (the checker sums all chunks, so splitting alone does not reduce the measured total) | **Proposed — needed before 5.0.2 adds code** | Recommend: decide the budget model (initial-route vs total) and a new total with the 5.0.2 plan |
| OD-501-05 | Read-only retrieval of course announcements (discussion topics are outside the approved 5.0 integration scope) | Proposed (non-blocking) | Keep link-only for 5.0.1; decide for 5.0.3 if wanted |

## 3. Retirement register

| Item | Disposition | Replacement / evidence |
|---|---|---|
| `apps/web/src/domain/canvas-adapter.ts` and its test (5.0.0 unconfigured adapter) | **Retired** in 5.0.1 (commit 0858ef5); no longer referenced | Bridge probe (`provider-transport`) + sync engine; no-write guarantee enforced by the architecture guard (NS-SCOPE-001, NS-CAN-005) and `bff-security.test.ts` |
| Static "Canvas — not connected" page (`CanvasIntegration` in App.tsx) | **Replaced** | `CanvasConnectionPage` (keeps the not-connected wording when no bridge or connection exists) |
| Legacy 4.4 Canvas Worker and UI | Unchanged, frozen (NSX-028) | Retirement decision at 5.0.6 |
