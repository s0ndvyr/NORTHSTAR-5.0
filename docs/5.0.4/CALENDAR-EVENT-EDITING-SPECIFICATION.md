# Phase 5.0.4 — Universal Calendar Event Editing Specification

Requirement (mandatory in the assignment, Part VI §14 and following; it originates from the owner's 5.0.3 physical iPad review, which found that automatically populated events could not be edited while user-created events could): every displayed event — Canvas, auto-populated and user-created — has an editing pathway; title, date, start, end, duration, location, description and reminders are editable; official Canvas changes only through an existing authorized API, otherwise the limitation is explained and a clearly distinguished personal override is offered; identity and provenance are preserved, no duplicates are created, a refresh never erases an override, and local changes are never silently discarded.

Implementation: `apps/web/src/workspaces/CalendarWorkspace.tsx` (editors, agenda and detail), `apps/web/src/domain/calendar-model.ts` (`editPath` per item), `academic-repository.ts` (`updateAcademicEvent`), `academic-extensions.ts` (validation of `location`, `reminderMinutes`), `provider-store.ts` (calendar-event overlay fields), `academic-projection.ts` (adjustment projection), `field-authority-matrix.ts` (authority rows).

## 1. Editing path per item

Every calendar item carries an `editPath`:

| Item | Source | `editPath` | How it is edited | Delete |
|---|---|---|---|---|
| Your own event (class, study block, office hours, exam, personal, reminder) | NORTHSTAR | `direct` | Event editor | Yes (your own events only) |
| Demo event | demo (local sample data, not Canvas) | `direct` | Event editor (new in 5.0.4; read-only in 5.0.3) | No (Reset demo workspace restores them) |
| Canvas calendar event | Canvas (or the simulated provider, always labelled as not Canvas) | `adjust` | **Personal adjustment** editor | No — NORTHSTAR never deletes Canvas data |
| Assignment deadline | Canvas, demo or yours | `assignment` | "Edit ‹title› through its assignment" link: the official due date belongs to the assignment; your own target is set there and shown beside the due date, never instead of it (5.0.3 rule) | No |
| Occurrence of a repeating event | NORTHSTAR | `direct` | Edit this date / Edit series / Skip (5.0.3) | Series only |

## 2. Event editor (demo and your own events)

Fields: Title, Course, Kind, Starts, Ends, **Duration (minutes)** (changing it moves the end; changing the start keeps the duration), All day, Time zone, Repeats, **Location** (≤ 200 characters), **Reminder** (no reminder, at the start, 5 / 10 / 15 / 30 minutes, 1 / 2 hours, 1 / 2 / 7 days before), Notes (the description). Saving updates the same record (same id, same source); no copy is made (J87 checks the stored record and that exactly one record has the id).

Stored fields added in 5.0.4: `location` and `reminderMinutes` — **optional** fields on the existing event record, validated when present, absent fields always valid. **No migration** (DASHBOARD-PERSISTENCE-AND-RECOVERY.md §5).

## 3. Canvas events: personal adjustment

NORTHSTAR's Canvas connection is read-only; there is no authorized API path for changing Canvas events (OWNER-DECISION-REGISTER-5.0.4.md, Request A). The adjustment editor therefore:

1. says so at the top: "NORTHSTAR reads Canvas but cannot change Canvas events (no Canvas write access is authorized). What you change here is a personal adjustment: it changes how this event appears in NORTHSTAR on this device, Canvas and your instructor see no change, and Canvas’s own values stay available below. A Canvas refresh never removes it.";
2. shows **Canvas's value under every field** ("Canvas: Science Hall 214");
3. offers Title, Starts, Ends, Duration, Location, Notes and Reminder; a value equal to Canvas's is stored as "not adjusted"; **Use Canvas values** clears every adjusted field;
4. refuses an end before or equal to the start ("Choose an end time later than the start time.").

Storage: a **provider overlay** of entity type `calendar-event` (the 5.0.1 overlay service: revisioned, conflict-aware, included in the personal export and restore). Allowed fields (authority matrix, NORTHSTAR-owned): `eventTitle`, `eventStartsAt`, `eventEndsAt`, `eventLocation`, `personalNotes`, `reminderMinutes`. Official fields (`title`, `startAt`, `endAt`, `locationName`, `workflowState`, `htmlUrl`, …) can never be written (test; NC-504-9).

Projection: the event keeps its Canvas identity (same id, `source: "canvas"`) and is shown with your values; `adjustment.official` keeps Canvas's values; the item is labelled "your adjustment" in the agenda and the detail shows "Your adjustment (only in NORTHSTAR; Canvas is unchanged)" with Canvas's and your values side by side.

| Guarantee | Evidence |
|---|---|
| Canvas records are never changed by an adjustment | Unit test (records equal before and after); J88 |
| No duplicate event is created | Unit test (one event with the id; same event count); J88 |
| A refresh never erases the adjustment | Unit test with a real refresh of the simulated provider; J88 (refresh in the browser); NC-504-7 |
| A later Canvas change to an adjusted field is flagged ("Canvas changed since"), not applied over the adjustment; a change to a field you did not adjust is applied | Unit test incl. its negative control; NC-504-8 |
| Clearing returns to Canvas's values | Unit test; J88 |
| Adjustments are in the personal export and restore, and pass the integrity check | Unit test "adjustments are in the personal export, restore through the overlay service, and pass the integrity check" |
| Removing all Canvas data keeps personal plans (5.0.1 acceptance test B) | Existing provider tests |

## 4. Provenance and honesty

The agenda and detail show the source of each event (CANVAS, DEMO, YOURS; the simulated provider is labelled as not Canvas). An adjusted Canvas event is always marked as your adjustment. Nothing claims to have changed Canvas. Real Canvas behaviour is **not verified** (NSX-027): all Canvas-event tests use the simulated provider.

## 5. Reminders

`reminderMinutes` is stored for your events and as an adjustment for Canvas events. When the reminder time has come, the event appears in the dashboard's Reminders widget (`reminderItems`, unit test; J87). NORTHSTAR does not send operating-system notifications.
