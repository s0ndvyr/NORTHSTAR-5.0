# NORTHSTAR 5.0.6.1 — Architecture changes

## 1. Data flow (unchanged)

Persistence (localStorage workspace, provider IndexedDB) → `projectWorkspace()` (never persisted) → contexts → screens.
The writes are the same repository commands and provider-overlay calls as in 5.0.5.7. No new source of academic truth was added.

## 2. The behaviour/presentation boundary (new)

```
App.tsx (shell: state, write paths, banners, palette, notifications, routes)
  └─ AppearanceProvider            features/appearance/AppearanceProvider.tsx   theme + course preferences (D-6)
      └─ AcademicContext            features/academic-context.tsx               { view, local, activePlanning, storedVersion, workspace, actions }
          └─ screen = useXxxModel() + view
```

| Screen | Model hook (behaviour) | View (presentation) |
|---|---|---|
| Assignments | `useAssignmentsModel(courseId?)` — filters, grouping, sort, editor, save | `AssignmentsPage`, `AssignmentQueue` (shared with the Work tab) |
| Assignment detail | `useAssignmentDetailModel(id)` — record, course, linked work, actions | `AssignmentDetailPage` |
| Study Lab | `useStudyLabModel()` — modes, deck, practice, guide, editor | `StudyLabPage` |
| Gradebook | `useGradebookModel(courseId?)` — records, editor, summaries | `GradebookPage`, `GradebookBody` (shared with the Grades tab) |
| Review Center | `useReviewCenterModel()`, `analyseDraft()` — drafts, autosave (0.9 s), analysis | `ReviewCenterPage` |
| Settings | `useSettingsModel()` — backup, restore, demo reset | `SettingsPage` (five groups) |
| Courses | `useCoursesModel()` — sections, pin, order, lifecycle dialog | `CoursesPage` |
| Course workspace | `useCourseWorkspaceModel(id)` — course, switcher list, appearance | `CourseWorkspaceRoute` and its six tabs |

**Rules.**
- A model hook reads `useAcademic()`, `useAppearance()` and the existing provider contexts.
- A model hook never touches storage. Persistence stays in `src/domain`, and the architecture guard (`scripts/check-architecture.mjs`) enforces it, with `appearance-store.ts` added as an owner.
- A view receives a model and renders it. It may use existing presentational components (`AssignmentStateBadges`, `SourceNote`, …).
- Theme Worlds (5.0.6.4) can supply alternative views for the same models.

**Course scoping.** `Assignments`, `Gradebook`, `CalendarWorkspace` and `ResourceLibraryWorkspace` accept an optional `courseId`. With it, the course filter is fixed, the course's own records are shown whatever its lifecycle, and the page header gives way to the course workspace header. Without it, the global screens are unchanged.

**Panels split** (`provider/ProviderViews.tsx`). `CourseRecordPanel` (official record), `CourseContentPanel` (modules, pages, files) and `CourseOverlayPanel` (Canvas course personal label and colour overlay). The 5.0.5.7 combined panel became three; their content is unchanged.

## 3. Removed

- `workspaces/CoursesWorkspace.tsx`. Its parts moved to `features/courses/course-parts.tsx` (same behaviour); the long single course hub became the course workspace.
- 760 bytes of CSS for classes no code uses (`.dash-studio*`, `.dash-tools`, `.dash-new`, the `ai-context` light override).

## 4. Diagnostics

`routeTemplate()` keeps the course tab names, so `/courses/:id/work` is recorded without the course id.

## 5. Settings regrouping

| Group | Panels (all from 5.0.5.7) |
|---|---|
| Appearance and Worlds | Workspace theme; course preferences pointer (new, information only) |
| Dashboard | Pointer to Overview › Customize and Layouts (new, information only) |
| Canvas and Data | Server status; Canvas connection; Workspace kind; Saved-data format (upgrade) |
| Backup and Recovery | Export backup; Restore; Reset demo data (demo only); Workspace archive; Storage health |
| Advanced | Developer Console; About this build |

## 6. Size

The JavaScript budget was amended by the owner (D-5061-01). See TEST-EVIDENCE-5.0.6.1.md for the measurements.
