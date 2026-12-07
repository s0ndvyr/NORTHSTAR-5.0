# Phase 5.0.4 — Widget Catalogue

Source of truth: `WIDGET_DEFINITIONS` in `apps/web/src/domain/dashboard-widgets.ts` (this table was produced from it on 2026-12-04). 28 widgets in 8 categories. "Several" = more than one instance may be added to a layout, each with its own settings. Sizes are grid cells: small 1×1, medium 1×2, wide 2×1, large 2×2.

## 1. Catalogue

| Type | Name | Category | Sizes | Several | Data sources (shown in the library) | Settings | Description |
|---|---|---|---|---|---|---|---|
| `course-overview` | Course Overview | academic | medium, wide, large (default medium) | yes | Courses: Canvas and yours; Progress: derived from assignments (not a grade) | Courses; Show progress | Your active courses at a glance, with derived progress and open work. |
| `course-progress` | Progress Ring | academic | small, medium (default medium) | yes | Assignments: official status and your completions | Course | Share of coursework finished for planning, for one course or all active courses. |
| `course-info` | Course Card | academic | medium, wide, large (default medium) | yes | Course: Canvas or yours; Calendar and assignments | Course | One course: instructor, term, your label and goals, next class and next deadline. |
| `grades` | Recorded Scores | academic | medium, wide, large (default medium) | yes | Grade records: Canvas, demo and yours; Official course grade: Canvas only | Course | Points recorded per course. Canvas's official course grade is shown when Canvas makes it visible. |
| `workload` | Workload | academic | medium, wide, large (default wide) | no | Assignments and your time estimates | Days ahead | Estimated time for open work over the coming days, from your estimates. |
| `coursework-status` | Coursework Status | academic | wide, large (default wide) | no | Assignments: official status and your completions | — | Submitted or graded, completed by you, overdue or missing, and upcoming — always counted separately. |
| `schedule` | Upcoming Schedule | calendar | medium, wide, large (default medium) | yes | Calendar: your events, Canvas events, assignment deadlines | Time range; Include assignment deadlines; Items shown; Show where each item comes from | Classes, study blocks, office hours, exams and deadlines coming up. |
| `week` | Week at a Glance | calendar | wide, large (default wide) | yes | Calendar | Course | The next seven days with every item counted, most important first. |
| `month` | Mini Calendar | calendar | medium, large (default medium) | no | Calendar | — | This month with a dot for each day that has items. |
| `deadlines` | Deadlines | calendar | medium, wide, large (default medium) | yes | Assignments: official due dates; Your targets | Course; Items shown; Show where each item comes from | Official due dates in order; your targets shown beside them, never instead. |
| `priorities` | Priority Queue | tasks | medium, wide, large (default medium) | yes | Assignments: Canvas and yours | Course; Items shown | Missing, overdue, due today and high-priority work first. |
| `upcoming-work` | Upcoming Work | tasks | medium, wide, large (default medium) | yes | Assignments: Canvas and yours | Course; Items shown; Show where each item comes from | Open assignments by due date. |
| `checklist` | Personal Checklist | tasks | small, medium, wide, large (default medium) | yes | Yours: stored on this device | Title; Items | Your own to-do list, kept with this dashboard. Not a Canvas assignment. |
| `study-queue` | Study Queue | tasks | small, medium (default small) | yes | Study Lab: your study items | Course; Items shown | Study items due for review in Study Lab. |
| `progress-chart` | Progress Bars | visual | medium, wide, large (default wide) | no | Assignments (progress is not a grade) | — | Derived progress for each active course, side by side. |
| `deadline-chart` | Academic Overview | visual | wide, large (default wide) | yes | Calendar | Days; Course | Deadlines and events per day over the next one or two weeks. |
| `status-ring` | Status Breakdown | visual | small, medium (default small) | yes | Assignments | Course | Open, needing attention and finished work. |
| `note` | Note | text | small, medium, wide, large (default medium) | yes | Yours: stored on this device | Title; Text | Personal notes or quick information. |
| `message` | Dashboard Message | text | wide, large (default wide) | yes | Yours | Message; Style | A short message or heading for this layout. |
| `custom-list` | Custom List | lists | small, medium, wide, large (default medium) | yes | Yours: stored on this device | Title; Items | Any list you like; items may link to an https:// page. |
| `resources` | Resources | lists | medium, wide, large (default medium) | yes | Resources: Canvas pages, files and links; yours | Course; Items shown; Show where each item comes from | Course materials and your references. |
| `reminders` | Reminders | lists | small, medium (default small) | no | Calendar | Items shown | Reminder events and events whose reminder time has come. |
| `quick-links` | Quick Links | lists | small, medium (default small) | no | NORTHSTAR; Canvas course pages (links only) | — | Shortcuts to NORTHSTAR workspaces and your courses in Canvas. |
| `countdown` | Countdown | time | small, medium (default small) | yes | Calendar and assignments, or your date | Count down to; Label (for your date); Your date; Course | Days until the next exam, the next deadline, or a date you choose. |
| `milestones` | Milestones | time | medium, wide, large (default medium) | no | Calendar, assignments and term dates | Items shown | Upcoming exams, heavy deadline days and the end of term. |
| `today` | Today | time | small, medium (default small) | no | Term dates | — | Today's date, your time zone and how far through the term you are. |
| `custom-metric` | Custom Metric | custom | small, medium (default small) | yes | Whichever source you choose | Title; Count; Time window; Course; Show as | Build your own count or list from approved building blocks — no code. |
| `exam-prep` | Exam Readiness | custom | medium, wide, large (default wide) | no | Calendar exams; Study Lab: your review activity | Items shown | Upcoming exams with a countdown and how much of that course's study material you have reviewed. |

