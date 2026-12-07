# Phase 5.0.3 — Test Evidence Map

All evidence is from the development environment (Linux, Node 22.23.5, Chromium through Playwright 1.56.1) against the **simulated** provider. It is not evidence of a real Canvas tenant (NSX-027) or of a physical iPad (the owner's checklist is not yet done).

## 1. Qualification (after the version correction)

| Item | Value |
|---|---|
| Qualified commit | `3172c0fdb7b83f340a824e990a3cc88861f78ebd` |
| Tree | `e128625c3929be6181db83b37fe1fb83123628c5` |
| Application version | **5.0.3** (printed by `qualify.sh` and checked by its `version:status` step) |
| Script | `bash apps/web/scripts/qualify.sh` (same steps as CI): typecheck, architecture and scope guard, **application version consistency**, tooling self-test, dependency audit, Vitest, production build, bundle budget, Playwright on the default build, on the CSP-enforced build and on the O-2 gate-closed verification build, clean tree before and after |
| Result | **ALL STEPS PASSED** (2026-12-02 UTC; application version 5.0.3; working tree clean before and after) |
| Log | [evidence/qualification-3172c0f.log](evidence/qualification-3172c0f.log) |
| Domain tests | 353 passed (34 files) |
| Browser journeys per build | default build 75 passed, 2 skipped; CSP-enforced build 76 passed, 1 skipped; O-2 gate-closed build 73 passed, 4 skipped (the same build-specific skips as 5.0.2 and the earlier 5.0.3 runs) |
| Bundle | JavaScript 780.87 / 800 KiB raw, 234.32 / 250 KiB gzip; CSS 114.83 / 125 KiB raw, 21.10 / 30 KiB gzip; total gzip 255.42 / 300 KiB |
| Production dependency audit | 0 vulnerabilities (`npm audit --omit=dev --audit-level=high`) |

### Earlier qualification runs (kept, not hidden)

| Commit | Result | What happened |
|---|---|---|
| `83f8a80` | ALL STEPS PASSED ([log](evidence/qualification-83f8a80.log)) | The reviewed implementation; it **displayed the stale version 5.0.2**. Kept as history; it is not proof for the corrected build |
| `c4e8c35` | ALL STEPS PASSED ([log](evidence/qualification-c4e8c35.log)) | Implementation before the version-history test was added |
| `795c9f2` | **FAILED** one step ([log](evidence/qualification-795c9f2-FAILED.log)) | Gate-closed build, iPad Pro 12.9 landscape sweep: the agenda title "Chapter 7 quiz" measured 70×23.9 px against the 24 px minimum (it passed in the other two builds and in earlier runs: a sub-pixel layout difference at a minimum set to exactly 24 px). Fixed in `83f8a80` by giving agenda titles, "+N" and calendar chips a 28 px minimum. The test was not changed |

## 1a. Version safeguards (added by the completion assignment)

| Evidence | Proves |
|---|---|
| `scripts/app-version.test.mjs` (15 tests) | Version format and numbering (5.0.3 → 5.0.3.1 → 5.0.3.2); package.json, lockfile, newest phase folder and ledger agree; the code matches the ledger's fingerprint for the frozen 5.0.3; no hard-coded version literal in `src/`, `server/`, `public/`; 5.0.2 and 5.0.3 recorded as different code; in-memory negative controls for each rule |
| `academic-repository.test.ts` (+2 assertions) | The JSON backup names the application version; a backup without the field still restores |
| Preview-identity journey | Top bar `PREVIEW · 5.0.3 · <commit7>`, title `NORTHSTAR 5.0.3 · Preview <commit7>`, Settings `NORTHSTAR 5.0.3 · Development preview` and the exact commit |
| J61, J64 | The archive manifest and README, and the JSON backup, carry 5.0.3 |
| Calendar journey | The calendar opens on Week (D-503-03); the other four views are available |
| NC-12..NC-15 (real repository) | Stale 5.0.2 → 2 tests fail; CSS change after freeze → fails; hard-coded version → 2 tests fail; malformed version → the build stops |
| Built bundle | `version:"5.0.3",channel:"development-preview"`; no other version string |

## 2. Domain tests added in 5.0.3 (Vitest)

| File | Tests | What they prove |
|---|---|---|
| `course-lifecycle.test.ts` | 13 | WC-04 archive and hide change only the course; reversible; no deletion command; active planning versus history; save formats keep the fields; label beside the name; deleting an assignment detaches resource links; Canvas archive is an overlay; official fields refused; concluded is history; same-named courses distinct |
| `calendar-model.test.ts` | 17 | Wall time ↔ instant across both 2026 transitions; viewer-zone dates; weekly class stable across DST; daily/weekly/monthly recurrence with counts, exceptions and overrides; bounded series; occurrence commands; all-day dates fixed; one deadline item per assignment and a separate target; archived courses filtered; read-only provider and demo events; compact day and time-grid layout never drop items; cross-midnight; conflict classes; suggestion changes nothing; deadline pressure; ranges |
| `resource-library.test.ts` | 11 | Type classification and certainty; unsafe and look-alike video hosts; Canvas module order with every item type; one entry per record; unfiled; locked; permission-denied note (with negative control); same-module suggestions, instruction links, confirm and reject; overlay allow-list; versions with previous identity; removed with and without personal data; recent-change window; personal resources with type, links and study items; archived courses |
| `cross-workspace.test.ts` | 4 | Notifications and the AI context use active planning (negative control: the full view still notifies); search finds and labels archived history; study guide groups kinds and lists sources; study items cannot store a score |
| `canvas-mapping.test.ts` (+1) | 1 | Every overlay field the validator accepts is a NORTHSTAR-owned row of the field authority matrix |
| `provider-store.test.ts` (+1) | 1 | A Canvas file rename is recorded in the sync history with its previous name and size (durable version reference); page bodies never are |
| `scripts/docs-5.0.1.test.mjs` (+1, 1 changed) | 2 | FIELD-AUTHORITY-MATRIX-5.0.3.md matches the code; the 5.0.2 record is unchanged except for added rows |

## 3. Browser journeys added in 5.0.3 (Playwright)

| Journey | File | Proves |
|---|---|---|
| J70 | `planning.pw.mjs` | Hide and restore; archive with linked-record counts; stored assignments, events, resources, study items, grades, drafts and attachments identical before and after; out of Dashboard, default Assignments and Calendar; back with the filter; Gradebook keeps and labels history; search labels; restore from the hub |
| J71 | `planning.pw.mjs` | Five overlapping events: Day 3 + "+2", Week 1 + "+4", Month 3 + "+2", Semester counts, full-day sheet lists all five with the exam first, Agenda lists five, stored times unchanged |
| J72 | `planning.pw.mjs` | Weekly series of three; edit one date; skip a date; restore it; rename the series (the changed date keeps its title); stored recurrence, one override, no exceptions |
| J73 | `planning.pw.mjs` | Browser in America/Chicago: an event entered in America/New_York shows an hour earlier and names its own zone; a two-day all-day event shows on both days with its dates stored unchanged |
| J74 | `planning.pw.mjs` | Study block over a class is reported; Suggest and Keep as is change nothing (stored start checked); Move it moves to 8:00 AM |
| J75 | `library.pw.mjs` | Canvas module order with every item type; locked module; Not in a module; permission-denied note (negative control on another course); reject a suggestion, link by hand, change the type; persists across reload; provider records unchanged |
| J76 | `library.pw.mjs` | Study item created from a library resource keeps its source; no score stored; the resource shows "1 study item" |
| J77 | `library.pw.mjs` | Concluded in Canvas (CHEM 101) is its own section; archiving BIO 220 is an overlay with provider records unchanged; its assignments leave the default queue and return with the filter; restore |
| Accessibility sweep | `accessibility.pw.mjs` | Now also covers Day, Month, Semester and Agenda (in addition to Week): names and structure, WCAG AA contrast in both themes, no horizontal scroll and 24 px targets at 320 px, iPad mini portrait, iPad Pro portrait and landscape. It found and led to fixes for agenda title target height and today's-date contrast in the light theme |

## 4. Existing journeys changed because the interface changed (assertions kept or strengthened)

| Journey | Change | Why it is not a weakening |
|---|---|---|
| "creates and edits the connected calendar agenda" (`workspaces.pw.mjs`) | Selects the Agenda view first (the calendar now opens on Week) | Every original assertion (title visible, PERSONAL label, edit and save) is unchanged |
| J65 (`coursework.pw.mjs`) | Opens `/calendar?view=agenda` | Same assertions on finished work (✓ and the demo label) |
| J58 (`recovery-acceptance.pw.mjs`) | Expects 11 Canvas assignments in the default queue, then checks the archived/concluded filter and expects all 12 | Stronger: it proves the concluded course's assignment is excluded by default **and** still present |

## 5. Negative controls

[evidence/negative-controls-5.0.3.log](evidence/negative-controls-5.0.3.log): fifteen deliberate defects (NC-1..NC-11 behaviour, NC-12..NC-15 version safeguards), each caught by at least one test, each file restored byte for byte:

| NC | Defect | Caught by |
|---|---|---|
| 1 | Archive also removes the course's assignments | 8 tests |
| 2 | Compact day drops items beyond the visible ones | 1 |
| 3 | Time grid discards overlapping items | 1 |
| 4 | A personal target replaces the official deadline | 1 |
| 5 | Skipped series dates shown anyway | 1 |
| 6 | Spring-forward gap resolved with the wrong offset | 1 |
| 7 | Active planning includes archived courses | 3 |
| 8 | Rejected suggestions are suggested again | 1 |
| 9 | Overlay accepts a Canvas field the matrix does not list | 2 |
| 10 | A study item may store a score | 1 |
| 11 | The sync history stops recording a file's previous name | 1 |
| 12 | The version goes back to the stale 5.0.2 | 2 |
| 13 | A CSS change after 5.0.3 was frozen | 1 |
| 14 | A second, hard-coded version in the application | 2 |
| 15 | A malformed version | the build stops |

Journey-level negative controls are built into J70 (dashboard item visible before archive), J74 (stored start unchanged after Suggest and Keep), J75 (no permission note for a readable course) and the cross-workspace test (full view still notifies).

## 6. Compatibility

[evidence/old-build-compat-result-5.0.3.txt](evidence/old-build-compat-result-5.0.3.txt): the closed 5.0.2 build loads a 5.0.3 workspace (schema v2 and its v1 form) and keeps every 5.0.3 field when it saves. Fixtures and the check script are in the same folder.

## 7. Not tested here

- Physical iPad, Safari on iPadOS, real touch and Apple Pencil, VoiceOver: **performed by the owner** (owner-reported acceptance, 2026-12-03); not automated evidence and not performed by Claude.
- Real Canvas data (NSX-027).
- Canvas announcements (not implemented, D-503-01).

## 8. Evidence status at formal closure (2026-12-03 UTC)

| Evidence | Status |
|---|---|
| `qualify.sh` on `3172c0f` (version 5.0.3) | Verified from the log in `evidence/` (all steps passed) |
| HEAD `a2982f1` versus `3172c0f` | Documentation-only difference (`git diff --name-only 3172c0f a2982f1 -- . ':!docs'` is empty); ledger fingerprint `sha256:a2851adc…` matches at both |
| GitHub Actions | **None for 5.0.3**: the branch and commits are not on GitHub (read-only `git ls-remote`; Actions runs for `3172c0f` and `a2982f1`: 0). Not a failure; nothing was pushed, by instruction |
| Hosted deployment | **None for 5.0.3** (the latest repository deployments are GitHub Pages of `82017f4`, 4.4 `main`, 2026-11-24) |
| Owner's Codespace preview | Owner-operated; its commit is not observable from the development environment |
| Physical iPad acceptance | Owner-reported; per-item results not supplied |
| Lint | No lint step exists in the project; not claimed |
