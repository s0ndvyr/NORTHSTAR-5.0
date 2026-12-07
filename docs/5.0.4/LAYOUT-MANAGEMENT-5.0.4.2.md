# NORTHSTAR 5.0.4.2 — Layout Management & Dashboard Customization

Application version **5.0.4.2** (Development preview), built on 5.0.4.1 (Dashboard Studio). This update makes the dashboard editor much easier to use. It adds named layouts with Save / Save as new / Discard, a layout library, three starter layouts, Reset to Default, a real empty layout, and contextual card replacement. It **extends** the 5.0.4 Dashboard Studio: it does not replace it, and there is no second layout system. Cards, data selectors, the grid, modes, the store, autosave, undo and recovery are the 5.0.4 ones.

What did **not** change: academic data and its store, Canvas integration and the Canvas bridge (no new API call, no allowlist change, announcements still link-only), Settings, the other workspaces, and the frozen NORTHSTAR 4.4 application. Nothing was pushed or deployed.

## 1. The model: a saved layout and its unsaved changes

A layout keeps its **saved arrangement** (columns and cards). While you customize, your changes become the layout's **unsaved changes** (`draft`). The saved arrangement is not touched until you choose:

| Action | Result |
|---|---|
| **Save** (toolbar, or ⌘S / Ctrl+S while customizing) | The unsaved changes become the layout. The previous saved version is kept as a restore point ("Previous saved version") |
| **Save as new…** | A new layout with a name you give (and a mode) gets what the dashboard shows now; it is switched to. The original goes back to its saved arrangement, unchanged |
| **Discard…** (asks first) | Back to the saved arrangement. The discarded changes are kept as a restore point ("Discarded unsaved changes") |
| Nothing (Done, reload, close the tab) | The unsaved changes stay on this device (autosaved as before), marked **Unsaved** next to the Layout picker. Outside customizing, a bar offers Save, Save as new and Discard |

Personal content you change **inside** a card outside customizing (ticking a checklist item) belongs to the card, not to the arrangement. It reaches both the saved card and its unsaved copy, and never creates unsaved changes. Undo / Redo cover every edit, including Save as new and Reset.

Implementation: `dashboard-model.ts` (`editDraft`, `workingLayout`, `saveLayoutChanges`, `saveLayoutAs`, `discardLayoutChanges`, `updateCardContent`). Every existing card operation (add, remove, move, resize, configure, duplicate, columns) is applied to the working copy through `editDraft`, so no operation was duplicated.

## 2. The layout library (Layouts button, always on the dashboard)

One sheet holds everything about layouts:

- **Your layouts (N of 24):** each row shows a small picture of the arrangement, the name, badges (In use, Unsaved changes, mode, Starter), the number of cards, the columns and when it was saved. Actions are **Open**, **Rename** (name and mode), **Duplicate** (copies the saved layout), **Export** and **Delete** (asks first; the last layout of a mode cannot be deleted). The layout in use is listed first, then the most recently changed. **Search** (accent- and case-insensitive) and the **Show layouts for** filter (All modes / Normal / Study / Exam Prep) keep a long list navigable. The sheet scrolls; the page never scrolls sideways.
- **New layout:** a name; **Start from** an *Empty layout*, one of the *starters*, or a *Copy of the current layout* (including its unsaved changes); a mode. It is saved and shown immediately. An empty layout opens in customizing.
- **Reset to Default…** (§4).
- **Starter layouts** (§3).
- **Versions of the layout in use:** *Reset to the … starter* (shown as unsaved changes, so Save keeps it and Discard undoes it), and the restore points (Previous saved version, Discarded unsaved changes, and the 5.0.4 kinds). **Show** puts a version on screen as unsaved changes; it never overwrites the saved layout by itself.
- **Deleted layouts:** **Restore**.
- **Unreadable saved data** (5.0.4, unchanged) and **Export / Import** (exports contain saved layouts only, never unsaved changes or academic records; imported files are validated as untrusted input; an imported draft is ignored).

The Layout picker in the dashboard header switches between the layouts of the current mode in one tap, as before.

