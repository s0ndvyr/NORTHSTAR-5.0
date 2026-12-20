# Handoff — application 5.0.6.7 (owner initiative 5.0.6.5, Theme Worlds, Visual Evolution & Interaction Engine)

The initiative was built as 5.0.6.6 and is delivered as **5.0.6.7** (D-5066-03): one fix found by GitHub qualification. The file name keeps 5.0.6.6, which the other documents link to.

Branch `development/5.0.6.5-theme-worlds-motion`, started from `16e5c6d` (5.0.6.5, frozen). The decision records are
D-5066-01 (5.0.6.4.1 closure) and D-5066-02 (identity). Budgets are unchanged (D-5065-01).

## 1. What changed

| Area | Summary | Detail |
| --- | --- | --- |
| Theme Worlds | Worlds now restyle materials, not just colours: backdrop composition, rail, top bar, cards and rim, navigation selection, primary fill, tinted insets and display type. Each of the seven worlds has its own identity; layout is identical across them | THEME-WORLDS-5.0.6.6.md |
| Motion | Gliding navigation selection; world reveal from the chosen card; rolling counters; press feedback. Reduced motion is respected throughout | MOTION-5.0.6.6.md |
| Dashboard | A glance row under the greeting: missing, overdue, due today, due this week. It uses the shared classification and each chip opens the matching Assignments view. Empty cards centre their message | — |
| Pages | Study Lab: five tabs on one row, rating buttons in the control material. Row and detail status selects use the control material; two of them had shown the browser's black default text on dark worlds | — |
| CSS | 74 dead declarations and 3 unreachable selectors removed; 348 colour reads moved to per-world aliases; 15 reads of undefined properties fixed; 3 uncontrolled `!important` removed. Two new guard rules: undefined custom properties, and `!important` outside reduced motion | CSS-AND-PERFORMANCE-5.0.6.6.md |
| Closure | 5.0.6.4.1 (application 5.0.6.5) is recorded as delivered, with its physical checks still pending | OWNER-DECISIONS D-5066-01 |

Not changed:
- Canvas integration, BFF, Worker and D1.
- Authentication, academic data model and persistence (no new storage keys).
- Dashboard Studio storage, assignment navigation and production.

AI and paid inference remain deferred.

## 2. Commits

| Commit | Content |
| --- | --- |
| `85ff5cf` | Version 5.0.6.6; 74 dead declarations removed; evidence tools |
| `9a2ced4` | World material system; 5.0.6.4.1 closure record |
| `eb412f3` | Per-world text aliases; undefined-property guard and fixes |
| `f06d8b5` | Motion engine, glance row, page polish, journeys J170–J174 |
| `cdcd7a3` | `!important` cleanup and guard; docs; performance evidence; preview branch trigger |
| `dd4be96` | 5.0.6.6 frozen after local qualification (never deployed) |
| (5.0.6.7 commits) | `.main` overflow clip (J156); J172 document-scroll regression; calendar journey locator; version 5.0.6.7; then the freeze and this record |

## 3. Qualification

