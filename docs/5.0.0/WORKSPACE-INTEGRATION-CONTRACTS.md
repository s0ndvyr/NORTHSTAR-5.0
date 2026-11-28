# NORTHSTAR 5.0 — Seven Workspace Integration Contracts (NSX-014)

**Requirements:** NS-INT-001, NS-INT-002, NS-INT-003 · **Inputs:** NS-ACAD-002/003, NS-DATA-001/003/005/007/008, NS-CAI-001–010, NS-SCOPE-001
**Date:** 2026-11-26 · **Basis:** actual source at branch `northstar-5.0.0-development` (commit `71dced0` plus the commits listed in the execution plan), not the planning documents alone.
**Status:** **Accepted by the owner on 2026-11-28 (decision D-2), incorporating WC-03, WC-04 and WC-05.** The contracts describe what the code does and the obligations it must meet. WC-03 and WC-05 are implemented (2026-11-28); WC-04 is an owner-approved deferral to 5.0.3. Acceptance of the contracts does not make the behaviour CI-verified: that needs A-1 (`PHASE-5.0.0-COMPLETION-REGISTER.md`). Behavior verified locally is limited to the domain tests (see §9); browser/CI evidence is the recorded CI evidence for `d6622c8`, not re-run here.

The seven workspaces named in NS-INT-001 are **Assignments, Courses, Calendar, Gradebook, Resources, Study Lab and AI Workspace**. The Dashboard, Review Center, Settings and the Canvas integration page are **consumers/supporting surfaces**: they are covered in §8 so no behavior is orphaned. Review Center is not in the NS-INT-001 list although it is a persisted workspace (`writingDrafts`); The owner decided on 2026-11-27 that it **stays a supporting surface**; the architecture is not expanded to eight.

## 0. Common architecture (applies to every workspace)

| Aspect | Actual behavior (source) |
|---|---|
| Store | One `AcademicSnapshot` (`schemaVersion: 1`, monotonic `revision`) in `localStorage` key `northstar-5-academic-demo-v1`; binary attachment bytes in IndexedDB (`assignment-artifact-storage.ts`); conflicts in `northstar-5-academic-conflicts-v1`; archived unreadable data in `northstar-5-academic-recovery-v1`. Call-site lifecycle: `SOURCE-TREE-AND-PERSISTENCE-INVENTORY.md` |
| Commands | Pure functions `(snapshot, input) → snapshot` in `academic-repository.ts`. An invalid or rejected command **returns the same snapshot object** (`toBe(snapshot)`), never throws, never partially applies. Each accepted command increments `revision` by 1 |
| Wiring | `App.tsx` `handle*` callbacks call `setSnapshot(current => command(current, …))`; `Routed` passes them as props. Within a tab every workspace projects from the same snapshot, so no in-tab event bus is needed |
| Persistence | `saveAcademicSnapshot` refuses an invalid snapshot; on a same/older revision it preserves a two-sided conflict instead of overwriting; explicit restore may force |
| Events | **Implemented 2026-11-27 (`5a7e3cc`, PW-Q/SHIM evidence, not CI):** after a save that is now the persisted workspace, the tab publishes one typed workspace-level event, `academic.snapshot.saved.v1`, on BroadcastChannel `northstar-academic-events-v1`. Its envelope follows the CAI contract §4; the payload lists the changed collections. Receivers deduplicate by `eventId`, reject stale revisions, re-read the persisted snapshot (the payload is never trusted) and adopt it only with no unsaved local divergence or open recovery/conflict; otherwise the `storage`-event Reload-latest prompt applies. The per-workspace, entity-level names below (`assignment.created`, …) remain **target** names for later event granularity and provider sources; today each of them is carried as a changed collection in the workspace-level event |
| Provenance | Record-level `source: "demo" \| "northstar"` (courses optional in v1 data). Field-level authority: provider-owned status is enforced; the D-3 rule for official fields of provider records is in `academic-repository.ts` (see register NS-DATA-002) |
| Provider | No provider connected. `CanvasAdapter` is read-only and returns `not_configured`; AI is a simulation. No workspace may call a provider |
| Identity | Prefixed IDs: `course-`, `event-`, UUID/time based; demo IDs are fixed strings |
| Excluded | No quiz/test engine, no submission, no general document editor (NS-SCOPE-001). Legacy-only quiz types remain in `academic.ts` for backup compatibility and are not reachable from the 5.0 UI |

