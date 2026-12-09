# Phase 5.0.3 — Cross-Workspace Integration Record

How each workspace uses the 5.0.3 course lifecycle, calendar model and resource library. Every workspace reads the same projected workspace (`projectWorkspace`, 5.0.1); 5.0.3 adds no second copy of any record. "Active planning" is `scopeToActiveCourses(view)`, a read-side filter (course-lifecycle.ts).

| Workspace | 5.0.3 behaviour | Unchanged guarantees | Evidence |
|---|---|---|---|
| **Dashboard** | Uses active planning: archived, hidden and Canvas-concluded courses' work leaves the priorities, workload and stats. **No Dashboard Studio** (no layout editor or widgets were added) | Official and personal states shown separately (5.0.2) | J70 (assignment due today disappears from the dashboard after archive, returns after restore) |
| **Assignments** | Default queue and summary counts use active courses; "Include archived and concluded courses (N)" shows the rest; choosing an archived course in the course filter shows its work; archived courses are marked "(archived)" in the filter | Lifecycle selector, grouping, personal targets, destinations (5.0.2) | J58 (11 Canvas assignments by default — CHEM 101 is concluded — and 12 with the filter), J70, J77 |
| **Courses** | Active / Hidden / Archived / Concluded in Canvas; archive, hide, restore with linked-record counts; goals and notes; personal label beside the official name | WC-03 derived progress; official Canvas fields read-only | J70, J77, course-lifecycle tests |
| **Calendar** | Five views; deadlines projected from assignments, targets separate; filters by course, source and archived; conflicts and user-applied suggestions | Personal events are local records; Canvas events are read-only | J71–J74, calendar-model tests |
| **Gradebook** | Shows **all** courses, including archived and concluded (WC-05 history); each card names the state ("BIO 112 · ARCHIVED BY YOU") | "Scored" label, stored status `graded` (WC-05); no grade inferred from status | J70 (grade record and labelled card after archive), journey WC-05 |
| **Study Lab** | Kinds (flashcard, practice question, summary) and source references; created from a library resource; study guide groups by kind and lists sources | Self-guided only: no quiz engine, timers, scores or attempts | J76, cross-workspace tests, NC-10 |
| **Resources** | Unified library (module hierarchy, types, relationships, versions, states); active courses by default | Canvas content read-only; personal resources local | J75, resource-library tests |
| **Notifications** | Count and list use active planning | Same notification rules (5.0.2) | cross-workspace test "notifications and the assistant context leave out an archived course" |
| **Search** (command palette) | Searches everything, including archived history, labelled "Archived by you" / "Hidden by you" / "Concluded in Canvas"; events open the agenda, resources open the library filtered to the course (archived filter on when needed); resource results include topic and tags | Same result types | cross-workspace test "search finds archived history and says so"; J70 |
| **Sidebar** | Counts use active planning | — | — |
| **AI Workspace** | Context built from active planning (no AI generation in 5.0.3; simulation only, as before) | Context policy (no grades, no personal notes by default) | cross-workspace test (negative control included) |
| **Review Center** | Unchanged | — | existing journeys |
| **Settings / backups** | Unchanged; 5.0.3 fields are inside the existing workspace and overlays, so backups, archives and personal Canvas exports include them | — | inventory §13 |

## Course and resource connections

- A course hub shows its assignments, the next two weeks of calendar items (link: calendar filtered to the course), its resources (link: library filtered to the course), its study items, and goals and notes.
- A library entry links to the assignments it supports (with the basis), to its course hub, and to Study Lab ("Create a study item from this").
- A study item links back to its source by reference (`sourceRefs`), not by copying it.
- Archiving a course changes what active planning shows; every link above keeps working from the course hub and with the archived filters.

## Owner decisions applied (2026-12-02)

- **D-503-02 (approved):** concluded Canvas courses are history in every row above that says "active planning"; Gradebook, Search and the Concluded section keep them.
- **D-503-03 (approved):** the Calendar opens on Week.
- **D-503-01 (deferred):** announcements stay link-only on the course hub.
