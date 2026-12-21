# NORTHSTAR 5.0 — Source-Tree and Persistence Inventory Checkpoint

**Review date:** 2026-11-25  
**Review mode:** Static repository inspection only  
**Repository:** `s0ndvyr/NORTHSTAR-2.0`  
**Review ref:** `northstar-5.0.0-phase-0-setup`  
**Underlying source baseline:** The setup branch is based on the previously audited development source. This checkpoint inspects the branch's visible tree; it does not yet prove every file is identical to the earlier audited branch or that every runtime path is reachable.

## 1. Scope and evidence classification

This is an expanded inventory checkpoint, not a completed source audit. Directory listings are direct repository evidence. File-purpose notes are based on names and selected source inspection. A file is not considered unused merely because no consumer has yet been found. No code was executed, tests were not run, and no live browser, Canvas tenant, Cloudflare deployment, or iPad was accessed.

Evidence labels:
- **Observed:** directly present in the reviewed tree or source.
- **Inspected:** selected file contents were read statically.
- **Inferred:** likely responsibility from filename or surrounding references; requires call-site confirmation.
- **Open:** exact behavior, dependencies, storage keys, or runtime reachability still needs exhaustive tracing.

## 2. Repository tree inventory

### Root entries observed
`.github/`, `.gitignore`, `NORTHSTAR-0.4-ENGINEERING-LOG.md`, `README.md`, `STUDENTVUE-INTEGRATION-RESEARCH.md`, `VERSION`, `canvas-bridge/`, `docs/`, `index.html`, `manifest.json`, `native/`, `package.json`, `release.json`, `scripts/`, `styles/`, `tests/`, and `wrangler.jsonc`.

### Runtime scripts observed
| Path | Initial responsibility / evidence | Inventory status |
|---|---|---|
| `scripts/ai.js` | AI/Copilot client workflow | Listed; call sites and data flow open |
| `scripts/app.js` | Main application boot, views and shared UI behavior | Listed; full dependency map open |
| `scripts/assignment-execution.js` | Assignment and resource classification; submission/provider workflow metadata | Inspected; consumers and all branches open |
| `scripts/assignment-room.js` | Assignment deep-link/overlay navigation and PDF/document workspace | Inspected; storage and event call sites open |
| `scripts/canvas-debug.js` | Canvas/bridge diagnostics | Listed; logging/privacy review open |
| `scripts/canvas-sync.js` | Canvas synchronization and academic data refresh | Listed; all endpoints/cursors/call sites open |
| `scripts/document-editor.js` | Document editor and annotation behavior | Listed; full persistence lineage open |
| `scripts/document-export.js` | Document/PDF export | Listed; artifact lineage open |
| `scripts/document-storage.js` | IndexedDB document and draft persistence | Inspected; store schema described below |
| `scripts/external-navigation.js` | Validated top-level provider navigation and return-context guard | Inspected |
| `scripts/grades.js` | Grade calculations and display | Listed; source authority/calculation lineage open |
| `scripts/premium.js` | Premium UI behavior | Listed; consumers and duplicate responsibilities open |
| `scripts/release.js` | Release/version UI behavior | Listed; build/release coupling open |
| `scripts/studentvue.js` | StudentVUE import workflow | Listed; encrypted migration and data lifecycle open |
| `scripts/submissions.js` | Canvas submission payload/transport and receipt verification | Inspected |
| `scripts/vault.js` | Encrypted credential/device vault | Inspected |
| `scripts/workspace.js` | Workspace-level orchestration | Listed; consumers and ownership open |

### Styles observed
- `styles/assignment-room.css`
- `styles/main.css`
- `styles/northstar-premium.css`
- `styles/release-notes.css`

All four are loaded by `index.html`; selector overlap, cascade ownership, token duplication and route-specific dependencies remain to be mapped.

### Tests observed
- `tests/ai.test.mjs`
- `tests/assignment-execution.test.mjs`
- `tests/assignment-room-fallback.test.mjs`
- `tests/boot.test.mjs`
- `tests/bridge.test.mjs`
- `tests/canvas-sync.test.mjs`
- `tests/debug.test.mjs`
- `tests/document-editor.test.mjs`
- `tests/document-export.test.mjs`
- `tests/document-storage.test.mjs`
- `tests/external-navigation.test.mjs`
- `tests/grades.test.mjs`
- `tests/phase3-integration.test.mjs`
- `tests/phase4-completion.test.mjs`
- `tests/release.test.mjs`
- `tests/studentvue.test.mjs`
- `tests/submissions.test.mjs`
- `tests/workspace.test.mjs`

These filenames identify existing regression assets only. They were not executed during this review.

### Other observed paths
- `.github/workflows/` — workflow directory observed; workflow files and triggers still to enumerate.
- `canvas-bridge/worker.js` — single Worker source file observed.
- `docs/PHASE3-ASSIGNMENT-ARCHITECTURE.md`, `docs/PHASE4-CAPABILITY-AND-ACCEPTANCE.md`, and `docs/5.0.0/` — planning/acceptance documentation.
- `native/ios/NorthstarSecureContentPresenter.swift` and `native/ios/README.md` — native iOS secure-content presentation path.
- `index.html` — monolithic HTML shell, navigation/views and ordered script/style loading.
- `manifest.json` — PWA install metadata.
- `package.json` — npm scripts and development dependencies.
- `release.json` and `VERSION` — release metadata.
- `wrangler.jsonc` — Cloudflare Wrangler configuration pointing to `canvas-bridge/worker.js`.
- `STUDENTVUE-INTEGRATION-RESEARCH.md` and `NORTHSTAR-0.4-ENGINEERING-LOG.md` — historical integration and engineering evidence; unique decisions and links must be reconciled before archival.

## 3. Persistence systems directly observed

### IndexedDB database: `northstar-secure-vault`
Inspected in `scripts/vault.js`.
- Database version: `1`.
- Object store: `secrets`.
- The store is created on upgrade if absent.
- A non-extractable AES-GCM-256 device key is stored under the key `__device_key__`.
- Named values are JSON-serialized, encrypted with AES-GCM and a fresh 12-byte IV, then stored as `{ iv, cipher }`.
- API exposed as `NorthstarVault.get/set/remove`.
- README evidence describes optional remembered Canvas/Gemini credentials. Exact logical key names, callers, deletion behavior, migration paths and secret scope still need full call-site enumeration.
- Security limitation explicitly noted in source: encryption at rest is not protection against same-origin XSS or malicious same-origin scripts.

### IndexedDB database: `northstar-document-studio`
Inspected in `scripts/document-storage.js`.
- Database version: `1`.
- Object stores: `documents` and `drafts`, both keyed by `key`.
- `documents` stores PDF source bytes, identity, filename, content type, size and update time.
- `drafts` stores annotation data, page, scale, identity and update time.
- Source PDF validation requires a PDF header and enforces a 100 MB per-document limit in this module.
- API includes document/draft read, save and delete operations; database close and error-state reporting.
- Assignment-room uses versioned key families including `northstar_pdf_markup_v2_<assignment>_<file>`, a v1 compatibility key, and a corresponding `_pdf_identity_v1_` key. Exact read/write/migration/cleanup paths require full call-site tracing.

### Browser storage: sessionStorage and localStorage
The README states quiz-attempt validation details are held in `sessionStorage` for the current tab session and are not stored in localStorage or the long-lived credential vault. On session loss, the existing Canvas attempt is the safe fallback; NORTHSTAR must not create a duplicate attempt.
The assignment-room source writes PDF identity metadata to `localStorage` and includes legacy PDF markup compatibility keys. README also describes earlier StudentVUE localStorage imports being migrated into the encrypted vault and removed from plaintext storage. Exact key inventory, current reachability, migration idempotency, and cleanup confirmation remain open.

### Storage inventory still required
A repository-wide literal and dynamic-key audit must enumerate every:
- `localStorage` get/set/remove/clear and property access;
- `sessionStorage` get/set/remove/clear and property access;
- IndexedDB open, upgrade, object-store creation, transaction, cursor, index, delete and version-change call;
- key prefix, schema version, migration, fallback, export, import, purge and recovery path;
- reader/writer pair, owning module, data class, sensitivity, retention and deletion trigger.

Dynamic keys must be derived from call sites, not guessed from string search alone. The inventory must include test fixtures and historical compatibility readers.

## 4. Initial architecture and preservation observations

