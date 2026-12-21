# NORTHSTAR 5.0.7 — Missing work, workload forecast, grade goals, relationships, course homepage

Workstreams C, D and F (§6–§10, §12). Every number here is either:
- an official value, shown exactly as Canvas or demo data reports it; or
- NORTHSTAR's reading or the student's own estimate, labelled as such.

Nothing is called AI. No paid inference is used.

## 1. Missing Work Command Center (§6)

Built on the 5.0.6.3 command centre (`AssignmentsView`, `useAssignmentsModel`, `coursework.ts`).

**Already in place:**
- Filters: missing, overdue, due this week, awaiting grade, graded, all.
- Ranges: this marking period, previous marking periods, any period, history, everything.
- Grouping by course, date, week, period and status.
- Sorts: urgent, oldest missing first, newest, due date, course, period, status, recently updated, target, priority.
- Saved views, search, Canvas freshness, and launch to the Canvas app or the browser.
- Missing (Canvas or you) is never confused with overdue (past due, not marked missing).
- History never inflates the current counts.

**Added in 5.0.7:**
- The missing and overdue explanations say how many whole days past due ("Canvas marks this missing · 4 days past due").
- Missing and overdue rows show when Canvas last changed the assignment.

## 2. Workload forecast (§7) — `workload-forecast.ts`, `useWorkload.ts`

One hook feeds the Planner section and the dashboard card.

- **Ranges:** today, 3, 7 and 14 days, and the rest of the current marking period (when set up). The horizon is at most 120 days.
- **Load per day:**
  - each item due counts by the student's effort estimate (light 1, moderate 2, heavy 3);
  - an item not rated counts 1 and the page says how many are unrated;
  - a test counts 3. Tests come from calendar exams and from `test` periods in the school schedule.
- **Levels:** free, light, busy, heavy.
- **Missing and overdue work** is outstanding now. It is listed separately and never spread across future days.
- **Planner section:** a day strip where each day can be selected, the work behind the day with an effort picker on each item, and a by-course load. The text says: "A count of what is due, not a prediction."

## 3. Grade goals (§8) — `grade-goals.ts`, `grade-inputs.ts`, `GradeGoals.tsx`

- **Official grade:** the Canvas enrollment's current score and grade, exactly as reported. On demo data it is labelled "demo data".
- **Your target:** 0–100, stored in the planner, never sent to Canvas.
- **Scenario:**
  - It uses graded work and remaining work. Graded and excused items are excluded from the remaining work.
  - It is weighted by Canvas assignment groups when the course weights them; otherwise it uses points.
  - It reports the estimate from graded work, what average is needed on the rest (or reached, out of reach, no remaining work, not enough data), and a what-if slider.
  - The stated limits: dropped scores, grading-scheme rounding, extra credit and excused work are not modelled, so Canvas's own calculation may differ.
- **Shown in:** the Gradebook (Grade goals), the dashboard card and the course homepage. Nothing is written anywhere except the planner (J181 checks that no write request is made).

## 4. Marking periods (§9)

There is one source: Settings › Academic Calendar (`marking-periods.ts`, `academic-period.tsx`). It feeds:
- the top-bar period;
- coursework classification, the Assignments ranges and the course stats;
- the forecast's "rest of the period";
- the calendar boundaries;
- the assignment's period on its connections.

No screen keeps its own copy.

## 5. Assignment relationships (§10) — `AssignmentRelations.tsx`

On the assignment page, under **Connections**:

| Connection | Source |
| --- | --- |
| Marking period | Settings › Academic Calendar |
| Canvas availability (unlock and lock dates) | Canvas |
| Canvas module | Canvas, from its module items |
| Assignment group and weight | Canvas |
| Linked calendar events (study sessions, events with this assignment) | Yours |
| Linked materials (resources linked to this assignment) | Yours |
| Effort estimate | Yours |

Plus **Plan study time** (to the Planner). Official links come only from Canvas. Personal links stay NORTHSTAR's. Nothing is inferred.

## 6. Course homepage (§12) — `CourseHome.tsx`

On the course's Overview tab, added to the existing stats, open work, recent Canvas updates, next two weeks and appearance:

- **When it meets.** Each rotation day's periods for the course, with time, room and teacher, and the next class from now (`courseMeetings`, unit-tested).
- **Where you stand.** The official grade beside your target, the estimate from graded work and the scenario, each labelled.
- **Activity, last 60 days:**
  - official (tagged Canvas or demo): due-date changes, Canvas updates, submissions, grades;
  - yours: tasks, notes, focus and study sessions.

  It can be filtered to official or yours, newest or oldest first.

The Work tab keeps the full sorting (newest, oldest, due, missing first, recently updated, period, status). Course ids, history, archived behaviour and pins are unchanged.

## 7. Evidence

- Unit tests: `intelligence-507.test.ts` (8), `school-schedule.test.ts` course meetings.
- Journeys:
  - J181 (grade target is personal; nothing is written);
  - J182 (connections and effort survive reload);
  - J183 (course homepage);
  - J180 (forecast responds to estimates).
- Existing missing-work journeys still pass: J166–J176, `coursework.pw.mjs`, `academic-organization.pw.mjs`.
