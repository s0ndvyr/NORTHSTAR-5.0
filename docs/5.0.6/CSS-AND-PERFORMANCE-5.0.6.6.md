# CSS architecture and performance — application 5.0.6.6

## 1. CSS audit and refactor

The stylesheets load in this cascade order (main.tsx): tokens → styles → workspaces → workspaces-503 →
dashboard-504 → developer-console → academic-563 → design. design.css holds the shared primitives every screen is
built from and loads last. Each step below was verified with the evidence tools in
`docs/5.0.6/evidence/css-architecture/`:

- `style-snapshot.cjs` records the full computed style and box of every element on 25 screens per world.
- `compare.cjs` diffs two snapshots.

| Step | Tool | Result | Proof |
| --- | --- | --- | --- |
| Dead declarations | `dead-declarations.mjs` (postcss cascade analysis: a declaration fully overridden by a later same-context rule, keeping fallbacks, `!important` and modern-value fallbacks) | 74 removed | Snapshots IDENTICAL on 50 screens (Midnight, Glass) |
| Unreachable selectors | `unused-selectors.mjs` (every class a selector names must be producible by the source, including `prefix-` + value patterns) | 3 removed (`.theme-panel`, `.theme-options`, `.coursework-reading`). The stylesheet is otherwise live | Same |
| Text aliases | 348 uses of `rgb(var(--ns-text-…))` rewritten to `var(--ink…)`. `--line` and `--muted` moved from `:root` into the per-world block | −5.1 KiB built | Snapshots identical on 75 screens (Midnight, Glass, Frost), except the two intended select fixes |
| Undefined properties | New guard rule (NS-UX-001): every custom property read without a fallback must be defined in a stylesheet or set by the code | Found 15 reads of `--text`, `--accent` and `--surface`, left over from before the token system. Fixed | Guard |
| World materials | Per-world composites replace hard-coded gradients in design.css (THEME-WORLDS-5.0.6.6.md) | Body, rail, top bar, cards, selection, primary fill and tints are all tokenised | Contrast journeys, all 7 worlds |

**Duplicate and conflicting selectors.** 43 of 1,449 selectors (counted with their @media context) appear in more
than one file. This is by design: a later file refines an earlier one, such as design.css primitives over styles.css.
After dead-declaration removal, no property in them is fully overridden. Merging them further would mean rewriting
each area by hand and cannot be proven mechanically, so it is deferred to the planned per-area restyle (§4).

**`!important`.** There were six uses. Three in `.personal-note` and `.dc-danger` were replaced by specificity
(`.assignment-main .personal-note`, `.quiet-action.dc-danger`). Snapshots stay IDENTICAL on 50 screens (Midnight,
Frost). The three remaining uses are all in the global reduced-motion rule, which must beat every component
transition. A new guard rule rejects `!important` anywhere else; it was negative-tested by inserting one, and the
guard failed.

**Colour literals.** None outside tokens.css (guard).

**Page overflow (5.0.6.7).** `.main` now has `overflow: clip`. `.scroll` is the only scroller. Without the clip, the page-entry animation, which starts the page 7 px lower, could leave the document itself scrollable by 2–7 px while the navigation mark glided (Chromium kept the stale overflow). This was found by GitHub qualification (J156) and reproduced locally. J172 now asserts it can't happen, and fails without the fix.

## 2. Bundle sizes (budgets D-5065-01, unchanged)

| | 5.0.6.5 (`16e5c6d`) | 5.0.6.6 | Budget |
| --- | --- | --- | --- |
| JavaScript raw | 971.76 KiB | 973.89 KiB (+2.1) | 990 |
| JavaScript gzip | 287.52 KiB | 288.23 KiB (+0.71) | 294 |
| CSS raw | 136.18 KiB | 136.59 KiB (+0.41) | 140 |
| CSS gzip | 24.21 KiB | 25.22 KiB (+1.0) | 30 |
| Total gzip | 311.73 KiB | 313.45 KiB (+1.7) | 320 |

How CSS moved: 136.18 → 133.42 (dead declarations) → 138.75 (world materials) → 133.66 (aliases and dead selectors)
→ 136.59 (motion, glance row and polish; final, at `cdcd7a3`). The world system cost about 5.3 KiB raw, almost all of it paid for by the
cleanup. No images or fonts were added. Every backdrop is a CSS gradient, and offline behaviour is unchanged.

## 3. Rendering (A/B, same machine)

`docs/5.0.6/evidence/performance-5.0.6.6/measure.cjs` serves both builds side by side and alternates them in every
iteration. Setup: 9 runs per world, headless Chromium, 1194×834, 4× CPU throttling. The table shows medians in ms,
before → after, with the after build's interquartile range. Raw data: `ab.json`.

| World | First contentful paint | Style recalc (load) | Layout (load) | Script (load) | Route change to Assignments | World switch (style+layout+2 frames) |
| --- | --- | --- | --- | --- | --- | --- |
| midnight | 1204 → 1292 (1212–1388) | 150.7 → 177 (159.1–188.8) | 230.9 → 263.3 (252.3–352.2) | 1115.2 → 1188.6 (1126.2–1304.3) | 505 → 492 (404–494) | 144.2 → 141.4 (105.9–159.1) |
| nebula | 1136 → 1060 (960–1184) | 135.4 → 133.4 (121.5–154.9) | 231.2 → 199.5 (181–238.2) | 1067.1 → 933.9 (900.4–1090.8) | 437 → 451 (323–541) | 136.6 → 122.2 (106.7–141.6) |
| glass | 1104 → 1200 (1000–1212) | 144.3 → 148 (137.5–178.3) | 224.7 → 224.5 (215.8–276.8) | 1029.5 → 1062.9 (870.1–1161.5) | 377 → 447 (408–499) | 135.9 → 130.6 (120.3–135.8) |
| ember | 980 → 960 (948–1108) | 115.4 → 117.5 (114.8–135.3) | 201.8 → 185.7 (180.8–233.4) | 874.2 → 846.6 (820.5–1057.4) | 369 → 425 (378–466) | 110.9 → 116.4 (114–120.4) |
| frost | 1068 → 1080 (1016–1372) | 136.1 → 152.4 (142.5–175) | 207.3 → 210.3 (197.3–249) | 965.8 → 972 (922.8–1205.7) | 407 → 445 (370–499) | 105.6 → 140.1 (122.1–148.1) |

**Reading the table.** Script time does not depend on styling at all, yet it moves by ±10% between runs; that is the
noise floor. Most differences fall within it and go both ways. The two with a consistent sign:

- Style recalculation is up about 5–15% in Midnight and Frost. The likely cause is the composite tokens now resolved
  on `[data-theme]` elements and the `:has()` empty-state rule.
- Route change is up about 10–15% in Ember and Glass. The likely cause is the gliding navigation mark and counter
  roll at the start of navigation.

Both are tens of milliseconds at 4× throttling. Paint and compositing (blur, gradients) are not covered: they run off
the measured main thread, and the container has no GPU.

**What this does not establish:** iPad frame rate or 120 Hz smoothness. See the physical checklist in HANDOFF §5.

## 4. Deferred, with reasons

- **Per-area hand consolidation of the refining selectors (§1).** Cannot be proven mechanically. Best done during
  each area's next restyle.
- **Route-level code splitting (audit D-4).** It would ease the JavaScript budget, but it changes offline pre-caching.
  It needs its own journeys, so it stays out of this visual initiative.
- **Animated (moving) ambient backgrounds.** Rejected. Continuous animation costs battery and paint on iPad, and the
  directive asks for no continuous animation.
