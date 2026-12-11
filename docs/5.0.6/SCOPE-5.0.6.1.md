# NORTHSTAR 5.0.6.1 — Academic Experience Architecture: implementation scope

**Identity**
- Mini-phase 5.0.6.1 of the 5.0.6 initiative; application version **5.0.6** (D-5).
- Branch `development/5.0.6.1-academic-architecture`, created from `f1a47c1`, the commit that holds the accepted 5.0.6.0 audit. Accepted baseline application: 5.0.5.7 (`1f3be7c`).

| Objective | Delivered | Record |
|---|---|---|
| A. Behaviour/presentation separation | `AcademicContext` plus model hooks for Assignments, Assignment detail, Study Lab, Gradebook, Review Center, Settings, Courses and the course workspace; views in `src/features`. `App.tsx` went from 705 to 438 lines and keeps the shell, palette, notifications and state. | ARCHITECTURE-5.0.6.1.md |
| B. Course workspace | `/courses/:id/{overview,work,calendar,grades,materials,notes}`. `/courses/:id` redirects to Overview, and an unknown tab redirects to Overview. A missing course shows "Course not found". Each tab reuses an existing component scoped by course id. | ROUTES-AND-NAVIGATION-5.0.6.1.md |
| C. Course switcher and organization | A switcher in every course tab that keeps the tab. Pin from the workspace or the Courses page; a Pinned section; Arrange mode (move earlier or later); the lifecycle sections are unchanged. | ROUTES-AND-NAVIGATION-5.0.6.1.md |
| D. Personal course appearance | `northstar-5-appearance-v1`: theme, per-course colour, icon and pin, and the course order. Validated; unknown fields kept; newer schema never overwritten; unreadable text kept aside; `northstar-theme` migrated and kept in step. Minimum controls: colour and icon selects on Overview, pin, Arrange. | APPEARANCE-STORE-5.0.6.1.md |
| E. Settings | Five groups: Appearance and Worlds, Dashboard, Canvas and Data, Backup and Recovery, Advanced. Every 5.0.5.7 panel is kept. | ARCHITECTURE-5.0.6.1.md §5 |

**Out of scope, and not done.**
- Visual redesign, Theme Worlds and their registry, the token migration, the animation system, AI.
- Any change to Canvas, the BFF, the Worker, encryption, D1, the academic domain model, the Dashboard Studio schema, or the 4.4 app.
- Production deployment.
