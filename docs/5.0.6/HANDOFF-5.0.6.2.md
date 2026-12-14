# NORTHSTAR 5.0.6.2 — Phase handoff

## Identity

- **Application version:** 5.0.6.1 (5.0.6 frozen in the ledger as accepted).
- **Branch:** `development/5.0.6.2-visual-motion-foundation`, from `bf97a6a`.
- **Commits:** `bb63b9d` (5.0.6.1 closure, D-5062-01/02, version bump), `05a4b26` (archived-course pinning), `14ae161` (first colour migration, superseded), `a0326ff` (exact colour roles, `--ns-` names, motion foundation), `7726d51` (iPad, Safari and PWA), `aa00371` (two defects found by the first full qualification: notices pushing content off-screen, and the drop-glide start position), then documentation.
- **Not deployed, not merged.** Preview runs 5.0.5.7 (`1f3be7c`); production runs 5.0.5.6.

## What exists now (verified in source and tests)

- **Archived and concluded course pinning (D-5062-01):** only active, accessible pinned courses show in Pinned and in the course switcher; other pinned courses keep their pin, appear under Archived, and return to Pinned when restored. Nothing in Canvas or official course data is touched. J147, and a unit test covering active, archived, hidden, concluded and unavailable courses.
- **Semantic colour roles:** 190 roles; 0 text colour changes; Light overrides 147 → 86; palette 360 → 79; guard NS-UX-002 (DESIGN-SYSTEM-5.0.6.2.md).
- **Course colour contrast:** all six tones ≥ 3:1 in both themes as stripe and icon (Light shades added) (J148).
- **Motion foundation:** spring easing, FLIP for Dashboard Studio, sliding selection indicator, shared enter animation, press feedback, course-tab panel transitions, and a reduced-motion mode that removes all movement but keeps fades (MOTION-FOUNDATION-5.0.6.2.md; J149–J152).
- **iPad and PWA:** safe areas, dynamic viewport units, 120 px portrait rail, one-line top bar, wrapping filters, PNG and maskable icons, self-hosted offline fonts, CSP without Google origins (IPAD-AND-PWA-5.0.6.2.md; J153–J157).
- **Budgets kept** (PERFORMANCE-5.0.6.2.md).

## Acceptance (authorization section 13)

| # | Requirement | Status | Evidence |
|---|---|---|---|
| 1 | 5.0.6.1 closure documented | Met | ACCEPTANCE-5.0.6.1.md |
| 2 | Archived-course pinning implemented and tested | Met | D-5062-01; `course-lifecycle.ts`; J147 |
| 3 | Semantic colour architecture established | Met, with remainder | 190 roles; 152 direct palette uses and 86 Light rules remain on shared controls, capped by NS-UX-002 |
| 4 | Existing theme compatibility preserved | Met | 0 text changes on 50 screens; `northstar-theme` and appearance store unchanged |
| 5 | Six course colours pass contrast review | Met (graphics, 3:1) | J148; tones must not be used as text |
| 6 | Reusable motion foundation | Met | `domain/motion.ts`, `motion/motion-hooks.ts` |
| 7 | Reduced-motion support works | Met | J151, accessibility check, J97, J130 |
| 8 | iPad safe areas | Met in emulation | J153 (insets simulated) |
| 9 | Safari dynamic viewport | Met in emulation | J156 |
| 10 | Portrait layout improved | Met in emulation | J154 |
| 11 | Assignments filter overflow corrected | Met | J155 |
| 12 | PWA icon configuration verified | Met in emulation | J157 |
| 13 | Offline fonts improved and tested | Met in emulation | J157 |
| 14 | Performance limits respected | Met | PERFORMANCE-5.0.6.2.md; no limit raised |
| 15 | Canvas behaviour intact | Met | Canvas, personal-token and Worker suites unchanged and passing (QUALIFICATION-5.0.6.2.md) |
| 16 | Dashboard Studio intact | Met | J78–J98 pass; saved-layout format unchanged |
| 17 | Full local qualification passes | Met | 26/26 steps on `aa00371` (the first run on `7726d51` failed; two defects fixed) |
| 18 | GitHub test-only workflow passes | Met | run 49348400239, success on `c7e82d9` |
| 19 | Version identity and documentation accurate | Met | ledger 5.0.6.1; this document set |
| 20 | Branch clean, pushed, ready for review | Met | `development/5.0.6.2-visual-motion-foundation` pushed; clean tree |

