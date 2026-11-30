# Phase 5.0.1 — Risk Register

Deliverable 17. Reconciled at the closure review (2026-11-30). It carries the 5.0.0 register forward; only changed and new risks are listed. A documented risk is not automatically accepted: the **Acceptance** column says who must accept it. "Blocks safe/correct operation?" asks whether current behaviour is unsafe or incorrect; every risk that did has been fixed in 5.0.1 and is recorded as closed.

## 1. Carried 5.0.0 risks

| ID | Risk | 5.0.1 outcome | Status |
|---|---|---|---|
| R-04 | Bundle budgets | Approved expansion implemented (OD-501-06); JS 651/800 KiB raw, CSS 95.7/125 | Mitigated |
| R-16 | Official provider fields overwritten locally | Structural separation; overlay validation; J48 | Mitigated (dev-verified) |
| R-17 | No durable audit trail | Provider history, conflict transitions and operation ledger persist | Reduced |
| R-22 | Provider APIs differ or need partnership approval | See R-501-01/02 | Open — external |
| R-23 | Duplicate events or replays | Event dedupe; idempotent operations and scope commits | Mitigated (dev-verified) |

## 2. Phase 5.0.1 risks

| ID | Risk | Impact | Mitigation in place | Owner | Target phase | Blocks safe/correct operation now? | Acceptance |
|---|---|---|---|---|---|---|---|
| R-501-01 | **Real Canvas live connection unverified**: real behaviour may differ from the simulated upstream (pagination bookmarks, 403 rate-limit form, permissions, grade visibility) | M | Tolerant next-link validation, 429 and 403-rate-limit handling, per-scope isolation, rejection counting; V-501-01..05 defined | Owner (authorization) / Engineering (verification) | Phase enabling the real connection, after NSX-027 | **No.** Real access is closed by the gate, so no unverified behaviour can run against real data | Owner, as part of closure |
| R-501-02 | Live access attempted without NSX-027 authorization | H | `canvas` mode refuses OAuth and reads without the authorization record | Engineering | — | No | Mitigated in code |
| R-501-03 | Large tenants make full-state IndexedDB reads per tab change slow on iPad | M | Revision-keyed record cache; only changed records written; bounded history | Engineering | 5.0.6 (D-6 measurement) | No | Watch |
| R-501-05 | **Route-transition input loss**: a state change during a page transition makes framer-motion `AnimatePresence` remount the entering page, losing half-typed input | M (rare) | No-op state updates skipped; sync start now reported immediately (fewer late updates) | Engineering | **5.0.6** (Visual Refinement: transition rework) | **No** for data safety: saved data is never lost; only unsaved typing during the ~0.3 s transition can be | Owner, as part of closure |
| R-501-06 | **In-memory BFF session durability**: a BFF restart requires reconnecting; not suitable for a hosted deployment | L (development) / H (if hosted as-is) | Sessions and tokens sealed; development use only; nothing deployed | Engineering | **5.0.6** (D-4 hosting with a durable sealed session store) | No (no deployment exists) | Owner, as part of closure |
| R-501-07 | **Provider data stored in plaintext in IndexedDB**: official academic records (including grades and feedback) are readable by anyone with access to the unlocked device profile | M | Single-user device; data minimization; no credentials stored in the browser; same posture as the 5.0.0 stores | Owner + Engineering | **5.0.6** (required security review of at-rest protection, with D-4/D-6) | No (same posture as the approved 5.0.0 stores) | **Requires the 5.0.6 security review; not accepted permanently** |
| R-501-08 | Unreadable-store recovery path | — | Acceptance test A passed (J57) | — | — | — | **Closed** |
| R-501-09 | Repository not pushed (Claude GitHub App lacks push access) | M | Verified git bundles delivered; owner pushes from the bundle | Owner | Now (outside engineering) | No | Owner action; not requested by the closure assignment |
| R-501-10 | Numeric defaults unsuitable | — | Approved by the owner (decision A) | — | — | — | **Closed** |
| R-501-11 | Cross-store links (v1 records → provider IDs) dangle after Canvas data is removed | L | Validators accept them; generic course label; nothing deleted; plans re-attach on reconnect | Engineering | — | No | Accepted (engineering) |
| R-501-12 | Interrupted syncs held the lease and stayed "running" (J48 root cause D2) | — | Fixed (lease renewal, cancellation, liveness probe); J56 | — | — | — | **Closed** |
| R-501-13 | Sync start not visible (J48 root cause D1) | — | Fixed; unit regression; J48/J56 | — | — | — | **Closed** |
| R-501-14 | "Remove all Canvas data" also deleted personal plans (found in acceptance test B) | — | Fixed; J58 | — | — | — | **Closed** |
| R-501-15 | Personal access tokens (if adopted, OD-501-07) cannot be scoped or revoked by NORTHSTAR | H if adopted | Not implemented; conditions defined (server-side seal, allowlist, BFF owner login) | Owner | Phase enabling the real connection | No (not implemented) | Owner (OD-501-07) |
| R-501-16 | The combined gzip budget cannot bind while CSS gzip is capped at 30 KiB | L | Documented (OD-501-08) | Owner | 5.0.6 | No | Owner (OD-501-08) |
