# Phase 5.0.3 — Calendar Data and Interaction Specification

Code: `src/domain/timezone.ts`, `src/domain/calendar-model.ts`, `src/domain/academic-extensions.ts`, `src/domain/academic-repository.ts` (event commands), `src/workspaces/CalendarWorkspace.tsx`, `src/workspaces-503.css`. Tests: `calendar-model.test.ts` (17), journeys J71–J74, the accessibility sweep over every view.

## 1. One item model, many views

`buildCalendarItems(view, options)` turns the projected workspace into `CalendarItem`s; every view renders the same items.

| Kind | Source | Editable | Label |
|---|---|---|---|
| `deadline` | **Projection of the assignment's official due date** — one item per assignment, never a copy. Editing or completing the assignment changes it at once | no (open the assignment) | "Assignment deadline" |
| `target` | The student's personal target date. **Separate** from the deadline, never replacing it; hidden once the work is finished | via the assignment | "Your target" |
| `class`, `office-hours`, `exam` | Personal events (`kind: "class"` plus `activity: "office-hours" | "exam"`) | yes | "Class", "Office hours", "Exam" |
| `study`, `personal`, `reminder` | Personal events | yes | "Study session", "Personal", "Reminder" |
| `institution` | Canvas calendar events (provider) | no (read-only, labelled CANVAS) | "Canvas event" |

`activity` refines `kind` without a new kind value, so 5.0.2 builds still read the event (as a class). Negative control NC-4 (a target replaces the deadline) is caught.

**No external calendar feeds** are read or written (no iCal/ICS subscription, no Google/Outlook connection). Canvas events come only through the 5.0.1 read-only provider path.

## 2. Time

| Concept | Representation | Rule |
|---|---|---|
| Instant | ISO-8601 with offset (`startsAt`, `endsAt`), milliseconds in code | The canonical moment |
| Wall time | Date + hour/minute in an IANA zone (`timeZone` on the event) | Entered by the student in the event's zone (default: the device zone); shown in the viewer's zone, with the event's own time added in the item detail when the zones differ ("3:00 PM in America/New_York") |
| Date key | `YYYY-MM-DD`, no zone | All-day ranges, recurrence dates, exceptions and overrides |
| All-day | `allDay: true`, `startDate`..`endDate` inclusive | The dates are the authority; they never shift with the viewer's zone. `startsAt`/`endsAt` hold the start of `startDate` and of the day after `endDate` in the event's zone |
| Daylight saving | `wallTimeToInstant` | A wall time inside the spring-forward gap moves forward by the gap; a time that occurs twice resolves to the **earlier** instant. A weekly 9:00 class stays at 9:00 local across the change |
| Cross-midnight | Items are placed on every date they touch | Shown on both days; the detail says "ends the next day or later" |
| Viewer zone | `Intl.DateTimeFormat().resolvedOptions().timeZone` (fallback UTC) | Stated on the page ("Times are shown in …") |

Only the platform's Intl time-zone database is used (no library). Tests: "converts wall times … including both 2026 transitions", "dates an instant in the viewer's zone", "a weekly Mon/Wed 9:00 class stays at 9:00 local time across the daylight-saving change", "all-day events keep their dates whatever the viewer's zone", "a cross-midnight event appears on both dates"; J73 (browser in America/Chicago, event entered in America/New_York, two-day all-day event). Negative control NC-6 (gap resolved with the later offset) is caught.

## 3. Recurrence

| Rule | Detail |
|---|---|
| Frequencies | Daily, weekly (one or more weekdays), monthly (same date; months without that date are skipped, never moved) |
| Interval | 1–12 |
| Always bounded | Exactly one of `until` (date) or `count` (1–400); at most 400 occurrences in any case. No endless series |
| Expansion | In the series' own time zone, so local times hold across daylight-saving changes |
| Exceptions | `exceptions: [date keys]` — skipped dates. Restorable from the series editor |
| One-date changes | `overrides: { dateKey: { startsAt, endsAt, title?, notes? } }` — changes one occurrence without copying the series |
| Edit one vs series | "Edit this date" writes an override (`editEventOccurrence`); "Edit series" changes the series. Dates changed on their own keep their own times and title. Removing the repeat removes exceptions and overrides (stated in the editor) |
| Skip | `skipEventOccurrence` (confirmation), `restoreEventOccurrence` |
| Read-only | Demo and Canvas events cannot be edited, skipped or overridden |

Tests: "supports daily intervals, counts, skipped occurrences and one-occurrence changes", "monthly series skip months that lack the day; every series is bounded", "repository commands edit or skip one occurrence, restore it, and refuse read-only and invalid series"; J72. Negative control NC-5 (skipped dates shown anyway) is caught.

## 4. Views

