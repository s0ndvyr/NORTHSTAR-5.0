# NORTHSTAR 5.0.5.7 — Canvas data-source integrity: investigation and repair

Trigger: the owner's real preview diagnostic report (5.0.5.7, commit `9b384341`, Worker `northstar-preview`, Canvas host
`nnps.instructure.com`, personal token active, profile 200, sync 50/64 scopes, 61 pages, 1,792 records accepted, 0
rejected; Files 403 `canvas-permission`, Pages 404 `not-found`; one historical `sync.storage` error). Demo records were
still on screen and the topbar still said **LOCAL DEMO DATA**.

The token is valid and was never in question: the profile answered 200 and 1,792 records were accepted.

## 1. Root cause of the demo-data leak

`projectWorkspace` (`apps/web/src/domain/academic-projection.ts`) built every workspace view as
`[...local.courses, ...canvasCourses]`, and the same for assignments, events, grade items and resources. The local
workspace is the **demo workspace** until the owner chooses Settings › Workspace › Start my personal workspace. So every
demo course, assignment, deadline, grade, resource and study card was concatenated beside the real Canvas records. The
demo term also stayed the workspace term whenever Canvas had no *current* term. All screens and dashboard widgets read
this one view, which is why the leak was everywhere.

There is exactly one seed source (`src/domain/demo-data.ts`, used only by `initialSnapshot()` in
`academic-repository.ts`). No widget has its own hardcoded fallback; every demo record on screen came through this merge.

## 2. Root cause of the wrong indicator

