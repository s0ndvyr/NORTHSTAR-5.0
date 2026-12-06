# Phase 5.0.4 — Physical iPad Verification Checklist (owner) — build 5.0.4.2

**Status (2026-12-05): owner-reported testing recorded, not item by item.** The owner reported that the 5.0.4.2 dashboard works in Codespaces, including Apple Pencil, with no dashboard defects (OWNER-TESTING-RECORD-5.0.4.md). No individual check below has a recorded result, so none is marked. This checklist is for the owner on a real iPad. Claude has not performed it and cannot; no automated workflow performs it. Record the results and send them back; any ✗ becomes a fix released as **5.0.4.3** (then 5.0.4.4, …) under docs/VERSIONING-POLICY.md, never as a changed 5.0.4.2. The build to check is application version **5.0.4.2** (layout management; it replaces 5.0.4.1 for this checklist, whose checks had not been performed). Checks 3, 6, 8–11 and 14 changed in 5.0.4.2 because the editor's controls changed; checks 21–30 are new.

## Part A — Get the right build and confirm its version

1. **Put the handoff into your Codespace** (nothing is pushed to GitHub): upload the handoff zip and follow `CODESPACE-UPDATE.md` in it (the same safe import script as before, `import-bundle-into-codespace.sh`, with `HANDOFF-IDS.env` naming the branch `claude/northstar-5-0-1-impl-re525z` and the handoff commit and tree). The script verifies the commit and tree and never force-updates or pushes. The handoff commit is the documentation commit directly on top of the qualified build `96d946b533f9a4d8fb77f0d8870acc907fc06fbf`; their application code is identical, which `npm run version:status` confirms.
2. **Install and start the preview** in the Codespace terminal (stop any server already running first — the version is read when a server starts):
   ```
   cd /workspaces/NORTHSTAR-2.0/apps/web
   npm ci
   npm run version:status          # must print: version 5.0.4.2 … ledger: frozen, matches
   npm run build
   npm run preview:simulated -- --host 0.0.0.0
   ```
   This is the production build (service worker included) with the **simulated** provider available (never real Canvas), on port **4173**.
3. **Open** `https://<your-codespace-name>-4173.app.github.dev/` (Ports tab → row 4173 → globe icon; keep the port Private). The exact address contains your Codespace name, which only your account can see.
4. **Confirm the build:** top bar **`PREVIEW · 5.0.4.2 · <handoff commit, 7 characters>`** (no "+ LOCAL CHANGES"); sidebar **"5.0.4.2 • Preview"**; Safari tab **`NORTHSTAR 5.0.4.2 · Preview <same 7>`**; Settings › About this build **"NORTHSTAR 5.0.4.2 · Development preview"** with the full handoff commit. If anything says 5.0.4.1, 5.0.4, 5.0.3 or another commit, stop and report it.
5. Settings › **Reset demo workspace** so the calendar checks start from the demo data. (This does not reset dashboard layouts; use a fresh private Safari window if you want the starting layouts too.)

## Part B — Already verified automatically (no action needed)

