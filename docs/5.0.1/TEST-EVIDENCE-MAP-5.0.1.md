# Phase 5.0.1 — Test Evidence Map

Deliverable 19. **Updated with the final qualification of `412f955` (2026-11-30, `RESULT: ALL STEPS PASSED`, log in `evidence/`).** Earlier sections recorded development evidence. All results below were produced in the Claude Code cloud container (Node 22.23.5, npm 11.6.2, Vitest 4.1.12, Vite 6.4.6, `@playwright/test` 1.56.1 with the pre-installed Chromium build 1243 via `launchOptions.executablePath`). The formal gate must re-run `bash apps/web/scripts/qualify.sh` (or CI) on the delivered commit (COMPLETION REGISTER §4).

## 1. Domain and server tests (Vitest, `npm test`) — final qualification `412f955`

25 files, **246 tests**, all passing. The 5.0.0 baseline was 17 files and 146 tests; 5.0.1 retired 1 file with 2 tests (the unconfigured adapter) and added 9 files with 102 tests.

| File | Tests | Covers |
|---|---|---|
| `src/domain/provider-sync.test.ts` | 20 | full sync over the real BFF and the simulated upstream; 64-bit IDs; official name; idempotence; change detection; unavailable → tombstoned; archive and restore; 429; page-2 outage and resume; malformed page; revocation; token refresh; offline queue; lease; page bodies; backoff; **J48 root cause regressions: D1 visible start; D2 interrupted-run cancellation and resume, lease release and renewal, liveness-probe takeover** |
| `src/domain/provider-store.test.ts` | 16 | overlay authority; provenance; conflicts; idempotent replay; notices; orphaned overlays; offline reconciliation; CAS race; disconnect; eviction; **decision A: freshness boundaries (6 h / 24 h exact), special cases, approved defaults** |
| `src/domain/canvas-mapping.test.ts` | 13 | ID, timestamp and HTML rules; null preservation; feedback and rubric; signed URLs; module items; schema failure; tenant links; closed vocabulary; authority completeness |
| `src/domain/academic-projection.test.ts` | 15 | unified view; status-1; grades; calendar; content coverage; selectors; workload; schedule changes; assistant context; events; disconnect freshness |
| `src/domain/provider-lifecycle.test.ts` | 7 | export, restore and conflict; malformed exports; integrity; **test B rule: remove all keeps personal plans and re-attaches them; test A raw inspection** |
| `src/domain/provider-references.test.ts` | 4 | canonical references from v1 records |
| `server/bff/bff-security.test.ts` | 15 | token isolation, cookies, CSRF, OAuth state, allowlist, cursors, next links, scopes, revocation, logs, modes, NSX-027 gate, config; **D3: independent authorizations** |
| `scripts/bundle-budget.test.mjs` | 10 | approved limits exactly; boundaries; each limit exceeded fails; combined rule; broken measurements; Vite alignment; the real checker exits 1 |
| `scripts/docs-5.0.1.test.mjs` | 2 | generated documentation equals the code |
| 5.0.0 files (16) | 144 | unchanged 5.0.0 suites |

## 2. Static checks

* `tsc -b tsconfig.json tsconfig.server.json`: clean.
* `npm run check:architecture`: "passed over 36 source files (29 domain), 8 server files, 8 persistent names". New rules and their negative controls (each made the guard fail as expected): network client outside the BFF transport; absolute URL in the transport; non-GET upstream call outside the OAuth token endpoint; excluded surface in the Canvas allowlist.
* `bash scripts/test-qualify-lib.sh`: 26/26.
* Legacy check `docs/5.0.0/tooling/check-legacy-persistence-lifecycle.py`: passed, legacy runtime unchanged since `71dced0`.
* Bundle budget: see COMPLETION REGISTER §3 (last build).

## 3. Browser journeys (Playwright 1.56.1, Chromium build v1194) — final qualification `412f955`

Default build: **57 passed, 1 skipped** (the CSP journey, by design). CSP-enforced build: **58 passed**. That is 46 5.0.0 tests (two version assertions read package.json) plus:

| Journey | Requirement focus |
|---|---|
| J47 connect; canonical records once in every workspace, read-only, labelled; data panel and integrity check | NS-CAI-001, 008, 010 |
| J48 official record vs personal plan across a provider change (helper waits for the run to finish; asserts the D1 behaviour) | NS-CAI-004, 005; NS-DATA-008 |
| J49 official grade, feedback, rubric; hidden score not zero | OD-501-01 |
| J50 modules with coverage disclosure; permission-denied files; sanitized page body | NS-CAN-003; NS-SEC-001 |
| J51 offline reads; offline plan pending; reconnect reconciles | NS-CAI-006, 007 |
| J52 official change after plan → notice | NS-CAI-005 |
| J53 cross-tab propagation | NS-CAI-002 |
| J54 revocation; stale labels; disconnect keeps personal data | NS-CAI-008, 009 |
| J55 accessibility of connected surfaces, both themes | NS-UX-003 (automated part) |
| **J56** a sync interrupted by a reload is cancelled, never left running; the next refresh completes | NS-CAI-007, 008 (J48 root cause D2) |
| **J57** acceptance test A: unreadable store never replaced; raw recovery download preserves it; reload keeps it | NS-CAI-007; data protection |
| **J58** acceptance test B: remove all Canvas data removes provider records and keeps the personal plan and local workspace | Data lifecycle; data protection |

## 4. External verification still required (not performed; cannot be performed without NSX-027)

| ID | Check on the authorized tenant | Requirement |
|---|---|---|
| V-501-01 | OAuth authorization, refresh after one hour, revocation from Canvas and from NORTHSTAR | NS-CAI-009, NS-SEC-002 |
| V-501-02 | Each enabled read returns and maps without rejected records (or rejections explained); string IDs honoured | NS-CAN-001, NS-CAN-003 |
| V-501-03 | Own submission status, comments and rubric assessment visibility matches what Canvas shows the student; hidden scores stay hidden | OD-501-01 |
| V-501-04 | Pagination (including bookmark pages) and throttling headers behave as handled | NS-CAI-003 |
| V-501-05 | Permission-denied areas (e.g. hidden Files) are isolated and labelled | NS-CAI-009 |

Also still required from 5.0.0 deferrals: D-6 physical iPad and manual assistive-technology checklists (5.0.6), including the provider surfaces.