| Run | Commit | Result |
| --- | --- | --- |
| Local `qualify.sh` (first attempt) | `cdcd7a3` | Interrupted by a container restart during the CSP browser pass. Not a test failure; re-run |
| Local `qualify.sh` (28 steps) | `cdcd7a3` (5.0.6.6) | All steps passed, exit 0 |
| GitHub run [50604399176](https://github.com/s0ndvyr/NORTHSTAR-5.0/actions/runs/50604399176) | `dd4be96` (5.0.6.6) | **Failed**, in all three browser passes. J156: document overflow 3 px, a real defect. Calendar agenda journey: a strict-mode match, depending on time of day (test fragility). Deploy skipped. Fixed in 5.0.6.7 (D-5066-03) |
| Local `qualify.sh` (28 steps) | **`7d3b5a1` (5.0.6.7)** | **ALL STEPS PASSED**, exit 0. Vitest 753/753; Worker 114/114 and journeys 12/12; browser 175 passed / 2 skipped, CSP 176 / 1, gate closed 173 / 4. Bundle: JavaScript 973.89 raw / 288.23 gzip; CSS 136.61 / 25.23; total gzip 313.46 KiB |
| GitHub run [50609512459](https://github.com/s0ndvyr/NORTHSTAR-5.0/actions/runs/50609512459) | **`087a8e7` (5.0.6.7, frozen)** | **Qualification passed**: 26/26; browser 175 passed / 2 skipped, CSP 176 / 1, gate closed 173 / 4; Worker journeys 12/12. Approval check passed. Approved by the owner. **Deployed 2026-12-20 15:19 UTC**: Cloudflare version `05efc712`, 25/25 live checks |

Details of the 5.0.6.6 run (5.0.6.7 matches it except where noted in the table):
- Vitest: 753/753.
- Worker: 114/114, plus 12/12 Worker journeys.
- Browser passes:
  - default build: 175 passed, 2 skipped;
  - CSP enforced: 176 passed, 1 skipped;
  - O-2 gate closed: 173 passed, 4 skipped.
- The skips are the existing environment-dependent journeys.
- The working tree was clean afterwards.

Final bundle (D-5065-01):
- JavaScript: 973.89 / 990 KiB raw, 288.23 / 294 KiB gzip.
- CSS: 136.59 / 140 KiB raw, 25.22 / 30 KiB gzip.
- Total gzip: 313.45 / 320 KiB.

New journeys J170–J174 (e2e/theme-worlds-motion.pw.mjs):
- world identity and layout invariance;
- previews and the reveal transition;
- the navigation mark;
- the glance row;
- counters, with and without reduced motion.

All seven worlds pass the WCAG AA contrast journey on every route.

## 4. Preview

The push of the freeze commit starts the "NORTHSTAR preview deploy" workflow. It runs qualification on GitHub, then the
deploy job waits in the `northstar-preview` environment for the owner's approval.

After approval it deploys only the `northstar-preview` Worker and its own D1 database, then runs the live checks:
- version 5.0.6.6 and commit identity;
- Worker identity;
- database isolation;
- owner-session marker.

Production (`northstar-505`, 5.0.5.6) is never touched by this workflow.

URL after approval: https://northstar-preview.s0ndvyr.workers.dev. **Deployed and verified (2026-12-20).**
- Deploy log: migrations "No migrations to apply"; BFF_SECRET and CREDENTIAL_KEY_G1 "already set; kept"; the owner passphrase hash was reinstalled from the GitHub environment secret (set at 15:19:25Z, and A-4h confirms the Worker uses it); 25/25 live checks, including A-2j (the page serves the deployed bundle).
- Independent browser check of the live preview: the badge reads `PREVIEW · 5.0.6.7 · 087a8e7` and health reports northstar-preview 5.0.6.7; the glance row and navigation mark are present; 11 pages load with no document overflow and no script errors; 7 distinct world previews; all 7 worlds can be selected, each with its own backdrop, and the choice survives a reload.
- Production `northstar-505` still reports 5.0.5.6.

## 5. Physical iPad verification (not performed; owner checklist)

Automated tests ran in headless Chromium and in emulated iPad viewports. None of the following has been verified on a
real iPad Pro:

1. Each world in Settings › Appearance and Worlds, in landscape and portrait. Does each feel distinct? Is text
   comfortable to read for a long session, especially in Ember (serif) and Liquid Glass?
2. Choosing a world: does it grow from the tapped card smoothly (Safari 18 View Transitions)?
3. Navigation: does the selection mark glide between items without lag in the Home Screen app and in Safari?
4. Marking an assignment missing: does the Missing number roll up smoothly?
5. Dashboard card drag and resize with a finger and with Apple Pencil (unchanged, but now drawn on new materials).
6. With Settings › Accessibility › Motion › Reduce Motion on, nothing should slide or scale. With Reduce
   Transparency on, Liquid Glass panels become nearly opaque.
7. Carried forward from 5.0.6.5:
   - signing in with the real passphrase;
   - re-entering the Canvas token (one saved before 2026-12-18 00:00 UTC cannot be read);
   - the Canvas app hand-off from "Open in NORTHSTAR".

No frame-rate claim (60 or 120 Hz) is made; that can only come from this device check.

## 6. Known limitations

- The rendering A/B shows no regression beyond measurement noise. Style recalculation is about 5–15% higher in
  Midnight and Frost (tens of ms at 4× throttling). Paint and compositing cost on iPad is unmeasured.
- 43 selectors still refine each other across files by design; merging them is left for each area's next restyle.
- Canvas Files (403) and Pages (404) remain accepted Canvas limitations (D-5063-01).
- Owner decision still open from 5.0.6.5: the production deploy workflow can still create new secrets when GitHub's
  secret listing comes back empty (the pattern fixed for preview in 5.0.6.5). It was not changed, because production
  workflow changes need approval.

## 7. Suggested next improvements

1. Route-level code splitting with offline pre-caching (audit D-4). This frees JavaScript budget for later visual work.
2. Per-area restyle passes that also merge the remaining refining selectors: course workspace tabs, Gradebook,
   Review Center.
3. User-tunable world options: accent variants per world and backdrop intensity, using the material tokens.
