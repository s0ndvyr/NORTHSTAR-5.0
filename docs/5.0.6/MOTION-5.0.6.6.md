# Motion engine — application 5.0.6.6

This document extends MOTION-FOUNDATION-5.0.6.2.md. NORTHSTAR's motion is built in-house: there is no animation
library, and the cost is about 1.6 KiB of JavaScript.

## Principles

- Fast, spring-like movement that is never bouncy. The single spring is `SPRINGS.snappy` (stiffness 420, damping 30,
  about 6% overshoot). It is sampled to CSS `linear()` where supported (Safari 17.2+), with a bezier fallback.
  `--ns-ease-spring` carries the same curve, so CSS transitions and Web Animations move alike.
- Only `transform`/`translate`, `opacity` and `clip-path` are animated. Layout properties, blur and backdrops never
  animate, and nothing loops.
- Reduced motion (`prefers-reduced-motion: reduce`): nothing moves or scales. Feedback becomes a 120 ms fade or a
  colour change. The global rule limits transitions to opacity and colour properties. J97 and the accessibility
  reduced-motion journey assert this.

## Inventory

| Interaction | Technique | Reduced motion | Since |
| --- | --- | --- | --- |
| Dashboard card move, resize, reorder, drop | FLIP (`useFlip`) with the spring | Fade only | 5.0.6.2 |
| Card entrance, sheets, menus, palette, details | `ns-enter` keyframes | Fade | 5.0.6.2 |
| Segmented controls (modes, tabs) | One sliding indicator (`useSegmentIndicator`) | Instant | 5.0.6.2 |
| **Sidebar navigation selection** | The same shared-layout indicator: one mark with the world's `--ns-mat-nav` material glides between items | Instant | **5.0.6.6** |
| **World switch** | View Transition. Chosen from a Settings card, the new world is revealed in a circle growing from the tap point (`clip-path`, 520 ms ease-out). Otherwise a cross-fade | No transition | **5.0.6.6** (cross-fade 5.0.6.2) |
| **Counted numbers** (`<Count>`: Assignments tiles, dashboard status cards, glance row) | The new number rolls in from the direction of change with the spring. Jumps of 10 or more also count through in 420 ms. Rendered as `<data value>`, so the exact value is always machine-readable | Instant with a fade | **5.0.6.6** |
| Press feedback (glance chips, Study Lab ratings, nav) | `scale: var(--ns-press-scale)` spring | Dims instead | 5.0.6.2 / extended 5.0.6.6 |
| Route change | Short fade-up (`route-enter`) | Fade | 5.0.6.2 |

Widget insertion and removal: insertion uses the card entrance, and removal lets neighbours glide into the gap
through FLIP. Both already existed and were verified, not changed.

## Performance and verification

- Every animated property is compositor-friendly. No animation reads layout per frame (FLIP measures once per commit).
- Automated: J170–J174 (e2e/theme-worlds-motion.pw.mjs), J97 (reduced motion on the dashboard), and the
  accessibility reduced-motion journey.
- **Frame rate: not verified.** Headless Chromium in a Linux container has no GPU compositing and no ProMotion
  display. **No claim is made about 120 Hz or 60 Hz smoothness on iPad.** That needs the owner's physical iPad Pro
  check (HANDOFF-5.0.6.6.md §5).
