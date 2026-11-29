# Phase 5.0.0 — Product & Architecture Foundation: Closure Record

**Phase 5.0.0 is CLOSED (2026-11-29).** The formal completion-gate review (`PHASE-5.0.0-COMPLETION-REGISTER.md` §6) passed on all 10 criteria.

| | |
|---|---|
| Qualifying commit | `c9ea27fb0f6219ddf60f0bfa9050b81a27d3e0f7` |
| Qualifying tree | `e217e1de094cbd0bfa3cb8488faa6df13d898c6c` |
| Branch | `northstar-5.0.0-development` |
| Qualification | A-1 run 2: owner, GitHub Codespace, 2026-11-29T06:44:48Z–06:50:12Z. `RESULT: ALL STEPS PASSED for commit c9ea27f… tree e217e1d…` |
| Evidence | `evidence/A-1-run-2-qualification-c9ea27f.log`, byte for byte as returned. SHA-256 `62a06d69d5b97805c1afb90f1403bb02251790df8a557094357a804d3fd23655` (355 lines) |
| Closure commit | The commit that adds this record. It changes only files under `docs/` (§3) |
| Phase 5.0.1 | **Not started.** It starts only on the owner's instruction. Provider work also needs the written authorization NSX-027 |

## 1. History of the gate

| Date | Event |
|---|---|
| 2026-11-28 | All 11 owner decisions approved and recorded (decision packet §1) |
| 2026-11-29 | **A-1 run 1** on `e17c252` **failed**: J34 reduced motion and J25 service-worker update, in both suites. It also ran on Node 24, and the clean-tree check tripped on `tsconfig.tsbuildinfo` |
| 2026-11-29 | Remediated in `c97374d`: two product defects and two qualification-environment defects, each with regression tests and a reproduction (register §5 PV-5..PV-7); records in `742420f`; guide fix in `c9ea27f` |
| 2026-11-29 | **A-1 run 2** on `c9ea27f` **passed**. The log was reviewed (§2) |
| 2026-11-29 | The closure review found and closed one register inconsistency (NS-MIG-004, legacy part; §5). Gate review passed; phase closed |

## 2. Independent review of the A-1 run 2 log

Each item was checked against the log and, where possible, against the repository at `c9ea27f`, independently of the log.

| What the gate requires | Log | Independent check | Verdict |
|---|---|---|---|
| Exact commit, tree and branch | Lines 2–4 and 353–355: `c9ea27f…`, `e217e1d…`, `northstar-5.0.0-development` | `git rev-parse c9ea27f^{tree}` = `e217e1d…` | Pass |
| Node 22, as CI | Line 5: `v22.23.4`; precondition PASS (lines 9–11). No switch was needed | CI: `node-version: "22"`; `.nvmrc` = 22 | Pass |
| Generated outputs ignored; clean tree before | Lines 13–25: all 7 outputs ignored; 0 changed paths | — | Pass |
| npm as CI | Line 29: `npm 11.6.2` | CI step `npm install --global npm@11.6.2` | Pass |
| `npm ci` from the lockfile | Line 35: 104 packages | The lockfile has 154 entries, 50 of which are platform builds for other systems: 154 − 50 = 104 on linux-x64-glibc | Pass |
| `tsc -b` | Lines 38–44 PASS | — | Pass |
| Architecture guard | Line 52: "Architecture check passed over 20 source files (15 domain), 7 persistent names." | Identical to the local run and to the quoted register text | Pass |
| Tooling self-test | Lines 55–84: 26/26 | 26 cases in `scripts/test-qualify-lib.sh` | Pass |
| Production audit | Line 88: 0 vulnerabilities (development audit also 0, line 92) | — | Pass |
| Real Vitest | Lines 101–122: Vitest **4.1.12**, **17 files, 146 tests** | The lockfile pins vitest 4.1.12. The per-file counts sum to 146 and match the evidence map file for file | Pass |
| Vite production build | Lines 134–142: vite **6.4.6**, 2008 modules | The lockfile pins vite 6.4.6 | Pass |
| Bundle budget | Lines 151–156: JS 549.62/650 KiB raw, 164.35/200 gzip; CSS 94.92/100 raw, 17.61/30 gzip; total 181.96/230 gzip | — | Pass (CSS margin 5.08 KiB: R-04, watch) |
| Playwright as pinned, with system dependencies | Line 160: `@playwright/test@1.56.1`; line 171: `npx playwright install --with-deps chromium` | As in CI | Pass |
| Default build browser suite | Lines 222–272: 46 tests; **45 passed, 1 skipped**. The skip is #9 `csp.pw.mjs`, the CSP journey | The only skip in the suite is the conditional in `e2e/csp.pw.mjs:7`, which skips without a policy by design. There is no `.only` or `.fixme`, and no retries are configured | Pass |
| CSP-enforced build | Line 286: `index.html` 1.24 kB (0.92 kB without the policy), so the meta CSP is present | — | Pass |
| CSP-enforced browser suite | Lines 295–344: **46 passed, 0 skipped**, including J24 (CSP) | — | Pass |
| Real reduced-motion behaviour | #8 passed in both suites with the real framer-motion 12.43.0 | It failed in run 1; fixed in `c97374d` | Pass |
| Service-worker update, real build | #10, #11, #12 passed in both suites | It failed in run 1; fixed in `c97374d` | Pass |
| Preview identity names the commit | #46 passed, with `NORTHSTAR_EXPECT_COMMIT` set by `qualify.sh` | — | Pass |
| Clean tree after | Lines 347–350: 0 changed paths | — | Pass |
| Overall | 18 `=== PASS` lines (3 preconditions + 15 steps), 0 `=== FAIL` lines; RESULT line 355 | `qualify.sh` at `c9ea27f` has 18 precondition and step calls | **A-1 satisfied** |

