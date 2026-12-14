# NORTHSTAR 5.0.6.2 — Performance and bundle budgets

Budgets are unchanged from D-5061-01: JavaScript raw 925 KiB and gzip 272 KiB, CSS raw 135 KiB and gzip 30 KiB, total
gzip 300 KiB (`apps/web/scripts/bundle-budget.mjs`; `npm run check:bundle`). **No limit was raised.** Fonts and icons
are not JavaScript or CSS and are not counted by the budget (§3).

## 1. Before and after

Measured by building each commit in its own worktree (`vite build`, then `check-bundle-budget.mjs` with
`NORTHSTAR_BUNDLE_DIR`). Values differ from a build in the main tree by a few hundredths of a KiB because the build
identity string differs.

| Commit | What it adds | JS raw | JS gzip | CSS raw | CSS gzip | Total gzip |
|---|---|---|---|---|---|---|
| `bf97a6a` | 5.0.6.1 baseline | 904.68 | 265.34 | 134.76 | 24.10 | 289.43 |
| `05a4b26` | archived-course pinning (D-5062-01) | 904.79 | 265.35 | 134.76 | 24.10 | 289.45 |
| `14ae161` | first colour migration (superseded) | 904.79 | 265.35 | 133.60 | 22.73 | 288.08 |
| `a0326ff` | exact colour roles, `--ns-` names, motion foundation | 909.04 | 266.96 | 130.25 | 23.39 | 290.35 |
| `7726d51` | iPad, Safari and PWA | 909.04 | 266.96 | 131.84 | 23.73 | 290.69 |
| `aa00371` | qualification fixes (final; figures from the qualification run) | 909.18 | 267.02 | 131.86 | 23.74 | 290.76 |
| **Change from `bf97a6a`** | | **+4.50** | **+1.68** | **−2.90** | **−0.36** | **+1.33** |
| **Limit / headroom** | | 925 / 15.82 | 272 / 4.98 | 135 / 3.14 | 30 / 6.26 | 300 / 9.24 |

## 2. Where the bytes went

- **JavaScript +4.50 KiB:** the motion foundation, `src/domain/motion.ts` (spring simulation, FLIP maths) and `src/motion/motion-hooks.ts` (`installMotion`, `useFlip`, `glideBack`, `useSegmentIndicator`), plus its wiring in Dashboard Studio, the course pages, `App.tsx` (`routeKey`) and `main.tsx`. The pinning change added 0.11 KiB.
- **CSS −2.90 KiB, as the net of:**
  - colour consolidation: Light overrides 147 → 86 rules, palette tokens 360 → 79, single-use palette values written into their roles, Light values equal to Midnight not repeated (DESIGN-SYSTEM-5.0.6.2.md);
  - the role prefix `--ns-role-` → `--ns-` (about 4.3 KiB of the minified CSS was the repeated `role-` segment);
  - exact text roles (the correction in `a0326ff`) cost more roles than the first migration's merged ones;
  - motion: about 1.6 KiB minified added (tokens, `ns-enter`, press feedback, disclosure, tab panel, indicator), less the seven keyframes and four reduced-motion rules it replaced, and two unused keyframes removed;
  - iPad and PWA (`7726d51`): +1.59 KiB (safe-area variables and padding, `dvh` with fallbacks, the portrait rail, the filter-row wrap, four `@font-face` rules), less the removed Google Fonts `@import`.
- **No dependency added.** The only change to `package.json`, the lockfile and the Worker `package.json` is the version field (5.0.6 → 5.0.6.1).

## 3. Assets outside the budget

| Asset | Size | Loaded |
|---|---|---|
| `fonts/dm-sans-latin.woff2` | 36.1 KiB | on first use; precached by the service worker |
| `fonts/manrope-latin.woff2` | 23.9 KiB | same |
| `fonts/dm-mono-400-latin.woff2`, `-500-` | 8.5 KiB each | same |
| `apple-touch-icon.png`, `icon-192.png`, `icon-512.png` | 11.3, 12.3, 41.6 KiB | by iPadOS and the install prompt; precached |

The fonts replace the same files that were previously downloaded from Google on every first visit; the network cost for
a user is about the same, and they now work offline. Counting them in "total gzip" would add about 77 KiB (woff2 does not
compress further) and exceed the 300 KiB limit; whether fonts should have their own budget is an owner decision (it was
suggested in the 5.0.6.1 handoff and is listed in HANDOFF-5.0.6.2.md).

## 4. Runtime

- Glides animate only `translate` and `opacity` (compositor-only in Safari and Chromium); no layout property is animated.
- FLIP measures offsets with `offsetLeft/offsetTop` once per layout commit (not every frame) and only for Dashboard Studio cards; drag still processes one pointer sample per animation frame (unchanged since 5.0.4).
- The selection indicator re-measures on resize through one `ResizeObserver` per control.
- Frame timing on a 120 Hz iPad has **not** been measured (MOTION-FOUNDATION-5.0.6.2.md §5 gives the method).
