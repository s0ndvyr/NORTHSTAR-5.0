- Global command palette for keyboard shortcut `⌘/Ctrl + K`, case-insensitive search across workspaces, courses, assignments, calendar events, resources and saved writing, arrow-key selection, Enter-to-open and Escape-to-close.
- Academic notification center derived from the shared snapshot: missing/overdue work, due-today assignments, upcoming seven-day events, due flashcards and pending grades. The bell count and displayed list use the same selector.
# NORTHSTAR Web Application

> **Application version and versioning rules:** [docs/VERSIONING-POLICY.md](../../docs/VERSIONING-POLICY.md). Single source: `package.json` `"version"`. After any application-code change to a delivered version: `npm run version:bump`, then `npm run version:record`; `npm run version:status` checks everything.

> Implementation progress: [NORTHSTAR 5.0.0 status board](../../docs/5.0.0/IMPLEMENTATION-STATUS.md) · [Phase 5.0.1 Academic Data & Canvas Intelligence](../../docs/5.0.1/README.md).

## Phase 5.0.1 — Academic Data & Canvas Intelligence

- **Canonical provider store** (`src/domain/provider-*.ts`, IndexedDB `northstar-5-provider-v1`): official Canvas records with field-level provenance and lifecycle, NORTHSTAR personal overlays, conflicts, history, checkpoints and runs. The v1 workspace snapshot is unchanged.
- **Unified projection** (`academic-projection.ts`): every workspace shows local and Canvas records together; Canvas records are read-only and labelled with source and freshness; personal plans are edited separately and never sent to Canvas.
- **Read-only sync engine** (`provider-sync.ts`): sequential, checkpointed pagination, bounded retry with Retry-After, per-scope failure isolation, deletion/archival detection, offline queueing and reconnect reconciliation.
- **BFF** (`server/bff`): OAuth 2.0, sealed tokens, CSRF defences, exact GET allowlist, signed cursors, redacted logs; the NSX-027 gate keeps real Canvas closed until the written authorization is recorded. **Simulated provider** (`server/fixtures`) for development and tests — never Canvas.
- Run with the simulated provider: `npm run dev:simulated` (or `npm run preview:simulated` after a build). Real Canvas: `docs/5.0.1/CANVAS-AUTHORIZATION-PROCEDURE.md`.
- Network rule: the app's only network module is `src/domain/provider-transport.ts`, which may call only relative `/api/northstar/v1` paths (architecture guard).

> The 5.0.0 feature list below is kept as written; where it mentions an "unconfigured Canvas adapter" or a "local turn-in simulation", those were superseded (NS-SCOPE-001 in 5.0.0; the adapter was retired in 5.0.1).

The NORTHSTAR 5.0 client lives in `apps/web/`, isolated from the legacy root application and Canvas Worker.

## Implemented foundation

