# NORTHSTAR 5.0.7 — Dashboard integration and screen loading

Workstream G (§13, §14, §16). Decisions: D-507-02 (screen loading and budgets) and D-507-04 (world badges).

## 1. New cards (12; the library now has 44)

| Card | Data | Notes |
| --- | --- | --- |
| Current Class, Next Class | School schedule | Room, teacher, countdown. Optional seconds. |
| Today's Schedule | School schedule | The current period highlighted. Medium, wide or large. |
| Weekly Timetable | School schedule | The week's rotation days and periods. |
| A/B Day | School schedule | Today, tomorrow, and any special schedule. |
| School Countdown | School schedule | Time to the next class, lunch and dismissal. |
| School-Day Progress | School schedule | First period to last. |
| Daily Plan | Schedule, coursework, planner | Today's day, what is due and today's tasks. Links to the Planner. |
| Tasks | Planner | Add, finish. |
| Focus | Planner | Minutes today and over the last 7 days. |
| Workload Forecast | `useWorkload` | The same numbers as the Planner. Configurable range. |
| Grade Goals | Planner and official grades | Target, official grade and scenario per course. |

How the cards are built:
- **Contracts.** Every card uses the existing registry contract: sizes, configuration, library artwork (a drawing per card), favourites and recents.
- **Empty states.** With no schedule set up, the school cards say so and link to Schedule.
- **Clocks.** Countdowns tick inside their own card (`useTick`), never across the dashboard.
- **No competing versions.** No card duplicates another card's information. The forecast and grade cards read the same hooks as their full pages.

## 2. Screens load on demand (D-507-02)

These screens are separate files loaded when opened: Calendar, Planner, Schedule, Gradebook, Settings, Developer Console, Study Lab, Resources, Review Center, AI Workspace and the course workspace (`lazy-screens.tsx`).

**Offline.** The build lists every on-demand JavaScript and CSS file in `index.html` (`<link rel="x-northstar-chunk">`), so the service worker precaches them. J186 opens five screens offline after one visit.

**Budgets** (`check-bundle-budget.mjs`; none raised):

| Measure | Limit | 5.0.7 |
| --- | --- | --- |
| JavaScript first load, raw | 990 KiB | 823.3 |
| JavaScript first load, gzip | 294 KiB | ≈248 |
| CSS first load (base + largest world), raw | 140 KiB | 135.5 |
| CSS first load, gzip | 30 KiB | ≈25.4 |
| Total gzip (first-load JS + CSS) | 320 KiB | 274.0 |
| Largest world CSS | 12 KiB | 4.95 |
| Largest on-demand screen file | 80 KiB | 53.9 |

The budget check fails for an unlisted on-demand file, a screen file over 80 KiB, or stray CSS. Each case has a negative test.

New screen styles ship with their screens: `calendar-507.css`, `planner.css`, `schedule.css`, `grade-goals.css`, `course-home.css`, `personal-backup.css`. The base CSS is close to its limit, so new styling belongs in a screen file.

## 3. Theme Worlds

All seven worlds keep their own shells (5.0.6.8). The new screens use only shared tokens, so every world styles them.

**D-507-04.** The world badge overrides now use `.cw-status.cw-status`, so they outrank the base rule. J185 asserts each world's own badge styling:

| World | Badge styling checked |
| --- | --- |
| Ember | 3 px corners |
| Frost | 600 weight |
| Glass | Backdrop blur |
| Nebula | Glow |
| Light | Transparent border |

## 4. Accessibility

The accessibility journeys cover all seven worlds, 320 px reflow and iPad portrait.
- **Routes:** `/planner` and `/schedule` were added.
- **Loading:** the journeys now wait for an on-demand screen to finish loading before measuring.
- **Fixes:**
  - detail-page "Plan study time" link (24 px target);
  - what-if slider (24 px target);
  - Planner targets;
  - heat-strip contrast.

## 5. Not verified

- **Display refresh rate.** 120 Hz smoothness is not claimed. Only a physical iPad can show it.
- **iPad hardware and Safari.** Physical iPad and Safari behaviour, including PWA install and offline after install, needs the owner's device (handoff checklist).
