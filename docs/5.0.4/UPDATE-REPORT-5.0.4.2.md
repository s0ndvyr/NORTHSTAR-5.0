# NORTHSTAR 5.0.4.2 — Completion Report: Layout Management & Dashboard Customization

**Application version 5.0.4.2** (Development preview) · **Qualified build `96d946b533f9a4d8fb77f0d8870acc907fc06fbf`** · **Handoff commit: the documentation commit directly on top of it** (same application code; `npm run version:status` confirms) · Branch `claude/northstar-5-0-1-impl-re525z` · Date 2026-12-05.

> **Later status (2026-12-05, closure preparation):** the owner has since reported testing 5.0.4.2 (no dashboard defects), approved decision A and accepted decision B; the phase awaits formal sign-off. See [PHASE-5.0.4-CLOSURE-REPORT.md](PHASE-5.0.4-CLOSURE-REPORT.md). The report below is unchanged from the handoff.

**Status: implemented, automatically tested and qualified. Not deployed, not pushed, not verified on a physical iPad, not verified against real Canvas, not accepted by the owner.** Phase 5.0.4 stays open (Request C).

## 1. Summary

The dashboard editor is now much easier to use, and layouts can be managed:

- **Named layouts that change only when you say so.** Customizing records *unsaved changes*. These are kept on the device (they survive a reload) and shown by an **Unsaved** badge. **Save**, **Save as new…** (a name and a mode) or **Discard…** decide what happens to them. Save and Discard each keep a restore point.
- **A layout library** (Layouts button): every layout with a small picture, badges and details; search; a mode filter; Open, Rename (name and mode), Duplicate, Export, Delete (with confirmation and Restore); New layout (empty, a starter, or a copy); versions; import and export.
- **Three starter layouts:** Everyday (the default), Study session, Exam preparation. They are distinct, show live workspace data only, and are extensible (one array).
- **Reset to Default:** shows the original NORTHSTAR default and never deletes or changes a saved layout. If the default was customized, it adds a fresh copy. It always confirms.
- **A real empty layout** with an empty state that tells you what to do.
- **Card replacement:** a ⇄ button and a menu item on every card. The library says in advance whether the card keeps its size or which size it becomes; the position is kept, nothing else moves, and it can be undone.
- **A cleaner editor:** a toolbar instead of a side panel, one ⋯ menu per card instead of a row of buttons, a card library that stays open while adding and suggests the size that fills the grid, finger-sized controls on touch screens, and smoother dragging.

The full specification is [LAYOUT-MANAGEMENT-5.0.4.2.md](LAYOUT-MANAGEMENT-5.0.4.2.md).

## 2. Files and components changed

Application code (13 files; nothing outside the dashboard and the shared sheet; **no change** to the academic store, Canvas / provider code, the server, the allowlist, Settings or other workspaces: empty diff):

| File | Change |
|---|---|
| `src/domain/dashboard-model.ts` | Layout model: unsaved changes, Save / Save as new / Discard, starters (`LAYOUT_PRESETS`), Reset to Default, empty / starter / copy creation, mode change, grid-gap model, size suggestion, replacement; validation of the new optional fields; gap-free Everyday and Study order |
| `src/workspaces/dashboard/DashboardStudio.tsx` | Header, editing toolbar, unsaved bar, Save as new, empty state, card menu and Replace, performance (frame-throttled drag, memoized cards) |
| `src/workspaces/dashboard/LayoutLibrary.tsx` (new) | Layout library |
| `src/workspaces/dashboard/CardPicker.tsx` (new) | Card library (add and replace) |
| `src/workspaces/dashboard/MenuButton.tsx` (new) | Accessible menu button |
| `src/workspaces/dashboard/CustomizePanel.tsx` | Now only the Display sheet, card settings and the unreadable-data notice |
| `src/workspaces/shared.tsx` | Sheet: wide variant; no re-focus when the page behind re-renders |
| `src/dashboard-504.css` | 5.0.4.2 styles |
| `package.json`, `package-lock.json`, `release/app-versions.json` | 5.0.4.2 |

