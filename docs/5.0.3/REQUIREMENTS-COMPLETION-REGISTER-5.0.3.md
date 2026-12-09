# Phase 5.0.3 — Requirements Completion Register

Status values: **Done** (implemented and verified by the cited tests in the qualified build), **Done — owner check** (implemented and verified automatically; a manual check is listed for the owner), **Deferred** (not implemented by instruction; owner decision pending), **Not performed** (cannot be done here). Requirement text follows the 5.0.3 assignment.

## Courses

| ID | Requirement | Status | Implementation | Verification |
|---|---|---|---|---|
| CRS-01 | Canonical identity; cross-listed and same-named courses stay distinct | Done | canonical ids (local `course-…`, Canvas `ns-crs-…`) | course-lifecycle "distinct Canvas courses with the same name stay distinct" |
| CRS-02 | Official fields read-only | Done | Canvas course facts from the provider; overlay refuses official fields; no edit button on Canvas cards | "official fields can never be written through the course overlay"; NC-9 |
| CRS-03 | Personal label, colour, goals and notes | Done | local fields / overlay; hub "Goals and notes"; editor | "survives save formats"; "personal label is shown beside the official name"; J77 overlay |
| CRS-04 | WC-03 derived progress | Done | `selectCourseProgress` (unchanged); "Not a grade" | journey "WC-03: the course editor has no progress field" |
| CRS-05 | Course editor | Done | `CoursesWorkspace.tsx` CourseEditor (code, name, instructor, accent, label, goals, notes) | workspaces "creates a course and exposes its course hub"; WC-03 journey |
| CRS-06 | WC-04 archive/hide, never delete; no orphans; reversible | Done | `setCourseVisibility`; overlay for Canvas; confirmation with linked-record counts | course-lifecycle (5 tests); J70; J77; NC-1 |
| CRS-07 | Concluded in Canvas distinguished from personal archive/hide | Done | `courseState()` official vs personal; separate section and labels | "a course concluded in Canvas is history"; J77 |
| CRS-08 | Archived history reachable; active planning excludes it; **concluded Canvas courses are history (D-503-02, approved)** | Done | `scopeToActiveCourses`; filters; Gradebook and Search keep history | cross-workspace tests; J70; J58; NC-7 |

## Calendar

| ID | Requirement | Status | Implementation | Verification |
|---|---|---|---|---|
| CAL-01 | Day, Week, Month, Semester and Agenda views; **Week is the default (D-503-03, approved)** | Done | `CalendarWorkspace.tsx` (default `week`) | J71; calendar journey asserts the Week default; accessibility sweep on every view |
| CAL-02 | Several compact events per day, priority stacking, never discard; "+N" and full-day inspector | Done | `compactDay`, `layoutTimed`, full-day sheet | calendar-model layout tests; J71; NC-2, NC-3 |
| CAL-03 | Kinds: class, study, reminder, personal, deadline, provider event, office hours, exam | Done | `CalendarItemKind`; `activity` refinement | calendar-model; J73 (office hours); J71 (exam) |
| CAL-04 | Deadlines are projections, not copies; "Your target" separate | Done | `buildCalendarItems` | "one deadline item per assignment; the target is separate"; NC-4 |
| CAL-05 | Time-zone-safe; all-day; daylight saving; cross-midnight | Done | `timezone.ts`; all-day date keys | 5 calendar-model tests; J73; NC-6 |
| CAL-06 | Recurrence with exceptions; edit one vs series | Done | `eventOccurrences`; occurrence commands; editor | recurrence tests; J72; NC-5 |
| CAL-07 | Conflict detection; suggestions applied only by the user | Done | `detectConflicts`, `deadlinePressure`, `suggestSlot`; Move it / Keep as is | calendar-model; J74 |
| CAL-08 | iPad-first interactions | Done — owner-accepted | swipe (touch/pen), sheets, 44 px coarse-pointer targets, URL state | accessibility sweep (iPad viewports); **iPad checklist** |
| CAL-09 | No external calendar feeds | Done | none implemented; provider events only via the 5.0.1 read-only path | architecture/scope guard; code review (no feed code) |

## Resources

| ID | Requirement | Status | Implementation | Verification |
|---|---|---|---|---|
| RES-01 | Unified library preserving the Canvas module/folder hierarchy | Done | `buildResourceLibrary`; library UI | resource-library hierarchy test; J75 |
| RES-02 | Lectures, readings, slides, documents, videos, links, datasets, references | Done | `ResourceType` with certainty | classification tests |
| RES-03 | Automatic relationships plus personal corrections (overlays) | Done | basis-labelled relations; confirm/reject/link | relation tests; J75; NC-8 |
| RES-04 | Versions; updates and removals | Done | version references from sync history; updated recently; removed kept with personal data | version tests; provider-store history test |
| RES-05 | Removed, locked, unavailable and permission-denied states | Done | `EntryStatus`; course access notes | locked/permission tests; J75 |
| RES-06 | Study guides, summaries, flashcards, practice questions with source references | Done | `StudyCard.kind`, `sourceRefs`; study guide sources | cross-workspace guide test; J76 |
| RES-07 | No quiz engine; no real AI generation | Done | validators refuse score/attempts; deterministic guide; scope guard | NC-10; architecture check |

## Announcements

