# Phase 5.0.3 — Closure Report

**Readiness: every Claude-owned task is complete; ready for the owner's physical iPad verification and closure decision. NOT CLOSED.** Owner decisions D-503-01..03 are recorded as approved; D-503-04 (closure) is the owner's. Nothing was pushed, deployed or released. Phase 5.0.4 was not started.

## 1. Result

| Item | Value |
|---|---|
| Baseline | 5.0.2 closed: `122d76f` (docs), `99fa7ce` (qualified implementation) |
| Reviewed 5.0.3 implementation | `83f8a80` (tree `9a94375…`), displayed the stale version 5.0.2; documents `c5e6124` |
| **Qualified 5.0.3 build** | **application version 5.0.3**, commit `3172c0fdb7b83f340a824e990a3cc88861f78ebd`, tree `e128625c3929be6181db83b37fe1fb83123628c5` |
| Qualification | **ALL STEPS PASSED** (2026-12-02 UTC; application version 5.0.3; working tree clean before and after) — [log](evidence/qualification-3172c0f.log) |
| Domain tests | 353 passed (34 files) |
| Browser journeys | default build 75 passed, 2 skipped; CSP-enforced build 76 passed, 1 skipped; O-2 gate-closed build 73 passed, 4 skipped (the same build-specific skips as 5.0.2 and the earlier 5.0.3 runs) |
| Bundle | JavaScript 780.87 / 800 KiB raw, 234.32 / 250 KiB gzip; CSS 114.83 / 125 KiB raw, 21.10 / 30 KiB gzip; total gzip 255.42 / 300 KiB |
| Negative controls | 15 of 15 caught ([log](evidence/negative-controls-5.0.3.log)): NC-1..NC-11 (behaviour), NC-12..NC-15 (version safeguards) |
| Old-build compatibility | The closed 5.0.2 build loads 5.0.3 data (v2 and v1) and keeps every 5.0.3 field ([result](evidence/old-build-compat-result-5.0.3.txt)); unaffected by the version correction (no data change) |
| Physical iPad verification | **Not yet performed by the owner** ([checklist](IPAD-MANUAL-VERIFICATION-CHECKLIST-5.0.3.md)); the owner has viewed the preview on an iPad, but the 17-item checklist is not done |
| Live Canvas | Not used (NSX-027); simulated provider only |

## 2. What changed in this completion step

1. **Owner decisions recorded:** D-503-01 (C, defer announcements), D-503-02 (A, concluded courses are history), D-503-03 (Week default). All three match the implemented behaviour; no behaviour changed. A journey now asserts the Week default explicitly.
2. **Version corrected to 5.0.3.** The build had kept showing 5.0.2 because `apps/web/package.json` was not updated. Now 5.0.3 everywhere it appears (§5).
3. **Permanent versioning policy:** docs/VERSIONING-POLICY.md (linked from both READMEs).
4. **Safeguards:** build-time validation; version ledger with application-code fingerprints (`apps/web/release/app-versions.json`); version tests in every `npm run test`; `version:status` step in `qualify.sh` and CI; journeys check the archive and backup version. The JSON backup now records `appVersion` (informational).
5. **Full re-qualification** of the corrected build (the earlier `83f8a80` log is kept as history, not as proof).
6. Documentation brought up to date (this report, the decision register, requirements, traceability, risks, evidence map, iPad checklist, specifications).

## 3. What 5.0.3 delivers (unchanged since review)

- **Courses:** Active / Hidden / Archived / Concluded in Canvas; archive, hide and restore with a confirmation listing every linked record; personal label, colour, goals and notes; derived progress; editor; course hub.
- **Calendar:** Day, **Week (default, D-503-03)**, Month, Semester, Agenda; priority stacking with exact "+N" and a full-day sheet; eight item kinds; time zones, all-day, daylight saving, cross-midnight; bounded recurrence with skip, restore and edit-one-date; conflicts and suggestions applied only by the student.
- **Resources:** per-course library in Canvas module order; types with certainty; relationships with basis and personal corrections; versions from the sync history; removed/locked/hidden/unavailable/permission-denied states; study items with kinds and sources.
- **Cross-workspace:** active planning excludes archived, hidden and **concluded (D-503-02)** courses; Gradebook, Search and the Concluded section keep them.
- **Announcements:** link-only, **deferred by D-503-01** until NSX-027.

## 4. Data-model changes