| View | Range | Layout |
|---|---|---|
| **Day** | one date | "All day & due" strip (up to 8, then "+N more") and a time grid with up to **4** side-by-side columns |
| **Week** (default — owner decision D-503-03, approved) | Sunday–Saturday | strip (3 per day, then "+N") and a time grid with up to **2** columns per day |
| **Month** | whole weeks covering the month | up to **3** compact items per day, then "+N more" |
| **Semester** | whole weeks covering the term | per day: open deadlines, exams and other items as counts; days with three or more deadlines outlined; opens on the current week |
| **Agenda** | every item, grouped by date | full rows with kind, course, source label, state; inline Edit / Delete (Skip for a series date) |

The view, date, course filter and archived filter are in the URL (`/calendar?view=month&date=2026-12-02`), so they survive reload and can be bookmarked; nothing is stored. Previous / Today / Next buttons, and a horizontal swipe (touch or Apple Pencil; mouse drags ignored) move by one period.

## 5. Busy days: priority stacking, nothing discarded

`itemPriority` orders what must not be missed first: deadline needing attention (0), exam (1), other open deadline (2), class (3), Canvas event (4), office hours (5), study (6), personal (7), reminder (8), target (9), finished work (10).

- `compactDay(items, n)` shows the `n` most important and returns **every** other item in `more`; the "+N more" button states the exact count and opens the **full-day sheet** listing all items, most important first.
- `layoutTimed` clusters overlapping timed items; inside a cluster the most important get columns, the last column is kept for a "+N" chip when needed, and every item is either placed or counted.

Tests: "compact cells show the most important first and count every other item exactly", "the time grid places the most important overlapping items side by side and puts the rest in a +N chip, never hiding one"; J71 (five overlapping events: 3 placed + "+2" in Day, 1 + "+4" in Week, 3 + "+2" in Month, all five in the sheet, exam first). Negative controls NC-2 and NC-3 are caught.

## 6. Conflicts and suggestions (proposals only)

| Signal | Rule |
|---|---|
| Study overlaps a fixed commitment | a study item overlapping a class, exam, office hours, personal or Canvas event |
| Overlaps a Canvas event | a personal item overlapping a Canvas event |
| Overlap | any other two timed commitments |
| Canvas data issue | a Canvas event whose end is before its start (shown at its start; never "corrected") |
| Heavy deadline day | three or more open deadlines on one date |
| Target after due date | a personal target later than the official due date |

Deadlines, targets and reminders are instants and never count as overlaps. **"Suggest a time"** computes the earliest free slot of the same length on the same day between 8 AM and 10 PM (15-minute steps) and shows "Move “…” to 8:00 AM?" with **Move it** / **Keep as is**. Nothing moves unless the student presses Move it; read-only items are never proposed for moving. Tests: "classifies overlaps…", "suggests the earliest free slot of the same length and changes nothing itself", "reports deadline pressure…"; J74 (stored start unchanged after Suggest and after Keep as is; changed only after Move it).

## 7. Editor

Fields: title, type (class, office hours, exam, study block, reminder, personal), course (active courses), all day (start and end date) or starts/ends (datetime), time zone, repeats (daily/weekly/monthly, every N, weekdays, ends on a date or after N times), related assignment, notes. Validation errors are shown inline (end after start; end date on or after start date; 1–12 interval; at least one weekday; repeat end on or after the first date; 1–400 times) and the repository re-validates every field (`validEventExtensions`). After saving, the calendar moves to the event's date.

## 8. iPad-first interaction and accessibility

- Touch targets: at least 44 px on coarse pointers for view buttons, filters, "+N" and dates; at least 24 px everywhere (WCAG 2.5.8), checked by the accessibility sweep on every calendar view at 320 px, iPad mini portrait and iPad Pro 12.9 portrait and landscape.
- No hover-only information; every chip is a button with a full accessible name (kind, title, time, course).
- Sheets (full day, item detail) are modal dialogs: focus moves in, Tab is contained, Escape closes, focus returns to the opener; side sheet on wide screens, bottom sheet on narrow ones.
- The week time grid scrolls horizontally inside its panel on narrow screens (no page-level horizontal scroll).
- Colour by kind uses semantic tokens only; contrast is checked in both themes (AA).
- Reduced motion: sheet animations are off (global rule plus a specific one).

**Physical iPad verification has not been performed** (see IPAD-MANUAL-VERIFICATION-CHECKLIST-5.0.3.md).

## 9. Owner decision D-503-03 (2026-12-02)

"Week remains the default Calendar view. Preserve the other supported views: Day, Month, Semester, and Agenda." Implemented: `/calendar` with no `view` parameter opens Week; Day, Month, Semester and Agenda remain (and are reachable by the view buttons and by `?view=`). The calendar journey asserts the Week default and the other four views; J71 exercises all five.
