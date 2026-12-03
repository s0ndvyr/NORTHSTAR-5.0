# Phase 5.0.3 — Requirements Traceability

Traces each 5.0.3 requirement (REQUIREMENTS-COMPLETION-REGISTER-5.0.3.md) to its origin in earlier phases and to its code. 5.0.0/5.0.1/5.0.2 identifiers are those used in their documents.

| 5.0.3 ID | Origin | Code | Tests |
|---|---|---|---|
| CRS-01 | 5.0.1 canonical identity (provider external index, deterministic ids) | `academic-projection.ts`, `provider-store.ts` | course-lifecycle; J47 (5.0.1, official name not nickname) |
| CRS-02 | 5.0.1 field authority (provider fields `replace-on-validated-read`) | `field-authority-matrix.ts`, `provider-store.ts` `validateOverlayPatch` | canvas-mapping; course-lifecycle |
| CRS-03 | 5.0.1 overlay (`personalLabel`, `color`); 5.0.3 goals/notes | `academic.ts`, `academic-extensions.ts`, `CoursesWorkspace.tsx` | course-lifecycle |
| CRS-04 | **WC-03** (owner, 2026-11-28; 5.0.2) | `workspace-intelligence.ts` `selectCourseProgress` | WC-03 journey; course-progress tests |
| CRS-05 | 5.0.0 workspace contracts (Courses) | `CoursesWorkspace.tsx` | workspaces journeys |
| CRS-06 | **WC-04** (owner, 2026-11-28) | `academic-repository.ts` `setCourseVisibility`; `course-lifecycle.ts` | course-lifecycle; J70; J77; NC-1 |
| CRS-07 | 5.0.1 course lifecycle from Canvas (`workflow_state`, `archived`, `unavailable`) | `academic-projection.ts` `officialState`; `courseState` | course-lifecycle; J77 |
| CRS-08 | WC-04 (archive keeps history) | `scopeToActiveCourses`; App.tsx wiring | cross-workspace; J70; NC-7 |
| CAL-01..09 | 5.0.0 workspace contracts (Calendar); 5.0.2 "course and calendar relationships"; Calendar Round 20 (not in repository — assignment restatement) | `timezone.ts`, `calendar-model.ts`, `CalendarWorkspace.tsx` | calendar-model; J71–J74; accessibility sweep |
| CAL-04 | 5.0.2 personal deadlines ("Your target" separate from the official due date) | `calendar-model.ts` | calendar-model; NC-4 |
| RES-01..07 | 5.0.1 content coverage matrix (pages, files, modules; link-only types); Courses/Resources "A/A/A/A/A" (not in repository — assignment restatement §6) | `resource-library.ts`, `ResourceLibraryWorkspace.tsx`, `provider-store.ts` | resource-library; J75; J76; NC-8 |
| RES-07 | NS-SCOPE-001 (no quiz engine, timers or graded attempts) | `academic-extensions.ts` `validStudyExtensions`; `check-architecture.mjs` | NC-10; architecture check |
| ANN-01..03 | 5.0.1 allowlist (NS-CAN-005, NS-SCOPE-001); NSX-027 | none (assessment only) | allowlist unchanged |
| XW-01..06 | 5.0.2 cross-workspace record | `App.tsx`, `workspace-intelligence.ts` | cross-workspace; J58; J70 |
| XW-03 | **WC-05** (owner, 2026-11-28) | Gradebook in `App.tsx` | WC-05 journey; J70 |
| DATA-01 | 5.0.1 owner decisions A–D (freshness defaults) | unchanged `FRESHNESS_POLICY` | provider-store freshness tests |
| DATA-02 | D-502-01, D-502-04 ("Do not introduce another workspace data migration") | additive fields only | compatibility evidence; inventory §13 |
| DES-01..04 | NS-UX-001 (tokens), NS-UX-003 (motion), NSX-021/NSX-023 (accessibility; iPad review manual) | `workspaces-503.css`, `shared.tsx` | architecture check; accessibility sweep; reduced-motion journey |
| TST-01..03 | 5.0.2 qualification practice | `qualify.sh` (unchanged) | evidence/ |
| DEC-01 | Owner completion assignment (2026-12-02): D-503-01 C, D-503-02 A, D-503-03 Week | documents; `CalendarWorkspace.tsx` default; `course-lifecycle.ts` | J58, J77, calendar journey |
| VER-01..09 | Owner completion assignment (2026-12-02): version correction and permanent versioning policy; 5.0.0 preview-identity directive (2026-11-28) | `apps/web/package.json`, `vite.config.ts`, `build-info.ts`, `academic-repository.ts` (backup `appVersion`), `scripts/app-version.mjs`, `release/app-versions.json`, `qualify.sh`, CI workflow, docs/VERSIONING-POLICY.md | `app-version.test.mjs`; preview identity; J61; J64; NC-12..NC-15 |
| CLS-01..03 | Owner closure assignment (2026-12-03): owner acceptance and formal closure (D-503-04) | documentation only | closure report §0; OWNER-DECISION-REGISTER-5.0.3.md |
