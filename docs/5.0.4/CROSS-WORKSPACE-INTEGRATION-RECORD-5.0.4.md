# Phase 5.0.4 — Cross-Workspace Integration Record

What 5.0.4 changed in each workspace, and what it deliberately left as it was. Rules inherited from 5.0.3 (active planning, D-503-02 concluded courses as history) are unchanged.

| Workspace / surface | 5.0.4 behaviour | Evidence |
|---|---|---|
| **Dashboard** (`/`) | The fixed 5.0.3 overview is **replaced by Dashboard Studio** (modes, saved layouts, widgets, customization). Planning widgets use active planning (archived, hidden and concluded courses left out); the freshness chip uses the 5.0.1 rule | J78–J86; dashboard-data tests |
| **Calendar** | Demo events editable directly; your events gain location, duration and reminder; Canvas events get personal adjustments; deadlines link to their assignment; every agenda item has an edit, adjust or "through its assignment" control | J87–J89; calendar-model and calendar-event-adjustment tests |
| **Assignments** | Unchanged; it is the editing path for deadlines (official due date stays Canvas's or the record's; your target stays separate) | J89 (link lands on the assignment) |
| **Courses, Resources, Study Lab, Gradebook, Review Center, AI** | Unchanged in behaviour. Their data feeds widgets through the same projection | Existing journeys (all pass in qualification) |
| **Canvas page** (`/integrations/canvas`) | Unchanged; the dashboard freshness chip links to it. The personal-data export and restore now carry event adjustments | Unit test (export / restore / integrity) |
| **Settings** | Unchanged. Dashboard preferences live in Customize › Display, not Settings; Reset demo workspace does not reset dashboard layouts | — |
| **Sidebar / top bar** | Sidebar brand reads "‹version› • Preview" (5.0.4.1 • Preview), from the one version source; the top bar badge `PREVIEW · 5.0.4.1 · ‹commit›` is unchanged in form | J78 (brand text); preview-identity journey (badge, title, Settings) |
| **Notifications, search, command palette** | Unchanged. Reminders are shown in the dashboard's Reminders widget and the event detail; no operating-system notification is sent | — |
| **Page transitions (all routes)** | CSS enter transition instead of framer-motion; reduced motion: opacity only; the leaving page is no longer re-rendered with the new route | Accessibility reduced-motion check; all journeys |

Data boundaries: the dashboard store holds no academic data; widget settings refer to courses by id only and say "unavailable" when the course is not present. No workspace writes to Canvas.