- `index.html` loads four stylesheets and a sequence of classic scripts; script order is a runtime dependency and must be captured before modularization.
- The Canvas bridge is configured with a specific allowed frontend origin and Canvas origin, exposes no-store/CORS headers, and states an invariant that it fetches Canvas API JSON rather than file-storage bytes.
- `scripts/submissions.js` documents no automatic retries, no submission persistence/logging in its transport path, and an ambiguous-outcome warning that directs the user to verify Canvas before retrying.
- `scripts/external-navigation.js` requires HTTPS, rejects embedded URL credentials, and requires saved return context before provider navigation.
- `scripts/assignment-room.js` owns assignment hash routing, browser-history restoration, overlay lifecycle, and PDF identity/draft recovery paths.
- Native iOS source and documentation must be included in the preservation map; a web-only inventory would omit secure top-level Canvas/LTI handoff behavior.
- Package metadata observed in the reviewed branch: `0.4.32`; release metadata is separate and must be reconciled before any future build/release plan.

## 5. Unresolved inventory work and next evidence passes

1. Reconcile this setup-branch tree with the exact audited migration-source commit and all intervening development commits. Record added, modified, renamed and removed paths.
2. Enumerate all `.github/workflows` files, workflow triggers, permissions, artifacts, deployment targets and branch conditions.
3. Read every script and map imports, globals, exported namespaces, DOM IDs, events, callbacks, fetch calls and cross-module consumers.
4. Enumerate all browser storage keys and both IndexedDB schemas with read/write/delete call sites and data-class classification.
5. Extract the complete Worker route matrix: method, path pattern, query/body constraints, authorization handling, upstream method/path, response handling, error status and test coverage.
6. Inventory Canvas endpoints and OAuth/token/bridge flows separately from current official Canvas documentation research and separately from target-tenant verification.
7. Inventory CDN/external script and stylesheet imports, package dependencies, font/icon sources and PDF.js loading/version behavior.
8. Map document/file workflows from Canvas metadata through fetch, local storage, annotation, export, upload and provider submission.
9. Map StudentVUE import/clear/migration paths, grade provenance and duplicate detection.
10. Map PWA cache/service-worker behavior, install/update flow, offline navigation, cache purge and deployment invalidation. No service-worker registration was confirmed in the inspected files; this remains an explicit search task, not a claim of absence.
11. Build source-to-canonical-target mapping, capability parity scenarios, backup/restore plan, rollback conditions and retirement gates.
12. Reconcile every finding to requirements and risks; mark unknowns as open rather than absent.

## 6. Planning disposition

This checkpoint expands the observed source-tree and persistence inventory and identifies two IndexedDB databases with three object stores in total, plus browser-storage key families requiring exhaustive tracing. It does not claim the full source inventory, storage inventory, Worker route catalogue, Canvas endpoint research or migration map is complete.

**No application source files were modified. No dependencies were installed. No tests or builds were run. No Canvas tenant, Cloudflare Worker, browser runtime or iPad was accessed. Application implementation remains unauthorized.**


## 7. Current-state addendum — 2026-11-25

The statement in Section 6 that no application files had been modified, no tests/builds had been run and application implementation remained unauthorized was accurate for the Phase 0 inventory checkpoint. It is historical and must not be read as the current development-branch state.

A later separate owner authorization permits bounded local/demo implementation and development-branch CI/build/test work; see the [Implementation Readiness and Transition Plan](IMPLEMENTATION-READINESS-AND-TRANSITION-PLAN.md), [Requirements Traceability](REQUIREMENTS-TRACEABILITY.md) and [Authorized Execution Plan and Evidence Register](EXECUTION-PLAN-AND-EVIDENCE-REGISTER.md).

The inventory itself remains an initial checkpoint, not a complete dependency/persistence map. The audited legacy Worker remains present in the development branch and is byte-identical to the stabilization branch at the inspected SHA. Its write routes and the old document-editor/submission source remain preserved pending NSX-028 owner disposition. No Worker deployment state is asserted.


## 8. Persistence and lifecycle evidence pass — 2026-11-25

This section records mechanisms identified by source inspection. It is not yet a complete call-site/consumer graph or a tested retention policy.

### 8.1 NORTHSTAR 5.0 `apps/web/` persistence

| Mechanism | Database/key | Data | Read/write behavior | Current limitations / follow-up |
|---|---|---|---|---|
| Browser localStorage | `northstar-5-academic-demo-v1` | Canonical local snapshot: term, courses, assignments, resources, flashcards, writing drafts, events, grade items and artifact metadata | `loadAcademicSnapshot` reads/validates and synchronously seeds the first snapshot when no record exists; `saveAcademicSnapshot` writes on app state changes; JSON schema version 1 | Plaintext, device/browser scoped, no cloud sync; deterministic local-day demo seed prevents cross-tab initialization conflicts; invalid/incompatible raw snapshots are preserved rather than overwritten; quota/serialization failure keeps current session state but cannot guarantee reload recovery |
| Browser localStorage | `northstar-5-academic-conflicts-v1` | Competing local/persisted snapshots, detection timestamp and conflict ID | `saveAcademicSnapshot` preserves both sides when persisted revision is same/newer; max 10 conflict records; explicit export/clear | Conflict bundle excludes IndexedDB file bytes; it now includes separate local/saved attachment metadata manifests and does not clear automatically. User must acknowledge saving the bundle and any needed files; browser download completion is not proof of durable user storage |
| Browser localStorage | `northstar-5-academic-recovery-v1` | Byte-for-byte archived copies of stored academic data that could not be loaded (WC-09): `{ id, archivedAt, reason, raw }[]` | `archiveUnreadableStoredData` before any forced replace or start-fresh; listed, downloaded and removed (explicit confirmation) in Settings `StorageHealthPanel` | Never removed automatically; protects attachment IDs it names from cleanup. Added `148ae8d`; recorded here 2026-11-27 after `check-architecture.mjs` found it missing |
| Browser localStorage | `northstar-theme` | `midnight` / `light` theme | App reads at startup and writes on theme change | Non-critical preference; no cross-device sync |
| IndexedDB | `northstar-5-assignment-artifacts`, v1, store `files` | Blob, file name, MIME type, byte size and added timestamp | Save/read/delete through `assignment-artifact-storage.ts`; max 25 MB per file; metadata reference is stored in local snapshot | Blob data is not encrypted; no total-quota policy; JSON backups/conflict bundles exclude bytes; failed metadata/blob ordering can leave orphaned blobs or stale references |
| Cache Storage / service worker | `northstar-shell-` + build ID (one cache per deployment; build ID from `sw.js?v=`, e.g. `northstar-shell-5.0.0-e17c252-20261129053700`; before 2026-11-29 the constant `northstar-shell-v5.0.0`) | `./`, `index.html`, manifest, app icon and same-origin static script/style/image/font assets | Install precaches shell; navigation is network-first with cached index fallback; static assets cache-first; only same-origin GET is handled; older `northstar-shell-*` caches removed on activation | This is shell/static-asset offline support, not provider data sync or an offline mutation queue; no external/API responses are cached |

**Observed code paths:**
- `academic-repository.ts`: `ACADEMIC_STORAGE_KEY`, `ACADEMIC_CONFLICTS_KEY`, schema validation, revision comparison, two-sided conflict snapshots, backup parse/export.
- `assignment-artifact-storage.ts`: IndexedDB v1 object store `files`, 25 MB per-file cap, transaction completion/error/abort handling.
- `App.tsx`: theme persistence; snapshot autosave; cross-tab `storage` listener; attach/download/delete/reset/import; conflict export, attachment metadata manifest, explicit save acknowledgement and reload.
- `main.tsx` registers the service worker in production as `sw.js?v=<build id>` (`serviceWorkerBuildId`), so each deployment installs a new worker; `public/sw.js` only caches the app shell/static assets, and its activate step deletes every older `northstar-shell-*` cache.

**Important backup semantics:** `createAcademicBackup` explicitly sets `artifacts: []`; binary attachment bytes live separately in IndexedDB and are not exported. `parseAcademicBackup` restores with no artifact references. The Settings UI warns that attachments must be downloaded separately. Conflict bundles use the JSON backup helper for both snapshots and add a separate local/saved attachment metadata manifest; binary bytes remain excluded. No separate portable attachment archive exists yet.

**Observed recovery risks requiring NSX-005/012/016/022 work:**
1. Import/reset/delete flows remove IndexedDB blobs and change snapshot metadata through separate stores; there is no cross-store transaction. Failure ordering can produce orphaned blobs or metadata pointing to missing bytes.
2. Attach flow stores the Blob before snapshot metadata is saved; a failed snapshot save can orphan a Blob.
3. Delete/reset/import use `Promise.allSettled`; failures are surfaced in some UI messages, but there is no orphan scanner/reconciliation report.
4. Conflict export now leaves conflict records intact after initiating a download and requires a separate explicit user acknowledgement before clearing; the acknowledgement is user-attested, not proof the browser saved the file. The bundle includes attachment metadata but not binary bytes; files must be downloaded separately.
5. Binary files are not encrypted at rest. The academic snapshot and writing drafts are plaintext localStorage. Threat model and user-facing disclosure remain open.
6. Per-file limit is 25 MB, but total storage quota, persistence permission, eviction behavior and Safari-specific failure modes are not measured.
7. Static shell offline behavior is tested in Chromium; physical iPad Safari storage and PWA lifecycle remain unverified.