**Referential rules enforced by `isAcademicSnapshot` (apply to all contracts):** unique IDs per collection; `course.termId` = snapshot term; assignment/resource/study card → existing course; event and grade item `courseId` must equal their linked assignment's `courseId`; artifact and draft `assignmentId` must exist; term end after start.

**Cascade rule (assignment → dependents):** `deleteAssignment` detaches drafts, events and grade items (`assignmentId` cleared, record kept) and removes artifact *metadata*; the App layer deletes stored bytes first (`handleDelete`). A course-change on an assignment moves its linked events and grade items to the new course (fix `8ce8fe8`).

---

## 1. Assignments (`/assignments`, `/assignments/:id`)

| | |
|---|---|
| **Entities** | `AcademicAssignment` (title, description, dueAt, pointsPossible, priority, estimatedMinutes, personalNotes, status, source), `AssignmentArtifact` (metadata) |
| **Ownership** | NORTHSTAR owns title/notes/priority/estimate for locally created records. `submitted`/`graded` are **provider-owned (demo today)**; local commands cannot create or change them (`36e0ffa`). Persisted split pending (NSX-030, see `ASSIGNMENT-STATUS-OWNERSHIP-ANALYSIS.md`) |
| **Commands** | `createAssignment` (status always `not_started`), `updateAssignment` (personal fields; `status` only to a personal value and never on a provider-owned record; changing `courseId` re-links events/grade items), `updateAssignmentStatus` (personal statuses only), `deleteAssignment` (cascade above), `addAssignmentArtifact` / `deleteAssignmentArtifact` (+ IndexedDB bytes via App) |
| **Rejected inputs** | Unknown course, non-finite/negative points or minutes, invalid priority/status, blank title, duplicate artifact ID, negative file size |
| **Projections out** | Dashboard counts and priority queue; Calendar deadline entries; Course progress; Notifications; Study guide "open coursework"; AI context summary; global search |
| **Events (target)** | `assignment.created/updated/deleted`, `assignment.personal-status-changed`, `assignment.artifact-added/removed` |
| **Permissions** | Local-only. No submission, no provider write. External Canvas link opens via validated HTTPS only |
| **Offline** | Fully functional offline; attachments limited to 25 MB each (`MAX_ASSIGNMENT_ARTIFACT_BYTES`) |
| **Conflict** | Whole-snapshot revision guard; losing side preserved in conflict bundle until user acknowledges save |
| **Freshness** | Provider freshness fields do not exist yet (needs `providerState.observedAt`) |
| **Acceptance (existing evidence)** | repo tests: create/update/delete, invalid input, personal-status boundary, provider-status immutability (2 new), delete detaches dependents, artifact metadata; browser: "creates an assignment and updates its local workflow status", iPad-portrait journey |
| **Known gaps** | Binary bytes and metadata are in two stores, not atomic (NSX-029); no personal "completed" state (owner decision O-1) |

## 2. Courses (`/courses`, `/courses/:id`)

