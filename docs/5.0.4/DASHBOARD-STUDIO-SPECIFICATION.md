# Phase 5.0.4 — Dashboard Studio Specification

Implementation: `apps/web/src/domain/dashboard-model.ts` (layouts, modes, snapshots, validation, import / export), `dashboard-widgets.ts` (widget registry and settings validation), `dashboard-data.ts` (widget data selectors), `dashboard-storage.ts` (persistence); UI in `apps/web/src/workspaces/dashboard/` (`DashboardStudio.tsx`, `widgets.tsx`, `CustomizePanel.tsx`, `useDashboardStudio.ts`) and `apps/web/src/dashboard-504.css`.

## 1. Architecture

| Principle | Rule |
|---|---|
| Definitions separate from instances | A **widget definition** (registry, in code) says what a widget is: name, category, description, data sources, supported sizes, whether several may be added, and its settings fields. A **widget instance** (stored) is `{ id, type, size, config, title? }`. |
| Stable identity | Every layout and instance has a random id. Moving, resizing or configuring never changes it; duplicating creates new ids (NC-504-1). |
| Layout data separate from academic data | The dashboard store holds only presentation data and the student's own widget text (notes, checklists, lists). It never copies an academic record; widgets read the live projection at render time. The layout export says "No academic records are included" and is checked by a test. |
| Containment | Each widget renders inside its own error boundary: a failing widget shows "‹Widget› could not be shown. Its data may be incomplete. The rest of your dashboard and your layout are unaffected." with **Try again**, and the rest of the dashboard keeps working. A widget whose type is unknown to this build is kept with its settings and shown as unavailable, never dropped (NC-504-2). |
| No arbitrary code | Widgets are built only from the registry; settings are a closed set of field kinds (select, course, number, toggle, text, textarea, datetime, items) each validated by `sanitizeWidgetConfig` (NC-504-4). No widget can fetch a URL, run script or reach the Canvas bridge. Links in lists accept `https://` only (`safeExternalUrl`). |

## 2. Grid

- Columns: automatic from the dashboard's own width — **4 at ≥ 920 px, 3 at ≥ 680 px, 2 at ≥ 400 px, else 1** — or a fixed 2 / 3 / 4 per layout (never more than fit). iPad 11" landscape (1180 px window) shows 3 columns, 12.9" landscape 4, portrait 2 (J86).
- Sizes (grid cells, columns × rows): **small 1×1, medium 1×2, wide 2×1, large 2×2**, clamped to the available columns. Each definition lists the sizes it supports; a resize to an unsupported size is refused (NC-504-5).
- Cards are placed in layout order (the grid never re-orders them by itself); that order is also the reading and keyboard order.
- Row height 156 px (comfortable) or 128 px (compact density).
- Bounds: 40 widgets per layout, 24 layouts, 10 restore points per layout (80 in total), names up to 60 characters.

## 3. Viewing

The header shows the greeting ("Good morning / afternoon / evening!", or "Dashboard" when the greeting is turned off), the date, the Canvas freshness chip (the 5.0.1 rule: current < 6 h, aging < 24 h, otherwise stale; "Canvas not connected"; the simulated provider is shown as "Simulated provider (not Canvas)"), the mode buttons, the layout picker and **Customize**. A footnote says where the data comes from and that layouts and personal changes are saved in this browser only.

## 4. Customizing (edit mode)

| Action | Ways to do it (drag is never the only way) |
|---|---|
| Move | Drag the grip (finger, Apple Pencil, mouse; starts after 8 px so a tap does not move); arrow keys on the focused grip; **Move earlier / Move later** buttons |
| Resize | Drag the corner handle (snaps to the nearest supported size); the **Size** menu on the card; the Size field in widget settings |
| Add | Customize › Add widgets: search, category filter, preview, description, data sources, size choice, **Add** (disabled with a reason for a single-instance widget already on the layout, or a full layout) |
| Remove | Remove button → inline confirmation (Remove / Keep), unless "Confirm before removing a widget" is turned off; Undo brings it back |
| Duplicate | Duplicate button (widgets that allow several instances); the copy has new ids and its own settings |
| Configure | Settings button → settings sheet: description and sources, title, size, the definition's fields |
| Undo / Redo | Buttons, ⌘Z / ⇧⌘Z (Ctrl on other keyboards) when the focus is not in a text field; 50 steps per tab |

