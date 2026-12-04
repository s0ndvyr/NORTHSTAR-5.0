# Phase 5.0.4 — Physical iPad Verification Checklist (owner)

**Status: NOT YET PERFORMED.** This checklist is for the owner on a real iPad. Claude has not performed it and cannot; no automated workflow performs it. Record the results and send them back; any ✗ becomes a fix released as **5.0.4.2** (then 5.0.4.3, …) under docs/VERSIONING-POLICY.md, never as a changed 5.0.4.1. The build to check is application version **5.0.4.1** (5.0.4 itself failed qualification and was never delivered).

## Part A — Get the right build and confirm its version

1. **Put the handoff into your Codespace** (nothing is pushed to GitHub): upload the handoff zip and follow `CODESPACE-UPDATE.md` in it (the same safe import script as before, `import-bundle-into-codespace.sh`, with `HANDOFF-IDS.env` naming the branch `claude/northstar-5-0-1-impl-re525z` and the handoff commit and tree). The script verifies the commit and tree and never force-updates or pushes. The handoff commit is the documentation commit directly on top of the qualified build `a15a922cd78247e63b8d0f06f25c12c6a1c1fd8d`; their application code is identical, which `npm run version:status` confirms.
2. **Install and start the preview** in the Codespace terminal (stop any server already running first — the version is read when a server starts):
   ```
   cd /workspaces/NORTHSTAR-2.0/apps/web
   npm ci
   npm run version:status          # must print: version 5.0.4.1 … ledger: frozen, matches
   npm run build
   npm run preview:simulated -- --host 0.0.0.0
   ```
   This is the production build (service worker included) with the **simulated** provider available (never real Canvas), on port **4173**.
3. **Open** `https://<your-codespace-name>-4173.app.github.dev/` (Ports tab → row 4173 → globe icon; keep the port Private). The exact address contains your Codespace name, which only your account can see.
4. **Confirm the build:** top bar **`PREVIEW · 5.0.4.1 · <handoff commit, 7 characters>`** (no "+ LOCAL CHANGES"); sidebar **"5.0.4.1 • Preview"**; Safari tab **`NORTHSTAR 5.0.4.1 · Preview <same 7>`**; Settings › About this build **"NORTHSTAR 5.0.4.1 · Development preview"** with the full handoff commit. If anything says 5.0.4 (without .1), 5.0.3 or another commit, stop and report it.
5. Settings › **Reset demo workspace** so the calendar checks start from the demo data. (This does not reset dashboard layouts; use a fresh private Safari window if you want the starting layouts too.)

## Part B — Already verified automatically (no action needed)

| Area | Automated evidence (Chromium in iPad-size windows, not Safari on iPadOS) |
|---|---|
| Dashboard at iPad 11" portrait (2 columns), 11" landscape (3), 12.9" landscape (4) | J86: no sideways scrolling, every control ≥ 24 × 24 px and named, no duplicate ids, WCAG AA contrast in Midnight and Light on the dashboard, library, layouts, display and settings |
| Move and resize | J80: pointer drag of the grip and the resize handle, arrow keys, Move earlier / later, Size menu; reload keeps the arrangement |
| Customizing safety | J81: widget contents cannot be activated; remove asks first; Undo / Redo |
| Layouts, modes, recovery, import, other tabs | J82–J85 |
| Event editing | J87–J89 (simulated provider for Canvas events) |
| Reduced motion | No transition or animation runs when reduced motion is requested |

**Only you can check:** Safari on iPadOS, real finger and Apple Pencil, rotation on the device, VoiceOver, iPadOS text size and Safari zoom, the system Reduce Motion setting, real offline, and whether it looks and feels right.

## Part C — The checks (in this order)

Write ✓ or ✗ (with a note and a screenshot for ✗).

