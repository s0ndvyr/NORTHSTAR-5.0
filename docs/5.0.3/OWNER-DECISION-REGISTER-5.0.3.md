# Phase 5.0.3 — Owner Decision Register

Dates are UTC (the development environment's time base) unless marked ET (the owner's Eastern Time, UTC−5 in December). No decision below is recorded as approved unless the owner's words are quoted.

## 1. Owner decisions

The owner recorded D-503-01..03 in the assignment "NORTHSTAR 5.0.3 — Owner Decisions, Version Correction & Phase Completion", received 2026-12-02 (UTC; the environment did not record the exact minute). They replace the engineering recommendations listed here earlier.

| ID | Decision | Status | Owner's words (verbatim) | Implementation and evidence |
|---|---|---|---|---|
| **D-503-01** | **Canvas announcements: C, DEFER** | **APPROVED (defer)** | "D-503-01 — Canvas announcements: C, DEFER. Defer announcement content retrieval until institutional authorization NSX-027 is resolved. Keep announcements link-only. Do not expand the Canvas API allowlist. Do not implement announcement content retrieval. Preserve the existing read-only authority boundaries." | No announcement retrieval exists; `server/bff/canvas-allowlist.ts` is unchanged (no announcements or discussion path; the scope guard still rejects discussion paths); the course hub says announcements are not retrieved. CANVAS-ANNOUNCEMENT-RETRIEVAL-ASSESSMENT.md §6 |
| **D-503-02** | **Concluded Canvas courses: A, APPROVE** | **APPROVED** | "D-503-02 — Concluded Canvas courses: A, APPROVE. Concluded Canvas courses are treated as historical courses. Exclude them from active planning, Dashboard, notifications, and default Assignments, Calendar, and Resources views. Retain their history in Gradebook, Search, and the Concluded section. Preserve associated academic records. Do not delete course data." | `courseState().inActivePlanning` is false for concluded courses; `scopeToActiveCourses` and the default filters exclude them; Gradebook, Search and the "Concluded in Canvas" section keep them; nothing is deleted. Tests: course-lifecycle "a course concluded in Canvas is history…", J58 (11 by default, 12 with the filter), J77 |
| **D-503-03** | **Calendar default: WEEK, APPROVE** | **APPROVED** | "D-503-03 — Calendar default: WEEK, APPROVE. Week remains the default Calendar view. Preserve the other supported views: Day, Month, Semester, and Agenda. Ensure the default is consistently documented and implemented." | `CalendarWorkspace.tsx`: `view` defaults to `"week"` when the URL names no view. Journey "creates and edits the connected calendar agenda" asserts Week is pressed on opening and Day, Month, Semester and Agenda are available; J71 uses every view |
| **D-503-04** | **Phase 5.0.3 formal closure** | **APPROVED — Phase 5.0.3 FORMALLY CLOSED** (assignment received 2026-12-03 UTC; exact minute not recorded) | "Formally close Phase 5.0.3 — Courses, Calendar & Resources." "The owner has completed the physical iPad acceptance checklist and explicitly confirmed that the phase works to their standards. Owner acceptance is therefore complete." | Closure recorded in PHASE-5.0.3-CLOSURE-REPORT.md §0 (documentation-only commit). Physical iPad acceptance is owner-reported; per-item results and the build identity seen were not supplied (closure report §0a). Phase 5.0.4 not started |

## 1a. Owner requirement: application version and versioning policy (same assignment)

| Item | Record |
|---|---|
| Finding | The owner saw NORTHSTAR identified as **5.0.2** in the Codespaces preview while reviewing 5.0.3. Cause: `apps/web/package.json` still said 5.0.2; the build reads it into the build metadata shown in the interface and written to backups |
| Correction | Application version **5.0.3** for the Phase 5.0.3 build (commit `3172c0f`). Every version surface derives from `package.json` (docs/VERSIONING-POLICY.md §2) |
| Permanent policy | docs/VERSIONING-POLICY.md: phase build 5.0.3, then 5.0.3.1, 5.0.3.2, …; never reuse a version for different code; documentation-only changes keep the version; commit IDs and "Development preview" are separate from the version |
| Safeguards | Build-time validation, version ledger with code fingerprints, version tests in every `npm run test`, `version:status` step in `qualify.sh` and CI; negative controls NC-12..NC-15 |
| Root `VERSION` file | Investigated and **left unchanged**: it is the NORTHSTAR 5.0.0 project baseline marker created at Phase 0 (it says so), not the running application's version. Root `package.json` 0.4.32 and `release.json` belong to the frozen NORTHSTAR 4.4 application |

## 2. Owner instructions honoured (from the 5.0.3 assignment)

