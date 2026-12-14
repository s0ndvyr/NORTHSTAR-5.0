# NORTHSTAR 5.0.6.2 — Qualification evidence

## 1. Local qualification

`bash apps/web/scripts/qualify.sh` from a clean tree (log `apps/web/qualification-aa00371.log`, ignored by Git).

| Run | Commit | Result |
|---|---|---|
| First | `7726d51` | **Failed** one step: browser qualification of the O-2 verification build (J150, J153, J156; 143 passed, 4 skipped). Every other step passed. |
| Final | `aa00371ae75e74357341c291637490e997613300` (tree `fb456318…`), finished 2026-12-14 17:28 UTC | **ALL STEPS PASSED (26 of 26)**; the working tree was clean before and after |

The first run's failures were two real defects, fixed in `aa00371` (MOTION-FOUNDATION-5.0.6.2.md §4,
IPAD-AND-PWA-5.0.6.2.md §2): a notice above the content pushed the scroll area off-screen (the O-2 build always shows
one), and a dropped dashboard card's glide started 280 px from the finger (J150's distance bound had hidden it in the
default build). No test was weakened: J150 now asserts the exact start position, and J156 inserts a notice in every
build.

Final run, step by step:

| Step | Result |
|---|---|
| Node 22, ignored outputs, clean tree, npm installer, lockfile install | passed |
| Typecheck (`tsc -b`) | passed |
| Architecture, persistence-boundary and scope guard (incl. NS-UX-002) | passed |
| Application version consistency (5.0.6.1) | passed |
| Qualification tooling self-test; production dependency audit | passed |
| Domain tests (Vitest) | **709 passed** in 68 files |
| Production build; bundle budget | passed: JS 909.18 / 925 KiB raw, 267.02 / 272 KiB gzip; CSS 131.86 / 135 KiB raw, 23.74 / 30 KiB gzip; total 290.76 / 300 KiB gzip |
| Browser qualification, default build | **148 passed**, 2 skipped (the CSP journey, which needs the CSP build) |
| Worker: install, typecheck, audit, D1 migrations on an empty local database, dry-run bundle | passed (nothing uploaded) |
| Worker tests in the local Cloudflare runtime | **108 passed** in 6 files |
| Worker browser journeys (default build served by the Worker) | **12 passed** |
| CSP build; browser qualification with CSP enforced | **149 passed**, 1 skipped (J59, gate-closed only) |
| O-2 verification build; browser qualification with the gate closed | **146 passed**, 4 skipped (J59 runs here; the three `@o2` upgrade journeys and the CSP journey do not) |
| Working tree still clean | passed |

## 2. What the browser suites cover for this phase

- New: J147 (pinning), J148 (course colour contrast, both themes), J149–J152 (motion), J153–J157 (iPad and PWA): 12 tests (J148 runs once per theme).
- Changed on purpose: the accessibility reduced-motion check, J97 and J130 (reduced motion now asserts no movement plus a short fade, MOTION-FOUNDATION-5.0.6.2.md §3); the CSP unit test (self-hosted fonts by default).
- Unchanged and passing: Dashboard Studio J78–J98, course workspace J142–J146, the Canvas, simulated-provider, personal-token and Worker journeys, recovery acceptance, service worker, accessibility contrast and target size at iPad 11 and 12.9 in both orientations.
- Emulation only: Chromium at 1194×834 and 834×1194; safe-area insets set through CSS variables. **No physical iPad test was performed.**

## 3. Negative controls run in this phase

| Control | Result |
|---|---|
| Light course shades removed | J148 fails (blue icon 2.80:1) |
| Glide disabled inside `useFlip` | J150 fails (0 glides recorded) |
| Reduced-motion token block removed | J151 fails (tab panel animates 0.2 s); accessibility reduced-motion check fails |
| `useFlip` measuring from the page (the defect) | J150 fails (start 279.7 px off) |
| Colour migration with merged text colours (`14ae161`) | accessibility contrast and J86 fail on the "9+" badge (4.05:1) |

## 4. GitHub

| Run | Workflow | Commit | Result |
|---|---|---|---|
| [49348400239](https://github.com/s0ndvyr/NORTHSTAR-5.0/actions/runs/49348400239) | NORTHSTAR Web Qualification (`workflow_dispatch`, test-only, no deployment step) | `c7e82d9` (= `aa00371` code plus documentation) | **success**, 2026-12-14 17:29–17:48 UTC; every step passed: typecheck, guard, version, audit, domain tests, build, bundle budget, browser qualification (default, CSP enforced, O-2 gate closed), Worker install, typecheck, audit, migrations on a local database, dry-run bundle, runtime tests and browser journeys |

No deploy workflow ran: `northstar-505-deploy.yml` and `northstar-preview-deploy.yml` are bound to other branches and
their latest runs predate this phase.
