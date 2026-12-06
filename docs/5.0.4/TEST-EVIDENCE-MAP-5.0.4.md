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

## 8. 5.0.4.2 — Layout management (application version 5.0.4.2)

Same environment and limits as above (Chromium in the development container, demo workspace and simulated provider; not Safari on iPadOS, not real Canvas).

### 8.1 Qualification

| Item | Value |
|---|---|
| Qualified commit | `96d946b533f9a4d8fb77f0d8870acc907fc06fbf` (5.0.4.2 frozen) |
| Tree | `3fbe8cea04dec79da06d0d70d95192a55293e30d` |
| Result | **ALL STEPS PASSED** ([log](evidence/qualification-96d946b.log)) |
| Domain tests | 38 files, 420 tests passed |
| Browser journeys per build | 102 journeys per build, no failures: default build 100 passed, 2 skipped; CSP-enforced build 101 passed, 1 skipped; O-2 gate-closed build 98 passed, 4 skipped (the skips are by design, depend on the build, and are the same as in 5.0.4.1, which had 92 journeys) |
| Bundle (budgets unchanged) | JavaScript 769.53 / 800 KiB raw, 225.72 / 250 KiB gzip; CSS 122.68 / 125 KiB raw, 22.18 / 30 KiB gzip; total 247.90 / 300 KiB gzip |
| Production dependency audit | 0 vulnerabilities (development advisories: 0 too) |

### 8.2 Domain tests added (`src/domain/dashboard-layouts.test.ts`, 26 tests)