### 8.2 Legacy 4.4.x persistence mechanisms

| Mechanism | Key/database | Data and lifecycle | Evidence / limitation |
|---|---|---|---|
| localStorage JSON helper | `northstar_notes_v2` | Personal notes; read/write via `store.get/set` | `scripts/premium.js` |
| localStorage JSON helper | `northstar_periods_v1` | Academic period definitions | `scripts/premium.js` |
| localStorage JSON helper | `northstar_hidden_assignments_v1` | Hidden assignment IDs | `scripts/premium.js` |
| localStorage JSON helper | `northstar_gemini_model_v1` | Selected Gemini model | `scripts/premium.js` |
| localStorage JSON helper | `northstar_ignored_courses_v1` | Ignored course IDs | `scripts/premium.js` |
| localStorage JSON helper | `northstar_ledger_period_v1` | Selected grade-ledger period | `scripts/premium.js` |
| localStorage JSON | `northstar_studentvue_grades_v1` | User-imported StudentVUE CSV/JSON grade records | `scripts/studentvue.js`; no StudentVUE API is used |
| localStorage | `northstar-last-seen-release` | Last-seen release marker | `scripts/release.js` |
| sessionStorage | `northstar_canvas_session`, `northstar_gemini_session`, `northstar_gemini_model` | Tab/session-only credential/model migration values; removed after vault hydration | `scripts/premium.js`; old plaintext `canvas_token` and `canvas_base` are removed at boot |
| localStorage, scoped | `northstar_[preview_]draft_{localAssignmentId}` | Assignment response draft | `scripts/premium.js`; preview prefix separates preview data |
| localStorage, scoped | `northstar_[preview_]discussion_draft_v1_{courseId}_{topicId}_{slot}` | Initial/reply/edit discussion drafts | `scripts/premium.js`; slots include initial, reply ID and edit ID |
| localStorage, scoped | `northstar_[preview_]discussion_uncertain_v1_{courseId}_{topicId}` | Ambiguous discussion write marker pending provider read-back | `scripts/premium.js`; no blind retry while marker exists |
| localStorage, scoped | `northstar_[preview_]canvas_staged_uploads_v1_{courseId}_{assignmentId}_{localAssignmentId}` | Staged Canvas file IDs and metadata; expiry timestamp is validated and defaults to seven days when persisted | `scripts/premium.js`; not the binary file store |
| localStorage, scoped | `northstar_[preview_]canvas_submission_uncertain_v1_{canvasAssignmentId}_{localAssignmentId}` | Ambiguous assignment submission marker | `scripts/premium.js`; blocks repeat submission until reconciled |
| localStorage, scoped | `northstar_[preview_]external_return_v2` | Course/assignment IDs, provider label, launch time, return hash and last submission/sync state | `scripts/premium.js`; does not store launch URL or credentials |
| localStorage, scoped | `northstar_[preview_]pdf_markup_v2_{assignmentId}_{fileId}`, matching `_pdf_identity_v1`; legacy `_pdf_markup_v1` | PDF annotations and attachment identity fallback/migration | `scripts/assignment-room.js`; IndexedDB is primary for source PDF bytes and drafts |
| IndexedDB | `northstar-secure-vault`, v1, store `secrets` | Non-extractable AES-GCM device key at `__device_key__`; encrypted `canvas-credentials`, `gemini-api-key`, and cached `canvas-snapshot` | `scripts/vault.js`, `scripts/premium.js`, `scripts/app.js`; protects against casual at-rest inspection, not XSS/same-origin malicious script |
| IndexedDB | `northstar-document-studio`, v1, stores `documents`, `drafts` | Immutable source PDF bytes (max 100 MB, PDF header checked) separate from mutable annotation drafts/page/scale/identity | `scripts/document-storage.js`; no retention/eviction policy or cross-device backup is defined |

The legacy upload/discussion/quiz/session keys are associated with excluded legacy workflows. They are preserved in source and local data until a separate legacy disposition is approved; they are not target 5.0 data contracts.

### 8.3 Release and deployment evidence separation

The current development-branch `release.json` is still a 4.4.8.3.1 release manifest (package 0.4.32, dated 2026-11-24). It records:
- Pages preview deployed as NORTHSTAR 4.4.8.3.1 / package 0.4.32 by run 45410896624;
- production remains recorded as NORTHSTAR 4.4.7.5 / package 0.4.19;
- Canvas Worker 0.4.22 recorded as deployed from source SHA `97e3c9ea80698753a9aa365015aa12d20469a3c3`, with a recorded HTTP version-header smoke check and Cloudflare Version ID `f06f5377-632b-44c9-b647-dcfca3166f54`.

These are repository release-manifest claims, not a live deployment recheck in this work session. The development branch workflow inventory contains the legacy Pages/Worker deployment workflows and a separate `northstar-web-qualification.yml`; no 5.0-specific Pages/production deployment workflow or 5.0 release entry was found. The new `apps/web/` app is therefore treated as development/qualification-only, not deployed.



### 8.4 Cross-tab initialization correction — 2026-11-26

The first automated concurrent-edit run exposed a real initialization race: the demo dataset used millisecond-varying `new Date()` timestamps, so two tabs opened with no saved snapshot could create different revision-1 seeds. The second seed was incorrectly treated as a competing edit, which then prevented subsequent writes while the conflict remained.

The development branch now:
- normalizes demo seed timestamps to local noon so tabs opened on the same local day generate identical seed content;
- synchronously persists the initial snapshot inside `loadAcademicSnapshot` before React mounts, so later tabs normally read the same stored snapshot;
- returns a valid persisted snapshot without injecting default empty arrays, preserving its serialized shape and avoiding false conflicts on reload;
- refuses to overwrite an existing malformed or incompatible snapshot during normal saves; explicit backup restore remains a separate forced operation;
- adds a unit test for deterministic initial seed content and an E2E persistence wait in the two-tab scenario.

Source commits: `ffcb6d83a95a5a5eda9af48c5e04c60afc4a6e78`, `a3ab1f75bf92a64eb9c4691be2139f45fea0f9e6`, `3a87cca28c06760a622c22a85dfe3b24a920adc8`, `67c6403e8c83b7b3a58a2d71bfa09a01873bb2d0`. The cross-tab initialization fix passed run 45743400167 (13 Playwright journeys). The subsequent conflict-export acknowledgement and attachment-manifest fix passed run 45744014664 (17 workflow steps, 50 domain tests, 13 Playwright journeys). Binary attachment archive/restore and broader quota/corruption/interrupted-write recovery remain open.




## 9. Repository-wide storage call-site reconciliation — 2026-11-26

This pass inspected legacy runtime scripts, the Canvas Worker, native iOS source, the new 5.0 app, service-worker source and selected regression tests. The development tree now contains 112 tracked files. This is a broad literal call-site inventory; dynamically generated keys and every consumer/cleanup path still require a final source-to-source graph.

### 9.1 New NORTHSTAR 5.0 storage

| Store | Exact key/database | Direct source call sites | Data / lifecycle |
|---|---|---|---|
| localStorage | `northstar-5-academic-demo-v1` | `apps/web/src/domain/academic-repository.ts` load/seed/save | Local academic snapshot and all app-owned entities; schema v1; plaintext |
| localStorage | `northstar-5-academic-conflicts-v1` | `academic-repository.ts` load/preserve/clear; `App.tsx` export/acknowledge | Two-sided conflict snapshots; capped at 10; conflict records remain until explicit user acknowledgement |
| localStorage | `northstar-5-academic-recovery-v1` | `academic-repository.ts` archive/load/remove; `artifact-audit.ts` read-only protection scan; `StorageHealthPanel.tsx` via repository | Archived unreadable data; plaintext; user-removed only |
| localStorage | `northstar-theme` | `App.tsx` startup/theme update | Theme preference |
| IndexedDB | `northstar-5-assignment-artifacts`, v1, store `files` | `assignment-artifact-storage.ts` open/upgrade/get/put/delete | Binary Blob files and metadata; 25 MB per-file cap; no portable backup or total quota policy |
| Cache Storage | `northstar-shell-` + build ID (was `northstar-shell-v5.0.0`) | `apps/web/public/sw.js`; registration in `apps/web/src/main.tsx` | Same-origin app shell/static assets only; no academic data or provider responses |