| ID | Requirement | Status | Note |
|---|---|---|---|
| ANN-01 | Assess the official endpoint and permissions | Done | CANVAS-ANNOUNCEMENT-RETRIEVAL-ASSESSMENT.md |
| ANN-02 | Do not silently expand the allowlist | Done | allowlist unchanged (verified) |
| ANN-03 | Owner decision documented and asked; deferred if not authorized | Deferred (owner decision) | **D-503-01 = C, DEFER** until NSX-027; link-only; allowlist unchanged |

## Cross-workspace, data, design, testing, documentation

| ID | Requirement | Status | Verification |
|---|---|---|---|
| XW-01 | Assignments consistent with course lifecycle | Done | J58, J70, J77 |
| XW-02 | Dashboard (no Dashboard Studio) | Done | J70; no studio code |
| XW-03 | Gradebook, WC-05 preserved | Done | J70 grade card label; WC-05 journey |
| XW-04 | Study Lab | Done | J76 |
| XW-05 | Notifications | Done | cross-workspace test |
| XW-06 | Search | Done | cross-workspace test; J70 |
| DATA-01 | Reuse the 5.0.1 architecture and freshness defaults | Done | no new store; freshness unchanged (provider-store tests) |
| DATA-02 | No persisted migration without documentation and authorization | Done (none performed) | inventory §13; compatibility evidence |
| DES-01 | Midnight theme, tokens only | Done | architecture check (no colour literal outside tokens.css) |
| DES-02 | Motion with reduced-motion support | Done | reduced-motion journey |
| DES-03 | Touch and Apple Pencil | Done — owner-accepted | pointer events for touch/pen; iPad checklist |
| DES-04 | Accessibility | Done — owner-accepted | accessibility sweep (both themes, four viewports, every calendar view); VoiceOver on the checklist |
| TST-01 | Full test coverage with negative controls | Done | TEST-EVIDENCE-MAP-5.0.3.md |
| TST-02 | `qualify.sh`: default and CSP builds (and gate-closed), re-run after the version correction | Done (all steps passed on `3172c0f`, version 5.0.3) | evidence/qualification-3172c0f.log (earlier: 83f8a80, passed, before the version correction) |
| TST-03 | iPad manual checklist for the owner; no claim of physical verification | Done (checklist) / **Done — owner-reported** (device, 2026-12-03; performed by the owner, not by Claude) | IPAD-MANUAL-VERIFICATION-CHECKLIST-5.0.3.md; closure report §0 |
| DOC-01 | `docs/5.0.3/` document set and evidence | Done | README.md |

## Owner completion assignment (2026-12-02): decisions and application version

| ID | Requirement | Status | Implementation | Verification |
|---|---|---|---|---|
| DEC-01 | Record D-503-01, D-503-02, D-503-03 as owner-approved, in every affected document | Done | OWNER-DECISION-REGISTER-5.0.3.md §1; specifications; this register; risk register | document review |
| VER-01 | 5.0.3 is the application version of the Phase 5.0.3 build | Done | `apps/web/package.json` / lockfile 5.0.3 | `app-version.test.mjs`; preview-identity journey |
| VER-02 | Every place the version is defined, generated, displayed or exported identified | Done | docs/VERSIONING-POLICY.md §2; closure report §5 | built bundle inspected (`version:"5.0.3"`, no stale version) |
| VER-03 | UI, Settings, browser title, build metadata and backup manifests show the correct version | Done | single source → `BUILD_INFO`; JSON backup `appVersion` added | preview-identity journey; J61 (archive); J64 (JSON backup); unit test |
| VER-04 | "Development preview" distinguishable from the version | Done | `PREVIEW · 5.0.3 · <commit>`; "Development preview — not production" | preview-identity journey |
| VER-05 | The displayed version cannot silently fall behind the build | Done | phase check, ledger fingerprints, build-time validation, `version:status` qualification step | `app-version.test.mjs`; NC-12..NC-15 |
| VER-06 | Automated version-mismatch checks | Done | as VER-05, plus journeys | as VER-05 |
| VER-07 | Permanent versioning policy, prominent, referenced in handoffs | Done | docs/VERSIONING-POLICY.md; root and app READMEs; closure report | document review |
| VER-08 | Root `VERSION` investigated, not changed casually | Done | baseline marker (5.0.0, Phase 0); left unchanged; distinction documented | policy §2 |
| VER-09 | Full re-qualification after the version correction; clean tree | Done (all steps passed on `3172c0f`, version 5.0.3) | `qualify.sh` on the corrected commit | evidence/qualification-3172c0f.log |

## Formal closure (2026-12-03 UTC)

| ID | Requirement | Status | Evidence |
|---|---|---|---|
| CLS-01 | Owner acceptance (physical iPad checklist and confirmation of the 5.0.3 experience) | Done — **owner-reported** | Owner's closure assignment; closure report §0 item 4 |
| CLS-02 | Formal closure decision | Done — **D-503-04 approved** | OWNER-DECISION-REGISTER-5.0.3.md |
| CLS-03 | Closure recorded without application, version, configuration or deployment change | Done | Closure commit is documentation-only; application version stays 5.0.3 (ledger fingerprint unchanged) |

"Done — owner-accepted" marks requirements whose device-level check was performed by the owner, not by Claude.
