# NORTHSTAR 5.0.6.2 — Design system: semantic colour roles, migration, theme compatibility and contrast

Source of truth: `apps/web/src/tokens.css` (header comment), enforced by `apps/web/scripts/check-architecture.mjs`
(NS-UX-001, NS-UX-002). Commits `14ae161` (first migration) and `a0326ff` (corrected migration, see §3).

## 1. Architecture

| Layer | Name pattern | Holds | Count |
|---|---|---|---|
| 1. Palette | `--ns-<hue family>-<CIE L*>[suffix]`, e.g. `--ns-blue-29b` | RGB channel triples shared by component CSS or by more than one role | **79** (was 360) |
| 2. Roles | `--ns-<category>-<name>`, e.g. `--ns-text-primary`, `--ns-surface-raised`, `--ns-state-danger` | One value for Midnight (`:root`) and, where it differs, one for Light (`.app[data-theme="light"]`) | **190** colour roles, 110 with their own Light value |
| Personal course tones | `--ns-course-<colour>` | The six D-6 colours, Midnight shade plus a Light shade (§5) | 6 |
| Motion | `--ns-motion-*`, `--ns-ease-*`, `--ns-press-*` | Durations, curves, press feedback (MOTION-FOUNDATION-5.0.6.2.md) | 8 |

Role categories (Midnight definitions): text 129, surface 32, line 9, state 5, shadow 5, chart 4, overlay 2 (scrim
colour and opacity), accent 1, focus 1, border 1, nav 1.

