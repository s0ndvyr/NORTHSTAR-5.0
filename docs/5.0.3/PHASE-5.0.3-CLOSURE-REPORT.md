# Phase 5.0.3 — Closure Report

**Readiness: ready for owner review. Not closed.** Closure needs owner decision D-503-04 after the owner has reviewed this report, answered D-503-01..03, and run the iPad checklist. Nothing was pushed, deployed or released. Phase 5.0.4 was not started.

## 1. Result

| Item | Value |
|---|---|
| Baseline | 5.0.2 closed: `122d76f` (docs), `99fa7ce` (qualified implementation) |
| Qualified 5.0.3 implementation | commit `83f8a80fc006ab3a414784ef5d259f5c7ea5ca05`, tree `9a94375be16135a842b156ab522c345909e2155f` |
| Qualification | **ALL STEPS PASSED** (2026-12-02 UTC) — [log](evidence/qualification-83f8a80.log) |
| Domain tests | 338 passed (33 files) |
| Browser journeys | default build 75 passed, 2 skipped; CSP-enforced build 76 passed, 1 skipped; O-2 gate-closed build 73 passed, 4 skipped (skips are the build-specific journeys, as in 5.0.2) |
| Bundle | JavaScript 780.83 / 800 KiB raw, 234.30 / 250 KiB gzip; CSS 114.83 / 125 KiB raw; total gzip 255.41 / 300 KiB |
| Negative controls | 11 of 11 caught ([log](evidence/negative-controls-5.0.3.log)) |
| Old-build compatibility | The closed 5.0.2 build loads 5.0.3 data (v2 and v1) and keeps every 5.0.3 field ([result](evidence/old-build-compat-result-5.0.3.txt)) |
| Physical iPad verification | **Not performed** ([checklist](IPAD-MANUAL-VERIFICATION-CHECKLIST-5.0.3.md)) |
| Live Canvas | Not used (NSX-027); simulated provider only |

## 2. What was implemented

- **Courses** (COURSE-WORKSPACE-AND-LIFECYCLE-SPECIFICATION.md): Active / Hidden / Archived / Concluded in Canvas sections; archive, hide and restore with a confirmation listing every linked record; personal label, colour, goals and notes (local fields, or NORTHSTAR overlays for Canvas courses); derived progress; editor; course hub with the next two weeks of the calendar, resources and study items.
- **Calendar** (CALENDAR-DATA-AND-INTERACTION-SPECIFICATION.md): five views; priority stacking with exact "+N" counts and a full-day sheet; eight item kinds; time-zone, all-day, daylight-saving and cross-midnight handling; bounded recurrence with skip, restore and edit-one-date; conflicts, deadline pressure and suggestions applied only by the student; URL-held view state; swipe for touch and Pencil.
- **Resources** (RESOURCE-LIBRARY-AND-PROVENANCE-SPECIFICATION.md): per-course library in Canvas module order with every item kept; types with certainty; relationships with basis and personal corrections; versions from the sync history; states including removed-with-your-notes and permission-denied; study items with kinds and sources, created from the library.
- **Cross-workspace** (CROSS-WORKSPACE-INTEGRATION-RECORD.md): active-planning scope for Dashboard, notifications, sidebar, AI context and default lists; Gradebook and Search keep and label history.
- **Announcements** (CANVAS-ANNOUNCEMENT-RETRIEVAL-ASSESSMENT.md): assessed; deferred pending D-503-01.

## 3. Data-model changes

**No migration and no new store.** All changes are optional fields, validated when present (`academic-extensions.ts`), stored in the existing schema (v2; passed through unchanged by v1):

| Record | Added fields |
|---|---|
| Course (local) | `personalLabel`, `personalGoals`, `personalNotes`, `visibility` (only when hidden/archived), `visibilityChangedAt`; `officialState` exists only in the projection and is refused if stored |
| Event (local) | `timeZone`, `allDay` with `startDate`/`endDate`, `activity` (`office-hours`/`exam`), `recurrence` (bounded), `exceptions`, `overrides` |
| Resource (local) | `resourceType`, `tags`, `assignmentIds` (must reference existing assignments; detached when an assignment is deleted), `topic` |
| Study item | `kind`, `sourceRefs` (a score or attempts are refused) |
| Provider overlays (IndexedDB) | course `personalGoals`, `visibility`, `visibilityChangedAt`; new overlay targets `page`, `file`, `module-item` with `resourceType`, `tags`, `confirmedAssignmentIds`, `rejectedAssignmentIds`, `personalNotes`, `bookmarked` |
| Provider history | previous values of file/page identity fields (names, Canvas updated time, size, type, lock/hidden/published), never contents |

