# Phase 5.0.3 — Course Workspace and Lifecycle Specification

Implements the Courses part of the 5.0.3 assignment, owner decision **WC-04** (2026-11-28: courses are archived or hidden, never deleted) and keeps **WC-03** (derived progress) and **WC-05** (Gradebook history). Code: `src/domain/course-lifecycle.ts`, `src/domain/academic-repository.ts` (`setCourseVisibility`), `src/domain/academic-projection.ts`, `src/workspaces/CoursesWorkspace.tsx`.

## 1. Identity

| Rule | Implementation | Evidence |
|---|---|---|
| A course is identified by its canonical id, never by its name or code | Local courses: `course-<uuid>`. Canvas courses: the deterministic canonical id (`ns-crs-…`) from the 5.0.1 provider store | `course-lifecycle.test.ts` "distinct Canvas courses with the same name stay distinct" |
| Cross-listed or same-named courses stay distinct | Two Canvas courses with the same name have two canonical ids, two cards, two hubs | same test |
| The personal label is shown **beside** the official name, never instead of it | `courseDisplayName()` → "Official name (Label)" | "the personal label is shown beside the official name" |

## 2. Official versus personal fields

| Field | Local course | Canvas course | Where edited |
|---|---|---|---|
| Code, name, instructor, term | The student's own record (editable) | **Official, read-only** (`replace-on-validated-read`) | Course editor (local only) |
| Personal label, colour | Local fields | NORTHSTAR overlay (`personalLabel`, `color`) | Course editor / "Personal label and colour" panel |
| Goals, notes | `personalGoals`, `personalNotes` | Overlay `personalGoals`, `personalNotes` | Course hub › "Goals and notes" |
| Archive / hide | `visibility` (absent = active) | Overlay `visibility`, `visibilityChangedAt` | Course card or hub |
| Progress | **Derived** (WC-03): finished-for-planning ÷ all assignments; never stored, never a grade | same | not editable |

`validateOverlayPatch("course", …)` refuses every official field (test "official fields can never be written through the course overlay"; negative control NC-9 for the allow-list).

## 3. Two lifecycles, never merged

| State | Who sets it | Values | Meaning |
|---|---|---|---|
| **Personal visibility** | The student | `active` (stored as absence), `hidden`, `archived` | Hidden: out of sight for now. Archived: kept as history. Both leave active planning |
| **Official state** (Canvas courses only; projection-only, never stored locally) | Canvas | `active`, `concluded` (workflow_state `completed` or record archived), `unavailable` (not returned by the last complete read; never treated as deletion) | Concluded = finished in Canvas |

`courseState(course)` returns both, plus `inActivePlanning = personal === "active" && official !== "concluded"` and a plain label: "Archived by you", "Hidden by you", "Concluded in Canvas", "Not returned by Canvas on the last read". A course that is concluded in Canvas **and** archived by the student shows the personal label; the official state is still visible on its hub.

The Courses workspace has four sections: **Active**, **Hidden**, **Archived**, **Concluded in Canvas** (sections with no course are not shown, except Active).

## 4. WC-04: archive and hide never delete and never orphan

| Guarantee | How | Evidence |
|---|---|---|
| Nothing is deleted | There is no course deletion command at all | "there is still no course deletion command" |
| Only the course's own fields change | `setCourseVisibility` replaces one course object; every other collection is the same object | "archived/hidden: changes only the course's own fields; every linked record stays, still linked" (unit); J70 compares stored assignments, events, resources, study items, grades, drafts and attachments before and after (browser) |
| Canvas data is never changed | A Canvas course's archive is an overlay; provider records are compared before/after | "a personal archive of a Canvas course changes only the overlay"; J77 |
| Reversible | Restore sets `active` (stored as absence) and returns the exact original record plus `visibilityChangedAt` | "is reversible"; J70 restore path |
| The student sees what stays linked | The confirmation lists every linked record type with a count (assignments, calendar events, grade records, resources, study items, writing drafts, attachments) and states "Nothing is deleted or unlinked" | `courseLinkedRecords()`; J70 dialog assertions |
| No orphan references when work is deleted | Deleting an assignment detaches it from resources' `assignmentIds` (the resource stays) | "deleting an assignment detaches a resource's link to it" |
| Survives both save formats | The fields are optional and pass through the v1 downgrade; the closed 5.0.2 build keeps them | "survives save formats"; docs/5.0.3/evidence/old-build-compat-result-5.0.3.txt |

Negative control NC-1 (archive also removes the course's assignments) is caught by 8 tests.

## 5. Active planning versus history

`scopeToActiveCourses(view)` is a **read-side filter** over the projection (no copy, no write). Records without a course, or whose course is unknown, stay.

| Surface | Active courses only | How history stays reachable |
|---|---|---|
| Dashboard, notifications (count and list), sidebar counts, AI Workspace context, workload | yes | via Courses › Archived / Hidden / Concluded and the filters below |
| Assignments (default queue and summary) | yes | "Include archived and concluded courses (N)"; choosing the course in the course filter also shows its work |
| Calendar (default) | yes | same checkbox (`?archived=1`) |
| Resources library (default) | yes | same checkbox |
| Gradebook | **no — all courses** (WC-05 history) | cards carry the course state label, e.g. "BIO 112 · ARCHIVED BY YOU" |
| Search (command palette) | **no — everything** | results say "Archived by you", "Hidden by you" or "Concluded in Canvas"; links open with the archived filter on |
| Course hub | always reachable | banner with the state and a Restore button |

Negative control NC-7 (active planning includes archived courses) is caught by 3 tests.

## 6. Editor and hub

- **Course editor** (local courses): code, name, instructor, accent, personal label, goals, notes. No progress field (WC-03, journey "WC-03: the course editor has no progress field").
- **Course hub:** official Canvas panel (read-only), derived progress (labelled "Not a grade"), assignments, the next two weeks of calendar items, resources (linking to the library filtered to the course), study items, goals and notes, and Hide / Archive actions.
- Course cards: Edit (local only), Hide, Archive, or Restore, each with an accessible name naming the course code.

## 7. Owner decision D-503-02 (2026-12-02)

**A, APPROVE:** "Concluded Canvas courses are treated as historical courses. Exclude them from active planning, Dashboard, notifications, and default Assignments, Calendar, and Resources views. Retain their history in Gradebook, Search, and the Concluded section. Preserve associated academic records. Do not delete course data." This is exactly the behaviour of §3 and §5 (`inActivePlanning` is false when the official state is `concluded`); nothing is deleted. Evidence: course-lifecycle test "a course concluded in Canvas is history…", J58 (the concluded CHEM 101 assignment appears only with the filter), J77 (Concluded in Canvas section).
