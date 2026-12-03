# Phase 5.0.3 — Physical iPad Verification Checklist (owner)

**Status: COMPLETED BY THE OWNER (owner-reported, 2026-12-03 UTC).** The owner reports that they completed this checklist on their iPad and that Phase 5.0.3 works to their standards. This is the owner's own verification; Claude did not perform it and no automated workflow did. The per-item results and the build identity line seen (Part A step 4) were not supplied, so they are not recorded. The text below is the checklist as handed over on 2026-12-02 (unchanged).

## Part A — Get the right build in front of you and confirm its version

1. **Put the handoff into your Codespace** (nothing is pushed to GitHub): upload the handoff zip, then follow `CODESPACE-UPDATE.md` in the zip (the same safe import script as before, `import-bundle-into-codespace.sh`, with `HANDOFF-IDS.env` naming the branch `claude/northstar-5-0-1-impl-re525z` and the handoff commit and tree). The script verifies the commit and tree and never force-updates or pushes. The handoff commit is the documentation commit directly on top of the qualified build `3172c0fdb7b83f340a824e990a3cc88861f78ebd`; their application code is identical (documentation-only difference), which `npm run version:status` confirms below.
2. **Install and start the preview** in the Codespace terminal:
   ```
   cd /workspaces/NORTHSTAR-2.0/apps/web
   npm ci
   npm run version:status          # must print: version 5.0.3 … ledger: frozen, matches
   npm run build
   npm run preview:simulated -- --host 0.0.0.0
   ```
   This is the **production build** (with the service worker, needed for check 17 Offline), served on port **4173**. Stop any server started before the import first (trash-can icon): the version and commit are read **when the build or server starts**, so an old server keeps showing the old version. Stop this preview server before running `qualify.sh`, which uses port 4173 itself.
3. **Open the preview URL.** It is
   **`https://<your-codespace-name>-4173.app.github.dev/`**
   — the exact address contains your Codespace's name, which only your GitHub account can see (it cannot be read from the development environment, so it is not guessed here). Get it from the **Ports** tab: row **4173**, globe icon (**Open in Browser**). Keep the port **Private**. (The development server, `npm run dev -- --host 0.0.0.0`, uses `https://<your-codespace-name>-5173.app.github.dev/` and shows the same version, but has no offline support.)
4. **Confirm the version and build you are looking at:**
   - Top bar: **`PREVIEW · 5.0.3 · <handoff commit, first 7 characters>`** (no "+ LOCAL CHANGES"). The handoff commit is in `HANDOFF-IDS.env` and `COMMIT-AND-TREE.txt` in the zip.
   - Safari tab title: **`NORTHSTAR 5.0.3 · Preview <same 7 characters>`**.
   - **Settings › About this build:** "NORTHSTAR 5.0.3 · Development preview", the full handoff commit, and "Development preview — not production".
   - If any of these says 5.0.2, or a different commit, you are not on the handoff build: stop and report it.
5. In Settings, use **Reset demo workspace** so the checklist starts from the demo data.

## Part B — What has already been verified automatically (no action needed)

| Area | Automated evidence (Chromium, not Safari on iPadOS) |
|---|---|
| Layout and reflow at iPad mini portrait, iPad Pro 12.9" portrait and landscape, and 320 px | No horizontal page scroll; every control ≥ 24 × 24 px; every calendar view (accessibility sweep) |
| Contrast | WCAG AA text contrast in Midnight and Light on every route and calendar view |
| Keyboard | Focus indicator on every focusable element; no focus trap; sheets contain and return focus |
| Reduced motion | No transition or animation runs when reduced motion is requested |
| Behaviour | Calendar views, stacking and "+N", recurrence, time zones, conflicts, archive/restore, library, study sources (J70–J77 and 75+ other journeys); offline app shell (service-worker journeys) |
| Version | Top bar, title, Settings, archive and backup all show the `package.json` version |

**Not verifiable here — only you can check:** Safari on iPadOS, real finger touch, Apple Pencil, rotation on a real device, iPadOS text size, Safari zoom, VoiceOver, the system Reduce Motion setting, and real offline (Airplane Mode).