| | |
|---|---|
| **Entities** | `AcademicCourse` (code, name, instructor, color, progress, termId, source), `AcademicTerm`. `progress` is a **stored compatibility field only** (WC-03): kept unchanged on create/update, never edited in the UI and never displayed |
| **Ownership** | Local. Seeded demo courses are overwritten to `source: "northstar"` when edited |
| **Commands** | `createCourse` (code unique case-insensitively, upper-cased), `updateCourse`. **No `deleteCourse` exists**; courses cannot be removed |
| **Projections** | Course hub aggregates the course's assignments, resources, study cards and progress via `selectCourseProgress`: always derived, closed assignments (provider-owned Submitted/Graded) ÷ the course's assignments, rounded; **0% for a course with no assignments** (WC-03, 2026-11-28). The stored `progress` field is never read and `buildCourseStudyGuide` |
| **Events (target)** | `course.created/updated` |
| **Offline/conflict** | As §0 |
| **Acceptance** | repo tests: create/duplicate/invalid, "updates course metadata without breaking linked records"; "derives the same course progress from canonical assignment statuses" (now 0% with no assignments); `course-progress-and-grade-labels.test.ts` (WC-03 cases); browser: "creates a course and exposes its course hub", J43 "WC-03: the course editor has no progress field and progress is derived from the course's assignments" |
| **Known gaps** | (a) *Closed 2026-11-28 (WC-03):* the misleading manual progress field was removed from the course editor. (b) *Deferred to 5.0.3 by owner decision WC-04 (2026-11-28):* there is no course deletion in 5.0.0, by design. 5.0.3 specifies archive/hide (not deletion), with the rule that no linked assignment, event, grade item, resource or study card is orphaned or silently deleted. (c) The approved course editor exists as create/update only; deeper editor scope is not specified in code |

## 3. Calendar (`/calendar`)

| | |
|---|---|
| **Entities** | `AcademicEvent` (kind: class/study/reminder/personal; startsAt < endsAt; optional courseId and assignmentId; source) |
| **Ownership** | Personal events: local. Seeded demo events are **read-only** (update/delete refuse non-`northstar` source). Assignment deadlines are a **projection** of `AcademicAssignment.dueAt`, not stored events |
| **Commands** | `createAcademicEvent`, `updateAcademicEvent`, `deleteAcademicEvent` |
| **Invariants** | End after start; unknown course rejected; if `assignmentId` is set, `courseId` must equal that assignment's course |
| **Events (target)** | `event.created/updated/deleted`; consumes `assignment.updated` (due date) |
| **Offline/conflict** | As §0 |
| **Acceptance** | repo tests: valid create, invalid ranges/courses, update preserving identity and rejecting broken links, demo events protected, assignment delete detaches events, course-move keeps links valid; browser: "creates and edits the connected calendar agenda" |
| **Known gaps** | No time-zone model (ISO strings; local-day comparisons in UI); no recurrence; no external calendar feed (not authorized) |

## 4. Gradebook (`/gradebook`)

| | |
|---|---|
| **Entities** | `GradeItem` (score nullable, pointsPossible, status: graded/pending/missing/excused, optional assignmentId, feedback, source) |
| **Ownership** | Local, user-entered or demo. There are **no provider-confirmed grades** in the system. A grade is never inferred from assignment status |
| **Commands** | `createGradeItem`, `updateGradeItem`, `deleteGradeItem` (demo items not editable/deletable); `selectGradeSummary` (sums only `graded` items with a numeric score) |
| **Invariants** | `graded` requires a finite score ≥ 0; every other status requires `score: null`; linked assignment must share the course |
| **Events (target)** | `grade.recorded/updated/deleted` |
| **Display label** | `GradeItem.status = "graded"` means "a score is recorded here". Since 2026-11-28 (WC-05) the UI shows it as **"Scored"** (`GRADE_ITEM_STATUS_LABELS`: Scored, Pending, Missing, Excused), so it is never confused with the provider-owned assignment state "Graded", whose label is unchanged. The **stored value stays `graded`**; no data is renamed and no migration runs |
| **Acceptance** | repo tests: create without changing assignment status, invalid combinations, summary only counts graded, demo protection; `course-progress-and-grade-labels.test.ts` (WC-05 cases); browser: "records an explicit grade without inferring it from assignment status", J44 "WC-05: the Gradebook shows Scored while the stored grade status stays graded" |
| **Known gaps** | No projected/estimated grade labelling beyond the summary; no weighting model; provider-confirmed vs local distinction relies on `source` only |

## 5. Resources (`/resources`)