`App.tsx` rendered `kind==="demo" ? "LOCAL DEMO DATA" : "PERSONAL WORKSPACE"`, where `kind` came from
`workspaceKind(localSnapshot)`, which is the *local* term's provenance. It never looked at the Canvas connection, the
provider records or the sync result. The dashboard footnote had the same flaw ("Local demo workspace · no Canvas
connection" whenever the connection was not live), and so did the Connections card ("Demo workspace").

## 3. The correction: one source-of-truth policy

New module `apps/web/src/domain/data-source.ts`. It is the only place that decides what is shown and how the source is named.

| Situation | Records in every view | Label |
|---|---|---|
| No provider records, no connection, demo workspace | the demo workspace, unchanged | `LOCAL DEMO DATA` |
| No provider records, no connection, personal workspace | your records | `PERSONAL WORKSPACE` |
| Connected, no record received yet | your own records only; no demo | `CANVAS · NO RECORDS YET` |
| Connected, every scope read | Canvas + your own records; no demo | `CANVAS DATA` |
| Connected, some scope not shared or not read | same | `CANVAS DATA · PARTIAL SYNC` |
| Offline, disconnected or needing reconnection, records cached | cached Canvas + your own; no demo | `CACHED CANVAS DATA` |

(With the simulated provider the word is `SIMULATED PROVIDER` instead of `CANVAS`.)

- **Provenance only.** A local record is hidden when its stored `source` is `"demo"` (or, for version-1 records without
  a source, when the workspace itself is the demo workspace). It is also hidden when it is the student's own record
  attached to a demo course or demo assignment. Nothing is matched by title or date (unit test "filtering is by
  provenance only").
- **Nothing is deleted or rewritten.** The filter runs on the rebuilt, never-persisted view. All writes still go to the
  full stored workspace (`workspace.apply` / the v1 repository), so hidden records are untouched and come back if Canvas
  data is removed. No IndexedDB, D1, browser storage or credential is wiped. No migration.
- **Term.** With provider records, a demo term gives way to the Canvas current term. Otherwise it gives way to the span
  of the Canvas terms of the visible courses, or else a zero-length "no current term", which shows no progress rather
  than invented progress.
- **Label, detail and counts** come from that same decision, plus the network state and per-scope coverage. They appear
  in the topbar badge (`data-source-kind`, with the detail as its title and accessible name), a new **Data shown in
  NORTHSTAR** panel on the Canvas page, the dashboard footnote, the Connections card, and a new **Data shown** row in the
  Developer Console's System Monitor and copied report.
- **Personal data.** The student's own courses, assignments, events, grades, resources, study cards and drafts are kept
  beside Canvas and keep their "Yours" provenance. A personal record that hangs on a demo course is hidden with that
  course and counted ("1 of your own records belongs to a demo course and is hidden with it, also still stored").
  Settings › Workspace (archive the demo, never delete it) is unchanged and remains the way to keep the two apart permanently.

## 4. The 14 failed scopes

A sync reads, per active course, `assignment-groups`, `assignments`, `submissions`, `modules`, each module's
`module-items`, `pages` and `files`, plus the account-wide `profile`, `courses`, `enrollments` and calendar batches. The
report lists exactly two failure classes, both per-course:

- **Files: HTTP 403, Canvas JSON "user not authorized".** Canvas's own permission refusal (Canvas headers present, Canvas
  error body). Genuinely restricted: the school does not give students the Files area of those courses. Correctly
  classified; the address `/api/v1/courses/:id/files` is the documented one.
- **Pages: HTTP 404.** Canvas answers the pages list with 404 when a course has its Pages area turned off ("That page has
  been disabled for this course"). The address `/api/v1/courses/:id/pages` is the documented one and works for the
  other courses in the same run, so it is not misaddressed. It was labelled `not-found` and counted as a *failure*.
  5.0.5.7 now (a) records the fixed evidence key `feature-disabled` when Canvas says the area is disabled (never the
  text itself), and (b) counts a 404 on an area of a course that Canvas still lists as **restricted** ("not shared"),
  not as a failed request.

The split of the 14 between Files and Pages is not in the report. The next diagnostic report's **Data shown** row and
the Canvas page give it per resource ("Not shared by Canvas: Files in N scopes, Pages in M scopes").

No scope, permission or allowlist entry was added. The 12-resource GET-only allowlist is unchanged. Failures were always
isolated per scope; the tests prove that assignments, grades and calendar of a restricted course still arrive, and that no
demo record fills the gap.

## 5. Browser storage: `sync.storage — provider store could not be read or written`

Diagnosis from the code (`src/provider/useProviderStore.ts`, `src/domain/provider-persistence.ts`):

1. **Misattribution.** The sync's catch-all recorded *every* exception as `sync.storage`, and the store turned an
   exception thrown inside an update (application logic) into "The provider store write was aborted". So the event did
   not prove a storage failure.
2. **iPadOS closed connection, not reopened.** iPadOS closes IndexedDB connections of a web app that went to the
   background. The store kept using the closed handle, and the next transaction threw `InvalidStateError`. That one sync
   then failed as "storage", which is consistent with a single historical event followed by a successful sync.
3. **A failed open was cached forever.** A rejected open, for example "blocked by another tab", made every later call
   fail until the page was reloaded.

Fixes: the connection is dropped on `onclose` and on `onversionchange`; a closed connection is reopened once (safe,
because nothing ran yet); a failed open is not cached; an application exception keeps its own identity; and the
diagnostic event is `sync.storage` (with reason `quota`, `unavailable`, `corrupt` or `browser`) only for real storage
failures, else `sync.exception` (error name only). No quota failure was observed. Nothing asks the owner to clear storage.

Reproduced and tested with an in-test IndexedDB (`src/domain/provider-persistence.test.ts`). On the 5.0.5.7 code before
this fix, all four defect cases fail.

## 6. Tests

| Requirement | Unit (`src/domain/data-source.test.ts`) | Browser, iPad Pro 11" 1180×820 (`e2e/data-source.pw.mjs`) |
|---|---|---|
| G1 connecting switches official widgets off demo | G1–G5,G12 test (views + dashboard selectors) | J135 |
| G2–G5 no demo assignments / courses / deadlines / grades | same | J135 (8 screens, by stored provenance) |
| G6 personal records intact and distinguishable | G6 test | J136 |
| G7 partial sync adds no demo | G7–G8 test (`pages-disabled` fixture) | J137 |
| G8 failed optional endpoint does not invalidate the rest | same | J137 |
| G9 cached when offline | G9 test | J138 |
| G10 disconnect does not switch to demo | G10 test | J139 |
| G11 new install keeps demo mode | G11 test | J135 (first half) |
| G12 indicator matches the providers | every test checks label and records together | J135–J140 (badge, Canvas page, dashboard, Developer Console) |

Negative control: with the filter switched off, 6 of the 9 unit tests fail. The other 3 cover cases that do not use it:
no Canvas, a fully read provider, and the provenance helper.

Negative controls in the browser: with the filter switched off, J135–J140 all fail (for example "/ shows demo course
ENG 204"). On the provider-store code before this fix, all 5 store tests fail.

Results on `35bbb77`: 661/661 unit tests (9 data-source, 5 provider-store, 1 new classification test included), and
J135–J140 pass in all three browser builds of `qualify.sh` (default, CSP, O-2 gate closed).

New fixture scenario `pages-disabled`: Canvas answers one course's pages list with 404 "That page has been disabled for
this course", as the owner's school does.

## 7. Bundle budget

The fix measured 884.29 KiB of raw JavaScript against the 880 KiB budget. Removing the unreachable `/ai` and `/settings`
branches of the unknown-route placeholder, deriving resource words instead of keeping a table, and shortening the new
text brought it to 882.23 KiB. The owner approved D-5057-01c (raw JavaScript 890 KiB; every other limit unchanged).

## 8. What still needs the owner

The real-Canvas check of the label, the hidden-demo count and the per-resource coverage on the preview, after a separately
approved preview deployment. Nothing here was verified against the real Canvas yet.
