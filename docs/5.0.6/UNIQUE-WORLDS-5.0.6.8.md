# Unique Theme Worlds — application 5.0.6.8

Owner decisions:
- **D-5068-01:** each world has its own shell and components. Content and order are the same everywhere.
- **D-5068-02:** world styles load on demand; budgets measure the first load plus a per-world limit.

This document extends THEME-WORLDS-5.0.6.6.md, which covers materials and tokens, and MOTION-5.0.6.6.md.

## 1. What a world may and may not change

| A world may change | A world may not change |
| --- | --- |
| Rail form, position and width (floating, docked, slim capsule, no panel); top bar form | Which navigation items exist and their order (J170) |
| Card and control shapes (radius, rectangular or pill buttons), density, header treatment | Which dashboard cards are shown and their order, or what they contain (J170) |
| Typography: display font, weight and tracking | Academic data, statuses, links and the Canvas hand-off |
| Badges, progress bars, empty-state ornament, glance-row chips | Accessibility: contrast (all seven worlds, every route) and targets of at least 24 px. The page itself never scrolls, and nothing scrolls sideways (J176, both orientations) |
| Motion character: the timing of every transition and glide, only when Reduce Motion is off | Reduced-motion behaviour (the guard rejects motion changes outside `prefers-reduced-motion: no-preference`) |

## 2. The worlds

| World | Shell | Components | Type | Motion character (fast / base / slow) |
| --- | --- | --- | --- | --- |
| **Midnight** (base) | Floating rail and translucent top bar | Navy panels with a hairline rim | Manrope 600 | 140 / 200 / 320 ms |
| **Nebula, "Orbit"** | Slim floating capsule (112 px) of captioned icon stations. Brand mark only, compact term meter | Glowing panels, constellation markers on card titles, luminous badges and violet-to-pink bars, starlit empty state | Manrope 500, open tracking | 160 / 240 / 380 ms (weightless drift) |
| **Ember, "Hearth"** | Editorial sidebar docked flush to the edge (252 px), serif masthead, ruled top bar | Square corners, rectangular buttons, card titles ruled in amber, square badges, thin amber progress, a rule as the empty-state ornament | Serif (New York on iPad) | 160 / 260 / 400 ms (calm) |
| **Liquid Glass, "Float"** | Floating rail with a 16 px gap, and a floating capsule top bar | Specular glass on every control, badge and chip, a spectral progress bar, a glass bead as the empty-state ornament | Manrope 500 | 180 / 260 / 460 ms (fluid) |
| **Frost, "Crisp"** | White docked sidebar (232 px) with a solid blue selection | Header bands on every card, rounded-rectangle buttons, solid status chips, solid blue bars | Manrope 700 | 100 / 160 / 240 ms (crisp) |
| **Aurora, "Horizon"** | No rail panel and no bar: navigation and title float on the polar sky | Aurora underline on card titles, teal-to-violet progress, gradient-edged glance chips, an aurora arc as the empty-state ornament | Manrope, tight tracking | 150 / 240 / 380 ms (gentle sway) |
| **Light, "Classic"** | Docked white sidebar, plain top bar, no blur | Flat cards, borderless badges | Manrope | 140 / 200 / 320 ms |

In iPad portrait every world keeps its own character in a compact rail: Nebula's capsule, and icon rails for the docked
and floating worlds. J176 checks all seven in both orientations on five pages.

The Settings gallery previews each world's own shell: rail form, card corners and header band.

## 3. Architecture

- **One file per world:** `src/worlds/<id>.css` holds the world's token block (every colour role, checked by the guard), then its
  shell, components, preview and motion character.
  - Every selector starts with `[data-theme="<id>"]`.
  - Broad component overrides use `:where(...)` so they do not out-rank the base design's own relationships (for example,
    "a panel inside a panel is flat").
  - Midnight is the base design: tokens.css and the shared stylesheets.
