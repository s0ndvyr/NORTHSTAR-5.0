# Phase 5.0.1 — Provider Capability and Course Content Coverage Matrix

Deliverable 14 (and the coverage half of deliverable 3). Requirements: NS-CAN-003, NS-SCOPE-001. Unsupported content is disclosed, never silently omitted: the same matrix is shown on the Canvas page ("What NORTHSTAR shows"), and every module item in a course hub carries its coverage label and note.

* **Shown in NORTHSTAR (full):** retrieved, validated, stored with provenance and displayed.
* **Partly shown (partial):** retrieved with stated limits (for example permission-dependent fields, or metadata without content).
* **Opens in Canvas (link-only):** NORTHSTAR shows the provider title and opens the original Canvas destination, where the activity is completed. No quiz engine, submission, discussion posting or LTI launch exists (NS-SCOPE-001).
* **Not shown in NORTHSTAR (not-supported):** not requested; disclosed here and, for module items, in the course hub.

Announcements and discussions are link-only because the approved capability matrix places discussion topics outside the 5.0 integration scope (CANVAS-CAPABILITY-AND-AUTHORITY-MATRIX.md §2); owner decision B (2026-11-30) keeps announcements **link-only in 5.0.1** and defers announcement content retrieval for consideration in **Phase 5.0.3 — Courses, Calendar & Resources**. This is an approved deferral, not an unfinished 5.0.1 requirement.

## Matrix (generated from `src/domain/content-coverage.ts`)