| Area | Automated evidence (Chromium in iPad-size windows, not Safari on iPadOS) |
|---|---|
| Dashboard at iPad 11" portrait (2 columns), 11" landscape (3), 12.9" landscape (4) | J86: no sideways scrolling, every control ≥ 24 × 24 px and named, no duplicate ids, WCAG AA contrast in Midnight and Light on every editor surface (toolbar, card menu, card library for adding and replacing, layout library, new layout, Save as new, display, card settings, unsaved-changes bar) |
| Move and resize | J80: pointer drag of the grip and the resize handle, arrow keys, the card menu's Move earlier / later and Size; reload keeps the unsaved arrangement; Save makes it the layout |
| Customizing safety | J81: card contents cannot be activated; remove asks first; Undo / Redo |
| Layouts, modes, recovery, import, other tabs | J82–J85 |
| Event editing | J87–J89 (simulated provider for Canvas events) |
| Named layouts, library, starters, Reset to Default, empty layout, replacement | J90–J94 (save, save as new, discard, rename, duplicate, delete, search, filter, reload; the three starters; every Reset to Default case; building an empty layout; replacement keeps the card's box) |
| 40 cards, phone to 13" iPad | J95: no sideways scrolling, 160 px rows kept, no card content spilling, no long task during a drag |
| Finger and pen | J96: Chromium touch and pen emulation (not an iPad or Apple Pencil): tap the menu, drag to reorder, resize, small movements are taps, 40 / 44 px targets on a coarse pointer |
| Reduced motion | J97: menus, sheets and cards do not animate when reduced motion is requested |
| Keyboard | J98: card menus, sheets and Save without a pointer; focus returns to where it was |

**Only you can check:** Safari on iPadOS, real finger and Apple Pencil, rotation on the device, VoiceOver, iPadOS text size and Safari zoom, the system Reduce Motion setting, real offline, and whether it looks and feels right.

## Part C — The checks (in this order)

Write ✓ or ✗ (with a note and a screenshot for ✗).

| # | Area | Steps | Expected | Result |
|---|---|---|---|---|
| 1 | First look | Open the Dashboard | "Good morning / afternoon / evening!", today's date, Normal / Study / Exam Prep, a Layout picker, Layouts, Customize; cards for schedule, progress ring, priorities, today, coursework status, academic overview, mini calendar, quick links, course overview, reminders; a footnote saying it is a local demo workspace | |
| 2 | Modes | Tap **Study**, then **Exam Prep**, then **Normal** | Each shows its own arrangement; Normal comes back exactly as it was | |
| 3 | Customize safety | Tap **Customize**. Tap a link inside a card (e.g. an assignment title) | Nothing opens; a toolbar shows "Editing “Everyday”", the save status, Undo / Redo, Add card, Display, Save, Save as new | |
| 4 | Move with a finger | Drag a card by its **grip** (the handle at the top left of each card in Customize) onto another card's place | The card moves there; others make room; the status shows Saving… then Saved | |
| 5 | Move with Apple Pencil | Repeat 4 with the Pencil; then scroll the page up and down with a finger over the cards | The card moves; ordinary scrolling never moves a card | |
| 6 | Move and resize without dragging | Tap a card's **⋯** button: use **Move earlier / Move later** and **Size** (Small / Medium / Wide / Large) | The menu opens next to the button with finger-sized rows; each works; only sizes the card supports are offered; a tap outside closes the menu | |
| 7 | Resize by dragging | Drag a card's bottom-right **corner handle** with finger, then Pencil | Snaps to a supported size | |
| 8 | Add cards | **Add card** › search "count"; tap the **Time** category; add **Countdown**; then add two **Notes** without closing the library; close it and give the two notes different text | Previews, descriptions and data sources are shown; the library stays open and lists what was added; both notes keep their own text | |
| 9 | Card settings | On a card: **⋯ › Settings…**, change a setting, save | Landscape: side sheet; portrait: bottom sheet; the card shows the change | |
| 10 | Remove and undo | **⋯ › Remove…** on a card, confirm, then **Undo** | It asks first; Undo brings it back in the same place | |
| 11 | Layouts | **Layouts** › **Duplicate** Everyday; **Rename** the copy; change it and **Save**; switch back to the original with the Layout picker; delete the copy (it asks), then **Restore** it from **Deleted layouts** | The original is unchanged; the copy comes back | |
| 12 | Rotation | In view and in Customize, rotate portrait ↔ landscape | 2 columns in portrait; 3 (11") or 4 (12.9"/13") in landscape; no sideways scrolling; nothing overlaps | |
| 13 | Reduced motion and Light | iPadOS Reduce Motion on: enter Customize, move a card. Then NORTHSTAR Settings › **Light**: repeat checks 1 and 8 | No sliding or scaling animation; Light is readable | |
| 14 | VoiceOver | VoiceOver on: in Customize, move through a card's grip, **Replace** and **More actions** buttons; open the menu and choose Move later | Clear names (e.g. "Move Upcoming Schedule, position 1 of 10…", "More actions for Upcoming Schedule"); the menu is announced as a menu; the move is announced and focus stays on the card | |
| 15 | Text size and zoom | Larger iPadOS text size; Safari **aA › 125 %** | Cards stay readable; no hidden or overlapping text | |
| 16 | Persistence | Close the Safari tab, reopen the preview | Your layouts, mode and changes are still there | |
| 17 | Edit a demo event | **Calendar › Agenda** › the **pencil** on "Academic Writing seminar" (VoiceOver: "Edit Academic Writing seminar"): change the title, set **Duration** 90, **Location**, **Reminder** "2 days before", Notes; save; open it | One event (no copy) with your values; Location and Reminder shown; it appears in the dashboard **Reminders** widget | |
| 18 | Adjust a Canvas event (simulated) | **Canvas** page › **Connect Simulated provider**; Calendar › Agenda › the **pencil** on "Lab Section — Room 214" ("Adjust …"): change title and location; save; Canvas page › **Refresh now**; back to Agenda; then its pencil › **Use Canvas values** | The editor says NORTHSTAR cannot change Canvas events and shows Canvas's values; the item says "your adjustment" and keeps it after the refresh; Use Canvas values returns to Canvas's title. (Simulated provider only — not real Canvas) | |
| 19 | Deadlines | Agenda › the **pencil** on a deadline ("Edit … through its assignment") | Opens the assignment | |
| 20 | Offline | Load the app, then Airplane Mode; open the Dashboard, move a card; Airplane Mode off | Dashboard loads; the change is kept (Unsaved badge) and still there | |
| 21 | Save, unsaved, discard | Customize; move a card; note the **Unsaved** badge beside the Layout picker; tap **Done**; then close and reopen the tab | A bar says "Unsaved changes to “Everyday”" with Save / Save as new / Discard; after reopening, the change and the bar are still there. Tap **Discard…** › **Discard changes**: the saved layout returns. Change it again and tap **Save**: the badge goes | |
| 22 | Save as new | Customize; remove a card; **Save as new…**, name it "Lab week", Normal mode | "Lab week" is shown with the change; switch to Everyday with the Layout picker: unchanged | |
| 23 | Layout library | **Layouts**: search "lab"; filter **Study**; then **All modes**; **Rename** Lab week to "Lab week 2" and set **Exam Prep**; tap **Exam Prep** mode | Search and filter narrow the list; the renamed layout appears under Exam Prep and in its Layout picker | |
| 24 | Starters | **Layouts › Starter layouts**: **Use** Study session, then Exam preparation, then Everyday | Each shows a different dashboard in its own mode, with live demo data and no invented items | |
| 25 | Reset to Default | Customize Everyday and **Save**; then **Layouts › Reset to Default…**; read the message; confirm | It asks first and says a new "Everyday 2" will be added; Everyday 2 shows the original default; your Everyday is still in the Layout picker, unchanged | |
| 26 | Empty layout | **Layouts › New layout**, name "Blank", **Empty layout**, **Create layout**; **Add your first card**; add three cards; resize one (⋯ › Size); **Save** | A truly empty dashboard with guidance first; the cards fill the grid without gaps; after Save and reopening the tab "Blank" is as you left it | |
| 27 | Replace a card | Customize Everyday; on **Upcoming Schedule** tap the **⇄ Replace** button; choose **Deadlines** ("Keeps the medium size"); then replace **Coursework Status** with **Countdown** | Deadlines appears exactly where Upcoming Schedule was, same size; the Countdown note says it becomes small or medium and it stays in the same place; no other card moves; **Undo** restores the original | |
| 28 | Pencil in the editor | With the Pencil: open a card's ⋯ menu, choose an item; drag a card; drag a corner handle; tap Replace | All work like a finger; a light Pencil tap never starts a drag | |
| 29 | 40 cards | In Customize add cards until **Add card** is disabled (40), or as many as you like; scroll; rotate | Rows stay the same height (cards are not shrunk); no sideways scrolling; scrolling and dragging stay smooth | |
| 30 | Text size, zoom and Reduce Motion in the editor | Larger text size and Safari 125 %: open the card library, the layout library and a card menu; Reduce Motion on: open a menu and a sheet | Everything readable and reachable; nothing overlaps; menus and sheets appear without animation | |

Record: iPad model, iPadOS and Safari versions, date and time (with time zone), and the version line from Part A step 4.