## Part C — The 17 checks (in this order)

Write ✓ or ✗ (with a note and a screenshot for ✗).

| # | Area | Steps | Expected | Result |
|---|---|---|---|---|
| 1 | Calendar views and navigation | Open **Calendar**. Note which view is selected. Tap **Day**, **Week**, **Month**, **Semester**, **Agenda**. In Day, Week and Month tap **‹**, **Today**, **›** | Opens on **Week** (D-503-03). Each view loads; the title shows the period; Today returns to the current date | |
| 2 | Finger and Apple Pencil | In **Week**, swipe left then right with a finger; repeat with Apple Pencil. Then scroll up and down | Next / previous week; vertical scrolling still works; nothing is selected or moved by accident | |
| 3 | Rotation | In **Week** and **Month**, rotate portrait ↔ landscape | Layout adapts; no sideways page scrolling; in portrait the insights panel moves below the calendar | |
| 4 | Busy days and overflow | Go to a quiet future day in **Day**; add five events at the same time (**Add event** ×5) | Day: 3 side by side + "+2 more"; Week: "+4 more"; Month: 3 + "+2 more"; tapping "+N" opens the full day listing all five | |
| 5 | Sheets | Tap an item; tap **Show the whole day**; close with ×, by tapping outside, and with Escape on a keyboard if you have one | Side sheet (landscape) or bottom sheet (portrait); all three ways close it | |
| 6 | Event creation and editing | Add an **All day** event over two days; edit its title | Shows on both days; edit saved | |
| 7 | Recurrence | Add a weekly class repeating **3** times; on the second date choose **Edit this date** and change the title; **Skip** the third; open **Edit series** and **Restore** it | Only the edited date changes; skip and restore work | |
| 8 | Time zone | Add an event with **Time zone** set to another zone (e.g. America/Los_Angeles) | Shows at your local time; its detail shows the other zone's time | |
| 9 | Conflicts | Add a study block over a class; tap **Suggest a time**, then **Keep as is**; then **Suggest a time** and **Move it** | Nothing moves until **Move it** | |
| 10 | Course archive and restore | **Courses** › **Archive** a demo course; read the confirmation; confirm; check Dashboard and Assignments; open **Archived**; **Restore** | Linked-record counts shown; "Nothing is deleted or unlinked"; the course's work leaves Dashboard and default lists; Gradebook still shows it labelled; restore brings everything back | |
| 11 | Resource library | **Resources** › expand an item; change its type; add a tag | Saved; the order of items is unchanged | |
| 12 | Study item sources | In the library tap **Create a study item from this**; choose **Practice question**; save | Study Lab shows "From: <resource>" | |
| 13 | Touch targets | Use every button above with a finger | Nothing needs a second tap; nothing is too small | |
| 14 | Larger text and Safari zoom | iPadOS **Settings › Display & Brightness › Text Size** larger; Safari **aA › 125 %** | Calendar and library stay readable; no hidden or overlapping content | |
| 15 | VoiceOver | Turn on VoiceOver; move through the Calendar toolbar, a month day, a "+N" control and a sheet | Every control is announced with a clear name (e.g. "Show all 2 more items on …") | |
| 16 | Reduced motion and Light theme | iPadOS **Accessibility › Motion › Reduce Motion** on: open a sheet and change pages. Then NORTHSTAR **Settings › Light**: repeat checks 1, 4 and 10 | No sliding animation; Light theme readable, today highlighted | |
| 17 | Offline | Load the app, then turn on **Airplane Mode**; open Calendar and Resources; add an event; turn Airplane Mode off | Cached data shown; the event is saved locally and still there after reconnecting | |

Record: iPad model, iPadOS and Safari versions, date and time (with time zone), and the version line from Part A step 4. Any ✗ becomes a fix before closure. Under the versioning policy, any application fix is released as **5.0.3.1** (then 5.0.3.2, …), never as a changed 5.0.3.
