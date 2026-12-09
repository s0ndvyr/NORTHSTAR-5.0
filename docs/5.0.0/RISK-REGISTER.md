# NORTHSTAR 5.0 — Consolidated Risk Register (NSX-018, queue U-8)

**Date:** 2026-11-27, updated 2026-11-28 (owner decisions applied; R-28, R-29 added) and 2026-11-29: A-1 run 1 (R-01, R-02, R-03, R-04, R-12, R-27 updated; R-30 added), then at the **Phase 5.0.0 closure** every risk was dispositioned against A-1 run 2 · **Authority:** the single risk register for 5.0. It reconciles:
- `CROSS-APPLICATION-INTELLIGENCE-PLANNING.md` §14
- `INTEGRATED-CROSS-APPLICATION-DATA-ARCHITECTURE.md` §10
- `ENGINEERING-FOUNDATION-PLANNING.md` (engineering risks)
- `DATA-ARCHITECTURE-VERIFICATION-BLUEPRINT.md` §7
- `CSP-SECURITY-ASSESSMENT.md` §4a
- the R-WP4 entries in `PHASE-PROGRESS.md`

Those tables remain as history; this register is current.

**Columns:**
- **Owner:**
  - *Owner* is you, for risks that need a decision or a device session.
  - *Eng* is the implementing engineer, for technical mitigation.
- **Severity / likelihood:** H/M/L for the *residual* risk on the current tree.
- **Status:**
  - *Open*: no mitigation yet.
  - *Mitigated, unverified*: the mitigation is implemented with local evidence only.
  - *Mitigated*: the mitigation is verified in CI or in repository evidence.
  - *Accepted*: the residual risk is acknowledged with a rationale.
- **Phase:** the phase that must close the risk.

