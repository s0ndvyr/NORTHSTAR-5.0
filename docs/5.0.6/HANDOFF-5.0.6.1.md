# NORTHSTAR 5.0.6.1 — Phase handoff

## Identity

- **Application version:** 5.0.6. 5.0.5.7 is frozen in the ledger as accepted.
- **Branch:** `development/5.0.6.1-academic-architecture`, created from `f1a47c1` (the accepted 5.0.6.0 audit).
- **Commits:** `20310fa` (implementation), `c09ca29` (journeys and compatibility evidence), `19b50f5` (test fixes), then documentation.
- **Not deployed.** The preview still runs 5.0.5.7 (`1f3be7c`), and production still runs 5.0.5.6.

## What exists now (verified in source and tests)

- **Model hooks and views** under `src/features`. `AcademicContext` carries the shell's state and existing actions (ARCHITECTURE-5.0.6.1.md).
- **Course workspace.** `/courses/:id/{overview,work,calendar,grades,materials,notes}`, with redirects and a switcher (ROUTES-AND-NAVIGATION-5.0.6.1.md).
- **Course organization.** Pin, the Pinned section, Arrange, and the lifecycle sections unchanged.
- **Appearance store** `northstar-5-appearance-v1`: theme, per-course colour, icon and pin, and order; validated; migration from `northstar-theme` (APPEARANCE-STORE-5.0.6.1.md).
- **Settings** in five groups, with every panel kept.

## Known limitations (verified unless marked)

1. **Two older colour fields still exist and are editable:** the local course "Course accent" and the Canvas course overlay "Colour". The appearance colour is what NORTHSTAR shows. Unify them in 5.0.6.6.
2. **The Dashboard group in Settings is only a pointer** to Overview › Customize and Layouts. Dashboard options themselves are unchanged.
3. **Visual design is the 5.0.5.7 Midnight and Light**, plus minimal new rules:
   - course tabs reuse `.segmented`;
   - course tone tokens `--ns-course-*` (6 colours, the same in both themes);
   - the Settings group headings.
   Contrast of the six tones is checked only against the existing AA journeys (J86), not separately (INFERRED to be adequate).
4. **CSS is at 134.8 of 135 KiB.** 5.0.6.2 must remove superseded CSS before adding any.
5. **Model hooks return objects whose property names survive minification** (about 8 KiB). Accepted in D-5061-01.
6. **Not yet seen on a physical iPad.** Journeys ran at 1194×834 in Chromium.
7. **The Pinned section** lists pinned courses of every lifecycle state, so an archived pinned course appears there and under Archived. This is intentional (INFERRED as desired; owner to confirm).

## Deferred (by scope)

- Cover art (D-6).
- The polished colour and icon editor (5.0.6.6).
- Theme Worlds and their registry (5.0.6.4).
- The token migration and motion system (5.0.6.2).
- Production deployment.
- AI.

## Open owner decisions

D-1, D-3, D-4, D-7, D-8 and D-9 from the audit (OWNER-DECISIONS-5.0.6.md).

## 5.0.6.2 starting specification — Visual and Motion Foundation

1. **Branch and version.** Create `development/5.0.6.2-visual-motion-foundation` from the accepted 5.0.6.1 head. The first application change is version **5.0.6.1** (D-5): `npm run version:bump`, then `version:record`. Freeze 5.0.6 when 5.0.6.1 is accepted.
2. **Tokens.**
   - Complete the role set: type scale, spacing, radius, elevation, blur, motion durations and curves, and the remaining colour roles.
   - Migrate `styles.css` (67 palette references) and `workspaces.css` (418 palette references and 144 `[data-theme="light"]` overrides) to roles only.
   - Make palette tokens private to `tokens.css` and extend `check-architecture.mjs` to enforce it.
   - Require a computed-style diff: Midnight and Light must look the same except for intended fixes.
3. **Motion module** `src/ui/motion.ts`, with no dependency (D-7 pending):
   - spring tokens;
   - FLIP for dashboard reorder and resize, using WAAPI;
   - a velocity-aware pointer gesture helper;
   - a reduced-motion mapping.
   Every existing motion (routes, sheets, menus, palette, dashboard) moves onto it. Make no new decorative motion.
4. **iPad shell fixes:**
   - `env(safe-area-inset-*)` on the shell;
   - `dvh` for the scroll container;
   - a portrait layout for the sidebar and the top bar (the 834 px wrapping);
   - the Assignments filter-row overflow;
   - a PNG `apple-touch-icon`;
   - self-hosted fonts (the CSP option `selfHostedFonts` already exists), counted in the budget.
5. **Budget.** Remove superseded CSS as it is migrated, and decide D-4 (world chunks) before 5.0.6.4.
6. **Tests:**
   - every existing journey;
   - computed-style regression journeys for Midnight and Light on key screens;
   - reduced-motion journeys across all motion;
   - safe-area and `dvh` checks at the iPad viewports;
   - a budget test.
7. **Out of scope:** the Midnight redesign (5.0.6.3; needs D-1), Theme Worlds, AI, Canvas and data changes.
