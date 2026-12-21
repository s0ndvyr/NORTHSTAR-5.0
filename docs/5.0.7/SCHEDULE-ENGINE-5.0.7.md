# NORTHSTAR 5.0.7 — School schedule engine, builder, import and calendar layers

Workstreams A and B. Decisions: D-507-01 (product decisions), D-507-03 (closures pause the rotation).

## 1. Data model (`src/domain/school-schedule.ts`)

The schedule is one NORTHSTAR-owned document, `northstar-5-school-schedule-v1`:
- format `northstar-school-schedule`, schemaVersion 1;
- revision and `updatedAt`;
- unknown fields from a newer NORTHSTAR kept in `extra`.

Persistence goes through `owned-store.ts` (`personal-stores.ts`):
- revision + 1 with read-back after every save;
- a newer save from another tab is adopted, not overwritten;
- a document from a newer NORTHSTAR is never overwritten (changes last only for the visit);
- unreadable text is kept aside once (`…-unreadable-v1`).

It is never sent to Canvas.

| Part | Meaning |
| --- | --- |
| `timeZone` | The school's IANA zone. Empty means the device's zone. Every period is a wall-clock time in this zone. |
| `rotation` | `dayLabels` (e.g. A, B; up to 10). `anchors` (date → rotation day; a later anchor restarts the count from its date, which is how a schedule change is recorded without rewriting history). `schoolWeekdays`. `weekdayRule` (optional: only if the school fixes a day per weekday). `null` = not set up. |
| `templates` | Bell schedules: ordered periods. Each period has a kind (class, lunch, WIN, passing, study hall, free, assembly, activity, test, other), a name, start and end, and optionally a course, teacher, room, colour and notes. |
| `dayTemplates` | The ordinary bell schedule of each rotation day. |
| `exceptions` | Closures, holidays, special schedules, delayed openings, early dismissals, assembly schedules and set-day overrides, each over an inclusive date range. |

## 2. Rules

All of these are deterministic. Every rule is unit-tested (`school-schedule.test.ts`, 18 tests).

1. **Counting.** A date's rotation day is counted from the latest anchor on or before it, or backwards from the first anchor. Only school days that count in the rotation are counted.
2. **Weekday.** The weekday never decides the rotation day. The only exception is a weekday rule that the student configures.
3. **Closures pause (D-507-03).** A closure or holiday does not use up a rotation day by default: Friday A, Monday closed, Tuesday B. A closure can be marked to keep counting instead.
4. **Exceptions touch only their own dates.** A set-day override changes only its own dates; the dates after it continue from the normal count. A special bell schedule replaces the ordinary one only on its dates. No exception edits the rotation, the anchors or the timetable.
5. **Time zones.** `momentAt` and `periodInstant` convert wall time to an instant in the school's zone, so a period stays at 8:00 across daylight-saving changes.
6. **Countdowns.** Passing periods are never "the current class". Countdowns report seconds to the end of the current period, the next period, lunch and dismissal. Day progress runs from the first period to the last.
7. **Validation before saving.** `templateProblems` and `scheduleProblems` report overlaps (passing periods may touch others), invalid times, end before start, missing bell schedules and unknown references. Save is disabled while any problem is listed. Nothing is corrected silently.

## 3. Builder (`/schedule`, on-demand screen)

Tabs: Overview, Rotation, Bell schedules, Exceptions, Import.

- Every edit changes a draft. Nothing is stored until **Save schedule**.
- The two-week preview compares saved → draft and highlights the days that change.
- "Unsaved" is judged on content only: a save gives the stored copy a new revision and time. Before this fix (found by J177) the page kept showing "Unsaved changes" after a successful save.
- Bell schedules can be added, duplicated, renamed and deleted. A schedule in use cannot be deleted; the page says which days use it.
- Periods can be added by kind, edited, reordered and removed. Choosing a course fills in its name and teacher.
- Overview shows today, any chosen date, and the next two weeks.

## 4. Import (`schedule-import.ts`, `ScheduleImport.tsx`)

1. **Read the file.**
   - `.ics`: TZID and floating times are read as written. UTC (`Z`) times are converted to the school's zone. All-day events have an exclusive DTEND. Escapes are decoded. RRULE is reported, not expanded.
   - `.csv`: columns are mapped (`suggestMapping`), then rows become periods (`rowsToPeriods`).
2. **Choose, per rotation day,** which date's events (ICS) or which rows (CSV) become its bell schedule.
3. **Check kinds.** Kinds are guessed from names (`guessKind`: lunch, WIN, study hall…), and the student can correct every guess.
4. **Review.**
   - `reviewAgainst` marks each period as new, duplicate or conflicting.
   - `reviewExceptions` lists all-day closures found in the file. They are offered as checkboxes and never added silently.
5. **Choose the mode:**
   - add as new and use it (the default);
   - add only;
   - replace this day's current schedule. Replace is offered only when one exists.
6. **Confirm.** The import goes into the **draft** only. Save makes it real (J178).

## 5. Calendar layers (`calendar-school.ts`)

The calendar keeps one item model (`calendar-model.ts`). School items are projected for the visible dates and never stored as events, so edits in Schedule or Settings show at once.

| Layer | Items |
| --- | --- |
| Schedule | Each school day's periods at the school's wall time; passing time is left out. Kinds: class → class; test → exam; assembly and activity → school event; lunch, WIN, study hall, free and other → school period. |
| Days | One all-day banner per school date: its rotation day ("A day"), special schedules, and "No school · reason" for closures and holidays. |
| Marking periods | "Quarter 3 begins / ends" on the dates set in Settings. |

How school items behave:
- **Editing.** They are read-only in the calendar. Their detail links to *Edit in Schedule* or *Edit marking periods*. The conflict panel never proposes moving one.
- **Conflicts.**
  - Two school periods never conflict with each other.
  - Open periods (lunch, WIN, study hall, free) never count as conflicts.
  - A personal event or study session during a class does conflict.
- **No duplicate classes.** A class period is not shown when the student already keeps their own class event for the same course starting within 15 minutes of it.
- **Month and semester views** are overviews. They show banners, tests, school events and boundaries, not every repeating class.
- **Categories.** Nine chips, kept in the URL, replace the three source checkboxes: Assignments, Classes, Tests, Canvas events, Study, Reminders, Personal, School day, Marking periods.
- **Search** matches title, notes, state and course code.
- **Sources.** Every item names its source: Canvas, demo, personal, school schedule or your marking periods.

## 6. Dashboard cards

The new cards:
- Current Class and Next Class;
- Today's Schedule and Weekly Timetable;
- A/B Day;
- School Countdown (seconds optional);
- School-Day Progress.

Each card keeps its own one-second or one-minute clock (`useTick`, `useScheduleMoment`), so countdowns never re-render the dashboard.

## 7. Evidence

- Unit tests:
  - `school-schedule.test.ts` (18);
  - `schedule-import.test.ts` (5);
  - `calendar-school.test.ts` (8).
- Journeys:
  - J177 (rotation built in the app; a closure pauses it);
  - J178 (.ics import into the draft only);
  - J179 (calendar banners, classes, categories, search).
- Accessibility (`accessibility.pw.mjs`): `/schedule` is checked in all seven worlds, at 320 px reflow and in iPad portrait.