Every widget that shows records also shows where each item comes from when source labels are on (Display › Show source labels, and per widget where the definition has the "Show where each item comes from" setting).

## 2. Starting arrangements (mode templates)

| Mode | Layout | Widgets in order (size) |
|---|---|---|
| Normal | Everyday | Upcoming Schedule (medium), Progress Ring (medium), Priority Queue (medium), Today (small), Coursework Status (wide), Academic Overview (wide), Mini Calendar (medium), Quick Links (small), Course Overview (large), Reminders (small) |
| Study | Study session | Dashboard Message (wide, "Study session: one focused block at a time."), Study Queue (small), Countdown to the next deadline (small), Upcoming Work (medium), Priority Queue (medium), Upcoming Schedule for today (medium), Personal Checklist "Study plan" (medium), Resources (medium), Workload (wide) |
| Exam Prep | Exam preparation | Exam Readiness (large), Countdown to the next exam (small), Study Queue (small), Personal Checklist "Revision tasks" (medium), Milestones (medium), Deadlines (medium), Upcoming Schedule for the week (medium), Course Overview (medium), Note "Exam notes" (medium) |

## 3. Safety of widget settings

| Field kind | Validation (`sanitizeWidgetConfig`, applied to stored, imported and restored data) |
|---|---|
| select | One of the definition's options, else the default |
| course | `all` (where allowed), empty, or a well-formed local or canonical course id; a course that is not present now is kept and the widget says it is unavailable |
| number | Integer within the field's minimum and maximum |
| toggle | Boolean |
| text / textarea | String, cut to the field's maximum (short fields 120 characters; notes 20,000, the 5.0.1 text maximum) |
| datetime | ISO date-time or empty |
| items | Up to 50 entries, each `{ id, text }` with a unique well-formed id and non-empty text (≤ 300 characters); `done` only on checklists; `url` only on lists that allow links, kept only when it is an `https://` address without a user name or password (`safeExternalUrl`); anything else is dropped |

Unknown keys are dropped. There is no field kind that holds code, HTML, a script, a query or an arbitrary URL to fetch: widgets only **read** the local projection. The **Custom Metric** widget is assembled from enumerated building blocks over the same projection — what to count (open assignments, work needing attention, deadlines or events in the time window, study items due, resources), a time window (today, 7, 14 or 30 days), a course, and "a number" or "a short list". No expression, formula or code is stored or evaluated.

## 4. Canvas boundary

No widget talks to Canvas or to the BFF. Canvas data reaches a widget only through the projection built from the provider store after the BFF's read-only, allowlisted reads. Quick Links opens Canvas course pages as links (the `htmlUrl` Canvas provided). Announcements are not shown (D-503-01, NSX-027).
