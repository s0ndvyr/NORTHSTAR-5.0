# NORTHSTAR 5.0.6.3 — Academic Organization & Coursework Intelligence

Application version **5.0.6.3**. Branch `development/5.0.6.3-academic-organization` (from `a348e3d`).
Authorization: owner decision **D-5064-02** (2026-12-17). Bundle budget amendment: **D-5064-03**.
Production (`northstar-505`) is untouched and still serves 5.0.5.6. Preview deployment only through the
`northstar-preview` workflow and its owner approval.

## 1. The problem and its root cause

Owner report: assignments from earlier years appeared as current work, including work due thousands of days ago in the
upcoming and priority areas, and missing counts were not meaningful.

Root cause (code, before this phase):

| Where | What it did |
|---|---|
| `needsAttention()` (`domain/academic.ts`) | Any unfinished assignment past its due date "needs attention", whatever its age. |
| `scopeToActiveCourses()` (`domain/course-lifecycle.ts`) | Active planning excluded only personally archived/hidden courses and courses Canvas reports **concluded**. Canvas keeps earlier years' courses `available` unless the school concludes them, so their old work stayed "active". |
| Projection | Canvas's own `missing` and `excused` flags were not used by any count; "missing" was inferred from the date. |

Nothing was wrong with the stored data; the **interpretation** was wrong. The fix changes interpretation only. No
assignment, date or Canvas record is deleted, hidden permanently or rewritten.

## 2. Architecture

One classification, computed once by the app shell and read by every screen:

```
projection.view ──► classifyCoursework(assignments, ctx) ──► CourseworkItem[]  (AcademicPeriodContext)
                     ctx: now, student's time zone,                │
                          resolved marking periods,                ├─► activePlanning = active courses ∩ scope "current"
                          Canvas facts (projection index),         │     (dashboard, notifications, sidebar, AI context)
                          current term                             ├─► Assignments page (range, views, sort, group)
                                                                   ├─► course Overview and Work tab
                                                                   ├─► Dashboard cards (Missing Work, Marking Period,
                                                                   │     Coursework Status)
                                                                   └─► assignment detail (NORTHSTAR reading)
```

| Module | Role |
|---|---|
| `src/domain/marking-periods.ts` | Calendar schema, local-date maths, current/next/previous, progress, countdowns, validation, suggestions, Canvas-term import |
| `src/domain/academic-calendar-store.ts` | Persistence owner of the calendar (section 4) |
| `src/domain/coursework.ts` | Classification, Canvas facts adapter, ranges, filters, 11 sorts, 5 groupings, summaries, time-scoped active planning |
| `src/features/academic-period.tsx` | `AcademicPeriodContext`: calendar state, a minute clock refreshed on focus, the classification |

### 2.1 Status (one per assignment, in this order)

| Status | When | Certainty shown |
|---|---|---|
| Excused | Canvas `excused` | Canvas |
| Graded | Canvas (or demo) graded | Canvas |
| Submitted · awaiting grade | Canvas (or demo) submitted, not graded — **never missing**, even when late or past due | Canvas |
| Done (your mark) | The student marked it completed | Personal |
| Missing | Canvas `missing` flag, or the student's own "missing" mark | Canvas / personal |
| Overdue | Past due with neither flag — shown as "Past due · Canvas has not marked it missing" | Inferred |
| No due date | No due date — **kept and shown**, never discarded | — |
| Due today / Upcoming | By the student's local date | — |

Demo-data graded/submitted states are marked inferred, never "Canvas".

### 2.2 Scope

| Scope | Rule |
|---|---|
| Inactive course | The course is archived or hidden by the student, or concluded in Canvas |
| Historical | Due before the start of the current academic window, or its Canvas term ended before that start |
| Current | Everything else, including undated work |

The current window starts at: the first day of the student's marking periods (when set up and the year has not ended);
otherwise the current term's first day; otherwise 120 days before today — the last case is labelled *inferred* on the
Assignments page with a prompt to set up marking periods. A span of several provider terms is never treated as a
current term.

### 2.3 Time zone

