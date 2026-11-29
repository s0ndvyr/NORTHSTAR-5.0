# Phase 5.0.1 — Test Evidence Map

Deliverable 19. **Development evidence, not formal qualification.** All results below were produced in the Claude Code cloud container (Node 22.23.5, npm 11.6.2, Vitest 4.1.12, Vite 6.4.6, `@playwright/test` 1.56.1 with the pre-installed Chromium build 1243 via `launchOptions.executablePath`). The formal gate must re-run `bash apps/web/scripts/qualify.sh` (or CI) on the delivered commit (COMPLETION REGISTER §4).

## 1. Domain and server tests (Vitest, `npm test`)

24 files, 226 tests (5.0.0 baseline: 17 files, 146 tests; 5.0.1 retired 1 file / 2 tests and added 8 files / 82 tests).

| File | Tests | Covers |
|---|---|---|
| `src/domain/provider-sync.test.ts` | 16 | full sync over real BFF + simulated upstream; 64-bit IDs; official name vs nickname; idempotence; field-level change detection; unavailable → tombstoned; archive/restore; 429 Retry-After; page-2 outage staging and resume; malformed page; revocation; token refresh; offline queue + reconnect; cross-tab lease; on-demand page body; backoff bounds |
| `src/domain/provider-store.test.ts` | 13 | overlay authority; provenance; concurrent edit conflict and resolution; idempotent replay; official-change-after-plan notice; orphaned overlay; offline pending → reconciled; CAS race; disconnect; forget records; quota eviction; idempotent merge |
| `src/domain/canvas-mapping.test.ts` | 13 | ID and timestamp rules; HTML sanitization; null-preserving fields; course-scope check; submission/feedback/rubric; no signed URLs; unknown module item types and follow-ups; schema failure; tenant links; closed vocabulary; field authority completeness |
| `src/domain/academic-projection.test.ts` | 15 | unified view; v1 save rejection; status-1; official grades; calendar; course content and coverage; selectors over the view; tombstoned course; workload; schedule changes; assistant context policy; events; coverage disclosure; disconnect freshness |
| `src/domain/provider-lifecycle.test.ts` | 5 | export contents; restore preview/apply idempotence; restore conflict; malformed exports; integrity check |
| `src/domain/provider-references.test.ts` | 4 | canonical reference pattern; v1 records linking to provider IDs; attachments stay local; malformed references |
| `server/bff/bff-security.test.ts` | 14 | no token to browser; cookie flags and rotation; CSRF/origin/cross-site; OAuth state; allowlist and injection; cursor tampering; next-link validation; scopes; disconnect revocation; redacted logs; scenario endpoint mode; NSX-027 gate closed/open; insecure config |
| `scripts/docs-5.0.1.test.mjs` | 2 | generated documentation equals the code |
| 5.0.0 files (16) | 144 | unchanged 5.0.0 suites (the retired `canvas-adapter.test.ts` held the other 2) |

## 2. Static checks

* `tsc -b tsconfig.json tsconfig.server.json`: clean.
* `npm run check:architecture`: "passed over 36 source files (29 domain), 8 server files, 8 persistent names". New rules and their negative controls (each made the guard fail as expected): network client outside the BFF transport; absolute URL in the transport; non-GET upstream call outside the OAuth token endpoint; excluded surface in the Canvas allowlist.
* `bash scripts/test-qualify-lib.sh`: 26/26.
* Legacy check `docs/5.0.0/tooling/check-legacy-persistence-lifecycle.py`: passed, legacy runtime unchanged since `71dced0`.
* Bundle budget: see COMPLETION REGISTER §3 (last build).

## 3. Browser journeys (Playwright)

The 5.0.0 journeys (46 tests in `workspaces`, `accessibility`, `service-worker`, `csp`) run unchanged except that two version assertions now read the version from package.json. New: `e2e/provider.pw.mjs`.

| Journey | Requirement focus |
|---|---|
| J47 connect; canonical records once in every workspace, read-only, labelled | NS-CAI-001, 008, 010; NS-CAN-001 |
| J48 official record vs personal plan across a provider change | NS-CAI-004, 005; NS-DATA-008 |
| J49 official grade, feedback, rubric; hidden score not zero | NS-CAN-001; OD-501-01 |
| J50 modules with coverage disclosure; permission-denied files; sanitized page body on demand | NS-CAN-003; NS-SEC-001 |
| J51 offline cached reads; offline plan edit pending; reconnect reconciles | NS-CAI-006, 007 |
| J52 official change after plan → notice → acknowledge | NS-CAI-005 |
| J53 cross-tab propagation | NS-CAI-002 |
| J54 revocation stops reads; stale labels; disconnect keeps personal data | NS-CAI-009; NS-CAI-008 |
| J55 connected surfaces: names, WCAG AA contrast, 24 px targets, both themes | NS-UX-003 (automated part) |

Results of the final development run are recorded in the completion register §3.

## 4. External verification still required (not performed; cannot be performed without NSX-027)

| ID | Check on the authorized tenant | Requirement |
|---|---|---|
| V-501-01 | OAuth authorization, refresh after one hour, revocation from Canvas and from NORTHSTAR | NS-CAI-009, NS-SEC-002 |
| V-501-02 | Each enabled read returns and maps without rejected records (or rejections explained); string IDs honoured | NS-CAN-001, NS-CAN-003 |
| V-501-03 | Own submission status, comments and rubric assessment visibility matches what Canvas shows the student; hidden scores stay hidden | OD-501-01 |
| V-501-04 | Pagination (including bookmark pages) and throttling headers behave as handled | NS-CAI-003 |
| V-501-05 | Permission-denied areas (e.g. hidden Files) are isolated and labelled | NS-CAI-009 |

Also still required from 5.0.0 deferrals: D-6 physical iPad and manual assistive-technology checklists (5.0.6), including the provider surfaces.