The HTTPS-only external link helper/test (`external-links.ts`, `external-links.test.ts`) has no persistence behavior.

### 9.2 Legacy localStorage keys and dynamic key families

| Key / family | Source call sites | Purpose / lifecycle |
|---|---|---|
| `northstar_settings_v1` | `scripts/app.js:410,420` | Main app settings object |
| `northstar_notes_v2` | `scripts/premium.js:22,1828–1831` | User notes; create/update/delete |
| `northstar_periods_v1` | `scripts/premium.js:23,1931` | Academic/marking periods |
| `northstar_hidden_assignments_v1` | `scripts/premium.js:434,440` | Local assignment visibility preference |
| `northstar_gemini_model_v1` | `scripts/premium.js:1978–1979` | Preferred AI model (not the API key) |
| `northstar_ignored_courses_v1` | `scripts/premium.js` | Ignored course IDs |
| `northstar_ledger_period_v1` | `scripts/premium.js:2268,2417` | Grade-ledger period selection |
| `northstar_studentvue_grades_v1` | `scripts/studentvue.js:6,81,85,100` | Legacy plaintext imported grades; migrated into vault key `studentvue-grades` by `premium.js:2500–2545` |
| `northstar-last-seen-release` | `scripts/release.js:111` | Last-seen release marker |
| `northstar_[preview_]draft_{localAssignmentId}` | `scripts/premium.js:968–969,1026,1035` | Assignment response draft; preview namespace is separate |
| `northstar_[preview_]discussion_draft_v1_{courseId}_{topicId}_{slot}` | `scripts/premium.js:977,1026,1035` and discussion handlers | Initial/reply/edit discussion draft slots |
| `northstar_[preview_]discussion_uncertain_v1_{courseId}_{topicId}` | `scripts/premium.js:990,994,1054,1077,1080,1091,1095` | Ambiguous discussion-write marker; blocks blind retry until provider read-back |
| `northstar_[preview_]canvas_staged_uploads_v1_{courseId}_{assignmentId}_{localAssignmentId}` | `scripts/premium.js:1584,1590,1597` | Staged upload IDs/metadata/expiry only; binary bytes are not stored in this key |
| `northstar_[preview_]canvas_submission_uncertain_v1_{canvasAssignmentId}_{localAssignmentId}` | `scripts/premium.js:1603,1608,1613` | Ambiguous submission marker; blocks repeat submission pending reconciliation |
| `northstar_[preview_]external_return_v2` | `scripts/premium.js:2215,2220,2226` | Provider return context; assignment/course IDs and sync/submission state; not launch URL or credentials |
| `northstar_[preview_]pdf_markup_v2_{assignmentId}_{fileId}` and `_pdf_identity_v1` | `scripts/assignment-room.js:92,169–171,830` | PDF annotation fallback and file identity; IndexedDB is primary for PDF bytes/drafts |
| Legacy plaintext credential keys `canvas_token`, `canvas_base` | `scripts/premium.js:18–20` | Removed at boot before vault hydration; no longer intended as persistent stores |

### 9.3 Legacy sessionStorage and encrypted vault

**sessionStorage keys:**
- `northstar_canvas_session`, `northstar_gemini_session`, `northstar_gemini_model`: one-time migration/hydration values removed after vault hydration (`scripts/premium.js:50–55`).
- `northstar_[preview_]active_quiz_v1_{canvasCourseId}_{quizId}`: current-tab Canvas quiz attempt ID, attempt number, validation token, access code, start time and flagged question IDs (`scripts/premium.js:543–545`). This belongs only to the preserved legacy quiz workflow and is excluded from the new 5.0 target.

**Encrypted vault:**
- Database: `northstar-secure-vault`, version 1, object store `secrets`.
- Device key: `__device_key__`, non-extractable AES-GCM-256 key.
- Named encrypted values observed at call sites: `canvas-credentials`, `gemini-api-key`, `canvas-snapshot`, `studentvue-grades`.
- Core implementation: `scripts/vault.js:12–55`; callers include `scripts/premium.js` and `scripts/app.js`.
- Encryption-at-rest does not protect against XSS or malicious same-origin scripts. Credential custody is legacy-only and is not used by the new 5.0 app.

### 9.4 Other persistence boundaries and regression evidence

- `northstar-document-studio`, IndexedDB v1, stores `documents` and `drafts`: source PDF bytes and editable annotation drafts are separate; opened by `scripts/document-storage.js`, consumed by `scripts/assignment-room.js`.
- Native iOS source uses a persistent `WKWebView` for Canvas-generated session-token URLs and LTI launches. `NorthstarSecureContentPresenter.swift` validates message origin protocol/host/port before handling trusted-dashboard messages. The native README explicitly prohibits storing session URLs in localStorage, logs, analytics or assignment drafts. No Keychain implementation was found in the inspected Swift file.
- The new app's storage event listener coordinates cross-tab local snapshot changes; no `BroadcastChannel` usage was found in the inspected app/runtime source.
- Regression tests: `tests/boot.test.mjs` mocks vault migration and checks local period/hidden-course/session/StudentVUE behavior; `tests/document-storage.test.mjs` uses fake IndexedDB and tests quota/interruption/fallback; `tests/phase3-integration.test.mjs` asserts upload staging does not persist raw file bytes; `tests/assignment-room-fallback.test.mjs` asserts signed URLs are not persisted; `tests/release.test.mjs` checks IndexedDB store separation and diagnostics.
- No `localStorage.clear()`, `sessionStorage.clear()`, cookie persistence, or BroadcastChannel use was found in the inspected runtime set. This is a search result, not proof across uninspected dynamic code.

### 9.5 Remaining source-to-source closure work

1. Resolve each dynamic key helper to every writer, reader, expiry, retry, clear, import, export and migration path; especially the discussion/submit/quiz keys that remain legacy-only.
2. Complete the source graph from `scripts/app.js` boot order through `premium.js`, `canvas-sync.js`, `submissions.js`, Worker routes and tests.
3. Verify native iOS session handoff and persistence behavior against the actual Xcode project/build settings; the repository contains source and README only.
4. Verify actual deployed Worker/Pages state separately from `release.json`; no live environment was checked.
5. Complete Safari quota, IndexedDB transaction-abort, app termination, storage eviction, conflict recovery and attachment restore tests.
6. Reconcile every key and database to the canonical data class, retention, user export, deletion and revocation requirements. Until then, NSX-005/012/015/016 remain partial.

## 5.0 app persistence lifecycle — call-site level (NS-DATA-006 / NS-MIG-004, 2026-11-27)

Every function in `apps/web/src` that reads, writes or deletes browser persistence. `npm run check:architecture` fails if a function that touches storage in a persistence-owner module is missing from this table, or if a module outside the owners touches storage.

| Store / key | Readers | Writers | Deleters | Expiry / retention |
|---|---|---|---|---|
| localStorage `northstar-5-academic-demo-v1` | `loadAcademicSnapshotResult`, `getUnreadableStoredData`, `isPersistedSnapshot`, `saveAcademicSnapshot` (revision and conflict check) | `saveAcademicSnapshot` (newer revision, or forced after archive-first), `loadAcademicSnapshotResult` (first-run seed only when no key exists), `startFreshAfterArchiving` | None. Never removed; replaced only after the previous text is archived when unreadable | None. Lives until the browser evicts site data |
| localStorage `northstar-5-academic-conflicts-v1` | `loadAcademicConflicts`, `readConflictEntries`; read-only in `auditStoredArtifacts`, `releaseArtifactBytes` (attachment protection) | `preserveSnapshotConflict` (capped at 10; unreadable entries preserved), `clearAcademicConflict`, `clearAllAcademicConflicts` | `clearAcademicConflict`, `clearAllAcademicConflicts` (only after explicit bundle acknowledgement in the UI) | User-cleared only |
| localStorage `northstar-5-academic-recovery-v1` | `readRecoveryEntries`; read-only in `auditStoredArtifacts`, `releaseArtifactBytes` | `archiveUnreadableStoredData`, `removeAcademicRecoveryEntry` | `removeAcademicRecoveryEntry` (Settings, explicit confirmation) | User-removed only |
| localStorage `northstar-theme` | `App` (initial state) | `App` (theme effect) | None | None |
| localStorage `northstar-5-storage-probe-v1` | — | `isAcademicStorageWritable` (writes "1") | `isAcademicStorageWritable` (removes it immediately) | Transient: exists only for the duration of the probe; checked before attachment bytes are stored (FC-1) |
| IndexedDB `northstar-5-assignment-artifacts` / `files` (opened and upgraded by `openDatabase`) | `readAssignmentArtifactFile`, `listAssignmentArtifactFiles` | `saveAssignmentArtifactFile` (25 MB per file) | `deleteAssignmentArtifactFile`, called only via `releaseArtifactBytes` (after ownership is settled), the attach rollback and Settings cleanup (confirmed, re-audited) | Orphans are reported by Settings, never removed automatically |
| Cache Storage `northstar-shell-*` | `sw.js` fetch handler | `sw.js` install (`precacheShell`: shell plus entry assets), navigation and asset caching | `sw.js` activate (other `northstar-shell-*` caches), `trimAssetCache` (60 non-pinned entries) | Per deployment `CACHE_NAME` |
| BroadcastChannel `northstar-academic-events-v1` | `App` listener | `App` save effect | — | Not persistent (in-memory messages only) |