The field authority matrix gained these rows (FIELD-AUTHORITY-MATRIX-5.0.3.md) and a test ties the overlay validator to it. Inventory §13 records the change.

## 4. Calendar behaviour (summary)

Deadlines are the assignment's own due date shown in the calendar (never copied; one item per assignment); "Your target" is a separate marker that never replaces it. Times are entered in the event's zone and shown in the device's zone; all-day dates never shift; a spring-forward gap moves forward, a repeated hour takes the earlier time; repeating events keep local time across daylight-saving changes. Busy days show the most important items first (attention deadlines, exams, deadlines, classes, Canvas events, office hours, study, personal, reminders, targets, finished work) and count the rest exactly; "+N" opens the full day. Overlaps and deadline pile-ups are reported; "Suggest a time" proposes a free slot and only "Move it" changes anything. No external calendar feed exists.

## 5. How Courses and Resources connect

A course hub lists its resources and links to the library filtered to that course; the library groups resources by course and module and links each back to its course hub. Resources link to the assignments they support (with the basis: instructions link, same module, or yours). Study items keep references to their source resource or assignment; the library shows the study items made from each resource, and the course study guide lists all sources. Archiving a course takes its resources out of the default library view (one checkbox brings them back) and changes nothing about them.

## 6. Archive/hide and the no-orphan rule

Archive and hide change only the course's own visibility field (or, for a Canvas course, its NORTHSTAR overlay). No record is deleted, detached or rewritten; Canvas data is never changed; restoring returns the exact original record. Before confirming, the student sees the count of every linked record type and the statement "Nothing is deleted or unlinked". Proven by unit tests on the stored data, by J70 (every stored collection identical before and after) and J77 (provider records identical), and by negative control NC-1 (8 tests catch a version that deletes the course's assignments). The only deletion in this area is unchanged from before: deleting an assignment detaches resources' links to it (the resources stay), so no orphan reference remains.

## 7. Announcement outcome

Assessed: `GET /api/v1/announcements` (`context_codes[]=course_<id>`; scope `url:GET|/api/v1/announcements`) returns only what the student can already see; the discussion-topics alternative is not recommended. **Not implemented; allowlist unchanged.** Decision D-503-01 asked (recommendation: defer until NSX-027). Status: deferred, not authorized.

## 8. Risks (RISK-REGISTER-5.0.3.md)

Main residual risks: no physical iPad verification (R-503-01, owner checklist); no live Canvas verification (R-503-02, NSX-027); bundle headroom 780/800 KiB (R-503-03, code-split next phase); older builds ignore 5.0.3 fields without losing them (R-503-04); pending owner decisions (R-503-09, R-503-10).

## 9. Owner actions requested

1. Answer **D-503-01** (announcements), **D-503-02** (concluded courses leave active planning), **D-503-03** (calendar default view).
2. Run the **iPad checklist** on a disposable demo workspace and send the results.
3. Then decide **D-503-04** (closure).

## 10. Commits

- `e5c3386` feat(5.0.3): course archive/hide (WC-04), calendar time zones and recurrence, additive v2 fields
- `d80e82e` feat(5.0.3): resource library domain (module hierarchy, types, relationships with basis and corrections, versions, removals, study sources)
- `2984eda` feat(5.0.3): Courses lifecycle UI, five-view Calendar, resource library, study sources, active-planning scope
- `a8273ee` test(5.0.3): journeys J70-J77, calendar views in the accessibility sweep, cross-workspace unit tests; fixes found by them
- `46352d3` docs(5.0.3): field authority matrix 5.0.3 (overlay and derived rows), overlay allow-list tied to the matrix, inventory section 13, old-build compatibility evidence
- `c4e8c35` feat(5.0.3): Gradebook labels archived and concluded courses (WC-05 history kept); negative controls evidence
- `795c9f2` test(5.0.3): resource version reference recorded in the sync history (file rename with previous name and size; page bodies never recorded); NC-11
- `83f8a80` fix(5.0.3): calendar agenda titles, +N and chips get a 28px minimum (a 24px minimum measured 23.9px at iPad Pro landscape on the gate-closed build)
- (this documentation commit follows the qualified implementation; it changes only `docs/`)