Accidental activation is prevented while customizing: widget contents are `inert` (links and buttons inside widgets cannot be activated, NC-504-12), the pointer threshold is 8 px, and the grip is a separate control. Every control has an accessible name ("Move Upcoming Schedule, position 1 of 10. Arrow keys move it."), changes are announced in a live region, and every target is at least 24 × 24 px; on touch screens (coarse pointer) the grip is 40 × 40 px and the size menus, category, column and mode buttons are at least 44 px tall.

Motion: cards move with a spring-like easing (`--dash-spring`) and enter with a short upward movement (no fade or scale since 5.0.4.1, so a card in motion keeps its real colours and target sizes); with reduced motion requested, no movement animation runs.

## 5. Widgets and data accuracy

Widgets read the same projection as the rest of NORTHSTAR, through `dashboard-data.ts` selectors that reuse the established rules: progress is the WC-03 rule ("no data", never 0 % or 100 %, when a course has no coursework); official Submitted / Graded is kept separate from "completed by you"; Canvas's course grade appears only where Canvas makes it visible; the schedule, countdowns, reminders and exams use the 5.0.3 calendar model (every item counted; "+N"); active planning leaves out archived, hidden and concluded courses (D-503-02). Nothing is invented: a widget with no source data says so (for example "No upcoming deadlines", "No upcoming exams", "No coursework yet"). Source labels (Canvas / demo / yours / simulated) can be shown per widget and globally. The full catalogue is in WIDGET-CATALOGUE-5.0.4.md.

## 6. Saved layouts

| Operation | Behaviour |
|---|---|
| Save layout | Saves a named restore point of the current layout (manual) |
| Create | New layout in a mode, from the mode's starting arrangement or blank |
| Duplicate | Deep copy with a new layout id and new instance ids; the original is never changed (test and NC-504-1) |
| Rename | 1–60 characters; empty names refused |
| Switch | Layout picker or Customize › Layouts › Use |
| Delete | Keeps a restore point first; refused for the last layout of a mode; restorable from "Deleted layouts" |
| Reset | Back to the mode's starting arrangement; the previous arrangement is kept as a restore point first |
| Restore | Restores a restore point into its layout (recreates a deleted layout); the current arrangement is kept as a restore point first |
| Export / Import | Export this or all layouts to a JSON file (layouts only). Import adds the file's layouts as **new** layouts (new ids, "(imported)" names); existing layouts are never replaced (NC-504-3); files over 1 MB, invalid JSON and other formats are refused with a reason; every entry is validated as untrusted input |

## 7. Modes

Normal, Study and Exam Prep each own their layouts (starting arrangements: Everyday, Study session, Exam preparation) and remember which layout is active. Switching modes changes **which** layout is shown, never a layout's contents (test "switching modes changes which layout is shown, never a layout's contents"); a mode switch is not an undoable edit and is not saved as a change to any layout.

## 8. Settings control center

Customize opens a panel with three tabs: **Add widgets** (library), **Layouts** (manage, columns, restore points, deleted layouts, unreadable data, export / import) and **Display** (density, source labels, greeting, confirm before removing; a note that freshness follows the 6 h / 24 h policy). Per-widget settings open in a sheet (side sheet in landscape, bottom sheet in portrait).

## 9. Visual design

Midnight (default) and Light themes, using role tokens only (`rgb(var(--ns-role-…))`; colour literals exist only in `tokens.css`, enforced by `npm run check:architecture`). Category accents mark widget cards. Midnight cards use a subtle panel gradient; Light cards use a solid panel (5.0.4.1) and darker status-chip text, both chosen for WCAG AA. WCAG AA text contrast is measured in both themes on the dashboard, the library, the layouts panel, the display panel and a settings sheet at iPad sizes (J86). **Final visual refinement is deferred to Phase 5.0.6** (assignment).

## 10. Known limitations

- Layouts are per browser and device (no sync between devices); export / import moves them.
- Reminders are shown inside NORTHSTAR (Reminders widget, event detail); NORTHSTAR does not send system notifications.
- Undo history is per tab and is not kept after a reload (restore points are).
- Physical iPad behaviour (Safari, touch, Pencil, VoiceOver) is verified only by the owner's checklist; the automated checks use Chromium at iPad sizes.