## 10. Legacy 4.4 persistence lifecycle — call-site level (NS-MIG-004 / NS-DATA-006, 2026-11-29)

**Scope.** Every browser-storage call site in the frozen 4.4 runtime (`scripts/*.js`, `index.html`) and the native iOS shell, traced to its key or database. For each one the table gives the writers, readers, deleters and retention. Line numbers are at `c9ea27f` and have not moved since `71dced0` (the legacy runtime is frozen by NSX-028).

**Enforced.** `docs/5.0.0/tooling/check-legacy-persistence-lifecycle.py` fails in three cases:
- a storage call site is missing from this table;
- a citation points at a line with no storage call;
- a legacy file changed after `71dced0`.

The scan covers localStorage and sessionStorage, `indexedDB.open`, IndexedDB object-store operations, the `store` JSON helper, the `NorthstarVault` API, the document-storage API and `WKWebsiteDataStore`. Nothing here changes a legacy file. Disposition of the data itself (destination, preservation, credentials excluded from any import) is in `LEGACY-CAPABILITY-AND-DATA-MIGRATION-MAP.md` §12.3.

**Helpers** (each call site is the storage operation on behalf of the keys below):
- **`store` (localStorage, JSON):** `scripts/premium.js:12` (get) and `scripts/premium.js:13` (set). It swallows errors; a failed write returns `false`.
- **`NorthstarVault` (IndexedDB `northstar-secure-vault` v1, store `secrets`):**
  - open: `scripts/vault.js:14`;
  - non-extractable AES-GCM device key `__device_key__`: read `scripts/vault.js:32`, created `scripts/vault.js:35`;
  - encrypted values: written `scripts/vault.js:42`, read and decrypted `scripts/vault.js:46`, deleted `scripts/vault.js:54`.
- **Document storage (IndexedDB `northstar-document-studio` v1, stores `documents` and `drafts`):**
  - open: `scripts/document-storage.js:20`;
  - read: `scripts/document-storage.js:42`;
  - write: `scripts/document-storage.js:58`;
  - delete: `scripts/document-storage.js:71`.

| Store | Key or key family | Writers | Readers | Deleters | Retention and notes |
|---|---|---|---|---|---|
| localStorage | `northstar_settings_v1` | `scripts/app.js:420` | `scripts/app.js:410` | none | Indefinite. App settings object |
| localStorage (`store`) | `northstar_notes_v2` | `scripts/premium.js:1828` (create), `scripts/premium.js:1829` (save), `scripts/premium.js:1831` (delete = rewrite without the note) | `scripts/premium.js:22` | none (the key itself is never removed) | Indefinite |
| localStorage (`store`) | `northstar_periods_v1` | `scripts/premium.js:1931` | `scripts/premium.js:23` | none | Indefinite |
| localStorage (`store`) | `northstar_hidden_assignments_v1` | `scripts/premium.js:440` | `scripts/premium.js:434` | none | Indefinite |
| localStorage (`store`) | `northstar_gemini_model_v1` | `scripts/premium.js:1979` | `scripts/premium.js:1978` | none | Indefinite. Model name only, never the API key |
| localStorage (`store`) | `northstar_ignored_courses_v1` | `scripts/premium.js:2495` | `scripts/premium.js:2266` | none | Indefinite |
| localStorage (`store`) | `northstar_ledger_period_v1` | `scripts/premium.js:2417` | `scripts/premium.js:2268` | none | Indefinite |
| localStorage | `canvas_token`, `canvas_base` (old plaintext credentials) | none in the current runtime | `scripts/premium.js:18` (presence check only) | `scripts/premium.js:19`, `scripts/premium.js:20` | Removed at every boot, before vault hydration |
| sessionStorage | `northstar_canvas_session` | none in the current runtime (written by older builds) | `scripts/premium.js:50` | `scripts/premium.js:55`, `scripts/premium.js:2181` | Tab session; migrated into the vault, then removed |
| sessionStorage | `northstar_gemini_session` | none in the current runtime | `scripts/premium.js:51` | `scripts/premium.js:55` | Tab session; migrated into the vault, then removed |
| sessionStorage | `northstar_gemini_model` | none in the current runtime | none | `scripts/premium.js:55` | Removed at boot (leftover from older builds) |
| sessionStorage | `northstar_[preview_]active_quiz_v1_{course}_{quiz}` | `scripts/premium.js:544` (called at `premium.js` 639, 642, 685, 724) | `scripts/premium.js:543` (called at 621) | `scripts/premium.js:545` (called at 628, 793, 829) | Tab session; cleared when the attempt ends. Legacy-only quiz workflow (excluded from 5.0) |
| localStorage | `northstar_[preview_]discussion_draft_v1_{course}_{topic}_{slot}` | `scripts/premium.js:969`, `scripts/premium.js:1035` | `scripts/premium.js:968`, `scripts/premium.js:977`, `scripts/premium.js:1026` | `scripts/premium.js:994` (after an ambiguous post is reconciled), `scripts/premium.js:1080` (after a confirmed post) | Until posted; otherwise indefinite |
| localStorage | `northstar_[preview_]discussion_uncertain_v1_{course}_{topic}` | `scripts/premium.js:1077`, `scripts/premium.js:1091` | `scripts/premium.js:990`, `scripts/premium.js:1054`, `scripts/premium.js:1095` | `scripts/premium.js:994`, `scripts/premium.js:1080` | Until provider read-back reconciles it; blocks blind retry |
| localStorage | `northstar_[preview_]draft_{localAssignmentId}` | `scripts/premium.js:1400` | `scripts/premium.js:1399` | **none** | **Indefinite: never removed**, including after submission |
| localStorage | `northstar_[preview_]canvas_staged_uploads_v1_{course}_{assignment}_{localAssignment}` | `scripts/premium.js:1597` | `scripts/premium.js:1584` | `scripts/premium.js:1590` (when every entry is expired or invalid), `scripts/premium.js:1805` (after submission) | Per-file `expiresAt`, defaulting to 7 days from staging. Expired entries are dropped on read. IDs and metadata only, no bytes |
| localStorage | `northstar_[preview_]canvas_submission_uncertain_v1_{canvasAssignment}_{localAssignment}` | `scripts/premium.js:1608` | `scripts/premium.js:1603` | `scripts/premium.js:1613` | Until reconciled; blocks repeat submission |
| localStorage | `northstar_[preview_]external_return_v2` | `scripts/premium.js:2220` | `scripts/premium.js:2215` | `scripts/premium.js:2226` (once the return is handled) | Until the return is handled. No launch URL or credentials |
| localStorage | `northstar-last-seen-release` | `scripts/release.js:111` | **none in the runtime** | none | Indefinite. **Write-only** marker |
| localStorage | `northstar_studentvue_grades_v1` (legacy plaintext import) | `scripts/studentvue.js:85` (`save`, **no runtime caller**; tests only) | `scripts/studentvue.js:81` (`load`, used by the migration at `premium.js` 2504 and by `forCourse`/`historyForCourse` at 2304 and 2610 when no data is passed) | `scripts/studentvue.js:100` (`remove`, called at `premium.js` 2507, 2537, 2546) | Migrated into the vault value `studentvue-grades`, then removed |
| localStorage | `northstar_[preview_]pdf_markup_v2_{assignment}_{file}` | `scripts/assignment-room.js:169` (compatibility copy) | `scripts/assignment-room.js:830` | none | Indefinite. IndexedDB `drafts` is primary |
| localStorage | `northstar_[preview_]pdf_markup_v1_{assignment}_{file}` (previous format) | none in the current runtime | `scripts/assignment-room.js:830` (fallback) | none | Read-only fallback |
| localStorage | `northstar_[preview_]pdf_identity_v1_{assignment}_{file}` | `scripts/assignment-room.js:92` | **none in the runtime** | none | Indefinite. **Write-only** fallback identity |
| IndexedDB `northstar-document-studio` / `documents` | key = PDF key | `scripts/assignment-room.js:141` (`saveDocument`: PDF header checked, at most 100 MB) | `scripts/assignment-room.js:118` (`getDocument`) | `deleteDocument` exported, **no runtime caller** | **Indefinite: never deleted, no eviction policy** |
| IndexedDB `northstar-document-studio` / `drafts` | key = PDF key | `scripts/assignment-room.js:155` (`saveDraft`, queued) | `scripts/assignment-room.js:119` (`getDraft`) | `deleteDraft` exported, **no runtime caller** | **Indefinite: never deleted** |
| IndexedDB vault | `canvas-credentials` | `scripts/premium.js:36`, `scripts/premium.js:53` (migration) | `scripts/premium.js:45` | `scripts/premium.js:39`, `scripts/premium.js:2180` (sign-out) | Until sign-out. Encrypted at rest; credentials are never imported into 5.0 |
| IndexedDB vault | `gemini-api-key` | `scripts/premium.js:54` (migration), `scripts/premium.js:1974` | `scripts/premium.js:46` | `scripts/premium.js:1975` | Until removed by the user. Encrypted at rest |
| IndexedDB vault | `canvas-snapshot` | `scripts/premium.js:1902`, `scripts/premium.js:1918` | `scripts/premium.js:2209` | none | Replaced on each sync; otherwise indefinite |
| IndexedDB vault | `studentvue-grades` | `scripts/premium.js:2506` (migration from localStorage), `scripts/premium.js:2536` (import merge) | `scripts/premium.js:2500` | `scripts/premium.js:2545` | Until removed by the user |
| Native iOS `WKWebView` | Website data store (cookies, web storage, caches of Canvas and LTI pages) | WebKit, for pages loaded in the secure content view (`native/ios/NorthstarSecureContentPresenter.swift:79` selects `WKWebsiteDataStore.default()`, the persistent store) | WebKit | none by the app | Persistent, managed by iOS/WebKit. The repository has no Xcode project, so this is source evidence only |

