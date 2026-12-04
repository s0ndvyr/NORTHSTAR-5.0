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
| EV-03 | Official Canvas edits only via an existing authorized API | A§events | **Not implemented — owner request** (no authorized write API exists) | — | OWNER-DECISION-REGISTER-5.0.4.md Request A |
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
| X-11 | Physical iPad verification | A§deliverables | **Pending — owner** | iPad checklist (not performed by Claude) |
| X-12 | Real Canvas verification | NSX-027 | **Pending — NSX-027** | Simulated provider only |
