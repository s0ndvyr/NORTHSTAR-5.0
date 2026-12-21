# NORTHSTAR 5.0.7 — Daily productivity: Planner, capture, tasks, focus, backup

Workstream E (§11) and the backup part of §15.

## 1. Ownership

| Data | Where | Owner |
| --- | --- | --- |
| Tasks and quick notes, effort estimates, grade targets, focus log | `northstar-5-planner-v1` (`planner.ts`, owned-store, schemaVersion 1) | NORTHSTAR (yours) |
| Study sessions, reminders, personal events | Calendar events in the academic workspace (kinds `study`, `reminder`, `personal`; may link an assignment) | NORTHSTAR (yours), so the one calendar shows them |
| Assignments, due dates, submission and grades | Canvas, or demo data | Official, read-only |

Nothing in the Planner marks an assignment done or submitted, or writes to Canvas. A finished task or a focus session is a personal record only.

## 2. Planner (`/planner`, on-demand screen)

- **Today.**
  - Live school status: current and next period with countdowns, and time to lunch and dismissal.
  - The agenda merges today's periods, events, work due today and tasks due today or earlier.
- **Open time** (`day-plan.ts` `openBlocks`): free blocks of 25 minutes or more between now and 10 PM, fitted around periods and events. Free and study-hall periods count as open. Choosing an assignment books a study session (up to 45 minutes) as a calendar event. Nothing is booked until the student chooses.
- **Quick capture:**
  - a task or note goes to the planner;
  - a reminder or event goes to the calendar.
- **Tasks and notes:** done and not done; show done; late tasks marked; delete.
- **Focus timer:** start, pause, stop. Stopping logs a focus session (minutes, optional assignment). It never implies completion.
- **What's coming:** the workload forecast (ACADEMIC-INTELLIGENCE-5.0.7.md §2).

## 3. Notifications

There are none in this phase. A PWA on iPadOS only gets notifications through Web Push with a server, and NORTHSTAR has no push server. Reminders are therefore calendar items, shown in the calendar, the Planner and the dashboard. No screen promises a notification.

## 4. Backup of the schedule and planner (`personal-backup.ts`, `PersonalBackupPanel.tsx`)

Settings › Backup and Recovery › **Schedule & planner**.

- **Export:** one JSON file holding both documents. Format `northstar-personal-backup`, version 1.
- **Restore** reads the whole file first and refuses it with the reason when it is:
  - not JSON;
  - a different format;
  - incomplete;
  - written by a newer NORTHSTAR, including either document inside it.

  It then previews the contents (rotation, bell schedules, periods, days off, tasks, notes, targets, estimates, focus sessions). It replaces only on **Replace with this backup**.
- **What it never contains:** Canvas data, tokens or attachments. Study sessions and reminders are calendar events, so they travel with the academic workspace backup.
- **Why a separate file:**
  - The workspace archive (`.zip`) is unchanged.
  - Its inspection refuses files it does not know, so adding documents to it would make older builds reject new archives.
  - Keeping a separate file follows the existing pattern: the dashboard has its own layout export.

## 5. Evidence

- Unit tests:
  - `planner` and `day-plan` cases in `intelligence-507.test.ts`;
  - `personal-backup.test.ts` (2).
- Journeys:
  - J180 (capture, task done, an effort estimate changes the forecast);
  - J184 (backup round trip; a foreign file changes nothing; the preview changes nothing).
- Accessibility: `/planner` is checked in all seven worlds, at 320 px reflow and in iPad portrait. Adding it exposed small targets (agenda links, the done toggle, date fields) and heat-strip contrast; all are fixed.