**Not claimed:**
- No GitHub Actions run exists for `c9ea27f`, because pushing is the owner's choice. A-1 is the owner-approved equivalent: the same commands, in the same order, with the real libraries.
- No physical-iPad or manual assistive-technology result exists; both are deferred to 5.0.6 by D-6.
- Nothing was pushed or deployed.

## 3. The closure commit cannot change what was qualified

The closure commit adds and edits only files under `docs/`. These subtrees are identical in the qualifying commit and the closure commit (verified after committing; the values are at `c9ea27f`):

| Path | Tree / blob |
|---|---|
| `apps/` | `fe4d3bbd01dc89e01edbfcbefceb73410372cbab` |
| `.github/` | `f8f7a59895e935df2a91496d8335ef0936b03d84` |
| `.devcontainer/` | `df5f5785265c1f8b85c3eebdd2967addc4382d4a` |
| `scripts/` (legacy runtime) | `9536223d9185ac81838a0a5af755c2176a493e2e` |
| `index.html` (legacy) | `5ab3c9f194ac55dc0054f887182be73e10909f0e` |
| `.gitignore` | `ab07b6999b7958ab5f3e53fc8e936146eed4bd7c` |

`git diff --name-only c9ea27f <closure commit>` lists only `docs/` paths. The application, the CI workflow, the devcontainer, the qualification scripts and the frozen 4.4 application are therefore exactly what A-1 qualified.

## 4. Owner decisions and deferrals: re-checked at closure

Every decision appears with the approved status, the authorization date 2026-11-28 and its disposition in the decision packet §1 and the register §3. The contracts, architecture, ADR, risk register and checklists agree with it.

| ID | Recorded disposition | Owning phase of the deferred part (entry criterion) |
|---|---|---|
| O-2 | Deferred. Not executed; no stored data modified | 5.0.2 |
| NSX-029 | Protocol accepted; archive/restore deferred | 5.0.2 |
| WC-03 | Implemented and verified (J43, Vitest) | — |
| WC-04 | Deferred. No deletion, by design | 5.0.3 |
| WC-05 | Implemented and verified (J44, Vitest) | — |
| D-2 | Accepted | — |
| D-4 | Deferred: host, headers, and CSP default-on (clarified at closure) | 5.0.6 |
| D-5 | Accepted | — |
| ADR-0001 | Accepted | — |
| NSX-028 | 4.4 frozen and unchanged (enforced by the legacy check) | 5.0.6 (retirement) |
| D-6 | Deferred: checklists A (15) and B (11) **not done** | 5.0.6 |

**Clarification at closure.** The approved D-4 disposition says "5.0.0 keeps the build-only meta CSP". Making the CSP default-on in production builds is therefore part of the deployment decision. It is listed explicitly under 5.0.6 in the decision packet §3. The CSP itself is verified: J24 passed with the real libraries.

## 5. Finding at the closure review (disclosed, closed)

**The gap.**
- NS-MIG-004 still read "In progress (legacy)", while its closing evidence was listed only as A-1.
- NS-DATA-006 pointed the legacy lifecycle at NS-MIG-004, so no row actually closed the legacy call-site lifecycle.
- Closing on A-1 alone would have closed that part on paper.

**How it was closed, without changing a legacy file and without changing the qualified application.**
- `SOURCE-TREE-AND-PERSISTENCE-INVENTORY.md` §10 traces all 90 legacy storage call sites, in 8 files, to their keys with writers, readers, deleters and retention.
- `tooling/check-legacy-persistence-lifecycle.py` enforces it. It fails on an untraced call site, a wrong citation, or any legacy file changed since `71dced0`. All three negative controls fail as expected.

**Recorded, not changed** (inputs to the 5.0.6 legacy decision):
- assignment drafts and document-studio data are never deleted;
- two keys are write-only;
- the StudentVUE localStorage writer has no runtime caller.

## 6. Carried forward (not 5.0.0 work, not described as done)

| Phase | Entry criteria |
|---|---|
| 5.0.1 | Needs the owner's instruction to start and the NSX-027 written authorization before any provider work (R-22) |
| 5.0.2 | O-2 migration authorization and T-M5..T-M15 in CI; NSX-029 binary attachment archive/restore and cross-store atomicity (R-07); NS-DATA-008 schema split and personal `completed` state; NS-DATA-004 schema-change gaps |
| 5.0.3 | WC-04 course archive/hide with the no-orphan rule |
| 5.0.6 | D-4 host, response headers (R-11) and CSP default-on; D-6 checklists A and B on a physical iPad (R-19, R-20, NS-OFF-002 measurement); NSX-028 legacy retirement decision, using inventory §10 |

**Advisory.** The CSS bundle has a 5.08 KiB margin under its 100 KiB budget (R-04). Later phases that add styles should expect to tighten CSS rather than raise the budget.
