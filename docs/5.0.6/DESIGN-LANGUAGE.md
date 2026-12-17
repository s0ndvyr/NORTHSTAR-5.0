# NORTHSTAR design language and Theme Worlds

Living reference for the Experience Transformation (owner directive 2026-12-17, decisions D-5063-01…03).

## 1. Provenance of Midnight (D-1)

The locked Midnight reference from earlier phases **could not be recovered**: no image or design file exists in the
repository or its history (5.0.6.0 audit F.3). Midnight is therefore a **documented design proposal**, not a copy of an
approved original. Its anchors:

- the accepted 5.0.6.2 Midnight implementation (palette, typography, brand mark);
- the frozen 4.4 premium styles;
- the owner's three inspiration images of 2026-12-17, explicitly *not* approved layouts: a warm-black dashboard with a
  golden light beam and glass cards, a red-orange "Bag-Gees" dashboard, and a navy "Finova" iPad dashboard.

What was taken from them is the *direction*, not layouts: floating glass navigation, generous radius, cards that read as
layered material with a lit top edge, a single soft ambient light source above the content, pill controls, an accent
glow on the active item, and large calm display headings. The owner judges the proposal on the iPad preview.

## 2. Architecture

| Layer | Where | What |
|---|---|---|
| World roles | `src/tokens.css` | 33 colour roles per world, as RGB channels (`--ns-surface-panel`, `--ns-text-muted`, `--ns-accent`, `--ns-state-danger`, …). Midnight is `:root`; every other world is a `[data-theme="<id>"]` block that must define exactly the same roles (guard NS-UX-002). |
| Design tokens | `src/tokens.css` | Shape (`--ns-radius-sm/md/lg/xl/pill`), material (`--ns-blur`, `--ns-panel-alpha`, `--ns-panel-sheen`, `--ns-panel-edge`), light (`--ns-elevation`, `--ns-glow`, `--ns-ambient-1/2`), type (`--ns-display-weight/tracking`) and motion. Any world may override them. |
| Primitives | `src/design.css` (loaded last) | The shared components every screen is built from: canvas and ambient light, floating rail, top bar, the one panel material (cards, widgets, stats, sheets, menus), buttons, inputs, segmented controls, chips and badges, display type, the world gallery. Nothing in it is world-specific. |
| Registry | `src/domain/worlds.ts` | Id, name, tagline and light/dark scheme of each world. The id is the stored theme (`northstar-5-appearance-v1`). |
| Selection | `AppearanceProvider` | Sets `data-theme` on `<html>` (before the first paint in `main.tsx`, then in a layout effect) and on `.app`; a world change cross-fades through the View Transitions API where supported, never with reduced motion. |

Rules (enforced by `scripts/check-architecture.mjs`):
1. No colour literal outside `tokens.css` (NS-UX-001).
2. No `[data-theme]` rule outside `tokens.css`: a world is a token block, never a stack of component overrides (NS-UX-002).
3. Every world defines every role; every world in the registry has a block; every light world gets the light course shades.

The 5.0.6.2 palette layer, its 190 numbered roles and the 86 Light override rules were removed by mapping each colour
reference to the world role of its property, hue and lightness (CSS 131.9 → 117 KiB before the worlds were added).

## 3. Midnight (flagship)

- **Canvas:** deep navy `8 13 24`, two ambient lights (accent-deep from above the content, a faint accent glow at the lower right), fixed while scrolling.
- **Navigation:** a floating glass rail 12 px from the screen edges, radius 26, blurred and lit at its top edge; the active destination is an accent-tinted pill with a soft glow. Portrait: the same rail, 108 px wide, icons with labels.
- **Surfaces:** one panel material (gradient of raised → panel surface, 1 px rim at 10 % of the border role, inset top sheen, long soft elevation shadow), radius 20.
- **Controls:** pill buttons; the primary button is an accent gradient with dark ink and a glow; quiet and icon buttons are translucent pills; inputs are soft wells (radius 14).
- **Badges:** state colour fills with the canvas colour as ink (a state colour always contrasts with its world's canvas).
- **Type:** Manrope display at weight 600 and −0.035 em tracking for page titles; DM Sans body; DM Mono eyebrows.

## 4. The worlds

| World | Scheme | Character | Distinct material and light |
|---|---|---|---|
| **Midnight** | dark | the flagship: deep navy glass, quiet blue glow | as above |
| **Nebula** | dark | violet depths, drifting cosmic colour | violet surfaces, violet and magenta ambient lights |
| **Ember** | dark | warm black, amber heat, firelit horizon | warm surfaces, orange accent and glow, tighter radius (18/22) |
| **Liquid Glass** | dark | translucent layers with bright rims over vivid colour | panels at 42 % opacity, 30 px blur, bright rims and sheen, larger radius (24/30), vivid blue and violet ambient |
| **Frost** | light | crisp, icy, bright daytime focus | near-white frosted panels (86 %), cool shadow, icy ambient, tighter radius (16/22), light course shades |
| **Aurora** | dark | polar night with green and violet aurora (the sixth official world) | deep teal surfaces, mint accent, green and violet ambient |
| Light | light | the classic bright workspace (not an official world; kept for continuity) | white panels, light course shades |

Every world passes the WCAG AA text-contrast check on every route and the course-colour check (J148).

## 5. Extending

A new world (or, later, a user-made theme) is: one registry entry and one token block with all 33 roles (the guard
lists any missing). Optional: shape, material and ambient overrides. Nothing else changes; no component CSS is touched.
