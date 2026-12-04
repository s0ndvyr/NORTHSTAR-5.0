# Phase 5.0.4 — Test Evidence Map

All evidence is from the development environment (Linux, Node 22, Chromium through Playwright 1.56.1) against the demo workspace and the **simulated** provider. It is not evidence of a real Canvas tenant (NSX-027) or of a physical iPad (the owner's checklist is not yet done).

## 1. Qualification

| Item | Value |
|---|---|
| Qualified commit | `a15a922cd78247e63b8d0f06f25c12c6a1c1fd8d` |
| Tree | `53fed23be0e5b2647dfea09870f08066cfe3b648` |
| Application version | **5.0.4.1** (printed by `qualify.sh`; its `version:status` step: frozen, matches) |
| Script | `bash apps/web/scripts/qualify.sh` (same steps as CI): Node 22 gate, clean tree, typecheck, architecture / persistence / scope guard, application version consistency, tooling self-test, dependency audit, Vitest, production build, bundle budget, Playwright on the default build, the CSP-enforced build and the O-2 gate-closed build, clean tree afterwards |
| Result | **ALL STEPS PASSED** |
| Log | [evidence/qualification-a15a922.log](evidence/qualification-a15a922.log) |
| Domain tests | 37 files, 394 tests passed |
| Browser journeys per build | default build 90 passed, 2 skipped; CSP-enforced build 91 passed, 1 skipped; O-2 gate-closed build 88 passed, 4 skipped (the skips are the journeys that do not apply to that build, as in CI); no failures, no flaky results |
| Bundle (budgets unchanged: JS 800 KiB raw / 250 KiB gzip, CSS 125 KiB raw, total gzip 300 KiB) | JavaScript 743.21 KiB raw / 218.13 KiB gzip; CSS 115.18 KiB raw / 21.10 KiB gzip; total gzip 239.22 KiB — all within budget |
| Production dependency audit | 0 vulnerabilities |

### Earlier qualification runs (kept, not hidden)

| Commit | Result | What happened |
|---|---|---|
| `57ec885` (5.0.4, frozen) | **FAILED** ([log](evidence/qualification-57ec885-FAILED.log)) | In all three builds the same five accessibility sweeps failed, all on the dashboard: Light theme contrast over the card gradient (4.1–4.49:1) and of the status chips; 24 px row links measured at 23.5 px while the cards' entry animation scaled them. Every other step passed; the tree stayed clean. Fixed in 5.0.4.1 (`c6afe77`) |
| `3884444` (5.0.4.1, frozen) | **Stopped by Claude** after about a minute; no result | Stopped on purpose to add gradient sampling to J86 first (`a15a922`, test only), so that the qualified commit contains the stronger journey. Not evidence of anything |

## 2. Domain tests added in 5.0.4 (Vitest)

| File | Tests | Covers |
|---|---|---|
| `dashboard-model.test.ts` | 24 | Registry (categories, search, settings validation); add / remove / move / resize / configure / duplicate; bounds; modes; duplicate is deep; create / rename / delete / reset / restore; snapshot limits; columns and spans; validation of stored, imported and restored data; export / import; persistence with read-back, backup recovery, failed-write honesty, other-tab revision |
| `dashboard-data.test.ts` | 12 | 5.0.1 freshness; WC-03 progress and "no data"; official vs completed by you; active planning; priority queue; recorded scores and Canvas's course grade; schedule, countdowns, exam readiness, reminders; custom metric building blocks |
| `calendar-event-adjustment.test.ts` | 4 | Adjustment shown with Canvas values beside it, no provider record changed, no duplicate; a real refresh keeps it; a later Canvas change to an adjusted field is flagged (with its negative control); clearing; official fields refused; export / restore / integrity with adjustments |
| `calendar-model.test.ts` | +1 | Every item has an editing path |
| Event validation (`academic-extensions`) | in existing files | `location`, `reminderMinutes` bounds |

## 3. Browser journeys added in 5.0.4 (Playwright)

| Journey | Proves |
|---|---|
| J78 | Live workspace data with its source, three modes, preview identity (version read from `package.json`); nothing stored before the first change; no academic records in the layout |
| J79 | Library: search, categories, previews, sizes, data sources; several independently configured instances; checklist |
| J80 | Move by buttons, keyboard and pointer drag; resize by menu and handle; unsupported sizes never offered; reload keeps the arrangement |
| J81 | Widget contents inert while customizing; remove with confirmation; Undo / Redo (buttons and keyboard) |
| J82 | Duplicate never changes the original; rename; create blank; delete and restore; reset and restore points; Save layout; last layout of a mode cannot be deleted |
| J83 | Modes never replace or edit a layout; each mode keeps its own |
| J84 | Unreadable data kept and downloadable; unknown widget kept as unavailable; invalid import refused; valid import sanitized; script text shown as text |
| J85 | A change in one tab is adopted by another |
| J86 ×4 | iPad 11" portrait (2 columns), 11" landscape (3), 12.9" landscape (4), 11" landscape Light: no sideways scrolling, 24 px targets, names, unique ids, AA contrast (solid and, since 5.0.4.1, over gradients) on the dashboard, library, layouts, display and settings |
| J87 | Demo event edited directly (title, duration, location, reminder, notes); same record, no copy; reminder reaches the Reminders widget; your own events deletable, demo events not |
| J88 | Simulated Canvas event: personal adjustment, Canvas values visible, survives a refresh, cleared with Use Canvas values; no delete |
| J89 | Deadline edited through its assignment; invalid adjustment refused with a reason |

## 4. Changed journeys (no assertion weakened)

| File | Change | Why |
|---|---|---|
| `accessibility.pw.mjs`, `csp.pw.mjs`, `service-worker.pw.mjs`, `workspaces.pw.mjs` | The dashboard heading expectation changed from the 5.0.3 heading to `/^Good (morning|afternoon|evening)!$/` | The dashboard was replaced (the assignment's reference design); the same element is still required |
| `dashboard.pw.mjs` J78 | Reads the version from `package.json` | 5.0.4 → 5.0.4.1 |
| `dashboard.pw.mjs` J86 | **Stronger:** text over gradients is now sampled; text covered by an open dialog is not sampled (each skip recorded as a test annotation) | The 5.0.4 chip contrast was missed by J86 |
| `calendar-model.test.ts` | The 5.0.3 test "personal events are editable; demo and Canvas events are read-only" is **replaced** by "every item has an editing pathway …", and the demo assertion in the 5.0.3 extensions test now expects an in-place edit. The new test asserts more: every item has an edit path, demo events are edited in place with the same id and origin and no copy, deadlines go through their assignment, and demo events still cannot be deleted | The owner's requirement reverses the old rule ("automatically populated calendar events could not be edited" — 5.0.4 assignment §14, from the 5.0.3 physical iPad review). Canvas events stay read-only and take an adjustment instead (calendar-event-adjustment tests) |
| `cross-workspace.test.ts` | "now" is the real clock instead of a pinned 2026-12-02 (assertions unchanged) | The demo data is dated relative to the real clock; the pinned date made the test pass only on that day (found when it failed on 2026-12-04) |
| `scripts/docs-5.0.1.test.mjs` | Checks the generated 5.0.4 authority matrix; the 5.0.3 copy must stay unchanged except for the rows 5.0.4 added | New matrix rows |
| `playwright.config.mjs` | `event-editing.pw.mjs` runs in the simulated-provider project | It needs the simulated provider |

## 5. Negative controls ([log](evidence/negative-controls-5.0.4.log))

Run on 2026-12-04 against the 5.0.4 code (`3936ad8`'s parent `66412d4`; the later 5.0.4.1 change is CSS only and does not touch these code paths). **12 of 12 caught.**

| Control | Defect injected | Caught by |
|---|---|---|
| NC-504-1 | Duplicated layout keeps the original's instance ids | "duplicates deeply …" |
| NC-504-2 | Unknown widget dropped | "keeps an unknown widget …" |
| NC-504-3 | Import replaces existing layouts | "exports layouts only … imports them as new layouts" |
| NC-504-4 | Unknown setting keys kept | "keeps only known, valid settings (untrusted input)" |
| NC-504-5 | Resize to an unsupported size | "moves, resizes (only to supported sizes) …" |
| NC-504-6 | Save overwrites another tab's newer revision | "refuses to overwrite a newer revision …" |
| NC-504-7 | Refresh erases overlays | 6 tests incl. "a refresh never erases the adjustment" |
| NC-504-8 | Canvas change to an adjusted field not flagged | "a refresh never erases the adjustment; … flagged" |
| NC-504-9 | Overlay accepts Canvas's official `title` | "official fields can never be written"; authority-matrix test |
| NC-504-10 | Adjusted title ignored | 2 adjustment tests |
| NC-504-11 (built bundle) | Canvas events deletable in the calendar | J88 |
| NC-504-12 (built bundle) | Widget contents not inert while customizing | J81 |

## 6. Old-build compatibility ([result](evidence/old-build-compat-result-5.0.4.txt))

The closed 5.0.3 build (`3279a7f`) loads, edits and saves 5.0.4 data without losing `location`, `reminderMinutes` or Canvas event adjustments. Two 5.0.3 functions do not work while an adjustment exists (integrity check; restoring a 5.0.4 export with adjustments) — recorded as R-504-03 and Request B.

## 7. Not covered by automation

Safari on iPadOS, real touch and Apple Pencil, VoiceOver, iPadOS text size, system Reduce Motion, real offline (owner checklist); real Canvas (NSX-027).
