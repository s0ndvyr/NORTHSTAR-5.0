# NORTHSTAR 5.0.6.2 — iPad, Safari and PWA

Commits `7726d51` and `aa00371`. All checks below ran in Chromium at iPad Pro 11-inch sizes (1194×834 landscape, 834×1194
portrait). **None of it has been seen on a physical iPad yet** (HANDOFF-5.0.6.2.md, owner checklist).

## 1. Safe areas (installed PWA)

`index.html` already used `viewport-fit=cover` and a `black-translucent` status bar, so in the installed app the shell
ran under the status bar and the Home indicator. Now:

- `:root` exposes `--sa-t`, `--sa-b`, `--sa-l` = `env(safe-area-inset-top|bottom|left, 0px)`.
- The shell (`.app`) is padded by the top inset; the fixed sidebar adds the top, bottom and left insets to its padding (and the left inset to its width and to the content margin).
- The scroll area subtracts the top inset from its height and pads its end by the bottom inset, so the last item clears the Home indicator.
- Full-screen sheets pad their top and bottom; the notification panel sits below the top bar plus the inset.
- iPad has no side insets in either orientation; the left inset is handled for completeness.

J153 sets the inset variables to 24 px (status bar) and 20 px (Home indicator), because Chromium cannot emulate
`env(safe-area-inset-*)`, and checks the top bar, sidebar, Settings link, scroll end, notification panel and a sheet
heading in both orientations.

## 2. Safari dynamic toolbars

- The shell height uses `100dvh` (with a `100vh` fallback for engines without dynamic units): `.app`, `body`, the scroll area, the ≤ 740 px layout. Sheets (`86dvh`), the command palette and notification panel (`72dvh`) and menus (`100dvh − 16px`) use dynamic units too.
- The content column (`.main`) is a flex column of the screen's height (`100dvh` minus the top inset); the scroll area takes whatever the top bar and any notice above it leave. Before `aa00371` the scroll area had a fixed `100dvh − 66px`, so a notice above it (storage warning, interrupted-restore alert, the verification-build banner) pushed the bottom of the page off-screen; the first full qualification caught it in the O-2 build.
- The scroll area is the only scroll container; the document never scrolls, so Safari's toolbar can collapse or expand without moving fixed elements out of reach.
- J156 changes the viewport height (834 → 760 → 700 → 834) and checks that the scroll area always ends at the visible bottom edge and the document never scrolls, then inserts a 52 px notice above the content and checks the same.

## 3. Portrait layout

At 834 px the sidebar took 205 px (a quarter of the width) and the top bar wrapped onto several lines. In portrait
between 741 and 1100 px:

- The sidebar becomes a **120 px rail**: icon over a short label for every destination, the Assignments count as a badge, Settings and the profile at the bottom. The brand name and version stay in the accessibility tree (visually hidden), so the brand link keeps its name.
- 120 px, not narrower, so the dashboard grid stays below 680 px and Dashboard Studio keeps its specified **2 portrait columns** (DASHBOARD-STUDIO-SPECIFICATION.md; J86, J95). An 88 px rail was tried first; it gave the dashboard 3 columns.
- The top bar is one line: the breadcrumb shows only the page name and the ⌘K hint is hidden (touch).
- Landscape is unchanged (240 px sidebar, current term card, full top bar).

J154 checks the rail width, every destination's accessible name, one-line top bar, no horizontal scroll, navigation
from the rail, and the landscape sidebar.

## 4. Assignments filter row

The toolbar did not wrap: in portrait it needed 693 px in 577 px, squeezing the search field to a sliver and cutting off
Sort. It now wraps, the search field keeps at least 120 px and grows, and no filter is hidden. In portrait the filters
take two rows; in landscape the Grouped/List switch now sits on a second row because the search field no longer
shrinks to make room for it (a deliberate change; the search field is about 225 px wide there now). J155 checks no overflow, every control inside the toolbar, a usable
search field and a working search, in both orientations.

## 5. Home Screen icon

iPadOS does not use SVG for Home Screen icons. Added, rendered from the existing artwork (`northstar-icon.svg`) without
its rounded corners, because iPadOS and Android launchers apply their own mask:

- `apple-touch-icon.png` (180×180) with `<link rel="apple-touch-icon">` and `apple-mobile-web-app-title` = NORTHSTAR;
- `icon-192.png` and `icon-512.png` in the manifest, the 512 px also as `maskable` (the rings sit inside the 80 % safe zone);
- the SVG stays for browsers, now `purpose: any` only (its transparent corners made it unsuitable as maskable).

All three are precached with the shell. J157 checks the declarations, the served content type and the PNG dimensions.

## 6. Offline fonts

The fonts came from a Google Fonts `@import`. The service worker ignores cross-origin requests, so they were never
cached and an offline launch fell back to system fonts. Now:

- DM Sans and Manrope (variable, one file each) and DM Mono 400 and 500, latin subset, are served from `public/fonts/` (79 KB in total) with their SIL Open Font License 1.1 texts.
- `@font-face` rules with `font-display: swap`; no `unicode-range`, so characters outside the latin subset fall back to the system font.
- The four files are part of the service worker's precached shell, so the first offline launch after install already has them.
- The Content-Security-Policy now defaults to `font-src 'self'` and `style-src 'self'` (the Google origins only with `selfHostedFonts: false`).

J157 checks that the fonts are in the cache, that after an offline reload DM Sans, Manrope and DM Mono are loaded, and
that no request goes to Google.

## 7. Physical iPad checks still required

The owner checklist is in HANDOFF-5.0.6.2.md. It covers: the status bar and Home indicator in the installed app, Safari
toolbar collapse while scrolling, portrait rail, filters, Home Screen icon, an offline launch, Pencil and finger drags in
Dashboard Studio, and frame timing (MOTION-FOUNDATION-5.0.6.2.md §5).