- **Loading** (`src/features/appearance/world-styles.ts`):
  - At startup the saved world loads before the first render, waiting at most 1.5 s.
  - Choosing a world loads it, then reveals it.
  - Settings loads all worlds for the gallery.
  - A world chosen in another tab loads when it arrives.
  - A loaded world stays loaded: its rules can only match its own `[data-theme]`.
- **Offline:** the build lists every world file in `index.html` as `<link rel="x-northstar-world">`, an inert rel that
  browsers do not fetch. The service worker precaches and pins every stylesheet `index.html` names, so switching world works
  offline (J175).
- **Motion:** CSS transitions read the world's `--ns-motion-*` tokens. Script glides read them too: FLIP, glide-back and
  counters use `motionMs()`. Reduced motion is unchanged: 120 ms fades, nothing moves.
- **Guard** (`scripts/check-architecture.mjs`, NS-UX-001/002):
  - Colour literals are allowed only in tokens.css and world files.
  - No `[data-theme]` rules in shared stylesheets.
  - In world files: every selector scoped to its world, keyframes named `ns-<id>-*`, motion changes only under
    `no-preference`, the world registered with the loader, and the exact colour roles defined. Light worlds carry the
    light course shades.
  - Each rule was negative-tested.

## 4. Budgets (D-5068-02; no limit raised)

| | 5.0.6.7 | 5.0.6.8 | Limit |
| --- | --- | --- | --- |
| CSS first load, raw (base + largest world) | 136.61 KiB (everything) | **129.43 KiB** (124.48 + Nebula 4.95) | 140 |
| CSS first load, gzip | 25.23 KiB | 24.42 KiB | 30 |
| Largest world file, raw | — | 4.95 KiB (Nebula) | 12 |
| JavaScript raw / gzip | 973.89 / 288.23 KiB | 975.44 / 288.83 KiB | 990 / 294 |
| Total gzip (JavaScript + first-load CSS) | 313.46 KiB | 313.25 KiB | 320 |

World files, raw / gzip:

| World | Raw | Gzip |
| --- | --- | --- |
| Aurora | 3.34 KiB | 1.18 KiB |
| Ember | 3.73 KiB | 1.32 KiB |
| Frost | 4.07 KiB | 1.39 KiB |
| Glass | 3.77 KiB | 1.31 KiB |
| Light | 2.61 KiB | 1.00 KiB |
| Nebula | 4.95 KiB | 1.64 KiB |

Moving the worlds out of the base CSS freed about 7 KiB of first-load CSS, which leaves room for later visual work.

## 5. Tests

| Journey | What it checks |
| --- | --- |
| J170 (revised) | Each world has its own backdrop, card material and shell. Content is identical in every world: navigation items, dashboard cards and glance links, in the same order. Shell checks: Ember, Frost and Light docked at x=0; Midnight floating at 12; Nebula's rail under 110 px; Glass's capsule top bar; Aurora's rail without a panel |
| J175 | Midnight fetches no world file. index.html lists all six. Choosing Nebula fetches only Nebula. Offline, choosing Ember restyles the app to the docked serif shell |
| J176 | Landscape and portrait, every world, five pages: no sideways or page scrolling, all navigation and the profile on screen, navigation targets at least 24 px |
| Existing | Contrast for all seven worlds on every route; J171–J174 previews, reveal, navigation mark, counters; reduced motion |

Physical iPad verification of this release is pending (HANDOFF §5).

## 6. Adding a world

1. Add it to `src/domain/worlds.ts`.
2. Create `src/worlds/<id>.css`: first its token block with every colour role, then its shell, components, preview and motion
   (under `no-preference`).
3. Import it in `world-styles.ts`. The guard lists anything missing.
4. Add it to the `WORLD_STYLESHEET` pattern in `scripts/bundle-budget.mjs`; a unit test checks that list against the
   registry.
5. J170, J176 and the contrast journey cover it once it is in their world list.
