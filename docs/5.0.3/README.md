# NORTHSTAR 5.0.3 — Courses, Calendar & Resources

**Application version: 5.0.3** (Development preview). **Status: FORMALLY CLOSED** (owner decision D-503-04, 2026-12-03 UTC). Owner acceptance, including the physical iPad checklist, is complete (owner-reported).

- Qualified build: commit `3172c0fdb7b83f340a824e990a3cc88861f78ebd`, tree `e128625c3929be6181db83b37fe1fb83123628c5` — `qualify.sh`: all steps passed.
- Owner decisions: **D-503-01 C (defer announcements)**, **D-503-02 A (concluded courses are history)**, **D-503-03 Week default** — recorded as approved. **D-503-04 (formal closure): approved.**
- The reviewed implementation `83f8a80` displayed the stale version 5.0.2; corrected to 5.0.3 with permanent safeguards ([versioning policy](../VERSIONING-POLICY.md)).
- Physical iPad verification: **completed by the owner** (owner-reported; not performed by Claude or an automated workflow; [checklist](IPAD-MANUAL-VERIFICATION-CHECKLIST-5.0.3.md)). No hosted deployment; nothing pushed. Phase 5.0.4 not started. Start with the [closure report](PHASE-5.0.3-CLOSURE-REPORT.md) §0.

## What 5.0.3 delivers

- **Courses:** canonical identity; read-only official facts; personal label, colour, goals and notes; derived progress (WC-03); **archive and hide that never delete and never orphan anything (WC-04)**, reversible, with a confirmation listing everything that stays linked; "Concluded in Canvas" kept distinct from your own archive.
- **Calendar:** Day, Week (default, D-503-03), Month, Semester and Agenda views; busy days stack by priority and never drop an item ("+N" opens the full day); deadlines projected from assignments with "Your target" separate; office hours and exams; time zones, all-day, daylight saving and cross-midnight events; repeating events with skip and edit-one-date; conflict detection with suggestions you apply yourself; iPad-first touch and Pencil interaction.
- **Resources:** one library per course that keeps Canvas module order; types (lecture, reading, slides, document, video, link, dataset, reference) with their certainty; relationships to assignments with their basis and your corrections; versions, updates and removals; locked, hidden, unavailable, removed and permission-denied states; study items (flashcards, practice questions, summaries) that keep their sources.
- **Across workspaces:** Dashboard, notifications, sidebar, AI context and the default Assignments/Calendar/Resources views use active courses; Gradebook, Search and the Concluded section keep and label archived and concluded history (D-503-02).
- **Announcements:** assessed; link-only; **deferred by D-503-01** until NSX-027.
- **Data:** additive optional fields only; **no migration**; the closed 5.0.2 build reads 5.0.3 data and keeps it.

## Document set

| Document | Content |
|---|---|
| [PHASE-5.0.3-SCOPE-AND-BASELINE.md](PHASE-5.0.3-SCOPE-AND-BASELINE.md) | Baseline (5.0.2 closed), scope, sources, out of scope, work plan |
| [OWNER-DECISION-REGISTER-5.0.3.md](OWNER-DECISION-REGISTER-5.0.3.md) | D-503-01..03 approved, D-503-04 (closure) pending; version correction record; instructions honoured; inherited and engineering decisions |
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
| [IPAD-MANUAL-VERIFICATION-CHECKLIST-5.0.3.md](IPAD-MANUAL-VERIFICATION-CHECKLIST-5.0.3.md) | Getting the build into the Codespace and confirming its version; what is automated; the owner's 17 device checks (not yet performed) |
| [../VERSIONING-POLICY.md](../VERSIONING-POLICY.md) | Permanent application versioning policy and safeguards |
| [PHASE-5.0.3-CLOSURE-REPORT.md](PHASE-5.0.3-CLOSURE-REPORT.md) | Summary for closure |
| [evidence/](evidence/) | Qualification log, negative controls, old-build compatibility check |

Inventory: `docs/5.0.0/SOURCE-TREE-AND-PERSISTENCE-INVENTORY.md` §13 (no new store; additive fields).