**Limit: 24 layouts**, the same as 5.0.4.1, kept on purpose. 5.0.4.1 reads only the first 24 layouts, without a warning, and its next save drops the rest. A higher limit would therefore lose saved layouts if the owner rolled back. This was checked against the untouched 5.0.4.1 code; see §9. At the limit, New layout, Save as new and Duplicate are disabled with an explanation; nothing is deleted to make room.

## 3. Three starter layouts

| Starter | Mode | Cards (size) | For |
|---|---|---|---|
| **Everyday** (the NORTHSTAR default) | Normal | Upcoming Schedule (M), Progress Ring (M), Priority Queue (M), Mini Calendar (M), Coursework Status (W), Academic Overview (W), Course Overview (L), Today (S), Quick Links (S), Reminders (S) | The day at a glance |
| **Study session** | Study | Dashboard Message (W), Countdown to the next deadline (S), Upcoming Work (M), Priority Queue (M), Upcoming Schedule, today (M), Study Queue (S), Workload (W), Resources (M), Personal Checklist "Study plan" (M) | One focused study block |
| **Exam preparation** | Exam Prep | Exam Readiness (L), Countdown to the next exam (S), Study Queue (S), Personal Checklist "Revision tasks" (M), Milestones (M), Deadlines (M), Upcoming Schedule, week (M), Course Overview (M), Note "Exam notes" (M) | Revision before exams |

- Every card shows **live workspace data** (the demo workspace, or the simulated / real provider once connected) with its source label. **No academic data was invented** for the starters: checklists and notes start empty, and the only fixed text is the Study message ("Study session: one focused block at a time."), which is interface copy.
- **Using a starter** shows the layout that is still exactly that starter. If you have changed and saved that layout, a fresh copy (e.g. "Everyday 2") is added and your version is kept.
- Starters are **extensible**: one array (`LAYOUT_PRESETS`) holds them; a new starter is one entry (id, name, mode, summary, cards). Layouts remember the starter they came from (`preset`), so "Reset to the … starter" knows where to go.
- The **Everyday** order changed from 5.0.4.1 (same cards and sizes). The new order leaves no empty grid cells at 2, 3 and 4 columns, where the 5.0.4 order left a hole at 3 columns. Existing saved layouts are **not** changed. A student whose Everyday still has the 5.0.4 order, and who uses Reset to Default, gets the new default added as "Everyday 2", because their layout no longer matches the default exactly. Their layout is kept (unit test "a layout saved from the 5.0.4 default order is kept as it is").

## 4. Reset to Default

**Reset to Default…** (layout library) shows the original NORTHSTAR default (Everyday, Normal mode) and **never deletes or changes a saved layout**. It always asks first, and the confirmation says exactly what will happen:

| Situation | What Reset to Default does |
|---|---|
| A Normal layout is still exactly the default | Shows it (from any mode) |
| …and it has unsaved changes | Says so; discards them (kept as a restore point) and shows the default |
| The default was customized and saved | Adds a new layout "Everyday 2" (next free name) with the original default and shows it; the customized one stays |
| 24 layouts already | Explains that a layout must be deleted first; does nothing |

This is different from **loading a layout** (Open / the Layout picker: shows a saved layout as it is), from **using a starter** (§3: may be another mode), and from **Reset to the … starter** (puts the starter into the layout in use as unsaved changes).

## 5. Empty layout

New layout › **Empty layout** creates a genuinely empty dashboard (no cards, no hidden defaults). The empty state says what to do: "“Name” is empty — Build your own dashboard: add cards from the library, then move, resize or replace them," with **Add your first card** and **Choose another layout**. Adding a card starts customizing. Everything else works as on any layout (arrange, resize, remove, replace, Save, Save as new).

## 6. Adding and replacing cards

**Card library** (Add card): search, categories, a preview, what the card shows and where its data comes from, and a size. The library **stays open**, so several cards can be added in a row ("Added: …"), and Done closes it. The size offered first is the one that fills the space at the end of the dashboard without leaving a hole (`suggestSize`; for example, three medium cards in three columns leave room for a small card or another medium one, not a wide one). Cards that can appear only once say "On this layout". At 40 cards, adding is disabled with an explanation.

