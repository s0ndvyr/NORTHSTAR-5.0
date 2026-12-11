# NORTHSTAR 5.0.6.1 — Testing and qualification evidence

Every number below comes from a run on the commit named. Nothing was tested against real Canvas or on a physical iPad in this phase. Browser journeys run at iPad sizes in Chromium.

## Full local qualification

Command: `bash apps/web/scripts/qualify.sh` on a clean tree.

Result line: `RESULT: ALL STEPS PASSED for commit 19b50f553a8a2f64a4afbb99ac3ef10f998cb1ef tree 80ab88f6aedda116e39c8437655e88716c62945f`.

| Step | Result |
|---|---|
| Typecheck, architecture guard (101 source files, 18 persistent names), version ledger (5.0.6 recorded), tooling self-test, dependency audit | pass |
| Unit tests | **698 / 698** |
| Bundle | JS raw **904.71 / 925**, JS gzip **265.36 / 272**, CSS raw **134.76 / 135**, CSS gzip **24.10 / 30**, total gzip **289.45 / 300** KiB (D-5061-01) |
| Browser, default build | **136 passed, 2 skipped** (CSP journey without a policy; O-2 closed-gate journey) |
| Browser, CSP build | **137 passed, 1 skipped** |
| Browser, O-2 gate closed | **134 passed, 4 skipped** |
| Worker tests | **108 / 108**; migrations, dry-run deploy |
| Worker journeys | **12 passed** |

The skips run only in another build; they are the same skips as at 5.0.5.7.

The first full run on `c09ca29` failed two tests that hard-coded old assumptions. Both were fixed in `19b50f5`, and no product code changed:
- the J131 course-id check assumed the id was the last URL segment;
- a Worker test expected version `5.0.5.7`.

## GitHub

The preview deploy workflow is bound to the 5.0.5.7 branch, so the qualification-only workflow was started manually on this branch (it deploys nothing). [Run 48845132182](https://github.com/s0ndvyr/NORTHSTAR-5.0/actions/runs/48845132182) on `d998655` finished with **success**. `d998655` has the same application code as `19b50f5`; only documentation was added.

## New tests

| Test | Covers |
|---|---|
| `src/domain/appearance-store.test.ts` (18) | Valid parse; rejections; dropped invalid parts with problems; unknown fields kept and written back; future schema read-only; edits; ordering (pinned, order, natural); move within pin group, ends, hidden ids kept; migration from `northstar-theme` without writing; save, read-back, legacy key in step; unreadable kept aside; partly invalid kept aside; future never overwritten; another tab adopted; failed write restored; preferences of missing courses kept; no storage |
| `src/diagnostics/instrumentation.test.ts` (1) | Route templates keep course tab names and never ids |
| J142 | Six tabs, identity, `aria-current`, scoped Work (no other course), deep link + reload, back/forward, `/courses/:id` redirect, unknown tab redirect, missing course safe, global tools reachable |
| J143 | Switcher keeps the tab; pin from workspace and page; Pinned section; Arrange persists across reload; unpin; stored shape; academic workspace byte-identical |
| J144 | Colour and icon by course id; survive archive and restore and reload; theme migration from `northstar-theme`; legacy key in step; tone on the card |
| J144b | Unreadable appearance store kept aside; app works; first save keeps the copy |
| J145 | Five Settings groups and every 5.0.5.7 capability; theme in both keys |
| J146 | Visiting every new screen and using pin and colour leaves the academic workspace and dashboard store byte-identical |

## Changed tests (navigation only; assertions kept)

- **J50** opens the Overview tab for the official record and the Materials tab for course content.
- **J124 and J126** read the version from `package.json`.
- **J131** reads the course id from the second segment.
- **Worker diagnostics** reads the Worker package version.
- **Bundle-budget tests** reflect D-5061-01, including the now-binding 300 KiB total.

## Protected journeys

J78–J98 (Dashboard Studio), the provider and Canvas journeys J47–J51, J111–J116 and J132–J141, and every other existing journey passed in all three builds.

## Compatibility with the accepted 5.0.5.7

Script and result: `evidence/compat-5.0.5.7-check.cjs`, `evidence/compat-5.0.5.7-result.json`.

1. 5.0.6 (`20310fa`) wrote data: a pin, a colour and the Light theme.
2. The 5.0.5.7 build (`f1a47c1`) was opened on the same origin:
   - title "NORTHSTAR 5.0.5.7"; theme `light`; no recovery or warning banner;
   - 10 dashboard cards, 4 courses, the course hub opened;
   - academic workspace, dashboard store and appearance store left byte-identical.
3. Back on 5.0.6: the pinned course was first and the theme was still Light.