| | |
|---|---|
| **Entities** | `AcademicResource` (kind: note/link/reference; url; content; courseId; source) |
| **Ownership** | Local. External documents remain external |
| **Commands** | `createResource`, `updateResource`, `deleteResource` |
| **Invariants** | URL must be absolute HTTPS (`safeExternalUrl`), no credentials, rendered with `rel="noopener noreferrer"`; course must exist |
| **Events (target)** | `resource.created/updated/deleted` |
| **Acceptance** | repo tests: create, non-HTTPS rejection, update/delete; `safeExternalUrl` tests; browser: "creates a course-linked resource" |
| **Known gaps** | No attachment/file storage for resources; Google Fonts and external links are the only third-party origins (see CSP assessment); resource `content` is plain text, not an editor |

## 6. Study Lab (`/study`)

| | |
|---|---|
| **Entities** | `StudyCard` (prompt, answer, nextReviewAt, intervalDays, easeFactor, repetitions, courseId) |
| **Ownership** | Local |
| **Commands** | `createStudyCard`, `updateStudyCard`, `deleteStudyCard`, `rateStudyCard` (again/hard/good/easy; interval and ease updated, ease floor 1.3) ; `buildCourseStudyGuide` (read-only projection) |
| **Scope guard** | No questions bank, timer, score or attempt. Legacy practice types are retained only so old backups still validate (`practiceQuestions`/`practiceAttempts`); the 5.0 UI never creates them |
| **Events (target)** | `study-card.created/rated/deleted` |
| **Acceptance** | repo tests: create, interval scheduling, delete, non-assessment seed, legacy backup validation; browser: "self-guided flashcard practice without timed tests" |
| **Known gaps** | Scheduling algorithm is a simplified SM-2 variant with no review history or retention analytics; "again" uses a 1-hour interval expressed as fractional days; `Date.now()` dependence makes review timing untestable without a clock injection |

## 7. AI Workspace (`/ai`)

| | |
|---|---|
| **Entities** | None persisted. Reads the snapshot; returns `PreparedAssistance` |
| **Ownership** | Output is **simulation**: `mode: "simulation"`, `providerConnected: false` on every response |
| **Commands** | `createSimulationAssistant().prepare(action, snapshot)`, actions: study-plan, priority-review, course-summary; `summarizeAcademicContext` (counts only) |
| **Permissions** | Read-only. It cannot create, edit or delete any record and makes no network request. Any future consequential action requires explicit user approval (NS-AI-003) |
| **Events (target)** | none emitted; consumes `*.updated` to refresh context |
| **Acceptance** | `ai-assistance` tests (2); browser: "keeps AI and Canvas clearly in their unconnected demo boundaries" |
| **Known gaps** | No real provider, no source-grounding display, no approval flow: NS-AI-001/002/003 remain Planned. Provider integration needs separate authorization |

---

## 8. Consumer and supporting surfaces

| Surface | Reads | Writes | Notes |
|---|---|---|---|
| Dashboard `/` | assignments, courses, events, grade summary, drafts | none | Priority rank: missing → overdue → due today → urgent/high priority. Completion = Submitted/Graded only |
| Review Center `/review` | drafts, assignments | `saveWritingDraft` (revisioned), `deleteWritingDraft` | Draft survives assignment deletion; heuristic structural feedback only; not an editor suite |
| Settings `/settings` | snapshot | `createAcademicBackup`, `parseAcademicBackup` → import, `resetAcademicSnapshot`, theme (`northstar-theme`) | Import and reset also clear attachment bytes |
| Canvas page `/integrations/canvas` | adapter status | none | Static safeguards text; `canRead: false`, `canWrite: false` |
| Command palette / notifications | `searchWorkspaceResults`, `selectAcademicNotifications` | none | Derived, not push |

## 9. Contract defects found while writing these contracts

