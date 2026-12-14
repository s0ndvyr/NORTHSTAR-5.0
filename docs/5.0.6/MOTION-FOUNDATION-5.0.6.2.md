# NORTHSTAR 5.0.6.2 — Motion foundation

In-house; no animation library (the bundle has none: framer-motion was removed in 5.0.4). Commit `a0326ff`.

## 1. Architecture

| Part | File | What it does |
|---|---|---|
| Timing and maths | `src/domain/motion.ts` | `MOTION` durations (fast 140 ms, base 200 ms, slow 320 ms, reduced 120 ms); `springEasing(spring)`, which simulates a damped spring (1 ms semi-implicit Euler) and returns its settle time and a CSS `linear()` curve sampled at 33 points; `flipOffset` and `resized` (FLIP geometry). Pure, unit-tested. |
| CSS tokens | `src/tokens.css` | `--ns-motion-fast/base/slow`, `--ns-ease-out`, `--ns-ease-spring`, `--ns-motion-distance`, `--ns-press-scale`, `--ns-press-opacity`, with a reduced-motion block. |
| DOM side | `src/motion/motion-hooks.ts` | `installMotion()` (start-up: replaces `--ns-ease-spring` with the sampled spring where `linear()` exists, Safari 17.2+ and Chromium); `useFlip()`; `glideBack()`; `useSegmentIndicator()`. Web Animations API only. |
| Shared enter animation | `src/styles.css` `@keyframes ns-enter` | Fade plus an offset from `--ns-enter-x/-y/-scale`, multiplied by `--ns-motion-distance`. Replaces seven separate keyframes (route-enter, route-fade, dash-in, ns-menu-in, dc-enter, sheet-in, sheet-up, palette-in); the unused cloud-drift and star-breathe were removed. |

Springs: `snappy` (stiffness 420, damping 30; about 6 % overshoot) for card glides, the selection pill and press
feedback; `gentle` (260, 28) is available for larger surfaces. Where `linear()` is not supported, the token keeps its
bezier fallback `cubic-bezier(.2,.9,.3,1.12)` (one small overshoot).

## 2. What moves, and how

| Interaction | Normal motion | Reduced motion |
|---|---|---|
| Route change | The new page enters: 7 px rise and fade, 200 ms (values from `routeTransition()`). | Fade only, 120 ms. |
| Course tab change | The six tabs of a course share one routed page (`routeKey()`), so the course header stays still; only the tab panel enters (6 px, 200 ms). | Fade only. |
| Selection (segmented controls: course tabs, Courses sections) | A pill glides to the new item with the spring (320 ms); first placement is instant. | The pill jumps; the item's own colour change is the feedback. |
| Dashboard Studio: drop, menu move, undo and redo, add, remove, resize, column change | Every card that changed place glides from its previous position with the spring (FLIP, 320 ms). A dropped card glides from under the finger, not from its old slot; a card dropped back on its own place glides home. The card under the finger is never animated; starting a drag finishes running glides first. Resized cards also settle with a short fade. | Cards change place at once; the ones that changed get a 120 ms opacity settle. |
| Press (buttons, quiet and primary links, segmented links) | Scale to 0.97 with the spring, 140 ms. | No scale; the control dims to 80 % opacity. |
| Menus, sheets, command palette, notification panel, Developer Console | Enter with the shared animation (menu −4 px, sheet 24 px from the side or bottom, palette −8 px and 0.99 scale). | Fade only, 120 ms. |
| Expand (`<details>`) | Content enters, −4 px, 200 ms. Collapse is immediate (no height animation; deliberate, to avoid layout animation). | Fade only. |

Nothing here changes layout state, focus or input handling: glides use the `translate` property (compositor-only) and
opacity; they never animate width, height or position properties.

## 3. Reduced-motion policy (changed in 5.0.6.2)

Until 5.0.6.2 a global rule cut every animation and transition to 0.01 ms, so reduced-motion users also lost fades and
colour feedback. Now:

- Nothing moves, scales or resizes: `--ns-motion-distance` is 0, `--ns-press-scale` is 1, and a global rule limits transitions to opacity, colour, background, border, outline and shadow (no `transform`, `translate`, `scale`, sizes or positions).
- Enter animations remain as 120 ms fades; press dims; FLIP becomes an opacity settle.
- This keeps the WCAG 2.3.3 guarantee (no motion animation) and adds the meaningful alternative the authorization asks for.
- The three tests that encoded the old rule (accessibility "reduced motion", J97, J130) now assert *no movement* plus *the fade exists and lasts at most 0.15 s*, using `e2e/motion-helpers.mjs`. Their names and comments record the change.

## 4. Tests

- Unit (`src/domain/motion.test.ts`, 10): spring starts at 0 and ends exactly at 1, settles within 1 s, bounded overshoot, stiffer settles sooner, heavy damping does not overshoot, valid `linear()` syntax, impossible springs rejected; FLIP offsets and sub-pixel jitter; `routeKey`.
- Browser: J149 (course tabs keep the page, panel enters, pill glides, press scales), J150 (card glides after a menu move, an undo and a pointer drag, with the spring curve and the drop position), J151 (reduced motion: tab panel, pill, press, card settles), J152 (input during running glides; a drag start finishes them), plus the updated accessibility, J97 and J130 checks. All J78–J98 dashboard journeys pass unchanged.
- Negative controls (run on 2026-12-14): with the glide disabled inside `useFlip`, J150 records 0 glides; without the reduced-motion token block, J151 fails (the tab panel animates for 0.2 s) and the accessibility check fails (it lists the elements that now move).
- Defect found by qualification and fixed in `aa00371`: `useFlip` measured layout positions by walking `offsetParent` only up to the grid, which is not a positioned element, so it measured from the page while a dropped card's release position was measured from the grid; the drop glide started 280 px away from the finger. Both are now relative to the grid's padding box, and J150 asserts the exact start (within 2 px) instead of a distance bound, in the default and O-2 builds.

## 5. 120 Hz: what is and is not known

- **Not measured.** No physical iPad was available. Chromium headless runs at 60 Hz and cannot show ProMotion behaviour.
- What the design does to make 120 Hz achievable: every glide animates only `translate` and `opacity`, which Safari runs on the compositor; durations come from tokens; no layout property is animated; drag uses one pointer sample per animation frame (unchanged from 5.0.4).
- **How to measure on the iPad Pro 11-inch:** Safari › Develop › (iPad) › Timelines, enable *Rendering Frames*, record a dashboard reorder, a course tab change and a sheet opening; frames should stay under 8.3 ms. Repeat with Low Power Mode off (ProMotion is capped at 60 Hz in Low Power Mode). Record the results in the 5.0.6.3 evidence.
