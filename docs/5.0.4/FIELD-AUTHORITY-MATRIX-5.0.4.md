# Phase 5.0.4 — Field Authority Matrix (generated)

This table is generated from `apps/web/src/domain/field-authority-matrix.ts` and checked by `apps/web/scripts/docs-5.0.1.test.mjs`. It supersedes the 5.0.3 copy (`docs/5.0.3/FIELD-AUTHORITY-MATRIX-5.0.3.md`, kept unchanged as the 5.0.3 record). 5.0.4 adds rows only; no existing row changed:

- overlay (NORTHSTAR-owned personal adjustment of a Canvas calendar event, never written to Canvas): `eventTitle`, `eventStartsAt`, `eventEndsAt`, `eventLocation`, `reminderMinutes` (the existing `personalNotes` row also covers calendar events);
- derived: `calendar.adjustment`, `dashboard.widget`.

Regenerate after an intended change: `NORTHSTAR_UPDATE_DOCS=1 npx vitest run scripts/docs-5.0.1.test.mjs` (in `apps/web`).

<!-- generated:start (scripts/docs-5.0.1.test.mjs) -->
| Entity | Field | Authority | Editable in NORTHSTAR | Source (Canvas field or NORTHSTAR rule) | Sensitivity | Reconciliation |
|---|---|---|---|---|---|---|
| term | `name` | provider | — | course.term.name | public-course | replace-on-validated-read |
| term | `startAt` | provider | — | course.term.start_at | public-course | replace-on-validated-read |
| term | `endAt` | provider | — | course.term.end_at | public-course | replace-on-validated-read |
| course | `name` | provider | — | course.name (course_code fallback; nickname is never stored as the official name) | public-course | replace-on-validated-read |
| course | `courseCode` | provider | — | course.course_code | public-course | replace-on-validated-read |
| course | `workflowState` | provider | — | course.workflow_state | public-course | replace-on-validated-read |
| course | `termId` | provider | — | course.enrollment_term_id / course.term.id | public-course | replace-on-validated-read |
| course | `startAt` | provider | — | course.start_at | public-course | replace-on-validated-read |
| course | `endAt` | provider | — | course.end_at | public-course | replace-on-validated-read |
| course | `timeZone` | provider | — | course.time_zone | public-course | replace-on-validated-read |
| course | `instructors` | provider | — | course.teachers[].display_name (include[]=teachers, permission-dependent) | public-course | replace-on-validated-read |
| course | `htmlUrl` | provider | — | derived from tenant origin + course id (Canvas UI URL) | public-course | replace-on-validated-read |
| course | `uuid` | provider | — | course.uuid | public-course | replace-on-validated-read |
| enrollment | `courseId` | provider | — | enrollment.course_id | public-course | replace-on-validated-read |
| enrollment | `enrollmentType` | provider | — | enrollment.type | public-course | replace-on-validated-read |
| enrollment | `enrollmentState` | provider | — | enrollment.enrollment_state | public-course | replace-on-validated-read |
| enrollment | `sectionExternalId` | provider | — | enrollment.course_section_id | public-course | replace-on-validated-read |
| enrollment | `currentScore` | provider | — | enrollment.grades.current_score | academic-record | replace-on-validated-read |
| enrollment | `finalScore` | provider | — | enrollment.grades.final_score | academic-record | replace-on-validated-read |
| enrollment | `currentGrade` | provider | — | enrollment.grades.current_grade | academic-record | replace-on-validated-read |
| enrollment | `finalGrade` | provider | — | enrollment.grades.final_grade | academic-record | replace-on-validated-read |
| enrollment | `gradesHtmlUrl` | provider | — | enrollment.grades.html_url | public-course | replace-on-validated-read |
| assignment-group | `courseId` | provider | — | assignment_group (course scope) | public-course | replace-on-validated-read |
| assignment-group | `name` | provider | — | assignment_group.name | public-course | replace-on-validated-read |
| assignment-group | `position` | provider | — | assignment_group.position | public-course | replace-on-validated-read |
| assignment-group | `groupWeight` | provider | — | assignment_group.group_weight | public-course | replace-on-validated-read |
| assignment | `courseId` | provider | — | assignment.course_id | public-course | replace-on-validated-read |
| assignment | `assignmentGroupId` | provider | — | assignment.assignment_group_id | public-course | replace-on-validated-read |
| assignment | `title` | provider | — | assignment.name | public-course | replace-on-validated-read |
| assignment | `descriptionText` | provider | — | assignment.description (HTML, sanitized to text) | public-course | replace-on-validated-read |
| assignment | `descriptionLinks` | provider | — | assignment.description <a href> (https only) | public-course | replace-on-validated-read |
| assignment | `dueAt` | provider | — | assignment.due_at | public-course | replace-on-validated-read |
| assignment | `unlockAt` | provider | — | assignment.unlock_at | public-course | replace-on-validated-read |
| assignment | `lockAt` | provider | — | assignment.lock_at | public-course | replace-on-validated-read |
| assignment | `pointsPossible` | provider | — | assignment.points_possible | public-course | replace-on-validated-read |
| assignment | `gradingType` | provider | — | assignment.grading_type | public-course | replace-on-validated-read |
| assignment | `submissionTypes` | provider | — | assignment.submission_types (descriptive only; never enables an action) | public-course | replace-on-validated-read |
| assignment | `published` | provider | — | assignment.published | public-course | replace-on-validated-read |
| assignment | `lockedForUser` | provider | — | assignment.locked_for_user | public-course | replace-on-validated-read |
| assignment | `lockExplanation` | provider | — | assignment.lock_explanation (sanitized) | public-course | replace-on-validated-read |
| assignment | `htmlUrl` | provider | — | assignment.html_url | public-course | replace-on-validated-read |
| assignment | `externalToolUrl` | provider | — | assignment.external_tool_tag_attributes.url (link only, no LTI launch) | public-course | replace-on-validated-read |
| assignment | `allowedAttempts` | provider | — | assignment.allowed_attempts | public-course | replace-on-validated-read |
| assignment | `omitFromFinalGrade` | provider | — | assignment.omit_from_final_grade | public-course | replace-on-validated-read |
| assignment | `rubric` | provider | — | assignment.rubric[] (criteria and ratings) | public-course | replace-on-validated-read |
| assignment | `providerUpdatedAt` | provider | — | assignment.updated_at | public-course | replace-on-validated-read |
| submission-state | `courseId` | provider | — | submission (course scope) | public-course | replace-on-validated-read |
| submission-state | `assignmentId` | provider | — | submission.assignment_id | public-course | replace-on-validated-read |
| submission-state | `workflowState` | provider | — | submission.workflow_state | academic-record | replace-on-validated-read |
| submission-state | `submittedAt` | provider | — | submission.submitted_at | academic-record | replace-on-validated-read |
| submission-state | `gradedAt` | provider | — | submission.graded_at | academic-record | replace-on-validated-read |
| submission-state | `postedAt` | provider | — | submission.posted_at | academic-record | replace-on-validated-read |
| submission-state | `late` | provider | — | submission.late | academic-record | replace-on-validated-read |
| submission-state | `missing` | provider | — | submission.missing | academic-record | replace-on-validated-read |
| submission-state | `excused` | provider | — | submission.excused | academic-record | replace-on-validated-read |
| submission-state | `score` | provider | — | submission.score (null when hidden or unposted) | academic-record | replace-on-validated-read |
| submission-state | `grade` | provider | — | submission.grade | academic-record | replace-on-validated-read |
| submission-state | `attempt` | provider | — | submission.attempt | academic-record | replace-on-validated-read |
| submission-state | `comments` | provider | — | submission.submission_comments[] (author_name, created_at, comment) | academic-record | replace-on-validated-read |
| submission-state | `rubricAssessment` | provider | — | submission.rubric_assessment | academic-record | replace-on-validated-read |
| module | `courseId` | provider | — | module (course scope) | public-course | replace-on-validated-read |
| module | `name` | provider | — | module.name | public-course | replace-on-validated-read |
| module | `position` | provider | — | module.position | public-course | replace-on-validated-read |
| module | `unlockAt` | provider | — | module.unlock_at | public-course | replace-on-validated-read |
| module | `state` | provider | — | module.state | public-course | replace-on-validated-read |
| module | `requireSequentialProgress` | provider | — | module.require_sequential_progress | public-course | replace-on-validated-read |
| module | `itemCount` | provider | — | module.items_count | public-course | replace-on-validated-read |
| module | `published` | provider | — | module.published | public-course | replace-on-validated-read |
| module-item | `courseId` | provider | — | module_item (course scope) | public-course | replace-on-validated-read |
| module-item | `moduleId` | provider | — | module_item.module_id | public-course | replace-on-validated-read |
| module-item | `title` | provider | — | module_item.title | public-course | replace-on-validated-read |
| module-item | `itemType` | provider | — | module_item.type (supported vocabulary) | public-course | replace-on-validated-read |
| module-item | `rawType` | provider | — | module_item.type (as returned) | public-course | replace-on-validated-read |
| module-item | `position` | provider | — | module_item.position | public-course | replace-on-validated-read |
| module-item | `indent` | provider | — | module_item.indent | public-course | replace-on-validated-read |
| module-item | `htmlUrl` | provider | — | module_item.html_url | public-course | replace-on-validated-read |
| module-item | `externalUrl` | provider | — | module_item.external_url (https only) | public-course | replace-on-validated-read |
| module-item | `contentExternalId` | provider | — | module_item.content_id | public-course | replace-on-validated-read |
| module-item | `pageSlug` | provider | — | module_item.page_url | public-course | replace-on-validated-read |
| module-item | `completionRequirement` | provider | — | module_item.completion_requirement.type | public-course | replace-on-validated-read |
| module-item | `lockedForUser` | provider | — | module_item.content_details.locked_for_user | public-course | replace-on-validated-read |
| module-item | `published` | provider | — | module_item.published | public-course | replace-on-validated-read |
| page | `courseId` | provider | — | page (course scope) | public-course | replace-on-validated-read |
| page | `title` | provider | — | page.title | public-course | replace-on-validated-read |
| page | `slug` | provider | — | page.url | public-course | replace-on-validated-read |
| page | `htmlUrl` | provider | — | page.html_url | public-course | replace-on-validated-read |
| page | `providerUpdatedAt` | provider | — | page.updated_at | public-course | replace-on-validated-read |
| page | `published` | provider | — | page.published | public-course | replace-on-validated-read |
| page | `frontPage` | provider | — | page.front_page | public-course | replace-on-validated-read |
| page | `lockedForUser` | provider | — | page.locked_for_user | public-course | replace-on-validated-read |
| page | `bodyText` | provider | — | page.body (HTML, sanitized to text, read on demand) | public-course | replace-on-validated-read |
| page | `bodyLinks` | provider | — | page.body <a href> (https only) | public-course | replace-on-validated-read |
| page | `bodyTruncated` | provider | — | NORTHSTAR cache bound applied to page.body | public-course | replace-on-validated-read |
| page | `bodyVersion` | provider | — | page.updated_at of the cached body | public-course | replace-on-validated-read |
| file | `courseId` | provider | — | file (course scope) | public-course | replace-on-validated-read |
| file | `displayName` | provider | — | file.display_name | public-course | replace-on-validated-read |
| file | `contentType` | provider | — | file.content-type | public-course | replace-on-validated-read |
| file | `sizeBytes` | provider | — | file.size | public-course | replace-on-validated-read |
| file | `providerUpdatedAt` | provider | — | file.updated_at | public-course | replace-on-validated-read |
| file | `locked` | provider | — | file.locked | public-course | replace-on-validated-read |
| file | `hidden` | provider | — | file.hidden | public-course | replace-on-validated-read |
| file | `lockedForUser` | provider | — | file.locked_for_user | public-course | replace-on-validated-read |
| file | `htmlUrl` | provider | — | derived Canvas UI URL (signed download URLs are never stored) | public-course | replace-on-validated-read |
| calendar-event | `courseId` | provider | — | calendar_event.context_code (course_*) | public-course | replace-on-validated-read |
| calendar-event | `contextCode` | provider | — | calendar_event.context_code | public-course | replace-on-validated-read |
| calendar-event | `title` | provider | — | calendar_event.title | public-course | replace-on-validated-read |
| calendar-event | `startAt` | provider | — | calendar_event.start_at | public-course | replace-on-validated-read |
| calendar-event | `endAt` | provider | — | calendar_event.end_at | public-course | replace-on-validated-read |
| calendar-event | `allDay` | provider | — | calendar_event.all_day | public-course | replace-on-validated-read |
| calendar-event | `locationName` | provider | — | calendar_event.location_name | public-course | replace-on-validated-read |
| calendar-event | `descriptionText` | provider | — | calendar_event.description (HTML, sanitized to text) | public-course | replace-on-validated-read |
| calendar-event | `htmlUrl` | provider | — | calendar_event.html_url | public-course | replace-on-validated-read |
| calendar-event | `workflowState` | provider | — | calendar_event.workflow_state | public-course | replace-on-validated-read |
| calendar-event | `timeZone` | provider | — | calendar_event.time_zone_edited / course time zone | public-course | replace-on-validated-read |
| overlay | `priority` | northstar | yes | Personal priority (low/normal/high/urgent) | personal | never-overwritten-by-provider |
| overlay | `personalStatus` | northstar | yes | Personal planning status (not started/in progress/completed by you/missing); never Submitted/Graded | personal | never-overwritten-by-provider |
| overlay | `personalNotes` | northstar | yes | Personal notes | personal | never-overwritten-by-provider |
| overlay | `estimatedMinutes` | northstar | yes | Personal effort estimate | personal | never-overwritten-by-provider |
| overlay | `personalTargetAt` | northstar | yes | Personal target date; separate from the official due date | personal | never-overwritten-by-provider |
| overlay | `personalLabel` | northstar | yes | Personal course label; separate from the official course name | personal | never-overwritten-by-provider |
| overlay | `color` | northstar | yes | Personal course colour | personal | never-overwritten-by-provider |
| overlay | `personalGoals` | northstar | yes | Personal course goals | personal | never-overwritten-by-provider |
| overlay | `visibility` | northstar | yes | Personal course archive/hide (active, hidden, archived); separate from the official workflow_state (concluded) | personal | never-overwritten-by-provider |
| overlay | `visibilityChangedAt` | northstar | yes | When the personal archive/hide last changed | personal | never-overwritten-by-provider |
| overlay | `resourceType` | northstar | yes | Personal library type for a Canvas page, file or module link (overrides the inferred type) | personal | never-overwritten-by-provider |
| overlay | `tags` | northstar | yes | Personal library tags | personal | never-overwritten-by-provider |
| overlay | `confirmedAssignmentIds` | northstar | yes | Assignments you linked to a resource (personal relationship) | personal | never-overwritten-by-provider |
| overlay | `rejectedAssignmentIds` | northstar | yes | Suggested relationships you rejected (suggestions only; official links are not rejectable) | personal | never-overwritten-by-provider |
| overlay | `bookmarked` | northstar | yes | Personal bookmark on a library resource | personal | never-overwritten-by-provider |
| overlay | `eventTitle` | northstar | yes | Your title for a Canvas calendar event (Canvas's title is kept and shown as the official value) | personal | never-overwritten-by-provider |
| overlay | `eventStartsAt` | northstar | yes | Your start time for a Canvas calendar event (adjustment; the official time is kept) | personal | never-overwritten-by-provider |
| overlay | `eventEndsAt` | northstar | yes | Your end time for a Canvas calendar event (adjustment; the official time is kept) | personal | never-overwritten-by-provider |
| overlay | `eventLocation` | northstar | yes | Your location for a Canvas calendar event (adjustment) | personal | never-overwritten-by-provider |
| overlay | `reminderMinutes` | northstar | yes | Your reminder for a Canvas calendar event (minutes before it starts) | personal | never-overwritten-by-provider |
| derived | `assignment.lifecycle` | derived | — | rule status-1 (v2, 5.0.2): providerState only from the provider submission record; personalStatus only from the overlay; both shown separately | personal | recomputed-from-inputs |
| derived | `assignment.overdue` | derived | — | rule overdue-1 (5.0.2): official due date passed and not finished for planning (provider Submitted/Graded or personally Completed) | personal | recomputed-from-inputs |
| derived | `course.progress` | derived | — | rule WC-03 progress-1 (5.0.2): finished-for-planning assignments / assignments; labelled as including work you marked complete | personal | recomputed-from-inputs |
| derived | `course.workloadMinutes` | derived | — | rule workload-1: sum of personal estimates (or the stated default) of open work; labelled as an estimate | personal | recomputed-from-inputs |
| derived | `gradebook.recordedPercentage` | derived | — | rule grade-summary-1: scored points / possible points; excludes unscored items; labelled as recorded, not official | personal | recomputed-from-inputs |
| derived | `record.freshness` | derived | — | rule freshness-1: age of the last successful scope read against FRESHNESS_POLICY | personal | recomputed-from-inputs |
| derived | `course.officialState` | derived | — | rule course-state-1 (5.0.3): concluded when Canvas workflow_state is completed or the record is archived; unavailable when not returned on the last complete read | personal | recomputed-from-inputs |
| derived | `course.inActivePlanning` | derived | — | rule course-state-1 (5.0.3): personally active and not concluded; never changes or removes linked records | personal | recomputed-from-inputs |
| derived | `calendar.deadline` | derived | — | rule calendar-1 (5.0.3): projected from the assignment's official due date (not copied); the personal target is a separate item | personal | recomputed-from-inputs |
| derived | `library.resourceType` | derived | — | rule library-type-1 (5.0.3): from the file type or Canvas item type (source), else inferred and labelled; yours when set | personal | recomputed-from-inputs |
| derived | `library.relationship` | derived | — | rule library-relation-1 (5.0.3): instructions link (definite), same module (suggested), or yours | personal | recomputed-from-inputs |
| derived | `library.version` | derived | — | rule library-version-1 (5.0.3): Canvas-reported changes from the sync history; earlier file contents are not stored | personal | recomputed-from-inputs |
| derived | `calendar.adjustment` | derived | — | rule event-adjust-1 (5.0.4): a Canvas event is shown with your adjustment; the official values are kept beside it and a later Canvas change to an adjusted field is flagged, never applied over the adjustment | personal | recomputed-from-inputs |
| derived | `dashboard.widget` | derived | — | rule dashboard-1 (5.0.4): widgets read the live projection through the existing rules; layouts store presentation settings only | personal | recomputed-from-inputs |
<!-- generated:end -->
