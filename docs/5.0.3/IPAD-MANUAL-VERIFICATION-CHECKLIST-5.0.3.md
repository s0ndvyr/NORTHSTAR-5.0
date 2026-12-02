# Phase 5.0.3 — iPad Manual Verification Checklist (for the owner)

**Status: NOT PERFORMED.** No physical iPad was available in the development environment. Automated checks emulate iPad mini portrait and iPad Pro 12.9" portrait and landscape viewports in Chromium (layout, reflow, 24 px targets, contrast), which is **not** Safari on iPadOS, real touch, or Apple Pencil. Please run this list on the device you use, in Safari, with a **disposable demo workspace** (not your real academic data), and record the results.

Setup: open the preview build; Settings › confirm it says *Preview*; use the demo data. Note the iPadOS and Safari versions.

| # | Area | Steps | Expected | Result (✓ / ✗ + note) |
|---|---|---|---|---|
| 1 | Calendar views | Open Calendar. Tap Day, Week, Month, Semester, Agenda | Each view loads; Week is the default; the title shows the period | |
| 2 | Swipe | In Week, swipe left, then right, with a finger; repeat with Apple Pencil | Next / previous week; vertical scrolling still works; no accidental moves | |
| 3 | Rotation | Rotate between portrait and landscape in Week and Month | Layout adapts; no horizontal page scroll; the insights panel moves below in portrait | |
| 4 | Busy day | Add five events at the same time on one day (Add event ×5) | Day: 3 side by side + "+2 more"; Week: "+4 more"; Month: 3 + "+2 more"; tapping "+N" opens the full day with all five | |
| 5 | Sheets | Tap an item; then "Show the whole day"; close with ×, by tapping outside, and with a keyboard's Escape if attached | Sheet opens from the side (landscape) or bottom (portrait); closes all three ways; focus returns | |
| 6 | Editor | Add an all-day, two-day event; add a weekly repeating class (3 times); edit one date; skip a date; restore it from "Edit series" | Dates and repeats as entered; only the edited date changes; skip and restore work | |
| 7 | Time zone | Add an event in another time zone | It shows at your local time; the detail shows the other zone's time | |
| 8 | Conflicts | Add a study block over a class; tap "Suggest a time", then "Keep as is"; then "Move it" | Nothing moves until "Move it" | |
| 9 | Course archive | Courses › Archive a demo course; read the confirmation; confirm; open Archived; Restore | Counts of linked records shown; course disappears from Dashboard and default lists; Gradebook still shows it labelled; restore brings everything back | |
| 10 | Library | Resources › expand an item; change its type; add a tag; (with the simulated provider) mark a suggestion "Not related" | Changes are saved; module order is unchanged | |
| 11 | Study item from a resource | In the library tap "Create a study item from this"; choose Practice question; save | Study Lab shows "From: <resource>" | |
| 12 | Touch targets | Use every button above with a finger | Nothing needs a second try; no control too small | |
| 13 | Text size | Settings › Display & Brightness › Text Size larger; Safari zoom 125% | Calendar and library stay readable; no overlap that hides content | |
| 14 | VoiceOver | Turn on VoiceOver; move through the Calendar toolbar, a month cell, a "+N" control and a sheet | Each control is announced with a clear name (e.g. "Show all 2 more items on …") | |
| 15 | Reduced motion | Settings › Accessibility › Motion › Reduce Motion on; open a sheet and change pages | No sliding animation | |
| 16 | Light theme | Settings (NORTHSTAR) › Light; repeat 1, 4 and 9 | Readable contrast; today highlighted | |
| 17 | Offline | Turn on Airplane Mode after loading; open Calendar and Resources; add an event | Cached data shown; the event is saved locally | |

Record: device model, iPadOS version, Safari version, date and time (with time zone), and any ✗ with a screenshot. Send the results; any ✗ becomes a 5.0.3 fix before closure.