Every date shown or grouped is the student's **local calendar date** (`Intl` in the browser's zone). 11:59 PM in
New York stays that day; date headers are formatted from the local date with a UTC formatter, so no second shift can
occur. `localDateOf` reuses one formatter per zone and, if the platform's date formatting fails, falls back to the UTC
date so the shell keeps working (the failing screen is contained by its own boundary — J131).

## 3. Marking periods (Settings › Academic Calendar)

- Any number of named periods (1–12): quarters, trimesters, semesters or custom.
- Entered by the student, or filled from a **suggestion** (equal split of the school year — labelled as a suggestion,
  every date to be checked) or from **Canvas term dates** (also to be checked). Nothing is saved until the student
  chooses *Save periods*; nothing is ever invented or written to Canvas.
- Validation before saving: names, both dates, end ≥ start, no overlaps, at most 12.
- Status per period: upcoming / current / completed (inclusive dates); current, next and previous; progress, days left
  (including today), days until the next period.
- Removing all periods changes grouping only; coursework is untouched (J162).

## 4. Persistence and data safety

New, additive keys (inventory section 18). No academic, provider, dashboard or appearance data is migrated or changed.

| Key | Contents | Safety |
|---|---|---|
| `northstar-5-academic-calendar-v1` | Year name, periods, source (`owner` / `canvas-terms`), revision | Revision check against other tabs (newer save adopted, never overwritten); read-back verification with restore on failure; unknown fields kept; a newer schema is read but never overwritten; cross-tab `storage` events re-read it |
| `northstar-5-academic-calendar-unreadable-v1` | The original text of an unreadable calendar | Kept once, never deleted automatically |

Rollback: 5.0.6.2 and older ignore both keys. No migration is required.

## 5. Screens

**Dashboard Studio.** New cards *Missing Work* (missing and overdue counted separately in the current marking period,
contributing courses, titles and due dates, awaiting-grade count, link to the full view) and *Marking Period* (name,
dates, progress bar, days left, next period and countdown; an explicit "not set up" state that links to Settings).
*Coursework Status* now separates Missing from Overdue. Existing cards, layouts and saved configurations are unchanged;
the new cards are in the card library (Academic, Time). Because active planning is time-scoped, every existing card
(Priorities, Upcoming Work, Workload, Deadlines, notifications…) stops counting historical work.

**Assignments.** Range (*Current work/This school year*, *This marking period*, any named period, *History*,
*Everything*), twelve quick views, an overview strip whose counts are buttons for those views, search across title,
description, notes, course name/code and instructor, the existing personal/official/course/archived filters, eleven
sorts, grouping by planning/due date/week/course/marking period/status, *More filters* (source, due-date range),
active-filter chips with *Clear all*, and a Canvas freshness line. Filters, range and scroll position are kept when
returning from an assignment (memory only, never persisted).