- React 19 + TypeScript + Vite with strict TypeScript settings.
- React Router workspace navigation and Framer Motion route transitions.
- Midnight default and persistent Midnight/Light theme preference, responsive iPad-first shell, and reduced-motion handling.
- Installable PWA manifest, app icon, production service-worker registration, and conservative offline app-shell/static-asset caching; this is not yet full offline synchronization.
- Canonical local academic snapshot with runtime validation, revision tracking, and browser persistence.
- Connected Overview, Assignments, Courses with per-course detail hubs, Calendar, Study Lab flashcard authoring, spaced-repetition review, and course-grounded practice sets, Gradebook progress views, course-linked Resources library, and a local Writing Review workspace.
- Courses workspace supports local course creation and metadata editing with active-term assignment, unique course-code validation and preservation of linked academic records. Seeded courses carry demo-origin metadata; newly created or edited courses are marked NORTHSTAR-origin with update timestamps.
- Resource create/edit/delete, course filtering, personal notes, references, and HTTPS-only external links. Resource records share the same versioned academic snapshot and revision counter as assignments.
- Calendar events for classes, study blocks, reminders and personal time, distinct from assignment deadlines, with course/assignment links and local event management.
- Explicit grade records with graded/pending/missing/excused states, optional assignment links, feedback, points-based summaries, and no inferred numeric scores from assignment status.
- Study Lab four-mode Answer/Learn/Practice/Review workspace, 12 course-grounded practice questions (three per course), 5/10/15-minute countdown sessions, course/question navigation, immediate local answer and flag autosave, reload resume, time-expiry submission, score calculation, and per-question explanations.
- Learn mode builds a course-scoped study guide from saved practice concepts, flashcards, resources and open assignments, with plain-text export; the guide is deterministic local assembly, not AI-generated content.
- Study Lab flashcard create/delete, course association, prompt/answer reveal, Again/Hard/Good/Easy recall ratings, and next-review scheduling using an ease/interval model.
- Review Center saved-draft create/resume/update/delete, optional assignment association, local word/sentence/repetition/citation-marker checks, and draft preservation when a linked assignment is removed.
- Assignment create, edit, delete, search, course/status filters, due-date/priority/recent-update sorting, priority, notes, due dates, estimates, linked writing drafts, and a confirmation-gated local turn-in simulation with explicit no-Canvas messaging.
- Dedicated assignment detail route with course, due date, priority, personal notes, linked drafts/events/grades, local status control, direct edit and writing-workspace actions; global search opens the selected assignment directly.
- Assignment Detail supports local file attachments stored in IndexedDB (25 MB per file), download and removal. Binary attachments are not included in JSON backups and are not uploaded to Canvas.
- Installable PWA shell with versioned service-worker caching for the app shell and same-origin static assets, network-first navigation fallback, and live online/offline status; remote sync is not included.
- Storage-unavailable fallback that keeps the current session usable and surfaces a warning.
- Validated academic backup export/import for the complete local snapshot, including calendar events, grade records, resources, study cards and writing drafts; restore requires confirmation and rejects malformed or unknown-version backups.
- Provider-free AI Workspace simulation with co-pilot on/off, standing-by state, simulated request preparation, notification feed and local context preview; no provider call is made.
- Typed AcademicAssistantService simulation boundary for future provider integration; current service only prepares labeled placeholders from local aggregate context and explicitly reports no provider connection.
- Typed CanvasAdapter contract with an unconfigured implementation and Settings-linked readiness workspace; all reads/writes are blocked, no institution data is requested, and no Canvas connection is claimed.
- Illustrative demo records only; no Canvas, institution, or AI provider is connected.

## Requirements

- Node.js 20.19 or newer
- npm 11.6.2 or newer (qualification workflow pins npm 11.6.2)

## Local development

From this directory:

```bash
npm ci
npm run dev
```

Check types and create a production build:

```bash
npm run typecheck
npm run test
npm run build
npm run preview
```

Run the browser qualification suite locally (the runner is installed temporarily and is not part of the application runtime dependency graph):

```bash
npm install --no-save --package-lock=false @playwright/test@1.56.1
npx playwright install chromium
npm run build
npx playwright test
```

The academic repository unit tests cover snapshot validation, assignment create/update/status/delete behavior, resource lifecycle/HTTPS validation, spaced-repetition scheduling, timed practice start/resume/autosave/flag/score/time-limit behavior and seeded question-bank integrity, saved writing-draft lifecycle, calendar-event/grade-record integrity, and full backup round-trip. The development-branch GitHub Actions workflow runs typecheck, production dependency audit, a full development-dependency advisory report, domain tests, and production build on pushes and pull requests; it does not deploy the application. The current dependency tree reports zero advisories in the latest successful run. The committed `package-lock.json` pins the dependency tree; the development-branch qualification workflow installs with `npm ci` and does not mutate the repository. The CI workflow also runs ten Playwright browser journeys against the production preview. Manual screen-reader, assistive-technology, physical iPad Safari, and extended offline/recovery qualification remain open.

## Data and integration boundaries

- The academic repository validates parsed browser data before use and rejects invalid records rather than trusting localStorage blindly.
- All assignment mutations increment the snapshot revision and update the shared local snapshot used by workspace projections.
- Local assignment status is a personal workflow overlay, not proof of an official submission or grade.
- Writing drafts and other local records are stored in browser localStorage. They are not encrypted, synchronized, backed up to a server, or sent to an AI provider; users should avoid storing credentials or highly sensitive content.
- Do not import legacy runtime scripts directly.
- Never place Canvas credentials or AI provider secrets in client code.
- Keep provider calls behind typed service interfaces and a future secure server-side boundary.
- Do not treat illustrative dashboard values as real academic records.
- Practice results are local learning feedback only. They do not create Gradebook scores or alter official course results.
- Do not change root production publishing or the Canvas Worker as part of this app foundation.


### Global workspace shell — 2026-11-25

- Top-bar search is an actionable command palette. It supports the keyboard shortcut, cross-workspace lookup, keyboard result navigation and semantic combobox/listbox roles.
- The notification center and badge share tested domain selectors. Items navigate to the corresponding workspace; reminders are derived from local academic records and are not push notifications.
- Tests verify case-insensitive search, result limits, assignments/courses/resources/drafts and alert routing/priority/terminal-state suppression.
