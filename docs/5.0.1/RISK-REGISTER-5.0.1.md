# Phase 5.0.1 — Risk Register

Deliverable 17. Carries the 5.0.0 register (`docs/5.0.0/RISK-REGISTER.md`) forward; only changes and new risks are listed. Likelihood / impact: L, M, H.

## 1. Carried 5.0.0 risks — updated

| ID | Risk | 5.0.1 change | Status |
|---|---|---|---|
| R-04 | Bundle budgets | CSS 95.69/100 KiB raw (margin 4.3); JS now tight too (R-501-04) | Watch |
| R-16 | Official provider fields overwritten locally | Structural separation of provider fields and overlays; overlay validation; tests and J48 | Mitigated (dev-verified) |
| R-17 | No durable audit trail | Provider history (field names, schedule from/to), conflict transitions and operation ledger now persist | Reduced |
| R-22 | Provider APIs differ or need partnership approval | Gate enforced in code; behaviour verified only against fixtures | **Open — external (NSX-027)** |
| R-23 | Duplicate events or replays | Event dedupe; idempotent operations; idempotent scope commits | Mitigated (dev-verified) |

## 2. New risks

| ID | Area | Risk | L / I | Mitigation | Status / owner |
|---|---|---|---|---|---|
| R-501-01 | Integration | Real Canvas behaviour (pagination bookmarks, 403 rate-limit form, permission patterns, grade visibility) differs from fixtures | M / M | Tolerant next-link validation, both 429 and 403-rate-limit handled, per-scope isolation, rejection counting; V-501-01..05 checks | Open until tenant verification (owner) |
| R-501-02 | Governance | Live access attempted without NSX-027 authorization | L / H | `canvas` mode refuses OAuth and reads without the authorization record; procedure document | Mitigated in code |
| R-501-03 | Data | Large tenants (many courses/files) make full-state IndexedDB reads per tab change slow on iPad | M / M | Record cache keyed by revision; only changed records written; bounded history; measurement at D-6 | Watch (5.0.6 measurement) |
| R-501-04 | Performance | JS bundle 648.6 / 650 KiB raw (gzip 194.5 / 200) leaves ~1.4 KiB raw for 5.0.2–5.0.6 | H / M | Budget unchanged in 5.0.1; the next phase cannot add code without trimming or an explicit owner budget decision (OD-501-06) | **Open — owner decision before 5.0.2** |
| R-501-05 | UX | A state change during a route transition makes framer-motion `AnimatePresence` remount the entering page (half-typed input lost) | L / M | No-op state updates skipped; journeys wait for settled pages; fix properly with a transition change in 5.0.6 visual refinement | Open (low) |
| R-501-06 | Operations | BFF sessions/tokens in memory: restarting the dev/preview server requires reauthorization; not suitable for production | M / L | Documented; durable sealed store part of D-4 | Accepted for development |
| R-501-07 | Privacy | Provider data is plaintext in IndexedDB on the device | M / M | Single-user device; data minimization; no tokens stored client-side; same posture as 5.0.0 stores | Accepted residual (owner review at 5.0.6) |
| R-501-08 | Recovery | Unreadable-provider-store recovery (raw download) not exercised in a browser test | L / M | Read-only path; never overwrites; manual check in qualification | Open (qualification) |
| R-501-09 | Repository | Pushes to GitHub refused (HTTP 403, Claude GitHub App access); branch state exists only in this session and owner-delivered bundles | H / M | Verified git bundles delivered; owner reconnects the app or pushes from the bundle | **Open — owner action** |
| R-501-10 | Data | Provisional numeric thresholds (OD-501-03) may not suit actual use | M / L | Constants in one place; owner confirmation | Open (owner, non-blocking) |
| R-501-11 | Integration | Cross-store links (v1 records → provider IDs) dangle after Canvas data is removed | M / L | Validators accept them; workspaces show a generic course label (assignment detail: "Course unavailable"); nothing deleted | Accepted |