**Course workspace.** The Work tab defaults to newest first, grouped under prominent dated headers ("THURSDAY,
DECEMBER 17, 2026"; sticky while scrolling). An archived or concluded course shows all its work because the student
opened it. Overview shows Missing / Overdue / Due this week / Awaiting grade / No due date (each opening the Work tab
on that view), the current marking period, open current work, and work recently updated in Canvas.

**Assignment detail.** Back to the list the student came from (with its filters), *Previous*/*Next* in that list's
order with "n of N", and a **NORTHSTAR reading** panel (status with the reason, marking period and scope, due with time
zone, published, last changed in Canvas) that is labelled *derived, not official* and kept apart from the official
Canvas record and from the personal plan. The official description is the sanitized Canvas text with its paragraph
and list structure preserved (`white-space: pre-line`); its links are listed under Materials; it is never replaced by
generated text. The existing destination block (Canvas, external tool, or an authoritative Google link) is unchanged:
links come only from Canvas data and open in a new tab; NORTHSTAR never submits anything.

## 6. Canvas freshness (§9)

Investigated: the 5.0.5.3/5.0.5.7 schedule already reads Canvas when the app opens, when it returns to the
foreground, and every minute checks whether the interval (default 30 min, configurable) has passed; failed runs retry
with backoff (1, 2, 4 … min); partial runs are recorded per scope; the top bar shows the sync state. Canvas does not
push changes, so NORTHSTAR does not claim real-time data.

Added: a freshness line on Assignments (current / a few hours old / may be out of date, last read time, partial or
unfinished last run, the schedule, *Refresh now* — disabled while syncing or offline), a per-assignment *Updated in
Canvas* chip (Canvas's `updated_at` within 3 days), *Late in Canvas*, and recently updated work on the course Overview.
No change to the token boundary, Worker isolation, redaction or the GET-only allowlist.

## 7. Verification

Simulated data only (demo workspace and the simulated Canvas upstream). **No real-Canvas verification has been done in
this phase**; it needs the owner on the preview with their own Canvas connection.

| Evidence | Covers |
|---|---|
| `src/domain/coursework.test.ts` (22 tests) | Period resolution, boundaries, gaps, suggestions, validation, Canvas term import in New York time, calendar parsing, classification order, missing vs overdue, submitted/excused, undated kept, inactive and historical scope, local-date due-today, ranges, fallback window, sorts, filters, search, date grouping, summaries, time-scoped planning, Missing Work and Coursework Status data, calendar persistence (revision, newer tab, newer schema, unreadable kept) |
| `scripts/bundle-budget.test.mjs` | D-5064-03 limits |
| J159 | 2019 work is not current, is under History, keeps its stored date, is absent from the dashboard and notifications |
| J160 | Missing (your mark) vs overdue (not confirmed); submitted and graded excluded; overview counts open views; chips and Clear all |
| J161 | Dated headers match the local date; sort and group; detail previous/next/position; back restores view, sort and grouping |
| J162 | Period editor: overlap refused, nothing saved until valid, saved schema, Assignments range, course overview, both dashboard cards, removing periods leaves coursework unchanged |
| J163 | Course Work tab newest first; Overview counts open the Work tab view; WCAG AA contrast in all seven Theme Worlds |
| J164 (simulated Canvas) | Canvas missing flag, late-but-submitted is not missing, concluded course inactive, freshness line and manual refresh |
| J79, J131, J145 | Updated / still passing: new card in the Time category, crash containment, Settings has six groups |
| Accessibility journeys | Every route in all seven worlds (names, structure, contrast) |

### 7.1 Qualification record

| Run | Commit | Result |
|---|---|---|
| Local `qualify.sh` (26 steps, clean tree before and after) | `c521012` | **ALL STEPS PASSED**, exit 0. Vitest 735/735; Worker 108/108; browser: default 165 passed / 2 skipped, CSP enforced 166 / 1, O-2 gate closed 163 / 4; Worker journeys 12/12 |
| GitHub run 50125472002 | `c521012` | Failed: 320 px reflow check in the CSP pass — the course overview's work link measured under 24 px while its panel was entering. Fixed in `15a2730` (28 px link) |
| GitHub run 50129667037 | `15a2730` | Failed: J86 (iPad Pro 12.9) exceeded the 30 s default once on a runner about 40 % slower than the previous run; passed in the two other passes. Fixed in `ef0695e` (explicit 90 s limit; assertions unchanged) |
| GitHub run **50135087528** | **`ef0695e`** | **Qualification success**: Vitest 735/735; Worker 108/108; browser default 165 / 2 skipped, CSP 166 / 1, gate closed 163 / 4; Worker journeys 12/12. Owner-approval check passed. Deploy to `northstar-preview` **waiting for the owner's approval** |

Bundle at `ef0695e`: JavaScript 950.40 / 975 KiB raw, 279.82 / 288 KiB gzip; CSS 131.50 / 135 KiB raw, 23.41 / 30 KiB
gzip; total gzip 303.23 / 320 KiB (D-5064-03).

`15a2730` and `ef0695e` change one CSS rule and one journey's time limit after the local run on `c521012`; the targeted
journeys (accessibility at all viewports, course workspace, academic organization) were re-run locally and passed.

## 8. Known limitations

- Marking periods are per device (browser storage), like the appearance store; they are not synchronized.
- Canvas grading periods are not read (not in the 12-resource GET allowlist); periods come from the student or from
  Canvas terms.
- The fallback window (120 days) applies only when neither marking periods nor a current term exist; it is labelled.
- The Canvas description is shown as sanitized text with structure, not as Canvas HTML (security boundary).
- Saved filters (named presets) and bulk personal actions were not added in this phase.
- Physical iPad, Apple Pencil and VoiceOver review remain manual.