## Known limitations

1. **Not seen on a physical iPad.** Safe areas were simulated through the inset variables; 120 Hz was not measured.
2. **Roles are many and mostly numbered** (129 text roles): they preserve every existing colour exactly. 5.0.6.3 should collapse them into fewer named roles as Midnight is redesigned.
3. **Shared controls keep 86 Light override rules and 152 direct palette uses**, because their Light appearance depends on cascade interplay; migrating them needs per-control review with the colour-diff harness.
4. **Landscape Assignments toolbar:** the Grouped/List switch now sits on a second row (the search field no longer shrinks to make room).
5. **Fonts are latin only**; other scripts use the system font.
6. **Collapse of `<details>` is instant** (only expand animates).
7. **Older course colour fields** (local "Course accent", Canvas overlay "Colour") still exist; unify in 5.0.6.6 (unchanged from 5.0.6.1).

## Items from the 5.0.6.1 starting specification not done in 5.0.6.2

The owner's authorization defined this phase; these items from the earlier, broader starting specification were not in
it and are deferred:

- Type scale, spacing, radius, elevation and blur tokens (colour and motion roles were done).
- A velocity-aware pointer gesture helper.
- Making palette tokens fully private to `tokens.css` (the ratchet guard is the intermediate step).
- Counting fonts in the budget (an owner decision; PERFORMANCE-5.0.6.2.md §3).
- A computed-style regression journey in CI (the harness is kept in `evidence/colour-diff/`).

## Owner decisions

- Still open from the audit: **D-1** (the Midnight reference, required for 5.0.6.3), D-3, D-4, D-7 (answered in practice by the in-house motion module; the owner may confirm), D-8, D-9.
- New, optional: whether fonts should have their own budget line.

## Physical iPad checklist (owner)

On the iPad Pro 11-inch, in Safari and as an installed Home Screen app:

1. Home Screen icon shows the NORTHSTAR rings on a dark tile (not a screenshot).
2. Installed app: the top bar and sidebar sit below the status bar; the last list item can be scrolled above the Home indicator.
3. Safari: scroll a long page so the toolbar collapses and expands; nothing jumps or becomes unreachable.
4. Portrait: the narrow rail shows every destination; the top bar is one line; the Assignments filters show on two rows.
5. Dashboard Studio: drag cards with a finger and with the Pencil; cards glide into place; resize a card.
6. Course tabs: the header stays still and the pill glides between tabs.
7. Settings › Accessibility › Motion › Reduce Motion on: nothing slides or scales; pages fade.
8. Airplane mode, then open the installed app: it opens with the NORTHSTAR fonts.
9. Optional: frame timing as described in MOTION-FOUNDATION-5.0.6.2.md §5.

## 5.0.6.3 next step — Midnight Master Experience

1. **Blocked on D-1:** the approved Midnight reference (image or specification). Without it, 5.0.6.3 cannot start its visual work.
2. Branch `development/5.0.6.3-midnight` from the accepted 5.0.6.2 head; first application change → version 5.0.6.2 (`version:freeze` 5.0.6.1 on acceptance, then `version:bump`).
3. Build Midnight on the role layer: collapse numbered roles into named ones, add type, spacing, radius and elevation tokens, and migrate the remaining shared-control overrides, each step verified with the colour-diff harness.
4. Use the motion foundation for all new motion; no new library.
5. Keep CSS within 135 KiB: the role consolidation is the main source of headroom (3.14 KiB free now).
6. Re-run the physical iPad checklist and record 120 Hz frame timing.
