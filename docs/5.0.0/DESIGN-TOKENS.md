# NORTHSTAR 5.0 — Design Tokens (NS-UX-001, queue U-7)

**Date:** 2026-11-27 · **Source of truth:** `apps/web/src/tokens.css`, imported first by `src/main.tsx` · **Enforced by:** `npm run check:architecture`

> **Superseded in part by 5.0.6.2** ([DESIGN-SYSTEM-5.0.6.2.md](../5.0.6/DESIGN-SYSTEM-5.0.6.2.md)): role tokens are now named `--ns-<category>-*` (the `--ns-role-` prefix was dropped), most rules use roles, and the palette holds 79 tokens. The history below is unchanged.

## 1. What changed

Before this change, `styles.css` and `workspaces.css` held **692 hand-written colour literals with 468 distinct colours**. There was no shared token layer, and the Light theme was a set of per-selector overrides.

Now:
- Every colour in both stylesheets is a reference to a token in `tokens.css`.
- The architecture check fails on any colour literal outside `tokens.css` (stylesheets and inline styles) and on any undefined `--ns-*` token.
- Negative controls: an injected `#123456` and an undefined token both fail.

## 2. Two layers

| Layer | Names | Purpose | Theme behaviour |
|---|---|---|---|
| **Palette** | `--ns-<family>-<L*>[letter]` holding an RGB triple, for example `--ns-blue-76a: 169 190 220`. Families: slate (neutral), blue, red, orange, amber, green, teal, white, black. `L*` is CIE lightness, 00–100 | Every colour the design uses, exactly once | Fixed. Opacity is applied at the use site: `rgb(var(--ns-blue-76a) / 0.11)` |
| **Semantic roles** | `--ns-role-*` | The API for new and migrated rules | Switches: Midnight value on `:root`, Light value on `.app[data-theme="light"]` |

### Semantic roles (Midnight / Light)

| Role | Use |
|---|---|
| `surface-app`, `surface-panel`, `surface-raised` | App background; cards and panels; raised controls, inputs and hover fills |
| `text-primary`, `text-secondary`, `text-muted` | Body and headings; supporting text; meta labels (≥ 4.5:1 on panels) |
| `border-subtle` | Hairlines (apply opacity at the use site) |
| `accent` | Brand accent, active indicators |
| `focus-ring` | Keyboard focus outline |
| `nav-active-text` | Active navigation item |
| `state-danger`, `state-success`, `state-warning`, `state-info`, `state-neutral` | Missing; Submitted; Not started; In progress; Graded/provider-neutral |
| `chart-1` … `chart-4` | Small bars, progress, gradient start and end |

The exact values are in `tokens.css`. They were taken from the colours those rules used before, so nothing changed visually.

## 3. Rules already migrated to roles

These rules now use roles, and their separate Light-theme overrides were deleted because the role switches instead:
- `.status-missing`, `.status-submitted`, `.status-not_started`, `.status-in_progress`, `.status-graded`
- `.nav-link.active` (text and accent bar)

The Light `.nav-link.active` rule keeps its role references, because the generic Light `.nav-link` rule would otherwise win on specificity. That was found by the computed-style diff on the first attempt (ΔE 21.8 on the active item), then fixed.

## 4. How the change was verified

| Check | Result |
|---|---|
| Computed styles of every element on 13 routes × 2 themes (5,438 elements; colour, background, borders, outline, shadows, fill, stroke, caret), before against after | 4,856 identical. 582 differ in colour value only, with no structural or opacity change. Largest difference **ΔE 1.88** (below the ~2.3 just-noticeable difference) |
| Text colours | Colours used directly in `color` declarations are exact. 54 elements coloured through the `--muted` custom property moved by at most ΔE 1.88 |
| Contrast journeys J27/J28 (both themes, computed plus pixel-sampled gradients) | Pass. A first attempt that also merged text colours failed them (4.36–4.46:1), so text colours are kept exact |
| Full suite | 37 passed + 1 skipped (default); 38 passed (CSP enforced) — offline qualification bundle, not CI |
| Architecture check | Pass; both negative controls fail as expected |

The tooling is kept for provenance and for future migrations:
- `docs/5.0.0/tooling/tokenize-colours.py` (the one-time generator)
- `docs/5.0.0/tooling/computed-style-snapshot.cjs` (the diff harness)

## 5. What is deliberately not done in 5.0.0

The palette has **360 tokens**, because the existing design really does use that many distinct colours. 246 of them are blue variants, most of them text colours tuned per rule for contrast.

Consolidating them into a short ramp (for example 10–12 steps per family) would change how both themes look. You asked to preserve the Midnight identity and the Light theme, and that kind of visual consolidation is the work of **5.0.6 Visual Refinement & Release**. This is recorded as a refinement input, not as an unfinished foundation item:
- The foundation requirement (one authoritative, enforced colour source shared by every workspace, with a semantic layer) is met.
- The migration path for the remaining Light-scoped overrides is defined here, and is safe because the computed-style diff detects any change.

## 6. How to add or change colours

1. Never write a colour literal outside `tokens.css`; the check will fail.
2. New rules use `--ns-role-*`. If no role fits, add a role with both theme values instead of reaching for a palette token.
3. When migrating an existing base rule plus its Light override to a role:
   - capture `computed-style-snapshot.cjs` before;
   - change the rule;
   - capture again and diff;
   - run the accessibility journeys.

   Delete the Light override only when the diff is empty for that element.
