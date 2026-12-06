# Phase 5.0.5 — Phase Tracker

Thirteen separate statuses (Addendum §13). A status is marked only with evidence. "—" means not applicable. **Gated** means it is blocked by an owner or external action.

| Status | Meaning |
|---|---|
| Implemented | Code committed on the branch |
| Automated tests passed | Unit tests and browser journeys in a qualified build |
| Local integration tested | Components exercised together locally (app + BFF + fixture, or app + Worker runtime) |
| Worker locally qualified | The `northstar-505` Worker passes its test suite in the local Cloudflare runtime |
| Real provider verified | Actual Workers AI inference on the owner's account, owner-authorized |
| Zero-spend account configuration verified | The owner-recorded verification of the Cloudflare account (Addendum §8) |
| Canvas authorization obtained | Written NSX-027 authorization recorded |
| Real Canvas connection verified | Owner-run connection and sync against the real account |
| Owner tested | Owner-reported testing |
| iPad Safari/PWA tested | On the physical iPad |
| Security reviewed | Review document completed for the build |
| Deployed | The Worker deployed with owner authorization |
| Formally accepted | Owner sign-off |

Status as of 2026-12-06: **work packages 3–6 complete locally; work packages 7–8 (security review, qualification, deployment guide) next**. "WP-6 commit" below is the commit that adds ASSISTANCE-PRACTICE-WORKSPACES-5.0.5.md.

| Work package | Impl. | Auto tests | Local integ. | Worker local | Real provider | Zero-spend verified | Canvas auth | Real Canvas | Owner tested | iPad | Security | Deployed | Accepted |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| WP-1 5.0.4 closure (docs) | Yes (`c3e3b5c`) | — | — | — | — | — | — | — | — | — | — | — | 5.0.4 closed |
| WP-2 Phase records, version 5.0.5, SEEK materials | Yes (`5bc8e2c`) | — | — | — | — | — | — | — | — | — | — | — | No |
| WP-3 5.0.5 Worker | Yes (`6643da9`, `e0878cd`) | Yes (qualify.sh `e0878cd`: ALL STEPS PASSED) | Yes (J99–J103: app + Worker + local D1 + simulated provider) | Yes (26 tests in workerd) | — | — | — | — | No | No | No (review in WP-7) | **No (not authorized)** | No |
| WP-4 Canvas (fixtures) and authorization | Yes (in the Worker, `6643da9`: modes off / simulated (local only) / canvas, NSX-027 gate, allowlist unchanged) | Yes (Worker tests "Canvas BFF in the Worker (AC-05)") | Yes (J99–J103, simulated provider, labelled) | Yes | — | — | **No (SEEK; request prepared)** | **No (gated)** | No | No | No | No | No |
| WP-5 AI foundation (registry, $0 policy, privacy, usage) | Yes (`195cd96`) | Yes (qualify.sh `195cd96`: ALL STEPS PASSED; Vitest 458; Worker 48 incl. 22 AI) | Partly (Worker AI routes in workerd with local D1 and a test-only fake model; no app UI yet, WP-6) | Yes (AI routes closed by default; ledger, cap, atomic reservation) | **No (gated: G-2, G-3, no qualified model, test authorization)** | **No (gated: owner)** | — | — | No | No | No | No | No |
| WP-6 Grounded assistance, practice, workspaces, dashboard | Yes (WP-6 commit) | Yes (Vitest 470; journeys J104–J107; full qualify.sh: see the WP-6 handoff) | Yes (J108: app + Worker AI routes in the local runtime) | Yes (J108) | **No (gated: no live AI)** | — | — | — | No | No | No (review in WP-7) | No | No |
| WP-7 Security, reliability, qualification | No | No | No | No | — | — | — | — | No | No | No | No | No |
| WP-8 Deployment and live-verification instructions | No | — | — | — | — | — | — | — | — | — | — | No | No |