| # | Area | Steps | Expected | Result |
|---|---|---|---|---|
| 1 | First look | Open the Dashboard | "Good morning / afternoon / evening!", today's date, Normal / Study / Exam Prep, a Layout picker, Customize; cards for schedule, progress ring, priorities, today, coursework status, academic overview, mini calendar, quick links, course overview, reminders; a footnote saying it is a local demo workspace | |
| 2 | Modes | Tap **Study**, then **Exam Prep**, then **Normal** | Each shows its own arrangement; Normal comes back exactly as it was | |
| 3 | Customize safety | Tap **Customize**. Tap a link inside a widget (e.g. an assignment title) | Nothing opens; a bar shows "Customizing …", Undo / Redo and the save status | |
| 4 | Move with a finger | Drag a card by its **grip** (the handle at the top left of each card in Customize) onto another card's place | The card moves there; others make room; the status shows Saving… then Saved | |
| 5 | Move with Apple Pencil | Repeat 4 with the Pencil; then scroll the page up and down with a finger over the cards | The card moves; ordinary scrolling never moves a card | |
| 6 | Move and resize without dragging | Use **Move earlier / Move later**, and the **Size** menu (Small / Medium / Wide / Large) on a card | Each works; only sizes the widget supports are offered | |
| 7 | Resize by dragging | Drag a card's bottom-right **corner handle** with finger, then Pencil | Snaps to a supported size | |
| 8 | Add widgets | **Add widgets** › search "count"; tap the **Time** category; add **Countdown**; add a second **Note** and give the two notes different text | Previews, descriptions and data sources are shown; both notes keep their own text | |
| 9 | Widget settings | On a widget tap **Settings**, change a setting, close | Landscape: side sheet; portrait: bottom sheet; the widget shows the change | |
| 10 | Remove and undo | **Remove** a widget, confirm, then **Undo** | It asks first; Undo brings it back in the same place | |
| 11 | Layouts | **Duplicate**, rename the copy, change it, switch back to the original with the Layout picker; delete the copy, then restore it from **Deleted layouts** | The original is unchanged; the copy comes back | |
| 12 | Rotation | In view and in Customize, rotate portrait ↔ landscape | 2 columns in portrait; 3 (11") or 4 (12.9"/13") in landscape; no sideways scrolling; nothing overlaps | |
| 13 | Reduced motion and Light | iPadOS Reduce Motion on: enter Customize, move a card. Then NORTHSTAR Settings › **Light**: repeat checks 1 and 8 | No sliding or scaling animation; Light is readable | |
| 14 | VoiceOver | VoiceOver on: in Customize, move through a card's grip, Settings and Remove; swipe up / down on the grip if offered, or use the Move buttons | Clear names (e.g. "Move Upcoming Schedule, position 1 of 10…"); moves are announced | |
| 15 | Text size and zoom | Larger iPadOS text size; Safari **aA › 125 %** | Cards stay readable; no hidden or overlapping text | |
| 16 | Persistence | Close the Safari tab, reopen the preview | Your layouts, mode and changes are still there | |
| 17 | Edit a demo event | **Calendar › Agenda** › the **pencil** on "Academic Writing seminar" (VoiceOver: "Edit Academic Writing seminar"): change the title, set **Duration** 90, **Location**, **Reminder** "2 days before", Notes; save; open it | One event (no copy) with your values; Location and Reminder shown; it appears in the dashboard **Reminders** widget | |
| 18 | Adjust a Canvas event (simulated) | **Canvas** page › **Connect Simulated provider**; Calendar › Agenda › the **pencil** on "Lab Section — Room 214" ("Adjust …"): change title and location; save; Canvas page › **Refresh now**; back to Agenda; then its pencil › **Use Canvas values** | The editor says NORTHSTAR cannot change Canvas events and shows Canvas's values; the item says "your adjustment" and keeps it after the refresh; Use Canvas values returns to Canvas's title. (Simulated provider only — not real Canvas) | |
| 19 | Deadlines | Agenda › the **pencil** on a deadline ("Edit … through its assignment") | Opens the assignment | |
| 20 | Offline | Load the app, then Airplane Mode; open the Dashboard, move a card; Airplane Mode off | Dashboard loads; the change is saved and still there | |

Record: iPad model, iPadOS and Safari versions, date and time (with time zone), and the version line from Part A step 4.
