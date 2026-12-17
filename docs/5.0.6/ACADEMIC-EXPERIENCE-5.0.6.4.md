# NORTHSTAR 5.0.6.4 — Continuous Academic Experience & Visual Refinement

Initiative 5.0.6.3 (continued), application **5.0.6.4** (D-5064-04). Branch `development/5.0.6.3-academic-organization`.
Builds on docs/5.0.6/ACADEMIC-ORGANIZATION-5.0.6.3.md. Production untouched (5.0.5.6). Preview only through the
`northstar-preview` workflow and its owner approval.

## 1. One status vocabulary

| Status | Meaning | Source tag |
|---|---|---|
| Missing | Canvas's `missing` flag, or the student's own mark | CANVAS / YOURS |
| Overdue | Past due; Canvas has **not** marked it missing | (due date) |
| Due Today | Due on the student's local today | (due date) |
| Due Soon | Open and due within the next 3 days (`DUE_SOON_DAYS`) | (due date) |
| Upcoming | Open, due later | (due date) |
| No Due Date | Open, no due date (kept, never discarded) | — |
| Submitted | Canvas (or demo) submitted, not graded — never missing | FROM CANVAS / DEMO DATA |
| Graded | Canvas (or demo) graded | FROM CANVAS / DEMO DATA |
| Done | The student marked it completed (not a submission) | YOURS |
| Excused | Canvas `excused` | CANVAS |

`StatusBadge` (src/features/StatusBadge.tsx) is the only status treatment. It is used in Assignments rows, course
Work and Overview, the assignment page, dashboard cards (Priority Queue, Upcoming Work, Deadlines, Upcoming Schedule,
Missing Work), calendar deadlines (agenda and detail), search results and course cards. Colour is in the dot, tint
and edge; the label is full-contrast text, so it reads in every Theme World. Submitted/Graded badges are also the
official pill; rows no longer show a second "Past due" pill or a duplicate personal "Missing" pill. "In progress" and
other personal states remain a separate personal pill.

## 2. Missing-work command center (Assignments)

- **Saved views**: Needs Attention (missing + overdue, most urgent), Missing This Marking Period, All Missing Work
  (oldest first), Due This Week, Awaiting Grading, All Current Work. A view sets range, status and sort and clears
  other filters; it shows as selected only while the list is exactly that view.
- **Status menu** replaces the 12-chip row (same statuses plus Due Soon and Recently Updated).
- **Sorts**: Most urgent, Oldest missing first, Newest first, Due date, Course, Marking period, Status, Recently updated,
  Your target date, Your priority.
- **By course** strip for missing/overdue views: which courses the work comes from; one tap filters to the course.
- Overview counts (In view, Missing, Overdue, Due This Week, Awaiting Grade, Graded) open their status.

## 3. Courses, dashboard and marking periods

- Course cards show current Missing / Overdue / Due Soon badges, or "Nothing missing or overdue".
- Course Overview counts use the same vocabulary; Work keeps newest-first dated headers.
- The Materials tab already labels every Canvas module item with its type (Assignment, Page, File, Discussion, Quiz,
  external link) and whether NORTHSTAR shows it. Announcements and discussion threads are not in the 12-resource
  Canvas allowlist and are not read.
- Priority Queue and Upcoming Work count Canvas's missing flag (before: only the student's mark).
- Marking Period card: finished / missing / overdue / still to do for the **current period's dated work only**.

## 4. Canvas changes

- A due date changed by Canvas (provider history) shows "Due date changed (was …)" in lists and "Changed in Canvas ·
  was …" on the assignment page, for 7 days in lists and always on the page.
- An assignment Canvas no longer returns (unpublished, removed or hidden from the student) is kept and labelled
  "No longer returned by Canvas" — never deleted.
- Unchanged: sync schedule, freshness line, Refresh now, token boundary, Worker isolation, GET-only allowlist.

## 5. Visual refinement

- Page panels no longer carry the large drop shadow (`--ns-panel-shadow`, default none; menus, sheets and the
  palette keep `--ns-elevation`). A world can opt into depth by setting `--ns-panel-shadow`.
- A panel or stat inside a panel or dashboard card is a section, not a second box (`.panel .panel`, `.panel .stat`,
  `.dash-card .stat`).
- Assignment page: one workspace. Title with **Open in Canvas** (or the authoritative destination); a status line with
  its reason; a hairline-separated fact row (due with time zone and any Canvas change, marking period, course and
  teacher, published, last changed) labelled "NORTHSTAR reading · derived, not official"; Instructions; the official
  Canvas record on a quiet surface with an accent edge; Your plan; course and connected work in the side column.
- Dead CSS of the pre-5.0.6.2 theme picker removed (~850 bytes).
- Fixed: doubled due date in rows ("Dec 12, 2026 · Dec 12, 2026"), the draft link running into the date, 19 px course
  link on the assignment page, calendar edit buttons squeezed at 320 px, dashboard row layout stretching badges.

Checked at iPad Pro 11 landscape and portrait in Midnight, Liquid Glass, Light and Aurora; all seven worlds pass the
contrast and target journeys.

## 6. Verification

Simulated data only; real Canvas verification needs the owner on the preview.

| Evidence | Covers |
|---|---|
| `coursework.test.ts` (+5 tests, 27 total) | Due Soon, status sources, most-urgent order, due-change and unavailable facts, period progress, Priority Queue with Canvas missing |
| J165 | Saved views, urgency order, one status per row, by-course strip, badges on the dashboard and in search |
| J159–J164 | Updated to the Status menu and badge text |
| Accessibility journeys | All routes, all seven worlds, 320 px reflow, iPad targets |

### 6.1 Qualification record

| Run | Commit | Result |
|---|---|---|
| Local `qualify.sh` (26 steps) | `0636665` | 25 steps passed; the CSP-enforced browser pass had 1 failure: J110 (scheduled sync) timed out waiting for the second automatic refresh after a 31-minute fake-clock fast-forward. It passed in the default and gate-closed passes, 6/6 when repeated, and the CSP pass re-run on its own passed (167 passed, 1 skipped). Vitest 740/740; Worker 109/109; default 166 / 2 skipped; gate closed 166 / 4; Worker journeys 12/12 |
| GitHub run 50179182453 | `0636665` | Qualification **success** (all browser passes) |

Bundle at `0636665`: JavaScript 957.11 / 975 KiB raw, 281.98 / 288 KiB gzip; CSS 133.61 / 135 KiB raw, 23.83 / 30 KiB
gzip; total gzip 305.81 / 320 KiB. The 5.0.6.4 version is frozen after this record; the run started by that push is
the one to approve for the preview.

## 7. Known limitations

- Canvas announcements and discussion threads are not read (outside the allowlist).
- "Published" uses Canvas's unlock date when present; Canvas does not give students a publication date otherwise.
- Due Soon is a fixed 3-day window.
- J110 (scheduled sync under a fake clock) failed once in one local pass and passed everywhere else; watched.
- Physical iPad, Pencil and VoiceOver review remain manual.