| Instruction | How |
|---|---|
| "Do not begin Phase 5.0.4." | No 5.0.4 work. AI generation (5.0.5) not started; study guides are deterministic |
| "Do not push to GitHub or deploy. No production release is authorized." | Nothing pushed or deployed; local commits only |
| "Do not change NORTHSTAR 4.4. It remains frozen." | No NORTHSTAR 4.4 file changed. Outside `apps/web/` and `docs/`, only the 5.0 section of the root `README.md` (link to the versioning policy) and the 5.0 web qualification workflow (`.github/workflows/northstar-web-qualification.yml`, one added check step, mirroring `qualify.sh`) changed; the 4.4 root application, Canvas Worker, `VERSION`, `release.json` and the 4.4 workflows are untouched |
| "The final 5.0.2 commit and full history must be preserved." | 5.0.3 commits are on top of `122d76f`; no rewrite |
| No quiz/test engine, question bank, graded attempts, submission, discussion posting, document editor, fake Canvas status, impersonation, simulated-as-real claim, external calendar connection, unrestricted proxy or browser credentials | Scope guard (architecture check) and validators; study items reject score/attempts (NC-10); no calendar feed code; allowlist unchanged |
| "NSX-027 remains the institutional authorization gate." | Only the simulated provider is used in tests; announcements deferred |
| "Do not silently expand the allowlist." | Unchanged; D-503-01 decided C (defer) |
| "Do not perform another persisted-data migration without documenting the need, backup, rollback, and owner authorization." | **No migration.** Additive optional fields in schema v2 (and passed through by v1); the closed 5.0.2 build reads 5.0.3 data and keeps the fields (evidence) |
| "Do not weaken assertions to make qualification pass." | Three journeys changed because the UI changed; each kept or tightened its assertions (TEST-EVIDENCE-MAP-5.0.3.md §4) |
| "Do not claim physical iPad verification unless it has actually been performed." | Not performed; checklist provided |

## 3. Inherited decisions (not reopened)

| Decision | 5.0.3 use |
|---|---|
| WC-03 (derived course progress) | Unchanged; shown on cards and the hub, labelled "Not a grade" |
| WC-04 (archive/hide, never delete) | Implemented (COURSE-WORKSPACE-AND-LIFECYCLE-SPECIFICATION.md) |
| WC-05 (Gradebook "Scored", stored `graded`) | Unchanged; Gradebook keeps archived and concluded history |
| D-502-01 (v1→v2 upgrade authorized) | Normal builds keep upgrading on first change; 5.0.3 adds no new migration |
| D-502-04 ("Do not introduce another workspace data migration") | Honoured |
| 5.0.1 owner decisions A–D (freshness defaults, etc.) | Reused unchanged |

## 4. Engineering decisions (recorded, no owner action needed)

| Decision | Reason |
|---|---|
| New event activities (`office-hours`, `exam`) refine `kind: "class"` instead of new kinds | 5.0.2 builds keep reading the events |
| Course `visibility` is stored only when not active | An active course reads exactly as before 5.0.3 |
| Recurrence is always bounded (until or count; ≤ 400) | No endless series; predictable storage |
| Calendar state lives in the URL, not storage | No new persistent name; bookmarkable |
| Version history records identity fields, never contents | Privacy and storage bounds; no earlier file bytes are fetched |

## 5. Historical sources (searched)

The assignment refers to the **Calendar Round 20** owner review and to the **Courses/Resources "A/A/A/A/A"** decisions. Search of the full history of every branch (1,410 commits; `git log --all -S` and `git grep` over all revisions, 2026-12-02):

| Phrase | Found | Reading |
|---|---|---|
| "Round 20", "Calendar Round" | nowhere | The Calendar Round 20 review text is not in the repository |
| "A/A/A/A/A" | `docs/5.0.0/CROSS-APPLICATION-INTELLIGENCE-PLANNING.md` line 295 (2026-11-25) | **A different decision:** "The user approved A/A/A/A/A for the next planning scope: comprehensive field-level model; comprehensive Canvas capability matrix; explicit data-class lifecycle policy; full legacy capability/data mapping; and complete verification blueprint." It is not the Courses/Resources decision. (The other hits are 5.0.3 code comments that cite the assignment's restatement.) |

The Courses/Resources A/A/A/A/A text itself is therefore not in the repository. The owner's restatement in the 5.0.3 assignment (§6: hierarchy; resource types; automatic connections with manual correction; study materials with sources; versions and removals) is used as the authority, and nothing was invented beyond it.

## 6. Closure (2026-12-03 UTC)

All four Phase 5.0.3 owner decisions are approved (D-503-01 C defer; D-503-02 A; D-503-03 Week; D-503-04 closure). **Phase 5.0.3 is formally closed.** The closure assignment authorized documentation only: no feature, behaviour, version, configuration or deployment change, and no Phase 5.0.4 work.