Starters (distinct; Everyday has the 5.0.4 cards and sizes; every starter leaves no empty cells at 2, 3 and 4 columns; a 5.0.4-order Everyday is kept and Reset to Default adds the new default beside it); using a starter; unsaved changes (only the copy changes; returning to the saved arrangement clears them); Save (restore point); Save as new (independent copy, original reverted, unique names, limit); Discard (restore point); checklist ticks never create unsaved changes; persistence round-trip and tampered drafts (untrusted input); export / import / duplicate never carry unsaved changes; Reset to starter; Reset to Default (all plans); empty layouts and New layout sources; moving a layout to another mode (each mode keeps one); replacement (position and size kept, including when the new card's default differs; adapted sizes; shared settings carried; refusals; Discard reverts); grid gaps; size suggestion; the 40-card limit.

### 8.3 Browser journeys added (`e2e/layouts.pw.mjs`)

| Journey | Covers |
|---|---|
| J90 | Save disabled until a change; Unsaved badge; Save as new (name, original unchanged); Save; Discard from the unsaved bar (Keep them, then Discard changes); reload keeps the active layout and its arrangement; Duplicate, Rename with a new mode, mode filter, search (case-insensitive, no match), Delete (Cancel, then Delete); reload |
| J90b | 23 layouts: count, active first, search, mode filter, scrolling to and opening the last row, no sideways scrolling; at 24: New layout disabled with the explanation |
| J91 | The three starters: each opens in its mode with live data and no unavailable card; distinct sets; customize Study and Save as new "My study"; the starter is untouched; a saved, customized Everyday plus "Use the Everyday starter" adds "Everyday 2" and keeps the student's version; reload |
| J92 | Reset to Default from another mode (Cancel changes nothing; confirm shows the default, no layout added); with unsaved changes (message, restore point); after customizing and saving the default ("Everyday 2" added; customized layout and other modes unchanged); reload |
| J93 | Empty layout: empty state in and out of customizing; Add your first card; four cards added without closing the library; no empty grid cells at 3 columns; resize, replace, remove; Save; reload; other layouts unchanged |
| J94 | Replace keeps position and box (measured relative to the grid) and every other card; refusals (current card, single-use card); a large card stays large when the new card's default is medium; adapted size announced and applied; Undo / Redo; focus on the new card; replacing an unavailable card; the restore point keeps the replaced unknown card |
| J95 | A 40-card layout at 820×1180, 1180×820, 1024×1366, 1366×1024 and 390×844: column count, no sideways scrolling, 160 px rows and 16 px gaps, no card content spilling sideways; Add card and Duplicate disabled at 40; a 30-step drag across the grid with long tasks recorded (none in 4 of 4 runs; the assertion is < 200 ms) |
| J96 | Touch (`hasTouch`, CDP touch events) and pen (CDP mouse events with `pointerType: "pen"`): the page reports a coarse pointer; 40 px grips and card buttons, 44 px menu rows, no target under 24 px; tap opens and outside tap closes the menu; a 4–5 px wobble is a tap; finger drag reorders; pen drag reorders and resizes; tap Replace; the recorded pointer types include "touch" and "pen" |
| J97 | Reduced motion: control (the menu animates without the preference); with it, the menu, sheet and backdrop do not animate and cards have no animation or transition; editing still works |
| J98 | Keyboard: menu button semantics (`aria-haspopup`, `aria-expanded`); ↓ opens on the first item; End, wrap-around, Escape returns focus; Enter on Move earlier moves the card, keeps focus on its menu button and announces it; Ctrl+S saves and announces; Tab stays inside a sheet; Escape returns focus to the opener; the layout library by keyboard |

### 8.4 Changed journeys (no assertion removed or weakened)

The 5.0.4 editor's side panel (tabs "Add widgets", "Layouts", "Display") and the row of buttons on each card were replaced by a toolbar, sheets and a card menu. The journeys were moved to the new controls; each keeps its assertions, and most gained some.

| Journey | Change |
|---|---|
| helpers | `customize` waits for the "Customizing" toolbar instead of the old panel heading. `waitSaved` reads the save indicator's state (`data-state="saved"`) instead of its text, because a stored layout with unsaved changes now reads "Unsaved changes · kept on this device". Card actions go through the card menu. Shared by both files (`e2e/dashboard-helpers.mjs`) |
| J78 | Move through the card menu; **added:** the unsaved status text, and the no-academic-records check repeated after Save |
| J79 | "Add widgets" tab → Add card sheet; "Search widgets" → "Search cards"; "No widgets match" → "No cards match"; card settings via the menu. **Added:** the library stays open and lists what was added; the unsaved bar; Save from the bar; reload after Save; the saved store holds the note and checklist with no unsaved changes |
| J80 | Size select → the menu's size radios (same options asserted, plus the checked one). **Added:** Save, reload, stored layout has no unsaved changes |
| J81 | Display tab → Display sheet; wording "widget" → "card"; Remove via the menu |
| J82 | Duplicate, rename, create, delete and restore through the layout library; "blank" → Empty layout ("“Minimal” is empty"). The old "Reset … / Before reset / Restore" and "Save layout / Saved by you" steps became 5.0.4.2's equivalents: Reset to the starter (shown as unsaved changes), Discard (the arrangement returns), **Show** the discarded version (it comes back), Save, and **Show** the previous saved version (the arrangement returns). Each still asserts the arrangement before and after, so a restore point that did not restore would still fail |
| J83 | Helpers only |
| J84 | Layouts tab → Layouts sheet. The unknown card is injected after Save into the **saved** layout (asserted to have no unsaved changes), so the injection cannot be hidden by a draft. Wording "widget" → "card". The kept-settings check now covers the saved and unsaved copies, and Save. The import count is read from the library list. **Added:** an imported unsaved change is ignored |
| J85 | Helpers; **added:** Save in the second tab is adopted by the first |
| J86 | 4 surfaces → 10 (toolbar, card menu, add card, replace card, layout library, new layout, Save as new, display, card settings, unsaved bar). Two harness fixes: contrast-sample markers are cleared between surfaces (the second surface's measurement found the first surface's markers: a strict-mode error, not a pass), and text covered by an open menu or a sheet's backdrop is not pixel-sampled. That matches the existing rule for text under an open dialog; each skip is recorded as an annotation |
| J47 (provider.pw.mjs) | **Pre-existing defect, not caused by 5.0.4.2:** the fixture's "Lab Section" is tomorrow at 19:00; weeks start on Sunday, so on Saturdays it is in next week's view. J47 failed on Saturday 2026-12-05 on the untouched 5.0.4.1 build too (reproduced in a worktree of `13ce01b`). J47 now moves to the next week on Saturdays; the assertion is unchanged |

**Emulation note (J96):** after a DevTools-protocol touch drag, Chromium swallows the click of the next tap. A plain test element with none of the app's code shows the same thing (reproduced during development), so J96 sends one neutral tap on the heading after its touch drags. This is a property of the emulation and says nothing about Safari on iPadOS; device behaviour is iPad check 28.

### 8.5 Defects the new journeys found in the first 5.0.4.2 draft (fixed before qualification)

| Found by | Defect | Fix |
|---|---|---|
| J78–J98 | A card menu opened just after a scroll (bringing the button into view; on iPad, the end of a momentum scroll) was closed at once by that scroll event | The menu closes on scroll only when its button actually moved (`MenuButton.tsx`) |
| J86 | Library cards already on the layout were dimmed (opacity .72): their text fell to 2.79–4.36:1 | Marked with a dashed border instead |
| J98 | After "Move earlier" from a card menu, focus jumped to the drag handle instead of returning to the menu button (the WAI-ARIA pattern) | Focus returns to the card's menu button; arrow-key moves keep focus on the handle |
| Rollback check (§8.7) | A layout limit of 48 would lose layouts on rollback to 5.0.4.1 | Limit kept at 24 |

### 8.6 Negative controls ([log](evidence/negative-controls-5.0.4.2.log))

**12 of 12 caught.** NC-5042-2 was not caught at first: replacement silently using the new card's default size. Every test replacement had used a card whose default equalled the kept size. The unit test and J94 were strengthened, and the rerun caught it; the first result is kept in the log.

| Control | Defect injected | Caught by |
|---|---|---|
| NC-5042-1 | Replace moves the new card to the end | 3 unit tests (and J94) |
| NC-5042-2 | Replace ignores the replaced card's size | "keeps the position and size …" (after strengthening) |
| NC-5042-3 | Save as new leaves the changes on the original | "Save as new makes an independent layout …" |
| NC-5042-4 | Save keeps no restore point | "Save writes the changes … restore point" |
| NC-5042-5 | Discard keeps no restore point | 2 tests |
| NC-5042-6 | A checklist tick creates unsaved changes | "personal content ticked inside a card …" |
| NC-5042-7 | Reset to Default overwrites the customized default | 2 tests |
| NC-5042-8 | Stored unsaved changes not validated | "unsaved changes survive a reload … untrusted input" |
| NC-5042-9 | Export includes unsaved changes | "export contains saved layouts only …" |
| NC-5042-10 | Returning to the saved arrangement still counts as unsaved | "customizing changes only the unsaved copy …" |
| NC-5042-11 (built bundle) | Dimmed library cards | J86, all 4 viewports and themes |
| NC-5042-12 (built bundle) | Menu closes on any scroll | 19 of 22 dashboard journeys |

### 8.7 Rollback to 5.0.4.1 ([result](evidence/old-build-compat-result-5.0.4.2.txt))

A 5.0.4.2 store with 24 layouts, starter tags and unsaved changes was written through the real 5.0.4.2 storage code. It was then loaded, edited and saved by the **untouched 5.0.4.1 code** (worktree of `13ce01b`) and read back by 5.0.4.2. All 24 layouts were kept. 5.0.4.1 shows the saved arrangements; its first save drops the unsaved changes and starter tags; its backup copy holds the 5.0.4.2 text; 5.0.4.2 reads 5.0.4.1's save with no problem. An earlier run with a limit of 48 showed 6 layouts silently dropped, so the limit was kept at 24.

### 8.8 Not covered by automation

Safari on iPadOS, real finger and Apple Pencil on the new controls, VoiceOver's reading of the card menu and sheets, iPadOS text size, the system Reduce Motion setting, the look and feel (iPad checks 3, 6, 8–11, 14, 21–30); real Canvas (NSX-027).


## 9. Closure preparation (2026-12-05): reconciliation and owner testing

- **Reconciliation:** each 5.0.4.2 qualification claim was checked against the committed logs in [QUALIFICATION-EVIDENCE-RECONCILIATION-5.0.4.md](QUALIFICATION-EVIDENCE-RECONCILIATION-5.0.4.md). All were confirmed. Two notes: each build has 102 journeys with 100 / 101 / 98 passing (the skips are by design), and the negative-control log names no commit. No test was rerun.
- **Owner-reported testing:** [OWNER-TESTING-RECORD-5.0.4.md](OWNER-TESTING-RECORD-5.0.4.md). This is the owner's own testing on their Codespaces preview of 5.0.4.2, with Apple Pencil, and found no dashboard defects. It is not automated evidence, and no per-check results were supplied.