**Findings** (recorded; nothing changed, because the 4.4 runtime is frozen):
1. Assignment response drafts and the document-studio PDFs and drafts are never deleted.
2. `northstar-last-seen-release` and the PDF identity fallback are written but never read.
3. The StudentVUE localStorage writer has no runtime caller; the key exists only to be migrated.

These are inputs to the legacy import and retirement decision owned by 5.0.6 (NSX-028), and they change nothing in 5.0.

**§9.5 closure:**
- **Item 1 (dynamic key helpers to every writer, reader, expiry and clear):** done by this table.
- **Item 6 (data class, retention, export and deletion):** done by this table plus legacy map §12.3.
- **Item 2 (source graph):** resolved for persistence. Every storage access in every legacy runtime file is scanned and attributed, so no unscanned path to storage exists in the tracked runtime.
- **Item 3 (native iOS):** inventoried from source. Building against an Xcode project is impossible because the repository has none; on-device behaviour belongs to the D-6 checklists (5.0.6).
- **Item 4 (deployed Worker/Pages state):** not browser persistence. Live environment access is not authorized; it belongs to D-4 (5.0.6).
- **Item 5 (Safari quota, IndexedDB aborts on device, eviction):** deferred to 5.0.6 by D-6. The IndexedDB interruption and quota paths are covered by `tests/document-storage.test.mjs`.

## 11. Phase 5.0.1 additive persistence — provider store, BFF session and provider events (2026-11-29)

Phase 5.0.1 adds persistence; it does not change or migrate any 5.0.0 key (owner decision O-2 keeps the v1 → v2 migration in 5.0.2). `npm run check:architecture` enforces this table for `apps/web/src/domain/provider-persistence.ts` exactly as for the 5.0.0 owners.

