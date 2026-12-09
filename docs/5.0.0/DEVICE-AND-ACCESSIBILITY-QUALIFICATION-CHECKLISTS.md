# Phase 5.0.0 — Physical iPad and Manual Accessibility Checklists (ENV-2, ENV-3)

**Purpose:** the two owner-side sessions that close ENV-2 (NSX-023, NS-UX-002, NS-OFF-002) and ENV-3 (NS-UX-003).

**Status (owner decision D-6, 2026-11-28): deferred to Phase 5.0.6.** These checks are **not done** and no result is claimed. They are 5.0.6 entry criteria: every check in checklist A (15) and checklist B (11) must be executed on a physical iPad against a release candidate build, results recorded in the tables below, failures fixed and re-checked, before 5.0.6 can close. Informal review of a development preview on the iPad (`LIVE-DEVELOPMENT-PREVIEW-GUIDE.md`) does not count as these checks.

**Automation already covers, so do not repeat:**
- accessible names, duplicate ids, landmarks and language;
- WCAG AA text contrast in both themes;
- focus indicators and the absence of keyboard traps;
- 320 px reflow and emulated iPad viewports;
- 24×24 targets;
- CSS reduced motion;
- offline shell and update;
- storage quota, recovery, attachments and cross-tab behaviour in Chromium.

These sessions cover only what needs real Safari, real touch, real assistive technology or a human judgement.

**Which build to use:** the qualified commit's production build served over HTTPS or `localhost`. A plain-`http` LAN address does not register a service worker. Two ways:
- run `npm run build && npm run preview -- --host` and open it from the iPad through an HTTPS tunnel of your choice; or
- install it from any static host you control.

Choosing a public host is decision D-4, so a private, temporary origin is enough here.

**What to send back:** the completed table (Pass/Fail plus a note) and screenshots or screen recordings named `<check-id>.png` or `.mov`. Also record:
- the iPad model, iPadOS version and Safari version;
- the commit SHA you built.

Takes about 35 minutes for A and 25 minutes for B.

## A. Physical iPad Safari (ENV-2)

Run on one iPad you actually use, and repeat A3–A4 on a second size if you have one. Start in a fresh state: Settings → Safari → Advanced → Website Data → remove the test origin.

| ID | Action | Expected result | Evidence |
|---|---|---|---|
| A1 | Open the app; wait for the dashboard | Loads within about 3 s on Wi-Fi; no blank screen; fonts and icons render | Screenshot; note the rough load time |
| A2 | Settings → switch Midnight ↔ Light; reload | Theme applies everywhere and persists after reload; all text readable | One screenshot per theme (dashboard and an assignment detail) |
| A3 | Rotate portrait ↔ landscape on Dashboard, Assignments, a course and Calendar | Layout adapts; nothing clipped or overlapping; no horizontal scrolling; sidebar/navigation usable in both | Four screenshots |
| A4 | Tap every primary navigation item, then go Back/Forward with the Safari controls | Each workspace opens; Back/Forward and the address bar stay consistent; deep links reload correctly | Short recording |
| A5 | Create an assignment, set a personal status, edit it, delete a test copy | Each action takes effect on the first tap; no accidental double actions; targets comfortable to hit | Recording |
| A6 | Edit a course you created; open a course hub | Changes saved; linked assignments shown | Screenshot |
| A7 | Fully close Safari (swipe it away), reopen the app | Everything from A5–A6 still there | Screenshot |
| A8 | Add to Home Screen; open from the icon | Opens standalone with the app name and icon; same data as in Safari (or, if iPadOS separates storage, note that) | Screenshot; note whether the data was shared |
| A9 | With the app loaded once, turn on Airplane Mode; close and reopen it (Safari tab and Home Screen icon) | Opens offline; recent data visible; edits made offline are kept after reopening offline | Recording |
| A10 | Back online: deploy or serve a newer build (any one-line change), reopen the app twice | The new version is served after at most one reopen; it still opens offline afterwards | Note both versions or commits |
| A11 | Attach a photo and a PDF to an assignment (Files picker); download each; reload; remove one | Both attach; downloads open; they survive reload; the removed one is gone; Settings → Check attachment files shows no unlinked files | Screenshots |
| A12 | Settings → Export backup; then Restore that backup | The file saves via the share sheet or Files; restore succeeds; data unchanged | Screenshot |
| A13 | Open the app in two Safari tabs; create an assignment in one | The other tab shows it without a reload, with the "Updated with changes…" notice | Screenshot of the second tab |
| A14 | Use the app normally for 5 minutes (scroll long lists, open the palette, switch workspaces quickly) | No visible jank above the occasional dropped frame; no errors; no frozen UI | Note anything noticed |
| A15 | Storage size: Settings → Safari → Advanced → Website Data, after A11 | Record the size shown for the origin | Screenshot (the input to NS-OFF-002 quota policy) |

## B. Manual accessibility (ENV-3), iPad with VoiceOver, plus a hardware keyboard if available

| ID | Action | Expected result | Evidence |
|---|---|---|---|
| B1 | VoiceOver on (Settings → Accessibility → VoiceOver). Swipe through the dashboard from the top | Skip link first; headings, regions and buttons announced with meaningful names; decorative items skipped | Note any unclear announcement |
| B2 | With VoiceOver, use the rotor (Headings, then Landmarks) on Assignments and a course | One main heading per page; navigation and main landmarks present | Note |
| B3 | With VoiceOver, create an assignment and change its status | Form fields announce their labels; the result is announced or reachable; the status reads as text, not colour only | Recording with audio |
| B4 | Trigger a status message (export a backup; attach a file) | Announced without moving focus away | Note |
| B5 | Open the command palette, then a confirmation dialog (remove an attachment) | Focus moves into it; Escape or Cancel closes it; focus returns to the control that opened it | Note |
| B6 | Study Lab tabs and Settings controls with VoiceOver | Tabs announce selected/not selected; switches and buttons announce their state | Note |
| B7 | Hardware keyboard (or Full Keyboard Access): Tab through the dashboard and an assignment detail | Logical order; focus always visible; everything reachable and operable; no trap | Note |
| B8 | Switch Control, if you use it: reach and activate a primary action and navigation | Reachable without special workarounds | Note, or "not used" |
| B9 | Larger Text set to maximum (Accessibility → Display & Text Size), and Safari page zoom 200% | Text enlarges; nothing essential is cut off; no horizontal scrolling for reading | Screenshots of two workspaces |
| B10 | Reduce Motion on (Accessibility → Motion); switch workspaces | No sliding page transitions (fades are acceptable) | Note. This is the real-device check for F-2 |
| B11 | Increase Contrast and Smart Invert on, briefly | Content stays legible; no information lost | Note |

**Pass rule:** any Fail is logged as a defect with its check ID and fixed in Phase 5.0.0 when it is a foundation issue, or assigned to its owning phase when it is feature depth. Only the re-run of the failed checks is then needed.
