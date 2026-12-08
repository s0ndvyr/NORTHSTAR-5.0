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

Status as of 2026-12-06: **work packages 1–8 complete as far as Claude can take them locally.** Everything still open is gated on the owner: deployment, the zero-spend verification, live model tests, NSX-027, owner and iPad testing, and acceptance.

| Work package | Impl. | Auto tests | Local integ. | Worker local | Real provider | Zero-spend verified | Canvas auth | Real Canvas | Owner tested | iPad | Security | Deployed | Accepted |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| WP-1 5.0.4 closure (docs) | Yes (`c3e3b5c`) | — | — | — | — | — | — | — | — | — | — | — | 5.0.4 closed |
| WP-2 Phase records, version 5.0.5, SEEK materials | Yes (`5bc8e2c`) | — | — | — | — | — | — | — | — | — | — | — | No |
| WP-3 5.0.5 Worker | Yes (`6643da9`, `e0878cd`; review fixes `8599812`) | Yes (qualify.sh `e0878cd`, and again on `8599812`: ALL STEPS PASSED) | Yes (J99–J103: app + Worker + local D1 + simulated provider) | Yes (26 tests in workerd at WP-3; 51 Worker tests in total on `8599812`) | — | — | — | — | No | No | Yes (SECURITY-AND-PRIVACY-REVIEW-5.0.5.md; SR-01 fixed) | **No (not authorized)** | No |
| WP-4 Canvas (fixtures) and authorization | Yes (in the Worker, `6643da9`: modes off / simulated (local only) / canvas, NSX-027 gate, allowlist unchanged) | Yes (Worker tests "Canvas BFF in the Worker (AC-05)") | Yes (J99–J103, simulated provider, labelled) | Yes | — | — | **No (SEEK; request prepared)** | **No (gated)** | No | No | Yes (review: allowlist and 4.4 Worker unchanged since `c3e3b5c`) | No | No |
| WP-5 AI foundation (registry, $0 policy, privacy, usage) | Yes (`195cd96`; review fixes `8599812`) | Yes (qualify.sh `195cd96`: ALL STEPS PASSED; Vitest 458; Worker 48 incl. 22 AI) | Yes (Worker AI routes in workerd with local D1 and a test-only fake model; the app UI in WP-6, J108) | Yes (AI routes closed by default; ledger, cap, atomic reservation) | **No (gated: G-2, G-3, no qualified model, test authorization)** | **No (gated: owner)** | — | — | No | No | Yes (review; SR-02, SR-03 fixed) | No | No |
| WP-6 Grounded assistance, practice, workspaces, dashboard | Yes (`f36bf3d`; contrast fix `3fdc77e`) | Yes (qualify.sh `3fdc77e`: ALL STEPS PASSED; Vitest 470; journeys J104–J107. The first run on `f36bf3d` **failed** on light-theme contrast 3.01:1, fixed in `3fdc77e`) | Yes (J108: app + Worker AI routes in the local runtime) | Yes (J108) | **No (gated: no live AI)** | — | — | — | No | No | Yes (review) | No | No |
| WP-7 Security, reliability, qualification | Yes (`8599812`: SR-01–SR-04 fixed with tests) | Yes (qualify.sh `8599812`: ALL STEPS PASSED; Worker 51) | Yes (J99–J103, J108) | Yes (51 tests in workerd) | — | — | — | — | No | No | Yes (SECURITY-AND-PRIVACY-REVIEW-5.0.5.md: Claude's documented review, not an independent audit) | No | No |
| WP-8 Deployment and live-verification instructions | Yes (LIVE-VERIFICATION-AND-DEPLOYMENT-GUIDE-5.0.5.md, `8599812`; **not run**) | — | — | — | — | — | — | — | — | — | — | **No (not authorized)** | No |
| 5.0.5.1 Stage A release (identity, configuration, D1) | Yes (`803e18a`–`63412d6`) | Yes (qualify.sh `63412d6`: ALL STEPS PASSED; evidence/QUALIFICATION-5.0.5.1-63412d6.md. `61cfd2c` **failed** one date-dependent test, fixed in `63412d6`) | Yes | Yes (54) | — | — | — | — | No | No | Yes (review unchanged) | **No: deploy approved and attempted 2026-12-07; static-file upload refused in Claude's environment (RELEASE-5.0.5.2.md §3)**. D1 created, migrations applied | No |
| 5.0.5.2 Server status, development backend | Yes (`ab16147`, test fix `985989e`; RELEASE-5.0.5.2.md) | Yes (qualify.sh `985989e`: ALL STEPS PASSED; Vitest 480; Worker 56. `ab16147` **failed** one stale-literal Worker test) | Yes (development backend through Vite; browser, emulated iPad Pro 11) | Yes | — | — | — | — | No | No | Development isolation tested (loopback-only backend, no `--remote`, no CORS) | **Pending the owner's Codespace deploy** | No |
| 5.0.5 iPad-first workflow (GitHub Actions qualification and deployment; Codespace without terminal) | Yes (`0ecc434`, `468e096`; IPAD-FIRST-WORKFLOW-5.0.5.md) | Yes (Worker 64 incl. 8 deployment-guard tests; web 480; version 5.0.5.2 fingerprint unchanged). GitHub runner: see the commit's checks | Yes (Codespace start script and Codespaces-secret sign-in run in Claude's container; not in a real Codespace) | Yes | — | — | — | — | No | No | Deploy only after qualification and the owner's environment approval (checked, fails closed); configuration guard; read-only D1 check; other Workers compared | **Gated: owner sets up the GitHub environment `northstar-505` and its token secret** | No |
| 5.0.5.3 Canvas integration completion (audit; PKCE; refresh outage safety; confirmed revocation; scheduled sync; Gradebook freshness; Stage D deploy path) | Yes (`095fe77`; CANVAS-INTEGRATION-AUDIT-5.0.5.3.md) | Yes, locally: web 500 tests incl. 20 new; Worker 72 incl. 6 new; journeys J109, J110 and extended J47, J54; negative controls fail on the old code. GitHub: see evidence/GITHUB-ACTIONS-5.0.5.3.md | Yes (app + BFF + simulated tenant) | Yes | — | — | **No: NSX-027 not obtained** (CANVAS-CONNECTION-OWNER-GUIDE-5.0.5.3.md, Part A) | **No (gated)** | No | No | Yes (audit §6; tokens and secret never reach the browser or logs; tests) | **No: 5.0.5.3 not deployed; needs qualification and the owner's approval** | No |

### 5.0.5.3 status (the six separate statuses the assignment asks for)

| Status | State |
|---|---|
| Code complete | **Yes**, within the authorized read-only scope, for everything that does not need institutional credentials |
| Automated tests passed | **Yes locally**; GitHub Actions result in evidence/GITHUB-ACTIONS-5.0.5.3.md |
| Institutional authorization complete | **No**: NSX-027 and the developer key are not obtained |
| Production connection verified | **No**: production is Stage A (Canvas off) |
| Real academic sync verified | **No**: never contacted a real Canvas tenant |
| iPad acceptance passed | **No**: only the owner can test the physical iPad |