**Replace** (the ⇄ button on each card while customizing, or Replace… in its menu) opens the library in replace mode. Each candidate states in advance what will happen:

- **"Keeps the medium size"**: the new card takes the **same position and size**. Nothing else on the dashboard moves (journey J94 measures the card's box before and after).
- **"Becomes small (wide is not available)"**: the new card does not support the size, so the nearest supported size is chosen. It prefers the same width, then the same height, then no new empty cells (`replacementSize`). The card keeps its position.
- **"This is the current card"** / **"Already on this layout (one per layout)"**: cannot be chosen.

Settings the two cards have in common (for example, the course filter or a limit) carry over; personal text, list items and the custom title do not, because they belong to the old card. Every other card keeps its own settings, size and place. Replace is undoable, and focus moves to the new card's Replace button. Replacing an *unavailable* card (a type this build does not know) is how such a card is fixed in place.

## 7. Controls: finger, Apple Pencil, keyboard, VoiceOver

- **Main dashboard (not customizing):** mode switch, Layout picker (with an **Unsaved** badge when needed), **Layouts**, **Customize**. Nothing else is added to the cards.
- **Customizing:** a toolbar, "Editing “Name”" with the save status, Undo / Redo, **Add card**, **Display**, **Save** (primary), **Save as new…**, **Discard…**. On each card there are three controls: the **grip** (drag, or arrow keys), **Replace**, and a **⋯ menu** with Settings…, Replace…, Size (only supported sizes), Move earlier / later, Duplicate (cards that allow several), and Remove… (asks first, if that setting is on).
- **Menus** follow the WAI-ARIA menu-button pattern (Enter / Space / ↓ open on the first item; ↑ ↓ Home End move; Escape and Tab close; focus returns to the button). They are rendered above the cards so a card cannot clip them. A tap outside closes them. A scroll closes them only if the button actually moved, so the end of a momentum scroll does not shut a menu you just opened (a defect found by the journeys and fixed).
- **Touch sizes:** on a coarse pointer (finger), grips and card buttons are 40 px and menu rows 44 px. Everywhere, every control is at least 24 × 24 px (J86).
- **Drag** (finger, Pencil and mouse use one pointer path) starts only after 8 px of movement, so a tap is never a drag. The corner handle resizes to the nearest supported size.
- **Confirmations** are inline alert dialogs with the safe choice focused: Discard changes, Delete layout, Reset to Default, Reset to starter, Remove card.

## 8. Performance, motion and accessibility

- **Drag:** pointer moves are handled once per animation frame. The dragged card follows the pointer through its own style (no React render), and React state changes only when the drop target or the resize size changes. Cards are memoized with stable actions, so a drag or a save-status change re-renders only the cards whose props changed. Measured in J95: a drag across a 40-card layout, 30 pointer moves, **no long main-thread task** (≥ 50 ms) in 4 of 4 runs. This was Chromium in the development container, not an iPad.
- **Sheets** no longer re-focus or scroll when the dashboard behind them re-renders (the close handler is held in a ref).
- **Reduced motion:** menus, sheets and cards do not animate (J97, with a control showing the menu does animate otherwise). Scrolling to a new card is instant.
- **Spacious sizing:** 160 px rows and 16 px gaps (Comfortable), 132 / 12 (Compact), as before. Overflow is never solved by shrinking: J95 checks 160 px rows at every iPad size and that no card's content spills sideways with 40 cards, from 390 px (phone) to the 13-inch iPad.
- **Accessibility:** J86 now sweeps every editor surface: the toolbar, a card menu, the card library (adding and replacing), the layout library and its new-layout form, Save as new, Display, card settings and the unsaved-changes bar. In each, at 11-inch portrait and landscape and at 12.9-inch, in both themes, it checks no sideways scrolling, 24 px targets, named controls, unique ids and WCAG AA contrast (including text over gradients). Cards that are already on the layout are marked with a dashed border, not dimmed (dimming failed contrast in the first draft; negative control NC-5042-11).

## 9. Persistence, validation, versioning and rollback

- **Same store, same schema.** The layouts stay in `northstar-5-dashboard-v1` (separate from academic data) at **schemaVersion 1**. 5.0.4.2 adds two **optional** fields per layout: `preset` (starter id, `^[a-z0-9-]{1,40}$`) and `draft` (columns, cards, updatedAt). It adds two restore-point reasons (`before-save`, `unsaved-changes`). No persistent key was added. **No migration**: a 5.0.4.1 store is read as it is, and nothing is rewritten until the student changes something.
- **Untrusted input.** Stored and imported data are validated as in 5.0.4: unknown keys are dropped and cards and settings are checked. Unsaved changes are validated card by card, like the saved cards, with their own id set. If they are unreadable they are left out with a message ("Unsaved changes to “X” were not readable and were left out; the saved layout is unchanged"), and the saved layout is used. Unsaved changes that equal the saved layout are dropped. Imports never bring unsaved changes.
- **Version identity.** 5.0.4.2 is set in `apps/web/package.json` only. The title, top bar, sidebar, Settings, service-worker cache, archive manifest and JSON backup (`appVersion`) derive from it, as before. It is recorded and frozen in `apps/web/release/app-versions.json`.
- **Rollback to 5.0.4.1** (checked with the untouched 5.0.4.1 code: `evidence/old-build-compat-result-5.0.4.2.txt`):
  - 5.0.4.1 loads a 5.0.4.2 store (24 layouts, starters, unsaved changes) with no problem reported and loses **no saved layout**;
  - it shows each layout's **saved** arrangement (unsaved changes are not shown);
  - on its first save, it drops the **unsaved changes** and the **starter tag** (`preset`); the 5.0.4.2 text stays in the backup copy until 5.0.4.1 saves a second time;
  - 5.0.4.2 then reads what 5.0.4.1 saved without a problem.

  **Before rolling back, Save or Discard unsaved changes.** The Unsaved badge and bar show where they are. Without the starter tag, "Reset to the … starter" falls back to the mode's starter, which is the same for the three built-in starters.

## 10. Where it is implemented

| File | Change |
|---|---|
| `src/domain/dashboard-model.ts` | Draft model and operations, starter presets, Reset to Default plan, empty / preset / copy creation, mode change, grid-gap model (`gridFlow`), size suggestion, replacement size and `replaceWidget`, parse / export of the new fields; Everyday and Study order made gap-free |
| `src/workspaces/dashboard/DashboardStudio.tsx` | Rewritten header and editing toolbar, unsaved-changes bar, Save as new sheet, empty state, card menu and Replace button, rAF-throttled drag, memoized cards |
| `src/workspaces/dashboard/LayoutLibrary.tsx` (new) | The layout library sheet |
| `src/workspaces/dashboard/CardPicker.tsx` (new) | Card library for adding and replacing |
| `src/workspaces/dashboard/MenuButton.tsx` (new) | Accessible menu button |
| `src/workspaces/dashboard/CustomizePanel.tsx` | Reduced to the Display sheet, card settings sheet and unreadable-data notice (the old side panel is gone) |
| `src/workspaces/shared.tsx` | `Sheet`: wide variant; no re-focus on parent re-render |
| `src/dashboard-504.css` | 5.0.4.2 styles (menu, toolbar, library, thumbnails, empty state, touch sizes, reduced motion) |
| `src/domain/dashboard-layouts.test.ts` (new) | 26 domain tests |
| `e2e/dashboard.pw.mjs`, `e2e/dashboard-helpers.mjs` (new), `e2e/layouts.pw.mjs` (new) | J78–J86 moved to the new editor; J90–J98 added |
| `e2e/provider.pw.mjs` | J47 made independent of the weekday (see the test evidence map) |
| `package.json`, `package-lock.json`, `release/app-versions.json` | 5.0.4.2 |
