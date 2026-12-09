# Phase 5.0.4: Qualification Evidence Reconciliation (5.0.4.2)

This document checks each automated-qualification claim in the 5.0.4.2 handoff against the evidence files committed in the repository. **No test was rerun for this reconciliation.** Every figure below is read from the committed logs.

## 1. The qualification log

| Item | Value |
|---|---|
| File | `evidence/qualification-96d946b.log`, committed in `7e9093e`. SHA-256 `7f9213cf10ac006c0f5c26785b1855f61ecfa0195b18e105d7028905b9817141`. Byte-identical to the log `qualify.sh` wrote in the development environment (`apps/web/qualification-96d946b.log`, which Git ignores) |
| Header | commit `96d946b533f9a4d8fb77f0d8870acc907fc06fbf`, tree `3fbe8cea04dec79da06d0d70d95192a55293e30d`, app version `5.0.4.2`, branch `claude/northstar-5-0-1-impl-re525z`, Node v22.23.5, npm 11.6.2, Linux x86_64, `codespace: no`, started `2026-12-05T01:53:15Z` |
| Precondition | "Working tree is clean: no tracked change and no untracked file": **PASS** at the start; "Working tree is still clean after qualification": **PASS** at the end |
| Final line | `RESULT: ALL STEPS PASSED for commit 96d946b533f9a4d8fb77f0d8870acc907fc06fbf tree 3fbe8cea04dec79da06d0d70d95192a55293e30d` |
| Where it ran | Claude's development container (`qualify.sh`, the same steps as the CI workflow). **No GitHub Actions run exists**, because nothing was pushed (owner instruction) |

## 2. Each claim against the evidence

| Claim in the 5.0.4.2 handoff | Evidence (log line) | Verdict |
|---|---|---|
| Vitest: 38 files, 420 tests passed | L114 `Test Files  38 passed (38)`; L115 `Tests  420 passed (420)` | **Confirmed** |
| Browser journeys: 102 per build, no failures | Default build: L320–321 `2 skipped`, `100 passed`. CSP-enforced build: L449–450 `1 skipped`, `101 passed`. O-2 gate-closed build: L578–579 `4 skipped`, `98 passed`. No `failed` or `flaky` line in any run | **Confirmed, with a precision note.** Each build enumerates 102 journeys and **none failed**. Passed counts are 100 / 101 / 98; the skips depend on the build by design (the CSP journey needs the policy; the O-2 build has no upgrade path). The skip counts are the same as 5.0.4.1 (`evidence/qualification-a15a922.log`: 2 / 1 / 4 with 92 journeys) |
| TypeScript passed | L39–45 `Typecheck (tsc -b)` … `PASS`; `tsc -b` runs again inside each of the three builds | **Confirmed** |
| Production build passed | L121–136 `Production build (tsc -b && vite build)` … `PASS`; the CSP and O-2 builds also pass (L324–339, L453–468) | **Confirmed** |
| Architecture guard passed | L53 `Architecture check passed over 65 source files (44 domain), 8 server files, 13 persistent names.`; L54 `PASS` | **Confirmed** |
| Dependency audit: zero vulnerabilities | L96–99 production audit `found 0 vulnerabilities`, `PASS`; L101–102 development advisories (report only) `found 0 vulnerabilities` | **Confirmed** |
| Bundle budgets passed | L144–149: JavaScript raw 769.53 / 800 KiB; JavaScript gzip 225.72 / 250 KiB; CSS raw 122.68 / 125 KiB; CSS gzip 22.18 / 30 KiB; total gzip 247.90 / 300 KiB; `Production bundle budgets passed.` | **Confirmed.** CSS raw has 2.32 KiB headroom (R-503-03, monitored) |
| Negative controls: 12 / 12 caught | `evidence/negative-controls-5.0.4.2.log`: NC-5042-1..12, `Result: 12 of 12 caught` | **Confirmed, with a provenance note.** This is a **separate run** from `qualify.sh` (run 2026-12-05 in the development environment). Each defect was injected alone and then reverted. NC-5042-2 was **not caught** at first; the test was strengthened, and the first result is kept in the log. The log names "the 5.0.4.2 code" but **no commit hash** (gap, §4) |
| Qualified application commit `96d946b…` | Log header and RESULT line; `git rev-parse 96d946b^{tree}` = `3fbe8ce…` | **Confirmed** |
| Version 5.0.4.2 frozen | Log header `app version: 5.0.4.2`; at `7e9093e`: `npm run version:status` → `version 5.0.4.2 fingerprint sha256:4f46c2a2…9328 ledger: frozen, matches` (rechecked 2026-12-05 for this reconciliation; read-only) | **Confirmed** |

## 3. The handoff commit compared with the qualified commit

`7e9093e` (the handoff) is the only commit on top of `96d946b`, and it changes documentation only. `git diff --stat 96d946b 7e9093e -- . ':!docs' ':!README.md'` is empty. The application that was qualified is therefore the application in the handoff.

## 4. Kinds of verification, kept separate

| Kind | What it is | Status for 5.0.4.2 |
|---|---|---|
| **Automated qualification** | `qualify.sh` on a clean tree: typecheck, architecture guard, version check, tooling self-test, audit, Vitest, three production builds, bundle budgets, Playwright on each build | **Passed** (§1–§2) |
| **Simulated browser and device testing** | Playwright Chromium at iPad and phone sizes, with touch and pen **emulation** (J96) and reduced motion requested by the browser (J97). Canvas data comes from the **simulated provider**, labelled "Simulated provider (not Canvas)" | **Passed** within qualification. This is **not** Safari on iPadOS, a real finger or Pencil, or real Canvas |
| **Owner-reported physical testing** | The owner on their Codespaces preview, with Apple Pencil | **Reported working, no defects**. Overall statement only; not item by item (OWNER-TESTING-RECORD-5.0.4.md) |
| **Real Canvas verification** | Against a real Canvas tenant | **Not done, and not part of 5.0.4.2's qualification.** Blocked by NSX-027. No Canvas server code or allowlist changed in Phase 5.0.4: `git diff --stat 3279a7f 96d946b -- apps/web/server apps/web/src/domain/canvas-resources.ts` is empty |

## 5. Gaps in the automated evidence

- The negative-control log does not record the commit it ran against. It is a development-time run, not part of `qualify.sh`.
- There is no CI (GitHub Actions) evidence, because nothing was pushed.
- The project has no lint step (none in `package.json` or `qualify.sh`), so none is claimed.
- The rollback check to 5.0.3 (`evidence/old-build-compat-result-5.0.4.txt`) was run with the 5.0.4 code (`3936ad8`), not 5.0.4.2. Its relevance to 5.0.4.2 rests on the unchanged code paths shown in ROLLBACK-LIMITATION-AND-PROCEDURE-5.0.4.md §1.