<!-- generated:start (scripts/docs-5.0.1.test.mjs) -->
| Content type | Support | Retrieve | Metadata | Display | Link to Canvas | Relationships | Availability | Disclosure |
|---|---|---|---|---|---|---|---|---|
| Institution / account identity | Partly shown (partial) | yes | yes | yes | — | yes | — | Tenant host and the current user's ID and name only; no account administration. |
| Terms | Shown in NORTHSTAR (full) | yes | yes | yes | — | yes | yes | From the course term include; dates may be unknown. |
| Courses | Shown in NORTHSTAR (full) | yes | yes | yes | yes | yes | yes | Official name, code, term, dates, state; concluded courses are kept as archived history. User nicknames are not stored as the official name. |
| Enrollments (own) | Shown in NORTHSTAR (full) | yes | yes | yes | — | yes | yes | Own enrollment type, state and section. Other users' enrollments are never requested. |
| Instructors | Partly shown (partial) | yes | yes | yes | — | yes | — | Teacher display names when Canvas includes them (permission-dependent); no roster or contact details. |
| Course participants / roster | Not shown in NORTHSTAR (not-supported) | — | — | — | — | — | — | Not requested (least privilege). |
| Assignments | Shown in NORTHSTAR (full) | yes | yes | yes | yes | yes | yes | Instructions (as text), dates, points, grading type, availability and locks, submission types (descriptive only). |
| Assignment groups and weights | Shown in NORTHSTAR (full) | yes | yes | yes | — | yes | — | Used to label groups; weighted course calculations are not performed (estimates only). |
| Assignment materials (description links) | Partly shown (partial) | yes | yes | yes | yes | yes | — | https links from the description are listed; embedded media and inline images are not shown. |
| Official submission status | Shown in NORTHSTAR (full) | yes | yes | yes | yes | yes | — | Read-only provider status, submitted/graded times, late/missing/excused flags. Never inferred from NORTHSTAR activity. |
| Official scores and grades | Partly shown (partial) | yes | yes | yes | yes | yes | — | Only what Canvas shows the student; hidden or unposted scores stay unknown. |
| Instructor feedback (comments) | Shown in NORTHSTAR (full) | yes | yes | yes | yes | yes | — | Submission comment text and author; attachments on comments are not retrieved. |
| Rubrics and rubric assessments | Shown in NORTHSTAR (full) | yes | yes | yes | — | yes | — | Criteria, ratings and the student's assessed points and comments. |
| Course grade (enrollment) | Partly shown (partial) | yes | yes | yes | yes | yes | — | Current/final score and grade when visible to the student; never recalculated as official. |
| Modules | Shown in NORTHSTAR (full) | yes | yes | yes | yes | yes | yes | Order, state, unlock dates and sequential requirements. |
| Module items | Partly shown (partial) | yes | yes | yes | yes | yes | yes | Each item is shown in order; support depends on the item type (see module item rows). |
| Pages | Shown in NORTHSTAR (full) | yes | yes | yes | yes | yes | yes | Metadata on every sync; body text read on demand, sanitized to plain text and cached; locked pages stay locked. |
| Files (metadata) | Partly shown (partial) | yes | yes | yes | yes | yes | yes | Name, type, size, dates, lock/hidden state. A course may hide its Files area (permission-denied is shown). |
| File contents / downloads | Opens in Canvas (link-only) | — | — | — | yes | yes | — | Opened in Canvas; signed download URLs are never stored. |
| Calendar events | Shown in NORTHSTAR (full) | yes | yes | yes | yes | yes | yes | Course events two weeks back to four months ahead; deleted events are removed from the agenda. |
| Assignment due dates in the calendar | Shown in NORTHSTAR (full) | yes | yes | yes | yes | yes | yes | Projected from the assignment record, never duplicated. |
| Announcements | Opens in Canvas (link-only) | — | — | — | yes | — | — | Not retrieved in 5.0.1 (discussion topics are outside the approved integration scope); opened in Canvas. |
| Discussions | Opens in Canvas (link-only) | — | — | — | yes | — | — | No posting, replies or mirror (NS-SCOPE-001); module discussion items open in Canvas. |
| Quizzes / New Quizzes | Opens in Canvas (link-only) | — | yes | — | yes | yes | — | Title and due date (as an assignment) only; taken in Canvas. No quiz engine (NS-SCOPE-001). |
| External tools (LTI) | Opens in Canvas (link-only) | — | yes | — | yes | yes | — | Title and Canvas link only; no LTI launch or credential forwarding. |
| External URLs | Shown in NORTHSTAR (full) | yes | yes | yes | yes | yes | — | https only; opened in a new tab with no referrer. |
| Syllabus | Not shown in NORTHSTAR (not-supported) | — | — | — | yes | — | — | Not requested in 5.0.1; the course link opens Canvas. |
| Inbox / conversations | Not shown in NORTHSTAR (not-supported) | — | — | — | — | — | — | Outside scope. |
| Groups, outcomes, collaborations, conferences | Not shown in NORTHSTAR (not-supported) | — | — | — | — | — | — | Outside scope. |
| Embedded media (video, audio, iframes) | Not shown in NORTHSTAR (not-supported) | — | — | — | yes | — | — | Removed from sanitized text; open the page in Canvas to view it. |
| Module item: Page | Shown in NORTHSTAR (full) | yes | yes | yes | yes | yes | yes | Linked to the cached page. |
| Module item: File | Partly shown (partial) | yes | yes | yes | yes | yes | yes | Metadata shown; open in Canvas to download. |
| Module item: Assignment | Shown in NORTHSTAR (full) | yes | yes | yes | yes | yes | yes | Linked to the canonical assignment. |
| Module item: Quiz | Opens in Canvas (link-only) | — | yes | — | yes | yes | — | Complete it in Canvas. |
| Module item: Discussion | Opens in Canvas (link-only) | — | yes | — | yes | yes | — | Participate in Canvas. |
| Module item: External URL | Shown in NORTHSTAR (full) | yes | yes | yes | yes | yes | — | Opens the external site. |
| Module item: External tool | Opens in Canvas (link-only) | — | yes | — | yes | yes | — | Launch from Canvas. |
| Module item: Sub-header | Shown in NORTHSTAR (full) | yes | yes | yes | — | yes | — | Shown as a heading. |
| Module item: unrecognised type | Not shown in NORTHSTAR (not-supported) | — | yes | — | yes | yes | — | NORTHSTAR does not recognise this item type; open it in Canvas. |
<!-- generated:end -->
