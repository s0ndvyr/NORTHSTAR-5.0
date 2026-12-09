# Phase 5.0.3 — Scope and Baseline

## 1. Baseline

| Item | Value |
|---|---|
| Starting point | Phase 5.0.2 **formally closed** (D-502-05). Documentation commit `122d76f055a8a1927217a9ae5fb83fb0bbd8b73a`; qualified implementation `99fa7ce5600d0c0430b29ca28ce66d3a0b184ad8` |
| Owner authorization to begin | 5.0.3 assignment: "Phase 5.0.2 is formally closed. The owner has confirmed that backups are complete and authorizes beginning Phase 5.0.3." |
| Branch | `claude/northstar-5-0-1-impl-re525z` (local commits only; nothing pushed) |
| History | 5.0.3 commits are added on top of `122d76f`; no rewrite. The 5.0.2 commit and full history are preserved |
| NORTHSTAR 4.4 | Frozen; no file outside `apps/web/` and `docs/` changed in 5.0.3 |
| Stored data | Schema v2 (normal builds, D-502-01), v1 on the gate-closed verification build. 5.0.3 adds **no migration** |
| Canvas | Simulated provider only; **NSX-027** still gates live Canvas access |

## 2. In scope (5.0.3 assignment)

1. **Courses:** canonical identity (cross-listed and same-named courses distinct); official fields read-only; personal label, colour, goals and notes; WC-03 derived progress; editor; **WC-04 archive/hide, never delete, no orphans, reversible**; a course concluded in Canvas distinguished from a personal archive or hide.
2. **Calendar:** Day, Week, Month, Semester and Agenda views; several compact events per day with priority stacking, never discarding an event, a "+N" control and a full-day inspector; event kinds class, study, reminder, personal, deadline, Canvas event, office hours, exam; deadlines as projections (not copies) and "Your target" separate; time zones, all-day, daylight saving and cross-midnight events; recurrence with exceptions and edit-one-versus-series; conflict detection with suggestions applied only by the student; iPad-first interaction; no external calendar feeds.
3. **Resources:** a unified library preserving the Canvas module/folder hierarchy; lectures, readings, slides, documents, videos, links, datasets and references; automatic relationships with personal corrections (overlays); versions, updates and removals; removed, locked, unavailable and permission-denied states; study guides, summaries, flashcards and practice questions with source references.
4. **Announcements:** assess the official endpoint and permissions; do not expand the allowlist without the owner. **Decided: D-503-01 = C, defer until NSX-027.**
5. **Cross-workspace consistency:** Assignments, Dashboard (no Dashboard Studio), Gradebook (WC-05 preserved), Study Lab, Notifications, Search.
6. **Data and sync:** reuse the 5.0.1 architecture and freshness defaults; no persisted migration.
7. **Design:** Midnight theme and tokens only; motion with reduced-motion support; touch and Apple Pencil; accessibility.
8. **Testing and documentation:** full tests with negative controls; `qualify.sh` (default, CSP and gate-closed builds); iPad checklist for the owner; this document set.

## 3. Sources of the requirements

| Source | Status |
|---|---|
| The 5.0.3 master assignment (owner, this session) | **Authority** for every requirement above |
| Calendar "Round 20" owner review | **Not found** in the repository or its history (OWNER-DECISION-REGISTER-5.0.3.md §5). The assignment's restatement is used |
| Courses/Resources "A/A/A/A/A" decisions | **Not found** as such. The only "A/A/A/A/A" in the repository is an unrelated 2026-11-25 planning-scope approval (`docs/5.0.0/CROSS-APPLICATION-INTELLIGENCE-PLANNING.md` line 295). The assignment's restatement (§6, five items) is used |
| WC-03, WC-04, WC-05 (owner, 2026-11-28) | Recorded in the 5.0.2 documents; honoured |

## 4. Out of scope (kept out)

- Phase 5.0.4 and later work; AI generation (5.0.5).
- Pushing, deploying or releasing.
- Quiz or test engine, question bank, graded attempts, assignment submission or upload replacement, Canvas discussion posting, general-purpose document editor, any fake Canvas status, impersonation or mirroring of Canvas, presenting the simulated provider as a real connection, external calendar connections, unrestricted provider proxy or credentials in the browser.
- Canvas announcements retrieval (deferred by D-503-01 until NSX-027).
- Physical iPad verification (owner checklist).
- Phase 5.0.4 and any redesign (the completion assignment of 2026-12-02 corrects the version and records decisions only).

## 5. Work plan as executed

| Work package | Content | Commits |
|---|---|---|
| W1 | Course lifecycle and visibility; additive v2 fields and validators; overlays for courses and resources | `e5c3386` |
| W2 | Time-zone arithmetic; calendar item model, recurrence, layout, conflicts and suggestions | `e5c3386` |
| W3 | Resource library domain | `d80e82e` |
| W4 | Courses, Calendar, Resources and Study Lab interfaces; active-planning scope across workspaces | `2984eda` |
| W5 | Journeys J70–J77, accessibility sweep over every calendar view, cross-workspace tests, field authority matrix 5.0.3, inventory §13, compatibility evidence, negative controls, Gradebook labels, qualification, documents | `a8273ee`, `46352d3`, `c4e8c35`, `795c9f2` (version-history test), `83f8a80` (28 px calendar targets; the qualified implementation), and the documentation commit |

## 6. Completion assignment (2026-12-02)

The owner recorded D-503-01 (C, defer), D-503-02 (A, approve) and D-503-03 (Week, approve), required the application version to be corrected to 5.0.3, and set a permanent versioning policy (docs/VERSIONING-POLICY.md). Commits: `3172c0f` (version correction and safeguards; the qualified build) and the documentation commit that follows it. The reviewed implementation `83f8a80` and documents `c5e6124` are preserved unchanged in history.