Tests: `src/domain/dashboard-layouts.test.ts` (new, 26 tests); `e2e/layouts.pw.mjs` (new, J90–J98); `e2e/dashboard-helpers.mjs` (new); `e2e/dashboard.pw.mjs` (J78–J86 moved to the new editor); `e2e/provider.pw.mjs` (J47 weekday fix).

Documents (`docs/5.0.4/`): new LAYOUT-MANAGEMENT-5.0.4.2.md and this report. Updated: README, phase tracker, risk register, requirements register, test evidence map (§8), persistence document (§8), owner decision register (§5), iPad checklist (now for 5.0.4.2; 30 checks). Evidence: the qualification log, negative controls and rollback check. The root README is also updated.

## 3. Version and commits

| Item | Value |
|---|---|
| Application version | **5.0.4.2**: package.json; recorded and **frozen** in the ledger; shown in the title, top bar, sidebar, Settings, service-worker cache, archive manifest and JSON backup (all derived from package.json, as before) |
| Implementation | `0e3c49e` (layout management), `8e9d8cd` (24-layout limit for rollback safety; stronger replacement tests; evidence) |
| Qualified build | `96d946b533f9a4d8fb77f0d8870acc907fc06fbf` (version frozen), tree `3fbe8cea04dec79da06d0d70d95192a55293e30d` |
| Handoff | the documentation commit on top (see the handoff's COMMIT-AND-TREE.txt) |
| Branch and history | Same branch; new commits only; nothing rewritten |

## 4. Automated test results

- **Domain tests (Vitest):** 38 files, **420 tests passed** (26 new for 5.0.4.2).
- **Browser journeys (Playwright, production build):** 102 journeys per build, no failures: default build 100 passed, 2 skipped; CSP-enforced build 101 passed, 1 skipped; O-2 gate-closed build 98 passed, 4 skipped (the skips are by design, depend on the build, and are the same as in 5.0.4.1, which had 92 journeys). Of these, 22 are dashboard journeys: J78–J86 moved to the new editor (no assertion removed or weakened; see the evidence map §8.4 for each change), and J90–J98 are new.
- **Negative controls:** **12 of 12 caught** (NC-5042-1..12). One, NC-5042-2 (replacement ignoring the card's size), was missed at first; the tests were strengthened and the first result is kept in the log.
- **Rollback check** against the untouched 5.0.4.1 code: no saved layout lost (§7).
- **Pre-existing defect fixed:** J47 failed on Saturdays because of its date assumption. It failed the same way on the untouched 5.0.4.1 build (checked), so it was not caused by 5.0.4.2.

## 5. TypeScript and build

`tsc -b`: no errors. Production build: success. Bundle (budgets unchanged; the figures are from the qualification): JavaScript 769.53 / 800 KiB raw, 225.72 / 250 KiB gzip; CSS 122.68 / 125 KiB raw, 22.18 / 30 KiB gzip; total 247.90 / 300 KiB gzip. Architecture guard (colours from tokens, persistence names): passed. Production dependency audit: 0 vulnerabilities (development advisories: 0 too).

## 6. Browser and interaction qualification

`qualify.sh` on a clean tree at `96d946b`: **ALL STEPS PASSED** ([log](evidence/qualification-96d946b.log)). It covers typecheck, the architecture guard, version consistency, tooling self-test, audit, Vitest, the build, the bundle budget, and Playwright on the default build, the CSP-enforced build and the O-2 gate-closed build, with a clean tree afterwards.

What the browser journeys establish (Chromium, demo workspace, simulated provider):

- **iPad sizes:** 11-inch portrait (2 columns), 11-inch landscape (3), 12.9-inch landscape (4), and 13-inch portrait. Phone (390 px) is checked too. No sideways scrolling, 160 px rows kept with 40 cards, no card content spilling (J86, J95).
- **Accessibility on every editor surface:** named controls, 24 px targets, unique ids, WCAG AA contrast in both themes, including text over gradients (J86).
- **Touch and pen:** Chromium input emulation with real touch and pen pointer events (J96). Coarse-pointer sizes (40 px controls, 44 px menu rows), taps versus drags, reorder and resize by finger and pen.
- **Keyboard:** card menus, sheets and Save, with focus returned correctly (J98).
- **Reduced motion:** menus, sheets and cards do not animate (J97).
- **Responsiveness:** a drag across 40 cards with no long main-thread task, in 4 of 4 runs (J95).

**Not established by automation:** Safari on iPadOS, a real finger and Apple Pencil, VoiceOver, iPadOS text size, the system Reduce Motion setting, and the look and feel. These are the owner's iPad checks (3, 6, 8–11, 14, 21–30).

## 7. Limitations, defects and risks

- **Rollback to 5.0.4.1** keeps every saved layout but drops **unsaved changes** and the **starter tag** on 5.0.4.1's first save (R-504-09). Save or Discard first. Because of this check, the layout limit stayed at **24**: a limit of 48 would have lost layouts silently on rollback.
- **Layouts are per device and browser** (unchanged, R-504-04). Unsaved changes are also per device.
- A student whose **Everyday still has the 5.0.4 card order** gets "Everyday 2" from Reset to Default, because the order no longer matches the default. Their layout is kept (R-504-11).
- **Physical iPad verification not done** (R-504-01, R-504-10). **Real Canvas not verified** (NSX-027): 5.0.4.2 changes nothing on the Canvas side.
- **Emulation note:** in Chromium's touch emulation the tap after a touch drag loses its click (a plain test element shows the same). J96 works around it with one neutral tap, and iPad check 28 covers the device.
- **No known open defect** in the 5.0.4.2 code. The defects the new journeys found in the first draft are fixed and listed in the evidence map §8.5: the menu closing on a late scroll event, dimmed library cards failing contrast, and focus after a menu move.

## 8. Codespaces instructions

1. Upload the handoff zip to the Codespace and follow **CODESPACE-UPDATE.md** in it. It uses the same safe import script as before, which verifies the commit and tree, never force-updates and never pushes.
2. Then:
   ```
   cd /workspaces/NORTHSTAR-2.0/apps/web
   npm ci
   npm run version:status          # version 5.0.4.2 … ledger: frozen, matches
   npm run build
   npm run preview:simulated -- --host 0.0.0.0
   ```
   Stop any running preview first. Open port 4173 (keep it Private). The top bar should read `PREVIEW · 5.0.4.2 · <handoff commit>`.
3. Try it: **Customize** → change something → note **Unsaved** → **Save** or **Save as new…**; **Layouts** for the library, starters and **Reset to Default…**; a card's **⇄** to replace it; **Layouts › New layout › Empty layout**.
4. The [iPad checklist](IPAD-MANUAL-VERIFICATION-CHECKLIST-5.0.4.md) lists the device checks (30; none performed yet).

## 9. Existing functionality preserved

- **Academic data, Canvas integration, Settings and the other workspaces** are untouched (empty diff outside the dashboard and the shared sheet). Their journeys all pass in the qualification. Canvas announcements remain link-only, there is no new Canvas API call, and the allowlist is unchanged.
- **Existing dashboards** are read as they are (schema 1, optional fields, no migration). Every 5.0.4 dashboard capability is kept: cards, data, modes, settings, autosave, undo / redo, restore points, recovery, import / export and other-tab safety (J78–J86).
- The frozen **NORTHSTAR 4.4** application was not changed.

## 10. Status, kept separate

| Status | 5.0.4.2 |
|---|---|
| **Implemented** | Yes: all of §1, committed on the branch |
| **Automatically tested** | Yes: 420 domain tests; 22 dashboard journeys and the full suite in the qualification; 12 of 12 negative controls |
| **Locally tested** | Yes: Claude ran the production build in the development container (Chromium, iPad-size windows, demo workspace and simulated provider) and reviewed screenshots during development. Not a physical device |
| **Browser-tested** | Yes, in Chromium only (Playwright, including touch and pen emulation). Not Safari on iPadOS |
| **Deployed** | **No.** No hosted preview exists; nothing was pushed (Request D) |
| **Real Canvas verified** | **No** (NSX-027); not affected by this update |
| **Physical iPad verified** | **No:** owner checklist pending; Claude cannot do this |
| **Owner-verified / accepted** | **No:** awaiting the owner (Request C) |

No owner decision was made or assumed. Requests A–D remain open (OWNER-DECISION-REGISTER-5.0.4.md).
