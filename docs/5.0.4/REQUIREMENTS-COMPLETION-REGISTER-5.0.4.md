# Phase 5.0.4 — Requirements Completion Register and Traceability

Status values: **Done** (implemented and verified by the cited automated tests in the qualified build), **Done — owner check** (implemented and verified automatically in Chromium; a physical-device check is in the owner's iPad checklist), **Not implemented — owner request** (needs an owner decision first), **Deferred** (by the assignment). "Origin" traces each requirement to the 5.0.4 assignment section (A§) or an earlier rule.

## Layout engine

| ID | Requirement | Origin | Status | Implementation | Verification |
|---|---|---|---|---|---|
| DS-01 | Responsive grid; iPad portrait and landscape | A§layout | Done — owner check | `columnsFor`, `spanFor`; ResizeObserver; `--dash-cols` | "chooses columns from the available width"; J86 (11" portrait 2, 11" landscape 3, 12.9" landscape 4; no overflow) |
| DS-02 | Add, remove, move, resize, reorder | A§layout | Done | `addWidget`, `removeWidget`, `moveWidget`, `resizeWidget` | model tests; J79, J80, J81; NC-504-5 |
| DS-03 | Multiple instances, independently configured | A§layout | Done | `multiple` flag; `configureWidget` by instance id | "configures one instance without touching another"; J79 |
| DS-04 | Sizes small / medium / wide / large | A§layout | Done | `SIZE_SPANS`; per-definition `sizes` | "maps size classes to spans"; J80 |
| DS-05 | Persistence | A§layout | Done | `dashboard-storage.ts` | persistence tests; J80 (reload), J82 |
| DS-06 | Unavailable widgets fail safely | A§layout, A§containment | Done | unknown types kept; `WidgetBoundary` | "keeps an unknown widget"; J84; NC-504-2 |
| DS-07 | Drag never the only way; touch and Apple Pencil; no accidental activation | A§motion-input | Done — owner check | buttons, size menu, keyboard grip; pointer events (pen included) with 8 px threshold; `inert` bodies | J80 (buttons, keyboard, pointer, handle); J81; NC-504-12; iPad checklist 3–6 |
| DS-08 | Spring-like motion; reduced motion respected | A§motion-input | Done — owner check | `--dash-spring`; reduced-motion rules | accessibility "reduced motion" journey; iPad checklist 13 |

## Widget library and widgets

| ID | Requirement | Origin | Status | Implementation | Verification |
|---|---|---|---|---|---|
| WL-01 | Search, categories, previews, descriptions, size and data-source info | A§library | Done | `WidgetLibrary`; `searchWidgets` | "searches by words"; J79 |
| WL-02 | Configuration; add / remove | A§library | Done | `WidgetSettingsSheet`; `sanitizeWidgetConfig` | "keeps only known, valid settings"; J79; NC-504-4 |
| WL-03 | Categories academic, calendar, tasks, visual, text, lists, time; no-code custom widget | A§categories | Done | 28 definitions (WIDGET-CATALOGUE-5.0.4.md); Custom Metric | "covers every required category"; custom-metric test |
| WL-04 | Data accuracy: never fabricate; provenance and states | A§accuracy | Done | `dashboard-data.ts` selectors over the projection; source labels; empty states | dashboard-data tests (12); J78 (live data, no academic records in the layout) |

## Layouts, modes, settings, autosave

| ID | Requirement | Origin | Status | Implementation | Verification |
|---|---|---|---|---|---|
| LY-01 | Save, create, duplicate, rename, switch, manage, restore, reset | A§layouts | Done | store operations; `LayoutManager` | model tests; J82 |
| LY-02 | Duplicates never mutate the original | A§layouts | Done | deep copy with new ids | "duplicates deeply …"; J82; NC-504-1 |
| LY-03 | Export / import, validated as untrusted | A§security | Done | `exportLayouts`, `importLayouts`; 1 MB file limit | "exports layouts only … imports them as new layouts"; J84; NC-504-3 |
| MD-01 | Normal / Study / Exam Prep, never silently replacing the user's layout | A§modes | Done | per-mode layouts and active layout | "switching modes changes which layout is shown, never a layout's contents"; J83 |
| ST-01 | Dashboard settings control center | A§settings | Done | Customize › Add widgets / Layouts / Display; settings sheet | J79, J82, J86 |
| AS-01 | Autosave with honest status | A§autosave | Done | debounced save, read-back, status values | "never reports success for a failed write"; J78, J80 |
| AS-02 | Recovery, history, undo / redo, restore / reset | A§autosave | Done | backup key, unreadable text kept, restore points, 50-step undo | recovery tests; J81, J82, J84; cross-tab J85; NC-504-6 |

## Universal calendar event editing

| ID | Requirement | Origin | Status | Implementation | Verification |
|---|---|---|---|---|---|
| EV-01 | Every displayed event has an editing path | A§events | Done | `editPath` direct / adjust / assignment | calendar-model test; J87–J89 |
| EV-02 | Title, date, start, end, duration, location, description, reminders editable | A§events | Done | EventEditor and AdjustmentEditor | J87 (all fields), J88 |
| EV-03 | Official Canvas edits only via an existing authorized API | A§events | **Not implemented, by owner decision A (2026-12-05):** keep the read-only boundary; personal adjustments only | — | OWNER-DECISION-REGISTER-5.0.4.md §0, Request A |
| EV-04 | Otherwise explain and offer a clearly distinguished personal override | A§events | Done | adjustment overlay; explanation; "your adjustment" labels; Canvas values shown | adjustment tests; J88 |
| EV-05 | Preserve identity and provenance; no duplicates | A§events | Done | same id and source; overlay, not copy | J87, J88; adjustment tests |
| EV-06 | Refresh never erases overrides; local changes never silently discarded | A§events | Done | overlays untouched by sync; Canvas change to an adjusted field flagged | adjustment tests; J88; NC-504-7, NC-504-8, NC-504-10 |

## Cross-cutting

| ID | Requirement | Origin | Status | Verification |
|---|---|---|---|---|
| X-01 | Keep the 5.0.1 defaults | 5.0.1 decisions | Done | Unchanged constants; the freshness chip uses `recordFreshness` (dashboard-data "Canvas freshness uses the 5.0.1 policy") |
| X-02 | Stable IDs; definitions separate from instances; layout separate from academic data | A§architecture | Done | DASHBOARD-STUDIO-SPECIFICATION.md §1; J78 |
| X-03 | No migration without documentation, backup, rollback, authorization | A§persistence | Done (no migration) | DASHBOARD-PERSISTENCE-AND-RECOVERY.md §5–§6; old-build compatibility evidence |
| X-04 | No arbitrary code; validated configuration | A§security | Done | catalogue §3; NC-504-4; J84 (script text shown as text) |
| X-05 | No Canvas credential in widget code; no bypass of the bridge or allowlist | A§security | Done | widgets read the projection only; allowlist and server unchanged (empty diff) |
| X-06 | Premium Midnight visual design | A§visual | Done — owner check (final refinement deferred to 5.0.6) | Role tokens; AA contrast in both themes (J86); iPad checklist |
| X-07 | Version per the versioning policy | VERSIONING-POLICY | Done | 5.0.4 frozen, failed qualification, not delivered; delivered **5.0.4.1** frozen and matching (`npm run version:status` in qualification); preview-identity journey; J78 reads the version from `package.json` |
| X-08 | Bundle budgets not relaxed (JS 800 / 250, CSS 125, total gzip 300 KiB) | 5.0.1 C2 | Done | `check:bundle` in qualification (figures in TEST-EVIDENCE-MAP-5.0.4.md) |
| X-09 | Dependency failures contained | A§containment | Done | widget error boundary; storage-unavailable mode; provider not connected states |
| X-10 | Phase tracker; iPad checklist; final report | A§deliverables | Done | PHASE-TRACKER-5.0.4.md; IPAD-MANUAL-VERIFICATION-CHECKLIST-5.0.4.md; PHASE-5.0.4-CLOSURE-REPORT.md |
| X-11 | Physical iPad verification | A§deliverables | **Owner-reported, general (2026-12-05):** the dashboard works, including Apple Pencil, with no defects. Per-item checklist results were not supplied | OWNER-TESTING-RECORD-5.0.4.md; iPad checklist (not performed by Claude) |
| X-12 | Real Canvas verification | NSX-027 | **Pending — NSX-027** | Simulated provider only |

## 5.0.4.2 Layout management and dashboard customization (assignment of 2026-12-05)

Origin "U" = the 5.0.4.2 assignment, section number. Status "Done" means implemented and covered by the cited automated tests in the qualified build; physical iPad and owner acceptance are separate (X-11, Request C).

| ID | Requirement | Origin | Status | Implementation and verification |
|---|---|---|---|---|
| L-01 | Save the current layout; custom name; save changes; save as new copy; rename; duplicate; load | U1 | Done | LAYOUT-MANAGEMENT-5.0.4.2.md §1–§2; dashboard-layouts tests; J90, J82 |
| L-02 | Layout library that stays navigable as it grows | U1 | Done | Search, mode filter, recency order, thumbnails, counts; J90b (23 layouts and the limit) |
| L-03 | Delete user-created layouts with confirmation; persist across reloads | U1 | Done | Delete asks; Deleted layouts › Restore; J90, J82; reload assertions in J79, J80, J90–J93 |
| L-04 | Saving preserves card selection, placement, sizing, order and layout settings | U1 | Done | Save writes the working arrangement (columns + cards with settings); J80 (sizes, order after reload), J93 |
| L-05 | Three distinct, useful starter layouts at initialization; select, customize, save, save under a new name, return | U2 | Done | Everyday, Study session, Exam preparation; J91; unit tests (distinct, gap-free) |
| L-06 | Starters extensible; no invented academic data | U2 | Done | `LAYOUT_PRESETS` array; live data only (§3); J91 asserts no unavailable cards |
| L-07 | Reset to Default restores the original default; distinct from loading; never silently deletes saved layouts; confirmation | U3 | Done | §4; J92 (all cases); NC-5042-7 |
| L-08 | Empty layout with a card library; arrange, resize, remove, replace; save under a name; intuitive empty state | U4 | Done | §5; J93 |
| L-09 | Contextual Replace with a picker; position and size kept when compatible, otherwise adapted; unrelated customization kept | U5 | Done | §6; J94 (box measured), unit tests; NC-5042-1, -2 |
| L-10 | Spacious sizing for the 11-inch iPad Pro; responsive; overflow not solved by shrinking; balanced layouts | U6 | Done (owner device check pending) | 160 / 16 px kept; gap-free starters and size suggestion; J95 (390 px to 13"), J86 |
| L-11 | Layout-management entry point, contextual card menus, quick save and load, switching, confirmations, active-layout indicator, finger and Pencil friendly, uncluttered dashboard | U7 | Done (owner device check pending) | §7; J96 (touch and pen emulation), J98; iPad checks 21–30 |
| L-12 | Pencil and drag responsiveness; smooth menus; no needless re-renders; reduced motion; accessibility | U8 | Done (owner device check pending) | §8; J95 (no long task, 40 cards), J97, J86 on every surface |
| L-13 | Reuse the existing architecture; no second layout system; preserve academic data, Canvas integration and settings; persistence, validation and versioning conventions | U9 | Done | §9; schemaVersion 1, optional fields, no migration, no new key; academic store and Canvas code unchanged |
| L-14 | Tests for every new behaviour; real suite, TypeScript, build, browser tests; no mock substitutes | U10 | Done | TEST-EVIDENCE-MAP-5.0.4.md §8; qualification log |
| L-15 | Version 5.0.4.2 everywhere; branch and history kept; no deployment; no push without authorization | U11 | Done | `version:status` frozen and matching; new commits only; nothing pushed or deployed |
| L-16 | Completion report with honest status distinctions | U12 | Done | UPDATE-REPORT-5.0.4.2.md |
