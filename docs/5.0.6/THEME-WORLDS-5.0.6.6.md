# Theme Worlds and the design system — application 5.0.6.6

Owner initiative "5.0.6.5 — Theme Worlds, Visual Evolution & Interaction Engine" = application **5.0.6.6** (D-5066-02).
This document extends DESIGN-LANGUAGE.md. It covers the token architecture, each world's identity, and the rules
that keep academic behaviour identical across worlds.

## 1. Token layers

All colour lives in `src/tokens.css` (NS-UX-001). Component stylesheets never name a world (NS-UX-002). The guard
`scripts/check-architecture.mjs` enforces both rules.

| Layer | Declared on | What it holds | Who may change it |
| --- | --- | --- | --- |
| Colour roles (`--ns-surface-*`, `--ns-text-*`, `--ns-accent*`, `--ns-border-*`, `--ns-state-*`, `--ns-chart-*` …) | `:root` (Midnight) and every `[data-theme]` block | RGB channels. Opacity is applied where the role is used: `rgb(var(--ns-text-muted) / .8)` | Every world must define exactly the `:root` set (guard) |
| Shape, light, motion (`--ns-radius-*`, `--ns-blur`, `--ns-panel-*`, `--ns-motion-*`, `--ns-ease-*`) | `:root` | Scalars | A world may override any of them |
| **World materials (5.0.6.6)** | `:root, [data-theme]` | Composite values built from the roles | A world may replace any of them |
| Text aliases (5.0.6.6) | `:root, [data-theme]` | `--ink-strong`, `--ink`, `--ink-2`, `--ink-accent`, `--muted`, `--line` | Fixed. Derived from the roles |

Composites are declared on `[data-theme]` as well as `:root`. The reason is that a custom property with `var()`
references is resolved on the element that declares it and then inherited as a finished value. Declaring the
composites on every `[data-theme]` element means a Settings preview in Aurora draws Aurora's materials, even inside a
Midnight page. Before 5.0.6.6, `--ns-glow`, `--ns-elevation` and `--muted` were resolved once at the root.

### Material tokens

| Token | Used by | Purpose |
| --- | --- | --- |
| `--ns-mat-backdrop` | `body`, `.world-preview` | The canvas behind everything: ambient light plus the world's decoration. Sized in percentages so one value draws both the page and a 96 px preview |
| `--ns-mat-rail` | `.sidebar`, preview rail | Navigation rail surface |
| `--ns-mat-topbar` | `.topbar` | Top bar surface |
| `--ns-mat-card` / `--ns-mat-card-rim` | `.panel`, `.stat`, `.dash-card`, rail rim | Page surface material and its lit edge |
| `--ns-mat-nav` / `--ns-mat-nav-mark` | the navigation selection mark, `.nav-link.active` | Selected navigation item |
| `--ns-mat-accent-fill` | `.primary-action`, preview chips | Primary actions |
| `--ns-mat-tint` | `.semester`, `.avatar` | Accent-tinted inset; text on it is `--ns-text-strong` |
| `--ns-display-font` → `--display` | every heading and display numeral | World typography. System fonts only, so it works offline |

## 2. The worlds

Layout geometry is identical in every world: rail, header and cards keep the same position and width (J170). Only
materials, light and type change.

| World | Backdrop | Surfaces | Selection | Type |
| --- | --- | --- | --- | --- |
| **Midnight** (flagship, `:root`) | Quiet blue light from the top, a faint glow lower right | Navy gradient panels, hairline rim | Soft accent gradient with a hairline ring and glow | Manrope |
| **Nebula** | Fixed starfield (two tile sizes, so no visible grid) over violet and magenta clouds | Panels keep a violet underglow at the lower edge | Violet-to-magenta gradient with an outer glow | Manrope |
| **Ember** | Firelit horizon: heat rising from below, embers in the lower corners | Warm vertical gradient, amber-tinted rim | Ember bar (inset 3 px left edge) over a fading wash | Serif (`ui-serif` → New York on iPad, Georgia elsewhere) |
| **Liquid Glass** | Four vivid colour fields (blue, violet, cyan, rose) | Translucent layers (alpha .42, 30 px blur) with a diagonal reflection and a bright 1 px rim | Frosted white pill with a specular top edge | Manrope |
| **Frost** | Cold bright sky band with icy haze | Crisp white cards with a real soft shadow | Solid blue fill with a crisp ring | Manrope 700 |
| **Aurora** | Three flattened curtains of green, teal and violet light near the top | Each card carries a thin green-to-violet aurora edge | Teal-to-violet gradient | Manrope |
| **Light** (classic, kept for compatibility) | Plain, with a soft top fade | Solid white cards on a subtle shadow | Flat accent tint, no ring | Manrope |

**Liquid Glass fallback.** Where `backdrop-filter` is unsupported, or the user asks for reduced transparency, panel
alpha rises to .9, so text never sits on raw colour fields. Both cases are handled by `@supports not (...)` and
`@media (prefers-reduced-transparency: reduce)` in tokens.css.

**Avoiding generic glassmorphism.** Only Liquid Glass is translucent. The other worlds differ in backdrop composition
(stars, horizon, curtains, sky), selection treatment (bar, ring, fill, glow) and type, not just accent colour. The
Settings gallery previews render each world's real tokens.

## 3. Accessibility

- WCAG AA text contrast on every route, in all seven worlds (accessibility.pw.mjs, "<world> theme: …").
- Defects fixed in 5.0.6.6:
  - The current-term card and the avatar drew a dark navy slab in Light and Frost. They now use `--ns-mat-tint`.
  - Two selects (assignment detail, Study Lab guide) read `--surface` and `--text`, which were undefined. They drew
    the browser's black default text on dark worlds. The guard now rejects any custom property that is read but never
    defined.
- Reduced motion: see MOTION-5.0.6.6.md. Reduced transparency: see the Liquid Glass fallback above.
- All decoration is static `background-image` painted once; nothing in a backdrop animates.

## 4. Adding or changing a world

1. Add the id to `src/domain/worlds.ts`.
2. Add a `[data-theme="<id>"]` block to tokens.css with every colour role. The guard lists any role that is missing.
3. Optionally replace any `--ns-mat-*`, shape or type token.
4. A light world must join the light course-shade block.
5. J170 requires a distinct backdrop for every world. The contrast journey covers the new world once its id is added
   to its list.
