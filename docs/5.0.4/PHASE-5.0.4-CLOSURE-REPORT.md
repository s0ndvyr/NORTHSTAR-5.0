# Phase 5.0.4 — Final Report (for owner review)

**Status: implemented and qualified; awaiting owner review. The phase is NOT closed** — closure is the owner's decision (Request C). Application version **5.0.4.1**. Nothing was pushed, deployed or released.

## 1. Repository

| Item | Value |
|---|---|
| Repository / branch | `s0ndvyr/northstar-2.0`, branch `claude/northstar-5-0-1-impl-re525z` — **local only, not pushed** |
| Baseline | 5.0.3 formally closed: `3279a7f` (closure documents), qualified 5.0.3 build `3172c0f`. The 5.0.3 history is intact; no 5.0.3 document changed |
| 5.0.4 commits | `6f87bc2` open 5.0.4, CSS page transition · `877ae4a` Dashboard Studio domain · `ab8ef1a` event editing domain · `66412d4` Dashboard Studio and event editing UI, J78–J89 · `3936ad8` negative controls, compatibility, adjustment export test · `57ec885` freeze 5.0.4 (**qualification failed**) · `c6afe77` fix 5.0.4.1 · `3884444` freeze 5.0.4.1 · `a15a922` J86 gradient sampling (test only) · documentation commit (this report) |
| Qualified commit | `a15a922cd78247e63b8d0f06f25c12c6a1c1fd8d` (tree `53fed23be0e5b2647dfea09870f08066cfe3b648`) |
| Files touched | Only `apps/web/` and `docs/` (`git diff 3279a7f..HEAD`); the frozen NORTHSTAR 4.4 application is unchanged |

## 2. Implementation summary

- **Dashboard Studio** replaces the fixed dashboard, following the owner's reference design: greeting, modes, layout picker, Customize panel with Save layout / Duplicate / Done, widget library with search, categories and previews, layout columns (automatic / 2 / 3 / 4), sidebar "‹version› • Preview". 28 widgets in Academic, Calendar, Tasks, Visual, Text, Lists, Time and Custom (no-code Custom Metric). Every move or resize has a non-drag alternative; widget contents are inert while customizing; autosave with read-back verification and an honest status; undo / redo; restore points; recovery of unreadable data; validated export / import. (DASHBOARD-STUDIO-SPECIFICATION.md, WIDGET-CATALOGUE-5.0.4.md)
- **Universal calendar event editing** (mandatory): every event has an editing path. Demo and your events: title, date, start, end, duration, location, notes, reminder. Canvas events: a personal adjustment (NORTHSTAR overlay) that never changes Canvas, keeps Canvas's values beside yours, survives refreshes, is flagged when Canvas later changes an adjusted field, and can be cleared. Deadlines: through their assignment. (CALENDAR-EVENT-EDITING-SPECIFICATION.md)
- **Not implemented:** official Canvas writes — no authorized write API exists; Request A explains what it would take.
- **Bundle headroom:** framer-motion removed (126 KiB raw); the page transition is CSS.

## 3. Qualification

| Item | Value |
|---|---|
| Result | **ALL STEPS PASSED** ([log](evidence/qualification-a15a922.log)) |
| Domain tests | 37 files, 394 tests passed |
| Browser journeys | default build 90 passed, 2 skipped; CSP-enforced build 91 passed, 1 skipped; O-2 gate-closed build 88 passed, 4 skipped (the skips are the journeys that do not apply to that build, as in CI); no failures, no flaky results |
| Bundle | JavaScript 743.21 KiB raw / 218.13 KiB gzip; CSS 115.18 KiB raw / 21.10 KiB gzip; total gzip 239.22 KiB — all within budget |
| Negative controls | 12 of 12 caught (10 domain, 2 in the built bundle) — [log](evidence/negative-controls-5.0.4.log) |
| Old-build compatibility | The closed 5.0.3 build keeps all 5.0.4 data; two 5.0.3 functions do not work while event adjustments exist — [result](evidence/old-build-compat-result-5.0.4.txt), Request B |
| Earlier run | `57ec885` (5.0.4) **failed**: five dashboard accessibility sweeps in all three builds — [log](evidence/qualification-57ec885-FAILED.log); fixed in 5.0.4.1. A run of `3884444` was stopped by Claude before any result to strengthen J86 first |

## 4. Version identity

| Surface | Shows |
|---|---|
| `apps/web/package.json`, lockfile, ledger | **5.0.4.1**, frozen, fingerprint matches (`npm run version:status`) |
| Top bar / title / Settings | `PREVIEW · 5.0.4.1 · <commit7>` / `NORTHSTAR 5.0.4.1 · Preview <commit7>` / `NORTHSTAR 5.0.4.1 · Development preview` (preview-identity journey) |
| Sidebar | `5.0.4.1 • Preview` (J78) |
| History | 5.0.4 frozen at `57ec885`, failed qualification, never delivered. Next application change: **5.0.4.2** |

## 5. Deployment

**No hosted 5.0.4 / 5.0.4.1 preview exists.** Nothing was pushed: the branch and its commits exist only in the development environment and in the handoff bundle. The owner runs the build privately in their Codespace from the handoff (iPad checklist, Part A). Publishing the branch needs the owner's authorization (Request D). No production deployment; NORTHSTAR 4.4 untouched.

## 6. Verification boundaries

| Verified | Not verified |
|---|---|
| Automated: unit tests, browser journeys in Chromium at iPad sizes (both themes), three production builds, negative controls, old-build compatibility | **Physical iPad** (Safari, touch, Apple Pencil, VoiceOver, text size, Reduce Motion, offline) — owner checklist, not performed by Claude |
| Simulated Canvas provider (labelled as not Canvas everywhere) | **Real Canvas** — NSX-027; the Canvas allowlist and server code are unchanged |
| Locally run production build (screenshots during development) | Hosted preview — none exists |

## 7. Outstanding issues

1. Owner requests A (Canvas writes), B (rollback limitation), C (closure), D (hosted preview) — OWNER-DECISION-REGISTER-5.0.4.md.
2. Physical iPad checklist (20 checks) — not yet performed.
3. Open risks: R-504-01..06 (new), R-503-02 (NSX-027), R-503-03 (bundle, improved), R-503-11 (route-transition input loss: cause removed, awaiting confirmation), R-503-14 (local data not encrypted; 5.0.6 security review), R-503-15 (in-memory BFF sessions) — RISK-REGISTER-5.0.4.md.
4. Final visual refinement — deferred to 5.0.6 by the assignment.
5. Pre-existing documentation inconsistency (reported, not changed): `docs/5.0.1/README.md` still says "Awaiting the owner's formal closure approval", while `docs/5.0.2/PHASE-5.0.2-ENTRY-ASSESSMENT.md` §2 records that the owner approved 5.0.1's formal closure. The 5.0.1 record was left as it is; correcting it is the owner's call.

## 8. Phase status

See PHASE-TRACKER-5.0.4.md. Implemented: yes. Automated tests: passed. Locally tested: yes. Deployed to preview: **no**. Real Canvas verified: **no**. Physical iPad verified: **no (owner)**. **Closure: pending owner decision.**
