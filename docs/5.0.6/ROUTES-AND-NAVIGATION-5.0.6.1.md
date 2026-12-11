# NORTHSTAR 5.0.6.1 — Routes and navigation

| Route | Screen | Notes |
|---|---|---|
| `/` | Overview (Dashboard Studio) | Unchanged |
| `/assignments`, `/assignments/:id` | Assignments, Assignment detail | Detail's "Open course hub" now opens the course's Work tab |
| `/courses` | Courses: sections Active, Pinned, Hidden, Archived, Concluded in Canvas; Arrange | Sections with no courses are hidden (except Active and the selected one) |
| `/courses/:id` | Redirect (replace) to `/courses/:id/overview` | Every 5.0.5.7 link and bookmark keeps working |
| `/courses/:id/:tab` | Course workspace | `tab` ∈ overview, work, calendar, grades, materials, notes; anything else redirects to overview |
| `/calendar`, `/resources`, `/study`, `/gradebook`, `/review` | Global tools | Unchanged; still in the primary navigation |
| `/settings`, `/settings/developer`, `/integrations/canvas`, `/ai` | Unchanged (Settings regrouped) | AI out of scope |

## Course workspace

The header has "All courses", the course hub eyebrow (code, CANVAS when official), the name with the personal icon and colour, and the instructor and term. Below it are the **Switch course** select and **Pin course**, then the six tabs (`nav` "Course sections"; the current tab has `aria-current="page"`).

| Tab | Reuses | Shows |
|---|---|---|
| Overview | course-lifecycle, `CourseRecordPanel` (Canvas), calendar model | State banner and Restore, official record, counts, progress (not a grade), open work, next two weeks, **Colour and icon** (D-6), Hide and Archive |
| Work | `useAssignmentsModel(courseId)`, `AssignmentQueue` | The course's queue; official and personal statuses unchanged; New assignment |
| Calendar | `CalendarWorkspace courseId` | All five views for this course; personal adjustments to Canvas events as before |
| Grades | `useGradebookModel(courseId)`, `GradebookBody` | The official course grade as Canvas reports it (Canvas courses), and personal and Canvas grade records; nothing calculated as official |
| Materials | `CourseContentPanel` (Canvas), `ResourceLibraryWorkspace courseId` | Modules in Canvas order, pages, files with unavailable-content notes, and the course library |
| Notes | `CoursePlanPanel`, `CourseOverlayPanel` (Canvas) | Goals and notes, Canvas course personal label and colour overlay, study items, writing drafts linked to the course |

**Rules.**
- The URL carries both the course and the tab, so deep links, reload and browser back and forward work.
- Switching course keeps the tab.
- A course id not in the current view shows **Course not found** and nothing else (J142).
- Course identity is the canonical course id (Canvas courses: the provider record id, tenant-scoped), unchanged.

**Switcher list.** Courses in active planning, pinned courses and the open course, ordered by the student's preferences: pinned first (marked ★), then the custom order, then natural order.

## Course organization

- **Pin.** On each course card, and in the workspace header. Pinned courses come first in every section and in the switcher. The **Pinned** section lists pinned courses of any lifecycle.
- **Arrange.** Shows "Move earlier" and "Move later" on each card. A course moves only among courses with the same pin state. Courses that are not shown keep their place in the stored order.
- **Lifecycle.** Hide, archive, restore and "Concluded in Canvas" behave exactly as in 5.0.3 to 5.0.5.7: nothing is deleted or unlinked.
- **Storage.** Pins and order live in the appearance store, never in a course record or Canvas. A course that leaves the view keeps its entry.