No migration and no new store (inventory §13). Additive optional fields only (course personal fields and visibility; event time zone, all-day, activity, recurrence, exceptions, overrides; resource type, tags, links, topic; study kind and sources; resource overlays; identity fields in provider history). The version correction adds one informational field to new JSON backups (`appVersion`); import ignores it, and older backups without it still restore (unit test).

## 5. Application version: every surface verified

| Surface | Shows | Verified by |
|---|---|---|
| `apps/web/package.json`, `package-lock.json` | 5.0.3 | `app-version.test.mjs` |
| Build metadata (`BUILD_INFO`) | `version:"5.0.3", channel:"development-preview"` | built bundle inspected; preview-identity journey |
| Top bar | `PREVIEW · 5.0.3 · <commit7>` | preview-identity journey |
| Browser title | `NORTHSTAR 5.0.3 · Preview <commit7>` | preview-identity journey |
| Settings › About this build | `NORTHSTAR 5.0.3 · Development preview`, full commit, "Development preview — not production" | preview-identity journey |
| Service-worker build ID / cache | `5.0.3-<commit7>-<time>` | service-worker journeys |
| Workspace archive | `manifest.json` `"appVersion": "5.0.3"`; README "by NORTHSTAR 5.0.3." | J61 |
| JSON backup | `"appVersion": "5.0.3"` | J64; unit test |
| Ledger | 5.0.3 frozen with fingerprint `sha256:a2851adc…` | `npm run version:status` (qualification step) |

Not the application version (left as they are): root `VERSION` (5.0.0 project baseline marker), root `package.json` 0.4.32 and `release.json` (NORTHSTAR 4.4), stored-data schema versions and file-format versions.

## 6. Archive/hide and the no-orphan rule; Courses–Resources connection; Calendar

Unchanged from the reviewed implementation and documented in COURSE-WORKSPACE-AND-LIFECYCLE-SPECIFICATION.md, RESOURCE-LIBRARY-AND-PROVENANCE-SPECIFICATION.md and CALENDAR-DATA-AND-INTERACTION-SPECIFICATION.md. Archive and hide change only the course's own visibility (or its overlay); nothing is deleted or unlinked; restoring returns the exact record (J70, J77, NC-1).

## 7. Risks carried (RISK-REGISTER-5.0.3.md)

NSX-027 and real Canvas verification; physical iPad and accessibility verification (owner checklist); the deferred security review of local data and archives (R-502-07 / R-501-07, 5.0.6); route-transition input loss (R-501-05) and in-memory BFF sessions (R-501-06); bundle headroom; recurrence bounds; same-module suggestions; version history depends on syncs; the fixed demo term. The version-mismatch incident is closed with safeguards. No risk was discarded.

## 8. Owner actions

1. Import the handoff into the Codespace and confirm the preview says **PREVIEW · 5.0.3 · <handoff commit>** and that `npm run version:status` reports 5.0.3 frozen and matching (IPAD-MANUAL-VERIFICATION-CHECKLIST-5.0.3.md, Part A).
2. Run the 17-item physical iPad checklist (Part C) on a disposable demo workspace and send the results.
3. Decide **D-503-04** (formal closure).

## 9. Commits

- `e5c3386` feat(5.0.3): course archive/hide (WC-04), calendar time zones and recurrence, additive v2 fields
- `d80e82e` feat(5.0.3): resource library domain (module hierarchy, types, relationships with basis and corrections, versions, removals, study sources)
- `2984eda` feat(5.0.3): Courses lifecycle UI, five-view Calendar, resource library, study sources, active-planning scope
- `a8273ee` test(5.0.3): journeys J70-J77, calendar views in the accessibility sweep, cross-workspace unit tests; fixes found by them
- `46352d3` docs(5.0.3): field authority matrix 5.0.3 (overlay and derived rows), overlay allow-list tied to the matrix, inventory section 13, old-build compatibility evidence
- `c4e8c35` feat(5.0.3): Gradebook labels archived and concluded courses (WC-05 history kept); negative controls evidence
- `795c9f2` test(5.0.3): resource version reference recorded in the sync history (file rename with previous name and size; page bodies never recorded); NC-11
- `83f8a80` fix(5.0.3): calendar agenda titles, +N and chips get a 28px minimum (a 24px minimum measured 23.9px at iPad Pro landscape on the gate-closed build)
- `c5e6124` docs(5.0.3): Courses, Calendar & Resources document set, evidence and closure report (ready for owner review; not closed)
- `3172c0f` fix(5.0.3): application version 5.0.3 (was the stale 5.0.2) with one source and permanent version safeguards
- (the documentation commit that follows changes only `docs/`; the application version stays 5.0.3)
