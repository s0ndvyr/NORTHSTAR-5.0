# NORTHSTAR 5.0.4 — Dashboard Studio & Personalization

**Application version: 5.0.4.2** (Development preview). **Status: implemented and qualified — awaiting owner review. NOT CLOSED.**

**5.0.4.2 (2026-12-05) — Layout management & dashboard customization:** named layouts with Save / Save as new / Discard, a layout library, three starter layouts, Reset to Default, a real empty layout and card replacement, in a simpler editor. Qualified build `96d946b` (**ALL STEPS PASSED**, [log](evidence/qualification-96d946b.log)). Start with the [5.0.4.2 update report](UPDATE-REPORT-5.0.4.2.md) and the [specification](LAYOUT-MANAGEMENT-5.0.4.2.md). Everything below about 5.0.4.1 still applies; 5.0.4.2 is built on it.

- 5.0.4.1 qualified build: commit `a15a922cd78247e63b8d0f06f25c12c6a1c1fd8d`, tree `53fed23be0e5b2647dfea09870f08066cfe3b648` — `qualify.sh`: **ALL STEPS PASSED** ([log](evidence/qualification-a15a922.log)).
- 5.0.4 itself (`57ec885`) **failed** qualification on dashboard accessibility (contrast, target size) and was never delivered; the fix is 5.0.4.1 ([failed log](evidence/qualification-57ec885-FAILED.log)).
- **No owner decision has been made in this phase** (5.0.4.2 included). Four requests wait for the owner: A official Canvas event writes (not implemented), B the 5.0.3 rollback limitation, C closure, D hosted preview ([register](OWNER-DECISION-REGISTER-5.0.4.md)).
- **Not done:** physical iPad verification (owner; [checklist](IPAD-MANUAL-VERIFICATION-CHECKLIST-5.0.4.md)) and real Canvas verification (NSX-027). **No hosted preview exists**; nothing was pushed or deployed. The frozen NORTHSTAR 4.4 application was not changed.
- Start with the [closure report](PHASE-5.0.4-CLOSURE-REPORT.md).

## What 5.0.4 delivers

- **Dashboard Studio:** "Good morning!" dashboard with Normal / Study / Exam Prep modes, each with its own saved layouts; 28 widgets in 8 categories; a library with search, categories, previews and data sources; add, remove, move, resize, duplicate and configure by finger, Apple Pencil, mouse, keyboard or buttons; saved layouts (save, create, duplicate, rename, switch, delete, restore, reset, export / import); autosave with an honest status, undo / redo, restore points and recovery.
- **Universal calendar event editing:** every event has an editing path — demo and your own events directly (title, date, start, end, duration, location, notes, reminder); Canvas events through a clearly marked **personal adjustment** that never changes Canvas, keeps Canvas's values visible, survives refreshes and can be cleared; deadlines through their assignment.
- **Data:** one new store for layouts (separate from academic data); two optional event fields; event adjustments as provider overlays. **No migration.** The closed 5.0.3 build keeps all 5.0.4 data (with two limitations, Request B).

## Document set

| Document | Content |
|---|---|
| [PHASE-5.0.4-SCOPE-AND-BASELINE.md](PHASE-5.0.4-SCOPE-AND-BASELINE.md) | Baseline (5.0.3 closed), scope, out of scope, deployment boundary, work plan as executed |
| [OWNER-DECISION-REGISTER-5.0.4.md](OWNER-DECISION-REGISTER-5.0.4.md) | Requests A–D (no decision made), decisions relied on, instructions honoured, engineering decisions |
| [DASHBOARD-STUDIO-SPECIFICATION.md](DASHBOARD-STUDIO-SPECIFICATION.md) | Architecture, grid, customizing, widgets and data accuracy, layouts, modes, settings, design |
| [WIDGET-CATALOGUE-5.0.4.md](WIDGET-CATALOGUE-5.0.4.md) | All 28 widgets, starting arrangements, settings validation, Canvas boundary |
| [CALENDAR-EVENT-EDITING-SPECIFICATION.md](CALENDAR-EVENT-EDITING-SPECIFICATION.md) | Editing path per item, event editor, Canvas personal adjustment, guarantees |
| [DASHBOARD-PERSISTENCE-AND-RECOVERY.md](DASHBOARD-PERSISTENCE-AND-RECOVERY.md) | Stores, autosave, recovery, history, no-migration statement, rollback to 5.0.3 |
| [CROSS-WORKSPACE-INTEGRATION-RECORD-5.0.4.md](CROSS-WORKSPACE-INTEGRATION-RECORD-5.0.4.md) | Behaviour per workspace |
| [FIELD-AUTHORITY-MATRIX-5.0.4.md](FIELD-AUTHORITY-MATRIX-5.0.4.md) | Field authority (generated; 5.0.4 adds adjustment and derived rows) |
| [REQUIREMENTS-COMPLETION-REGISTER-5.0.4.md](REQUIREMENTS-COMPLETION-REGISTER-5.0.4.md) | Every requirement with origin, status, implementation and verification |
| [RISK-REGISTER-5.0.4.md](RISK-REGISTER-5.0.4.md) | New and carried risks |
| [TEST-EVIDENCE-MAP-5.0.4.md](TEST-EVIDENCE-MAP-5.0.4.md) | Qualification runs, new and changed tests, negative controls, compatibility (§8: 5.0.4.2) |
| [PHASE-TRACKER-5.0.4.md](PHASE-TRACKER-5.0.4.md) | Implemented / tests / local / preview / real Canvas / physical iPad, per workstream |
| [IPAD-MANUAL-VERIFICATION-CHECKLIST-5.0.4.md](IPAD-MANUAL-VERIFICATION-CHECKLIST-5.0.4.md) | Getting the build into the Codespace and confirming **5.0.4.2**; the owner's 30 device checks (not yet performed) |
| [PHASE-5.0.4-CLOSURE-REPORT.md](PHASE-5.0.4-CLOSURE-REPORT.md) | Final report for owner review (5.0.4.1) |
| [UPDATE-REPORT-5.0.4.2.md](UPDATE-REPORT-5.0.4.2.md) | **5.0.4.2 completion report** (layout management) |
| [LAYOUT-MANAGEMENT-5.0.4.2.md](LAYOUT-MANAGEMENT-5.0.4.2.md) | **5.0.4.2 specification:** layout model, library, starters, Reset to Default, empty layout, replacement, controls, performance, persistence and rollback |
| [evidence/](evidence/) | Qualification logs (incl. the failed 5.0.4 run and the 5.0.4.2 run), negative controls (5.0.4 and 5.0.4.2), old-build compatibility checks (5.0.3 and, for 5.0.4.2, 5.0.4.1) |

Inventory: `docs/5.0.0/SOURCE-TREE-AND-PERSISTENCE-INVENTORY.md` §14. Versioning: [../VERSIONING-POLICY.md](../VERSIONING-POLICY.md).
