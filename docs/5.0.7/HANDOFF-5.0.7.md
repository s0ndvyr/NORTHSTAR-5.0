# Handoff — application 5.0.7 (Academic Life & Productivity Evolution)

Branch `development/5.0.7-academic-life`, from `91c34de` (5.0.6.8, deployed to the preview on 2026-12-21). Decisions:
- D-507-01: confirmed product decisions.
- D-507-02: on-demand screens and budgets.
- D-507-03: closures pause the rotation.
- D-507-04: the 5.0.6.8 badge defect, fixed here.

What was built:
- [SCHEDULE-ENGINE-5.0.7.md](SCHEDULE-ENGINE-5.0.7.md): workstreams A and B.
- [ACADEMIC-INTELLIGENCE-5.0.7.md](ACADEMIC-INTELLIGENCE-5.0.7.md): C, D and F.
- [PRODUCTIVITY-5.0.7.md](PRODUCTIVITY-5.0.7.md): E and backup.
- [DASHBOARD-5.0.7.md](DASHBOARD-5.0.7.md): G.

Not changed:
- Canvas authorization, the BFF, Worker and D1 (no migration, no new secret);
- the frozen 4.4 app and the northstar-bridge Worker;
- production (`northstar-505`, 5.0.5.6).

No AI and no paid inference were added.

## Workstreams

| Workstream | Status | Notes |
| --- | --- | --- |
| A. School schedule engine, builder, import, school cards | Completed | Rotation, anchors, exceptions, DST-correct times; draft and Save; ICS/CSV import into the draft; 7 school cards |
| B. Unified calendar | Completed | School layers (periods, A/B and days-off banners, marking periods), 9 categories, search, sources, conflicts |
| C. Missing work and marking periods | Completed | Days past due, last Canvas change; one marking-period source everywhere |
| D. Workload forecast and grade goals | Completed | Ranges up to the rest of the period, effort estimates, tests from the schedule; official grade, target, scenarios with limits |
| E. Daily productivity | Completed | Planner: agenda, open time, study sessions, capture, tasks and notes, focus timer; no notifications promised |
| F. Course homepage | Completed | When it meets, where you stand, 60-day activity; the Work tab keeps every sort |
| G. Dashboard, integration, qualification, docs, preview | Active | 12 cards; on-demand screens with offline precache; backup; journeys J177–J186; preview pending owner approval |

## Qualification

(Filled from the real runs below.)

## What still needs the owner

**Physical iPad** (Safari and the installed PWA; nothing here has been checked on a device):
1. **Schedule.** Start an A/B rotation with a real anchor date. Add your bell schedules, or import an .ics or .csv from school. Save, then check that today and the next two weeks show the right A/B days. Add a real closure: the next school day must take the closed day's letter.
2. **Calendar.** Week view shows the A/B banners and your classes at the right times. Tap a class: it says SCHOOL SCHEDULE and links to Schedule. Category chips and search respond at touch size.
3. **Dashboard.** Add Current Class, A/B Day and School Countdown during the school day. Countdowns tick smoothly and the rest of the dashboard does not flicker.
4. **Planner.** Open time, booking a study session, quick capture, tasks, the focus timer, and the "What's coming" strip and effort picker.
5. **Offline.** Open Calendar, Planner, Schedule, Gradebook and Settings once. Turn on Airplane Mode: each still opens in the installed PWA.
6. **Theme Worlds.** Status badges in Ember (square), Frost (solid chips) and Light (borderless). The new screens in each world.
7. **Smoothness.** It is not claimed: 120 Hz cannot be verified without the device.

**Real Canvas** (none of this has run against real Canvas data):
- Grade goals with a real enrollment score: the official grade is shown exactly as Canvas reports it, and the scenario is weighted when the course uses group weights.
- The assignment page's Canvas module, availability dates and group weight.
- Days past due and "last changed in Canvas" on real missing work.
- The course homepage activity from real Canvas updates and grades.
- Canvas events alongside school periods in the calendar, and conflicts between them.

## Known limitations

- **Repeating ICS events.** RRULE in an .ics file is reported, not expanded. Map one day's events per rotation day instead.
- **Grade scenarios** do not model dropped scores, grading-scheme rounding, extra credit or excused work. The page says so.
- **Notifications.** There are no push notifications: a PWA needs a push server, which NORTHSTAR does not have. Reminders show in the calendar, the Planner and the dashboard.
- **Backups.** The schedule and planner have their own backup file. The workspace archive (.zip) does not include them (PRODUCTIVITY-5.0.7.md §4).
- **Duplicate classes.** A class period is hidden only when your own class event for the same course starts within 15 minutes of it. A differently timed personal copy shows both, and the conflict panel flags them.