- **Named roles** carry a fixed meaning: `surface-app`, `surface-panel`, `surface-raised`, `text-primary`, `text-secondary`, `text-muted`, `text-on-bright`, `text-on-accent`, `border-subtle`, `line-highlight`, `accent`, `focus-ring`, `overlay-scrim`, `overlay-opacity`, `nav-active-text`, `state-danger|success|warning|info|neutral`, `shadow-base`, `chart-1…4`.
- **Numbered roles** are lightness scales of one family as they were tuned in the existing screens (`text-accent-12`, `surface-success-2`, `line-accent-3` …). In Midnight, `text-*` numbers run from lightest (most emphasis) to darkest, and `surface-*`, `line-*` and `shadow-*` numbers run from darkest to lightest. They exist so every existing rule could move to a theme-switching role without any visible change; 5.0.6.3 (Midnight) is expected to collapse them into fewer named roles.
- **Interactive states** use the same roles: hover and active fills (`surface-raised`, `surface-accent-*`), focus (`focus-ring`), selection (`accent`, `nav-active-text`, the segment indicator's `accent` at 14 %).
- **Naming change.** 5.0.6.1 used `--ns-role-*`. 5.0.6.2 drops the `role-` segment (saves about 4.3 KiB of CSS, §4). Roles and palette tokens cannot be confused: the guard derives the palette families from layer 1 and fails if a family name ever equals a role category.

Rules for new CSS (enforced or checked):
1. No colour literal outside `tokens.css` (NS-UX-001, unchanged).
2. Use a role. Direct palette uses in component CSS may only go down: ceiling **152** (was 491). Light-scoped override rules may only go down: ceiling **86** (was 147). (NS-UX-002, new.)
3. Course tones are graphic accents only (stripe, icon); text always uses a text role (§5).

## 2. Migration method

A computed-style harness (kept in `docs/5.0.6/evidence/colour-diff/`, not part of CI) builds the app before and after a
change and records, for every rendered element, `color`, `background-color`, `background-image`, the four border
colours, `outline-color`, `box-shadow`, `fill`, `stroke` and `text-decoration-color` on **50 screens**: 21 routes
(dashboard, assignments and a detail page, courses, the six course tabs, calendar day/month/agenda, Study Lab,
Gradebook, Review Center, Resources, Settings, Developer Console, Canvas, AI) and four overlays (Customize, command
palette, notifications, assignment editor), each in Midnight and Light, at 1194×834. Elements are aligned by tag
sequence, then compared in CIE76 ΔE plus alpha.

The migration script (`migrate.py`) parses the four component stylesheets, pairs each base declaration with its Light
override, clusters the (Midnight, Light) pairs per property class and hue family, writes the roles into `tokens.css`,
rewrites the declarations, and removes the Light overrides it replaced. Shared controls whose Light look also comes from
other rules (buttons, theme choices, icon actions, selects) keep their overrides: removing them changed their Light
cascade (16 regression groups in the first diff). Single-use palette values are then written into their roles, and Light
role values equal to Midnight are not repeated.

## 3. The correction in `a0326ff`

The first migration (`14ae161`) merged text colours closer than ΔE 8 and, through a bug in the script (the category of a
colour pair was looked up by the pair alone, so a pair used both as text and as a surface took whichever was seen last),
gave some text a surface role. Its diff threshold (ΔE 8.5) hid both. The full workspace suite caught it: the "9+"
notification badge fell from white to 233 237 246 on 168 96 66, 4.05:1. The migration was redone from the 5.0.6.1
stylesheets with two rules: **text roles reproduce the original colour exactly**, and the category always comes from
the declaration's property.

## 4. Results (final, `a0326ff` and later)

| Measure | 5.0.6.1 (`bf97a6a`) | 5.0.6.2 |
|---|---|---|
| Direct palette uses in component CSS | 491 | 152 |
| Light-scoped override rules | 147 | 86 |
| Palette tokens | 360 | 79 |
| Changed `color`, `fill`, `stroke`, `text-decoration-color` on 50 screens | — | **0** |
| Changed backgrounds, borders, shadows | — | 71 groups, all ΔE ≤ 8 (merged near-identical surface colours, e.g. progress tracks 169 190 220 → 175 194 219) |
| Intended change | — | the active item of `.segmented` controls: its 14 % accent tint is now drawn by the sliding indicator, same colour |
| CSS raw | 134.76 KiB | 131.86 KiB (after all 5.0.6.2 additions; PERFORMANCE-5.0.6.2.md) |

## 5. Personal course colours: contrast review

Course tones are used only as non-text graphics (the card's 3 px stripe, the course heading icon), so the requirement
is WCAG 1.4.11, 3:1 against the adjacent colour. J148 measures it from rendered pixels in both themes.

| Tone | Midnight shade | Midnight stripe / icon | Light, 5.0.6.1 shade | Light shade 5.0.6.2 | Light stripe (#fff) / icon (#f4f7fb) |
|---|---|---|---|---|---|
| blue | 92 150 232 | 5.70 / 6.46 | 3.01 / **2.80** | 58 128 227 | 3.91 / 3.63 |
| violet | 150 120 230 | 5.00 / 5.67 | 3.43 / 3.19 | 140 107 228 | 3.93 / 3.66 |
| teal | 56 178 172 | 6.64 / 7.52 | **2.58 / 2.40** | 45 143 138 | 3.88 / 3.61 |
| amber | 222 168 72 | 8.00 / 9.07 | **2.14 / 1.99** | 169 119 31 | 3.93 / 3.66 |
| rose | 226 108 140 | 5.52 / 6.25 | 3.11 / **2.89** | 220 78 117 | 3.90 / 3.63 |
| slate | 140 156 178 | 6.13 / 6.95 | **2.80 / 2.60** | 111 131 159 | 3.87 / 3.60 |

- The Light theme draws each hue at a darker lightness (same hue and saturation). The stored colour name in `northstar-5-appearance-v1` is never changed; J148 checks that nothing is written.
- The shades reach 3:1 for graphics, not 4.5:1 for small text. Course tones must therefore not be used as text colours or as backgrounds behind text; a future editor that needs coloured text uses a text role.
- J148 negative control: with the Light shades removed, J148 fails (blue icon 2.80:1).

## 6. Theme and preference compatibility

- `northstar-theme` and `northstar-5-appearance-v1` are read and written exactly as in 5.0.6.1; no data migration, no rewrite of stored preferences. Missing and malformed preferences are handled by the 5.0.6.1 appearance-store validation (its unit tests and J144 run unchanged).
- Saved Dashboard Studio layouts, course appearance, and Canvas course colours (kept separate from personal appearance) are untouched.
- Light remains a full theme (audit D-3 still open).