| Store / key | Readers | Writers | Deleters | Data class / retention |
|---|---|---|---|---|
| IndexedDB `northstar-5-provider-v1`, v1, stores `meta` (one value, key `state`) and `records` (keyPath `id`), opened and upgraded by `openProviderDatabase` | `transact` (read-only for `load`; inside every read-write transaction for the revision compare-and-swap); `readRawProviderData` (read-only, unvalidated copy for the recovery download when the store cannot be loaded) | `transact` (one read-write transaction over both stores per update: changed records, removed records, meta) | `transact` (records removed from the state); `deleteProviderDatabase` (only after the user confirms "Remove Canvas data from this device") | Classes A/B (overlays, conflicts, queued operations: never evicted), C (official provider snapshot: page bodies, staged pages and old history are evicted first under quota pressure by `evictRebuildableCache`), E (run history: bounded at 30 runs, 400 history entries). Plaintext at rest, like the 5.0.0 stores; no tokens or credentials are ever stored here |
| BroadcastChannel `northstar-provider-events-v1` | `useProviderStore` listener | `useProviderStore` (after each committed update) | — | Not persistent (in-memory messages; consumers re-read IndexedDB) |
| BroadcastChannel `northstar-provider-lease-v1` | `useProviderStore` (answers liveness probes for its own lease) | `isHolderAlive` (probe before waiting for another tab's lease) | — | Not persistent (probe/answer messages only; added 2026-11-30, J48 root cause D2) |
| HTTP cookie `northstar_bff_session` (HttpOnly, SameSite=Lax, Path=/api/northstar, Secure on https) | BFF only (`apps/web/server/bff/handler.ts`); browser code cannot read it and never touches `document.cookie` | BFF on OAuth start/callback | BFF on disconnect (Max-Age=0); server-side expiry after 30 days | Opaque session identifier only. The provider tokens it refers to are sealed (AES-256-GCM) in the BFF's server-side session store, never sent to the browser |

The service worker never caches `/api/` responses (it returns early for that path), so no provider response reaches Cache Storage.

## 12. Phase 5.0.2 persistence — schema version 2, pre-upgrade copies (2026-12-01)

Phase 5.0.2 wires the v1 → v2 workspace upgrade (V1-TO-V2-MIGRATION-SPECIFICATION.md). The **first v2 write over stored v1 data is gated by the owner's written O-2 authorization** (`apps/web/src/domain/data-upgrade-gate.ts`). Until then, every write of `northstar-5-academic-demo-v1` stays schema version 1, exactly as 5.0.1 wrote it. `npm run check:architecture` enforces this table for the new functions.

| Store / key | Readers | Writers | Deleters | Data class / retention |
|---|---|---|---|---|
| localStorage `northstar-5-academic-demo-v1` (schema version 1 or 2) | `loadAcademicSnapshotResult` and `parseStoredSnapshot` (v1 is converted in memory, nothing is written); `storedSchemaVersion`; `getUnreadableStoredData`; `isPersistedSnapshot`; `saveAcademicSnapshotResult` (revision and conflict check) | `saveAcademicSnapshotResult`: v1 text while the gate is closed and the change is lossless; v2 text once stored v2, or after `upgradeStoredWorkspace` succeeded. `upgradeStoredWorkspace`: same-revision v1 → v2 via `runMigration`, archive-first, read-back verified, original restored on failure. `restorePremigrationEntry`: explicit rollback to an exact original copy. Seeding and `startFreshAfterArchiving` write the version `defaultStoredVersion` names | None | Unchanged class: canonical local workspace, plaintext, device scoped |
| localStorage `northstar-5-academic-demo-v1` (5.0.2, owner authorization D-502-01 of 2026-12-01 ET / 2026-12-02 UTC) | `storedV1TextForExport` (exact stored v1 text for the download that must precede an upgrade without an in-browser copy, spec 5.2.2) | `upgradeStoredWorkspace({ exportedOriginal })` only when the stored text equals the downloaded text and the user confirmed | None | The gate is now open in normal builds by the recorded owner authorization; a device upgrades on its first change |
| localStorage `northstar-5-academic-premigration-v1` | `readPremigrationEntries` (list of `{ id, archivedAt, revision, raw }`; `raw` is the exact stored v1 text); `readProtectedText` (attachment protection) | `archivePremigrationText` (append, deduplicated by text, read-back verified), called only from the migration procedure before the first v2 write | `removePremigrationEntry`, only after the user confirms in Settings › Saved data | Pre-upgrade copies (BR-1, BR-2). Never removed automatically; survives reset, import, start-fresh and rollback |
| localStorage `northstar-5-academic-recovery-v1` | as §9 | as §9, plus `preserveReplacedWorkspace` (keeps the workspace an explicit rollback replaces, reason `unsupported-version`) | as §9 | Unchanged format, so 5.0.1 can still read it |
| localStorage `northstar-5-academic-conflicts-v1` | `loadAcademicConflicts` (each side may be v1 or v2; v1 is converted in memory) | `preserveSnapshotConflict` (each side in the stored version when lossless, otherwise v2) | `clearAcademicConflict`, `clearAllAcademicConflicts` (entries this build cannot read are kept) | v1 entries recorded before the upgrade are never rewritten (T-M11) |
| localStorage `northstar-5-archive-restore-journal-v1` (NSX-029) | `readRestoreJournal` (validated by `isRestoreJournal`; classified at start-up by `classifyInterruptedRestore`) | `writeRestoreJournal` (written and read back before any restore byte is stored; updated to `saving-workspace`) | `clearRestoreJournal` (after a restore completes or fails cleanly, or after the user resolves an interrupted one) | Transient operation record: ids of bytes the restore added, ids the replaced workspace used, fingerprint of the restored workspace. Never names a file as protected |
| IndexedDB `northstar-5-assignment-artifacts`, store `files` (5.0.2 additions) | `readAssignmentArtifactBytes` (archive export; restore identity check) | `putAssignmentArtifactRecords` (archive restore: one transaction, `add` only, so an existing file is never overwritten) | unchanged: `deleteAssignmentArtifactFile` through the NSX-029 release rule, or after the user confirms | Unchanged ownership protocol. `readStoredWorkspace` reads the stored workspace text verbatim for the archive |

## 13. Phase 5.0.3 persistence — additive fields only, no new store (2026-12-02)

Phase 5.0.3 (Courses, Calendar & Resources) adds **no new storage key, database, object store or cache**, and **no persisted-data migration**. The persistent-name set checked by `npm run check:architecture` is unchanged (10 names). What changed is the content of two existing stores, additively:

| Store / key | 5.0.3 change | Readers / writers | Compatibility |
|---|---|---|---|
| localStorage `northstar-5-academic-demo-v1` (schema version 1 or 2, unchanged) | Optional fields: course `personalLabel`, `personalGoals`, `personalNotes`, `visibility` (stored only when hidden or archived), `visibilityChangedAt`; event `timeZone`, `allDay`, `startDate`, `endDate`, `activity`, `recurrence`, `exceptions`, `overrides`; resource `resourceType`, `tags`, `assignmentIds`, `topic`; study item `kind`, `sourceRefs`. Each present field is validated (`academic-extensions.ts`); absent fields are always valid | Existing readers and writers (`loadAcademicSnapshotResult`, `saveAcademicSnapshotResult`); new commands `setCourseVisibility`, `editEventOccurrence`, `skipEventOccurrence`, `restoreEventOccurrence` in `academic-repository.ts` | The closed 5.0.2 build (`122d76f`) loads 5.0.3 data in both v1 and v2 form and keeps every 5.0.3 field when it saves (docs/5.0.3/evidence/old-build-compat-result-5.0.3.txt). The v1 downgrade passes these fields through unchanged |
| IndexedDB `northstar-5-provider-v1` (unchanged database and stores) | Overlays may now annotate `page`, `file` and `module-item` records (`resourceType`, `tags`, `confirmedAssignmentIds`, `rejectedAssignmentIds`, `personalNotes`, `bookmarked`); course overlays add `personalGoals`, `visibility`, `visibilityChangedAt`. Sync history now records the previous value of file and page identity fields (`displayName`, `providerUpdatedAt`, `sizeBytes`, `contentType`, `locked`, `hidden`, `lockedForUser`, `published`) — never contents | `applyOverlayOperation` (overlays), `validateOverlayPatch` (per-type allow-list `OVERLAY_ALLOWED_FIELDS`), sync history writer | Same overlay record shape; personal export/restore and removal of Canvas data treat the new overlays like the 5.0.1 ones |

Not persisted: the calendar view, date, course filter and "include archived" choice live in the page URL (`/calendar?view=…`, `/resources?course=…`); nothing is written to browser storage for them.

## 14. Phase 5.0.4 persistence — Dashboard Studio store (2026-12-04)

Phase 5.0.4 adds **one new store** for dashboard layouts and preferences, owned by `apps/web/src/domain/dashboard-storage.ts` (registered as a persistence owner in `scripts/check-architecture.mjs`). It is **separate from the academic workspace**: no academic record is copied into it, and **no existing data is migrated** (a browser without it starts from the three mode templates). The academic workspace, provider store and attachment store are unchanged.

| Store / key | Readers | Writers | Deleters | Data class / retention |
|---|---|---|---|---|
| localStorage `northstar-5-dashboard-v1` | `loadDashboardStore` (validated by `parseDashboardStore`; unknown widget types are kept, not dropped) | `saveDashboardStore`: revision check against another tab, backup rotation, write, read-back verification; on failure the previous text is put back and failure is reported | None (resetting a layout changes its contents, never removes the store) | Personal presentation data: layouts (widget instances and settings, including the student's own note, checklist and list text), preferences, up to 10 snapshots per layout. Device scoped, plaintext |
| localStorage `northstar-5-dashboard-backup-v1` | `loadDashboardStore` (only when the main copy is unreadable) | `saveDashboardStore` (the previous good copy, before each write) | None | Previous good copy of the dashboard |
| localStorage `northstar-5-dashboard-unreadable-v1` | `readUnreadableDashboardText` (Settings download) | `loadDashboardStore` (keeps unreadable stored text aside once, before anything else is written) | `discardUnreadableDashboardText`, only after the user confirms | Unreadable dashboard text, never deleted automatically |

The helper functions `storage`, `parseText` and `safeGet` only wrap these reads and writes. The 5.0.3 additive academic fields are extended by two optional event fields, `location` and `reminderMinutes` (validated; no migration), and provider overlays gain calendar-event adjustment fields (see docs/5.0.4).

## 15. Phase 5.0.5 persistence — archived workspaces (2026-12-06)

Phase 5.0.5 adds **one new store** for the demo and personal workspaces (Addendum §10). It is owned by `apps/web/src/domain/workspace-kind.ts`, which is registered as a persistence owner in `scripts/check-architecture.mjs`. **No existing data is migrated or rewritten.**
- The workspace kind is derived from the term already stored: a demo term means the demo workspace; anything else is personal.
- Switching is always an explicit, confirmed user action in Settings.
- The 5.0.5 AI features add **no** browser storage. Practice-check results are **not** persisted.
- The AI usage ledger lives in the Worker's D1 database (`apps/worker/migrations/0002_ai_usage.sql`). It holds no academic content.

| Store / key | Readers | Writers | Deleters | Data class / retention |
|---|---|---|---|---|
| localStorage `northstar-5-archived-workspaces-v1` | `loadArchivedWorkspaces` (entries validated; an unreadable archive is never written over); read-only in `readProtectedText` (`artifact-audit.ts`): files named by an archived workspace are never offered for removal | `startPersonalWorkspace` and `restoreArchivedWorkspace` (append only: the exact stored workspace text, before the workspace is replaced; identical text is not added twice) | **None.** Archived workspaces are never removed by the app | `{ id, archivedAt, kind: "demo" \| "personal", raw }[]`. Archived demo and personal workspaces; kept indefinitely; downloadable in Settings |

**Need, backup and rollback** (required before a persisted-data change):

| | |
|---|---|
| Need | Addendum §10: "Preserve the existing demo workspace by archiving it. Do not delete demo records." "New personal workspaces must start empty." |
| Backup | The current workspace's exact stored text is archived **before** anything is replaced. If the archive cannot be read or written, nothing is replaced. Each entry is also downloadable as JSON |
| Rollback | "Open" on an archived entry restores it, after archiving the current workspace. Older builds ignore the new key and read the workspace key as before |
| Authorization | The owner's Addendum §10 decision (OWNER-DECISION-REGISTER-5.0.5.md); each switch is confirmed by the user |

## 16. Phase 5.0.5.7 persistence — Developer Console diagnostics (2026-12-10)

Phase 5.0.5.7 adds **one new IndexedDB database and one new localStorage key** for the Developer Console. Both are owned by `apps/web/src/domain/diagnostic-storage.ts`, which is registered as a persistence owner in `scripts/check-architecture.mjs`.
- Diagnostics observe NORTHSTAR. They are **never a source of academic data**: nothing in them is read back into courses, assignments, grades or the provider store.
- **No existing data is migrated or rewritten.** The academic workspace, provider store, dashboard store, attachment store and archived workspaces are unchanged.
- Every value is sanitized **before** it is stored (`diagnostic-sanitize.ts`), and again when it is loaded. No token, key, cookie, authorization value, passphrase, request or response body, or course content is ever stored.

| Store / key | Readers | Writers | Deleters | Data class / retention |
|---|---|---|---|---|
| IndexedDB `northstar-5-diagnostics` (version 1), object stores `history` (record `state`) and `pending` (one record per page, key `page-…`) | `openDiagnosticsDatabase` (opens or creates this database only; it never touches any other database), `loadDiagnosticState` (the history and every pending record, in one read; events revived with `reviveDiagnosticEvent` and re-sanitized; error groups re-validated; an unreadable record gives an empty history and is reported, never repaired) | `savePendingEvents` (before its history has loaded, a page writes only its own events to its own pending record; errors at once, other events after about 750 ms), `saveDiagnosticState` (after loading: the whole bounded history, merged with other pages' pending events once each by event id, written about 750 ms after a change and at once for errors; the same transaction deletes the pending records it merged. A full or blocked database keeps the history in memory and the console says so) | `clearDiagnosticState` (Developer Settings › Clear diagnostic history, after confirmation: empties both stores). `saveDiagnosticState` deletes merged pending records. Old events are pruned by the retention setting | History `{ version: 1, events, errors }`; pending `{ version: 1, events }` (at most 200). Sanitized technical events (time, severity, subsystem, code, correlation id, message, safe context, outcome, duration) and error groups. At most 250, 500 or 1,000 events (setting), kept 1, 7 or 30 days (setting); at most 100 error groups. Device scoped, plaintext. Kept in its own IndexedDB database so it never competes with academic data for the much smaller localStorage quota (found by journey J69, see decision D-5057-05); the pending store exists so an error just before a navigation or crash is never lost (found by J125, J126, J131) |
| localStorage `northstar-5-developer-settings-v1` | `loadDeveloperSettings` (normalized; unknown or invalid values fall back to the defaults) | `saveDeveloperSettings` | None (defaults restored by saving the defaults) | Verbosity, monitoring switches, retention and export preferences. No personal data |

The helper `storage` only wraps these reads and writes.

**Need, backup and rollback** (required before a persisted-data change):

| | |
|---|---|
| Need | 5.0.5.7 assignment §4.4–4.6: an error history with recurrence, settings that persist across restarts, and bounded retention |
| Backup | Not needed: the data is a technical log, and it can be exported at any time (Diagnostic Export) |
| Rollback | Older builds ignore the database and the key. Clearing the history empties the database record; the app works identically without either |
| Authorization | The owner's 5.0.5.7 assignment (Developer Console with persistent developer settings and bounded history) |


## 17. Phase 5.0.6 (mini-phase 5.0.6.1) persistence — personal appearance preferences (2026-12-11)

Owner decision D-6 (2026-12-11): NORTHSTAR may keep personal course presentation preferences (colour, icon, pinning,
custom order) independently of Canvas. Owner module: `src/domain/appearance-store.ts`. Schema and migration:
docs/5.0.6/APPEARANCE-STORE-5.0.6.1.md.

| Storage | Name | Read | Write | Delete | Contents |
|---|---|---|---|---|---|
| localStorage | `northstar-5-appearance-v1` | `loadAppearance` (validated by `parseAppearanceStore`; unknown fields kept; a newer schema is read but never overwritten) | `saveAppearance`: revision check against another tab, write, read-back verification; on failure the previous text is put back | None (removing a preference removes the field, never the store) | Theme, per-course colour / icon / pin (keyed by the stable course id; entries for missing courses kept), custom course order. Device scoped, plaintext, presentation data only |
| localStorage | `northstar-5-appearance-unreadable-v1` | Support only | Once, before the first write that would replace unreadable or partly dropped text | Never automatically | The original stored text |
| localStorage | `northstar-theme` | `loadAppearance` when no appearance store exists (migration) | `saveAppearance` on every save (kept in step so 5.0.5.7 and older builds keep the theme) | Never | `midnight` / `light` |

**Need, backup and rollback**

| | |
|---|---|
| Need | 5.0.6.1 assignment §7–§8: pinning, custom order, personal colour and icon, with validated persistence |
| Backup | The unreadable copy above; nothing else is replaced (academic data, the dashboard store and Canvas records are untouched) |
| Rollback | 5.0.5.7 ignores `northstar-5-appearance-v1` and reads `northstar-theme`, which is kept in step |
| Authorization | Owner decision D-6 and the 5.0.6.1 assignment |


## 18. Phase 5.0.6.3 persistence — owner-entered marking periods (2026-12-17)

Owner directive 5.0.6.3 §3: NORTHSTAR keeps its own academic calendar (marking periods, semesters, trimesters or custom
periods) when Canvas does not publish authoritative dates. The owner enters or confirms every date; NORTHSTAR never
invents dates and never writes to Canvas. Owner module: `src/domain/academic-calendar-store.ts`; schema and rules:
`src/domain/marking-periods.ts` and docs/5.0.6/ACADEMIC-ORGANIZATION-5.0.6.3.md.

| Storage | Name | Read | Write | Delete | Contents |
|---|---|---|---|---|---|
| localStorage | `northstar-5-academic-calendar-v1` | `loadAcademicCalendar` (validated by `parseAcademicCalendar`; unreadable periods dropped with a reported problem; unknown fields kept; a newer schema is read but never overwritten) | `saveAcademicCalendar`: revision check against another tab, write, read-back verification; on failure the previous text is put back | None (an empty period list is a save, never a delete) | Year name, up to 12 named periods with local start and end dates, source (`owner` or `canvas-terms`). Device scoped, plaintext, no Canvas data or credentials |
| localStorage | `northstar-5-academic-calendar-unreadable-v1` | Support only | `keepAside`, once, before the first write that would replace unreadable text | Never automatically | The original stored text |

**Need, backup and rollback**

| | |
|---|---|
| Need | 5.0.6.3 §3: marking-period awareness when the school's periods are not available from Canvas |
| Backup | The unreadable copy above; academic data, the provider store, the dashboard store and Canvas records are untouched |
| Rollback | 5.0.6.2 and older ignore both keys; the app works identically without them |
| Authorization | Owner decision D-5064-02 (5.0.6.3 authorization) |


## 19. Application 5.0.6.5 (milestone 5.0.6.4.1) persistence — card library shortcuts (2026-12-18)

Owner directive 5.0.6.4.1 §4 (favorites and recently used cards in the card library). Owner module:
`src/domain/dashboard-storage.ts` (the Dashboard Studio persistence owner). Docs: docs/5.0.6/QUALITY-OF-LIFE-5.0.6.5.md.

| Storage | Name | Read | Write | Delete | Contents |
|---|---|---|---|---|---|
| localStorage | `northstar-5-card-library-v1` | `loadCardLibrary` (validated by `parseCardLibrary`: known card types only, no duplicates, at most 40 favorites and 8 recent; anything unreadable reads as empty) | `saveCardLibrary` when a favorite is toggled or a card is added | None | `{ favorites: string[], recent: string[] }` card type names only. No layout, academic or Canvas data |

**Need, backup and rollback**

| | |
|---|---|
| Need | Directive §4: favorites and recently used cards |
| Backup | Not needed: losing the key loses only the two shortcut lists; layouts and their cards are in `northstar-5-dashboard-v1`, unchanged |
| Rollback | 5.0.6.4 and older ignore the key |
| Authorization | Owner directive 5.0.6.4.1 (2026-12-18) |

## 20. 5.0.7 school schedule and personal planner (NORTHSTAR-owned, never sent to Canvas)

Persistence owner: `src/domain/owned-store.ts` (one implementation of the calendar store's guarantees: revision + 1 with
read-back, another tab's newer save adopted, a newer NORTHSTAR's document never overwritten, unreadable text kept aside).
Keys are declared in `src/domain/personal-stores.ts`.

| Key | Content | Schema |
| --- | --- | --- |
| `northstar-5-school-schedule-v1` | Rotation (day names, anchors, school weekdays, optional weekday rule), bell schedules and periods, the bell schedule of each rotation day, and date exceptions (closures, holidays, special schedules, set-day) | `school-schedule.ts`, schemaVersion 1 |
| `northstar-5-school-schedule-unreadable-v1` | An unreadable saved schedule, kept aside once | text |
| `northstar-5-planner-v1` | Personal tasks and quick notes, effort estimates per assignment, grade targets per course, the focus-session log | `planner.ts`, schemaVersion 1 |
| `northstar-5-planner-unreadable-v1` | An unreadable saved planner, kept aside once | text |

Study sessions, reminders and personal events are calendar events in the academic workspace (§1), not planner records.
Both documents are exported and restored together with Settings › Backup and Recovery › Schedule & planner (`src/domain/personal-backup.ts`: one JSON file, read and checked in full before anything is replaced; never Canvas data or tokens). The academic workspace backup and archive are unchanged and do not contain them.

