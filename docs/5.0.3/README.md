# NORTHSTAR 5.0.3 — Courses, Calendar & Resources

**Status: implementation complete and qualified; ready for owner review. Not closed.** Qualified commit `83f8a80fc006ab3a414784ef5d259f5c7ea5ca05` (`qualify.sh`: all steps passed). Four owner decisions are pending (D-503-01..04; D-503-04 is closure). Physical iPad verification has **not** been performed (owner checklist). Nothing was pushed or deployed. Start with the [closure report](PHASE-5.0.3-CLOSURE-REPORT.md).

## What 5.0.3 delivers

- **Courses:** canonical identity; read-only official facts; personal label, colour, goals and notes; derived progress (WC-03); **archive and hide that never delete and never orphan anything (WC-04)**, reversible, with a confirmation listing everything that stays linked; "Concluded in Canvas" kept distinct from your own archive.
- **Calendar:** Day, Week, Month, Semester and Agenda views; busy days stack by priority and never drop an item ("+N" opens the full day); deadlines projected from assignments with "Your target" separate; office hours and exams; time zones, all-day, daylight saving and cross-midnight events; repeating events with skip and edit-one-date; conflict detection with suggestions you apply yourself; iPad-first touch and Pencil interaction.
- **Resources:** one library per course that keeps Canvas module order; types (lecture, reading, slides, document, video, link, dataset, reference) with their certainty; relationships to assignments with their basis and your corrections; versions, updates and removals; locked, hidden, unavailable, removed and permission-denied states; study items (flashcards, practice questions, summaries) that keep their sources.
- **Across workspaces:** Dashboard, notifications, sidebar, AI context and the default Assignments/Calendar/Resources views use active courses; Gradebook and Search keep and label archived history.
- **Announcements:** assessed; **not** implemented; owner decision D-503-01 requested.
- **Data:** additive optional fields only; **no migration**; the closed 5.0.2 build reads 5.0.3 data and keeps it.

## Document set

| Document | Content |
|---|---|
| [PHASE-5.0.3-SCOPE-AND-BASELINE.md](PHASE-5.0.3-SCOPE-AND-BASELINE.md) | Baseline (5.0.2 closed), scope, sources, out of scope, work plan |
| [OWNER-DECISION-REGISTER-5.0.3.md](OWNER-DECISION-REGISTER-5.0.3.md) | D-503-01..04 (pending); instructions honoured; inherited and engineering decisions; historical sources searched |
| [COURSE-WORKSPACE-AND-LIFECYCLE-SPECIFICATION.md](COURSE-WORKSPACE-AND-LIFECYCLE-SPECIFICATION.md) | Identity, official vs personal, two lifecycles, WC-04 guarantees, active planning |
| [CALENDAR-DATA-AND-INTERACTION-SPECIFICATION.md](CALENDAR-DATA-AND-INTERACTION-SPECIFICATION.md) | Item model, time, recurrence, views, stacking, conflicts, editor, iPad and accessibility |
| [RESOURCE-LIBRARY-AND-PROVENANCE-SPECIFICATION.md](RESOURCE-LIBRARY-AND-PROVENANCE-SPECIFICATION.md) | Hierarchy, types, relationships, states, versions, study sources |
| [CANVAS-ANNOUNCEMENT-RETRIEVAL-ASSESSMENT.md](CANVAS-ANNOUNCEMENT-RETRIEVAL-ASSESSMENT.md) | Endpoint, scope, permissions, what implementing would take; D-503-01 |
| [CROSS-WORKSPACE-INTEGRATION-RECORD.md](CROSS-WORKSPACE-INTEGRATION-RECORD.md) | Behaviour per workspace |
| [FIELD-AUTHORITY-MATRIX-5.0.3.md](FIELD-AUTHORITY-MATRIX-5.0.3.md) | Field authority (generated; 5.0.3 adds overlay and derived rows) |
| [REQUIREMENTS-COMPLETION-REGISTER-5.0.3.md](REQUIREMENTS-COMPLETION-REGISTER-5.0.3.md) | Every requirement with status, implementation and verification |
| [REQUIREMENTS-TRACEABILITY-5.0.3.md](REQUIREMENTS-TRACEABILITY-5.0.3.md) | Origins in 5.0.0–5.0.2 and owner decisions |
| [RISK-REGISTER-5.0.3.md](RISK-REGISTER-5.0.3.md) | Risks and owner actions |
| [TEST-EVIDENCE-MAP-5.0.3.md](TEST-EVIDENCE-MAP-5.0.3.md) | Qualification, tests, journeys, changed journeys, negative controls, compatibility |
| [IPAD-MANUAL-VERIFICATION-CHECKLIST-5.0.3.md](IPAD-MANUAL-VERIFICATION-CHECKLIST-5.0.3.md) | The owner's device checklist (not yet performed) |
| [PHASE-5.0.3-CLOSURE-REPORT.md](PHASE-5.0.3-CLOSURE-REPORT.md) | Summary for closure |
| [evidence/](evidence/) | Qualification log, negative controls, old-build compatibility check |

Inventory: `docs/5.0.0/SOURCE-TREE-AND-PERSISTENCE-INVENTORY.md` §13 (no new store; additive fields).