| ID | Category | Risk | Owner | Sev / Lik | Mitigation (implemented or planned) | Status | Depends on | Verification criteria | Phase |
|---|---|---|---|---|---|---|---|---|---|
| R-01 | Qualification | No commit since `71dced0` has project CI evidence; local results use stand-ins (esbuild, router/framer-motion/lucide stand-ins, vitest shim) | Owner (CI run) / Eng | H / H | Exact CI commands recorded; nothing claimed as CI. `qualify.sh` mirrors CI and runs in a Codespace. **A-1 run 1 (2026-11-29, `e17c252`) was the first real-library run:** it found 2 product defects and 2 qualification-environment defects, all remediated in `c97374d` | **Mitigated** (A-1 run 2 (`c9ea27f`, 2026-11-29): all CI steps passed with the real libraries). No GitHub Actions run exists, because the push is the owner's choice | — | Green `northstar-web-qualification.yml` on the delivered HEAD | 5.0.0 |
| R-02 | Qualification | Real-library behaviour differs from the stand-ins: routing match order, framer-motion exit timing and reduced motion (F-2), lucide markup under CSP | Eng | M / M | **Realised (F-2):** under `reducedMotion="user"` the real framer-motion applied the route transform values (+7 / −5 px). Fixed: no transform at all under reduced motion (`routeTransition`). The stand-in now models transform application, so this class of defect fails locally too | **Mitigated** (A-1 run 2 (`c9ea27f`, 2026-11-29): J34 and J24 passed with the real framer-motion, react-router and lucide-react) | — | J34 green in both suites on the final commit in A-1/CI | 5.0.0 |
| R-03 | Qualification | Local Playwright 1.63 versus the CI-pinned 1.56.1 | Eng | L / M | **Realised:** the J25 fixture depended on routing the worker's own script fetch, which the pinned 1.56.1 did not do (1.63 locally did). J25 no longer uses request routing for the worker; only stable, documented APIs are relied on | **Mitigated** (A-1 run 2 (`c9ea27f`, 2026-11-29) used the pinned 1.56.1; every journey passed) | — | CI run | 5.0.0 |
| R-04 | Performance | Bundle budget and real build size are unmeasured on the real build | Eng | M / M | Budget step in CI (`e22a25c`). **A-1 run 1:** `npm run check:bundle` passed on the real `vite build` of `e17c252`. The remediation adds about 0.3 KiB of JavaScript and no CSS | **Mitigated, watch** (A-1 run 2 (`c9ea27f`, 2026-11-29): CSS 94.92 of 100 KiB raw, a 5.08 KiB margin; JS 549.62 of 650 KiB). Re-measure whenever CSS grows | — | `npm run check:bundle` green in CI. If CSS raw exceeds the budget, shorten token references rather than raise the budget silently | 5.0.0 |
| R-05 | Data loss | Browser storage eviction or device loss deletes the local workspace | Owner / Eng | H / M | JSON backup export/restore; archive-first recovery; conflict bundles; WC-09 banner | Mitigated for 5.0.0 (policy, backup, archive-first recovery, verified by A-1); device part **deferred to 5.0.6** (D-6) | D-6 → 5.0.6 | Safari/iPad eviction behaviour measured (NS-OFF-002); restore rehearsal on device | 5.0.0 (policy), 5.0.6 (device) |
| R-06 | Data loss | Unreadable stored data silently replaced | Eng | H / L | Byte-for-byte archive before any replace; replace refused when archiving fails (real quota tested) | **Mitigated** (A-1 run 2 (`c9ea27f`, 2026-11-29): J14, J15, J21 and the recovery tests passed) | — | J14, J15, J21; recovery tests in CI | 5.0.0 |
| R-07 | Data loss | Attachment bytes and metadata drift apart (separate stores, non-atomic) | Eng / Owner | M / M | Bytes released only after persisted ownership is settled; orphan audit and confirmed cleanup; protection for files named by conflict or recovery copies | **Accepted** residual risk until 5.0.2 (NSX-029). The ownership protocol is verified by A-1 run 2 (J16–J19, J22, J23) | 5.0.2 entry criterion | J16–J19, J22, J23 in CI (A-1); cross-store transaction design and archive/restore in 5.0.2 | 5.0.0 (protocol), 5.0.2 (atomicity, archive/restore) |
| R-08 | Integrity | Concurrent tabs overwrite each other (last write wins) | Eng | H / M | Revision check; same-revision conflict preserved; typed events with safe adoption; adoption race fixed | **Mitigated** (A-1 run 2 (`c9ea27f`, 2026-11-29): J13, J35–J37 passed) | — | J13, J35–J37 in CI | 5.0.0 |
| R-09 | Security / privacy | Legacy Canvas tokens and vault secrets remain in the legacy origin's storage; a shared origin or an import could expose them | Owner | H / L | 5.0 never reads or imports legacy keys (architecture check enforces 5.0 key names); credentials are excluded from any future import | Mitigated (REPO) | NSX-028 (frozen, 2026-11-28) | Legacy map §12.3; check passes | 5.0.0 |
| R-10 | Security | Injection or script compromise of a page that holds personal academic data | Eng | M / L | No HTML sinks or network clients (enforced); HTTPS-only links; opt-in CSP with violation journey | **Mitigated for the client** (A-1 run 2 (`c9ea27f`, 2026-11-29): the CSP-enforced suite passed). CSP default-on and response headers belong with D-4 (5.0.6) | D-4 → 5.0.6 | CSP default-on after green CI; response headers once the host is chosen | 5.0.0 (client, closed), 5.0.6 (default-on, headers) |
| R-11 | Security | Clickjacking: `frame-ancestors` cannot be set in a meta policy | Owner | M / L | Needs response headers | **Accepted, deferred to 5.0.6** (owner decision D-4, 2026-11-28). No production deployment exists. Owner-run Cloudflare Pages previews are public `pages.dev` URLs without `frame-ancestors`; they hold no personal data (all data stays in the viewer's own browser) | D-4 → 5.0.6 | Header present on the chosen host | 5.0.6 |
| R-12 | Offline | Service worker serves a stale or broken shell after an update | Eng | H / L | Entry assets precached per deployment; old caches deleted on activate; bounded cache. **A-1 run 1 exposed that none of this ran in a real deployment:** `sw.js` and its URL never changed, so no new worker ever installed. Fixed in `c97374d`: each build registers `sw.js?v=<build id>`, the cache is named per build, malformed IDs are rejected, and activate deletes every other `northstar-shell-*` cache | **Mitigated** (A-1 run 2 (`c9ea27f`, 2026-11-29): J25, J26, J46 passed on the real build). On-device update test in 5.0.6 (D-6) | D-6 (device part) | J25, J26, J46 in A-1/CI on the final commit; on-device update test (5.0.6) | 5.0.0 |
| R-13 | Offline | Service-worker cache exposes private or stale content | Eng | L / L | Same-origin shell and assets only; no API responses cached (none exist) | Mitigated (REPO) | — | Re-evaluate when any API is added (5.0.1) | 5.0.1 |
| R-14 | Product scope | Reintroducing LMS-replacement features (quiz engine, submission, document editor) | Owner / Eng | M / L | Scope guard in the architecture check; journeys J8 and J10; practice data kept inert | **Mitigated** (guard and J8, J10 passed in A-1 run 2 (`c9ea27f`, 2026-11-29)) | — | Check in CI | 5.0.0 |
| R-15 | Product scope | Demo data mistaken for provider data, or provider claims shown while not connected | Eng | M / L | DEMO/PERSONAL labels; AI and Canvas labelled "not connected" (J10, J38) | **Mitigated** (A-1 run 2 (`c9ea27f`, 2026-11-29): J10, J38 passed) | — | J10, J38 in CI | 5.0.0 |
| R-16 | Integrity | Official provider fields overwritten locally once provider data exists | Eng | M / L | D-3 rule: official fields read-only for provider records; personal overlay editable | **Mitigated for 5.0.0** (field-authority tests passed in A-1 run 2 (`c9ea27f`, 2026-11-29)); provider data in 5.0.1 | 5.0.1 adapter | Field-authority tests in CI; adapter tests in 5.0.1 | 5.0.0 rule, 5.0.1 data |
| R-17 | Operations | No durable audit trail of changes (typed events are transient) | Owner | L / M | Revision counter, conflict bundles and backups give recoverability; no in-scope requirement demands an audit log | Accepted (5.0.0) | — | Revisit with provider sync | 5.0.1 |
| R-18 | Migration | The v1→v2 schema split cannot happen without risk to stored data | Owner | H / L | Archive-first, reversible procedure designed and tested unwired; not activated | **Deferred to 5.0.2** (owner decision O-2, 2026-11-28). The migration is not executed and no stored data is modified, so the risk does not arise in 5.0.0 | 5.0.2 entry criterion: written authorization | T-M5..T-M15 in CI on the 5.0.2 wiring commit | 5.0.2 |
| R-19 | Accessibility | Screen-reader, zoom and switch-access behaviour unverified | Owner | M / M | Automated names, contrast, keyboard, reflow, targets and reduced-motion journeys | Automated part **mitigated** (A-1 run 2 (`c9ea27f`, 2026-11-29): J1, J27–J34 passed); manual AT **deferred to 5.0.6** (D-6) | D-6 → 5.0.6 | Automated: J27–J34 in CI (A-1). Manual: checklist B in 5.0.6 | 5.0.0 (automated), 5.0.6 (manual) |
| R-20 | Device | iPad Safari behaviour (touch, viewport, storage quota, PWA install) untested on a physical device | Owner | H / M | Emulated iPad viewport journeys | Open, **deferred to 5.0.6** (D-6, owner-approved 2026-11-28) | D-6 → 5.0.6 | Checklist A on a physical iPad in 5.0.6 | 5.0.6 (device), 5.0.0 (layout baseline) |
| R-21 | Design | Light-theme overrides and per-rule colours drift from the token layer | Eng | L / M | Single token source enforced; computed-style diff tooling; contrast journeys | **Mitigated** (guard plus J27/J28 passed in A-1 run 2 (`c9ea27f`, 2026-11-29)) | — | Check plus J27/J28 in CI | 5.0.0 |
| R-22 | Integration | Provider APIs lack push, differ from assumptions or need partnership approval | Owner | H / M | Capability matrix, evidence classes, secure BFF boundary; no live access | Open (gated) | NSX-027 | Tenant verification after authorization | 5.0.1 |
| R-23 | Integration | Duplicate events or queued replays trigger duplicate actions | Eng | M / L | Event dedupe by id; stale revisions rejected; no provider writes exist | **Mitigated locally** (A-1 run 2 (`c9ea27f`, 2026-11-29): academic-events tests and J36 passed); provider idempotency in 5.0.1 | 5.0.1 (provider part) | Academic-events tests and J36 in CI; provider idempotency in 5.0.1 | 5.0.0 local, 5.0.1 provider |
| R-24 | Integration | Workspace projections drift from the canonical data | Eng | M / L | Single snapshot; projections derived, not stored; cross-workspace journeys | **Mitigated** (A-1 run 2 (`c9ea27f`, 2026-11-29): J2–J7, J13, J43 passed) | — | J2–J7, J13 in CI | 5.0.0 |
| R-25 | Governance | Documentation mistaken for proof | Eng | M / M | Evidence classes everywhere; "Verified" reserved for CI or repository evidence; completion gate review | Mitigated (process) | — | Gate review in the completion register | 5.0.0 |
| R-26 | Legacy | Hidden workflow regression or data loss in the legacy runtime | Owner | M / L | No legacy file touched (blob hashes unchanged); full key inventory; no import | **Mitigated** (REPO). `check-legacy-persistence-lifecycle.py` proves no legacy file changed since `71dced0` and traces every legacy storage call site (2026-11-29). Legacy frozen by NSX-028 | NSX-028 | The legacy check passes; legacy tests run in the legacy workflow | 5.0.0 |
| R-28 | Governance | A development preview (Codespace forwarded port or Cloudflare Pages preview) is mistaken for production, or for a different commit | Eng / Owner | M / L | Every screen shows `PREVIEW · 5.0.0 · <commit>`; tab title and Settings > About this build name the full commit and "not production"; J45 checks the build names exactly the commit under test; the 4.4 production site and its workflow are untouched | **Mitigated** (A-1 run 2 (`c9ea27f`, 2026-11-29): J45 passed with `NORTHSTAR_EXPECT_COMMIT`) | — | J45 in CI with `NORTHSTAR_EXPECT_COMMIT` | 5.0.0 |
| R-29 | Source integrity | Importing the bundle into a Codespace overwrites or diverges from the GitHub branch | Owner / Eng | M / L | `docs/5.0.0/tooling/import-bundle-into-codespace.sh` verifies the bundle, commit and tree; imports to a separate ref; **fails closed when GitHub cannot be queried or fetched** (an unreachable remote is never classified as a missing branch); refuses a dirty tree, a non-fast-forward local branch, an occupied safe-branch name and a diverged remote branch; never force-updates a branch; read-only toward GitHub; the push is a separate owner step | **Mitigated** (13 scenarios pass; the owner's codespace import worked on 2026-11-29) | — | `docs/5.0.0/tooling/test-import-bundle-into-codespace.sh`: 13 scenarios pass (unreachable remote, unreachable URL, missing origin, absent, behind, same, diverged, fetch failure after a successful query, dirty tree, local fast-forward, local ahead, safe branch taken, wrong tree), each checking the stand-in remote is unchanged; the previous script fails 5 of them (negative control) | 5.0.0 |
| R-27 | Supply chain | Vulnerable dependencies | Eng | M / M | `npm audit --omit=dev --audit-level=high` in CI; locked versions. **A-1 run 1:** 0 vulnerabilities on `e17c252`; the lockfile is unchanged since | **Mitigated** (A-1 run 2 (`c9ea27f`, 2026-11-29): production and development audits both found 0 vulnerabilities) | — | Audit green in CI | 5.0.0 |
| R-30 | Qualification | The qualification environment differs from CI, or generated files make a correct tree look dirty, so a run proves the wrong thing or fails for the wrong reason (A-1 run 1: Node 24 and `tsconfig.tsbuildinfo`) | Eng | M / M | `qualify.sh` switches the whole run to Node 22 through nvm or stops before any step; `.nvmrc` = 22; the devcontainer pins Node 22; preconditions stop the run; generated outputs are ignored; real changes are still detected | **Mitigated** (A-1 run 2 (`c9ea27f`, 2026-11-29): preconditions passed on Node v22.23.4 with a clean tree before and after; self-test 26/26) | — | `scripts/test-qualify-lib.sh` (26 cases, including the e17c252 `.gitignore` negative control) green in CI and in `qualify.sh` | 5.0.0 |

## Resolved defects recorded as closed risks (local evidence)

These were found and fixed during Phase 5.0.0 and are listed for history:

| Former ID | What was wrong | Fixed in | Now covered by |
|---|---|---|---|
| R-WP4-1 | Relative `base` broke deep links | `eff63db` | R-12 |
| R-WP4-2 | Attachment bytes deleted before ownership settled | `4e833b7` | R-07 |
| — | Blank offline launch after a service-worker update | `b62943c` | R-12 |
| — | Text contrast below WCAG AA | `d243477` | R-19, R-21 |
| — | Cross-tab adoption race | `5a7e3cc` | R-08 |
| — | Reduced motion still moved content: framer-motion applied the route transform values (found by A-1 run 1) | `c97374d` (confirmed by A-1 run 2) | R-02 |
| — | Deployments never installed a new service worker, so the update precache and cache cleanup never ran (found by A-1 run 1) | `c97374d` (confirmed by A-1 run 2) | R-12 |
| — | Qualification ran on Node 24 and failed the clean-tree check on a generated file (A-1 run 1) | `c97374d` | R-30 |

R-WP4-3, R-WP4-4 and R-WP4-5 continue as R-02, R-03 and R-04.

## Disposition at the Phase 5.0.0 closure (2026-11-29)

| Disposition | Risks |
|---|---|
| Mitigated (verified) | R-01, R-02, R-03, R-04 (watch the CSS margin), R-06, R-08, R-09, R-12, R-13, R-14, R-15, R-21, R-24, R-26, R-27, R-28, R-29, R-30 |
| Mitigated for 5.0.0 scope; the remainder owned by a later phase | R-05 (device: 5.0.6), R-10 (CSP default-on and headers: 5.0.6), R-16 (provider data: 5.0.1), R-19 (manual AT: 5.0.6), R-23 (provider idempotency: 5.0.1) |
| Accepted residual risk | R-07 (until 5.0.2, NSX-029), R-17 (audit trail; revisit with provider sync in 5.0.1) |
| Deferred by owner decision (entry criteria) | R-11 (headers: D-4 → 5.0.6), R-18 (migration: O-2 → 5.0.2), R-20 (physical iPad: D-6 → 5.0.6) |
| Open and gated, outside Phase 5.0.0 | R-22 (provider APIs: 5.0.1, needs NSX-027) |

No risk owned by Phase 5.0.0 is open.

