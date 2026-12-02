# Phase 5.0.3 — Owner Decision Register

Dates are UTC (the development environment's time base) unless marked ET (the owner's Eastern Time, UTC−5 in December). No decision below is recorded as approved unless the owner's words are quoted.

## 1. Decisions requested from the owner (PENDING)

| ID | Question | Options | Engineering recommendation | Current behaviour until decided |
|---|---|---|---|---|
| **D-503-01** | **Canvas announcements (read-only).** Authorize adding `GET /api/v1/announcements` (scope `url:GET|/api/v1/announcements`) to the server allowlist, used only after NSX-027 institutional authorization? (CANVAS-ANNOUNCEMENT-RETRIEVAL-ASSESSMENT.md) | A — authorize for a later phase; B — keep link-only; C — defer until NSX-027 is resolved | C (no live Canvas yet, so nothing can be verified) | **DEFERRED, not authorized.** Link-only; allowlist unchanged |
| **D-503-02** | **Concluded Canvas courses leave active planning.** A course Canvas reports as concluded (`completed`) is treated as history: out of the dashboard, notifications and the default Assignments, Calendar and Resources views (still in Gradebook, Search and the Concluded section). Confirm? | A — confirm; B — keep concluded courses in active planning until the student archives them | A | Implemented as A (J58 updated to assert both views) |
| **D-503-03** | **Calendar default view.** The calendar opens on **Week** (iPad landscape shows the week comfortably); the 5.0.2 list is the Agenda view. Confirm or choose another default? | Week / Agenda / Day / Month | Week | Week |
| **D-503-04** | **Phase 5.0.3 closure.** Authorize formal closure after reviewing the closure report and completing the iPad manual checklist? | Approve / request changes | — | Ready for owner review; not closed |

## 2. Owner instructions honoured (from the 5.0.3 assignment)

| Instruction | How |
|---|---|
| "Do not begin Phase 5.0.4." | No 5.0.4 work. AI generation (5.0.5) not started; study guides are deterministic |
| "Do not push to GitHub or deploy. No production release is authorized." | Nothing pushed or deployed; local commits only |
| "Do not change NORTHSTAR 4.4. It remains frozen." | No file outside `apps/web` and `docs/` changed (the 4.4 tree is untouched; see the closure report diff summary) |
| "The final 5.0.2 commit and full history must be preserved." | 5.0.3 commits are on top of `122d76f`; no rewrite |
| No quiz/test engine, question bank, graded attempts, submission, discussion posting, document editor, fake Canvas status, impersonation, simulated-as-real claim, external calendar connection, unrestricted proxy or browser credentials | Scope guard (architecture check) and validators; study items reject score/attempts (NC-10); no calendar feed code; allowlist unchanged |
| "NSX-027 remains the institutional authorization gate." | Only the simulated provider is used in tests; announcements deferred |
| "Do not silently expand the allowlist." | Unchanged; D-503-01 requested |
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