| ID | Finding | Resolution |
|---|---|---|
| WC-01 | Changing an assignment's course left linked events/grade items on the old course, invalidating the snapshot so later saves failed silently | **Fixed** `8ce8fe8` with regression test |
| WC-02 | `updateAssignment` allowed local creation of provider-owned Submitted/Graded | **Fixed** `36e0ffa` with regression test |
| WC-03 | Editable `course.progress` is only a fallback for courses with no assignments; the editor field misleads | **Closed 2026-11-28** (owner decision WC-03): field removed, progress always derived (0% with no assignments), stored value kept, no migration. Tests: SHIM `course-progress-and-grade-labels.test.ts`, PW-Q J43 (fails on the previous App) |
| WC-04 | No course deletion command; cascade undefined | **Deferred to 5.0.3** (owner decision WC-04, 2026-11-28): no deletion in 5.0.0 by design; archive/hide with the no-orphan rule is a 5.0.3 entry criterion |
| WC-05 | `GradeItem.status = "graded"` collides with provider "Graded" wording | **Closed 2026-11-28** (owner decision WC-05): displayed as "Scored"; stored value `graded` and provider "Graded" unchanged. Tests: SHIM `course-progress-and-grade-labels.test.ts`, PW-Q J44 (fails on the previous App) |
| WC-06 | Attachment metadata and bytes in separate stores, non-atomic | **Ownership protocol accepted by the owner (NSX-029, 2026-11-28); atomicity and archive/restore deferred to 5.0.2.** Mitigation: bytes are freed only after the persisted workspace no longer owns them (`4e833b7`) and drift is reported and cleanable in Settings (`7458063`, `6ececf1`). True cross-store atomicity and binary archive/restore are 5.0.2 entry criteria |
| WC-07 | Review Center outside the seven NS-INT-001 workspaces | **Closed by owner decision 2026-11-27:** the architecture stays at seven workspaces; Review Center remains a documented supporting surface unless a formal architecture decision changes it |
| WC-08 | No personal "completed" state | Decision made (2026-11-27); model specified in `PERSONAL-COMPLETED-STATE-SPECIFICATION.md`; implementation gated on the v2 migration (O-2) |
| WC-09 | `loadAcademicSnapshot` returns a fresh demo snapshot in memory when stored data is invalid (it does not overwrite storage, but the UI then shows demo data without telling the user their stored data failed validation) | **Fixed** `148ae8d` (domain) and `4f1ca3c` (UI banner with download, retry and archive-first start-fresh); journey now passes in the real Playwright runner against the offline qualification bundle (PW-Q, not CI) |
| WC-10 | Deep links and reloads on two-segment routes (`/assignments/:id`, `/courses/:id`, `/integrations/canvas`) rendered a blank page, online and offline, because of a relative Vite `base` | **Fixed** `eff63db`; journey 20 (PW-Q) |
| WC-11 | Assignment and attachment deletes removed IndexedDB bytes before the metadata change was saved; import/reset deleted bytes that conflict or recovery copies name | **Fixed** `4e833b7`; journeys 22–23 (PW-Q) with negative controls |
| WC-12 | Study Lab scheduling read `Date.now()` directly and was untestable | **Fixed** `b78e584` (injectable clock; invalid clock refused) |

## 10. Verification performed for this document

- Source read: `academic.ts`, `academic-repository.ts`, `workspace-intelligence.ts`, `ai-assistance.ts`, `canvas-adapter.ts`, `assignment-artifact-storage.ts`, `App.tsx` route table and handlers.
- Executed locally: strict `tsc` of non-test domain files (0 errors); domain tests through a local vitest-compatible shim, 63/63 including the two new regression tests (each shown to fail on the prior code). **Not run locally:** real Vitest, `tsc -b` of the full app, Vite build, Playwright, dependency audit.
- Contract acceptance by owner: **accepted 2026-11-28 (D-2)**, incorporating WC-03/04/05.
- 2026-11-28 verification of WC-03/WC-05: SHIM 141/141; PW-Q 44 passed + 1 policy-only skip (default build), 45 passed (CSP enforced); negative controls J43/J44 fail on the previous App. **Not CI**: CI evidence comes from A-1.
