# Phase 5.0.1 — Canonical Academic Schema, Entity Catalogue and Relationships

Deliverables 1 (schema and entity catalogue) and 2 (entity relationships). Implements the approved logical model (`docs/5.0.0/CANONICAL-ACADEMIC-DATA-MODEL.md` §10) for provider-sourced records. Requirements: NS-CAI-001, NS-CAI-004. Decisions: CAI-DEC-01, CAI-DEC-03.

## 1. Two canonical sources, one view

| Source | Owns | Physical store | Code |
|---|---|---|---|
| **v1 local workspace** (5.0.0, unchanged schema) | NORTHSTAR-authored and demo records: courses, assignments, events, grade records, resources, flashcards, drafts, attachment metadata | localStorage `northstar-5-academic-demo-v1` | `academic.ts`, `academic-repository.ts` |
| **Provider store** (5.0.1, new, additive) | Official provider records (Canvas), NORTHSTAR personal **overlays** of provider records, sync checkpoints/runs, conflicts, history, queued operations | IndexedDB `northstar-5-provider-v1` | `provider-model.ts`, `provider-store.ts`, `provider-persistence.ts` |
| **Unified view** (derived, never stored) | Nothing; rebuildable | memory | `academic-projection.ts` |

Every workspace renders the unified view (CAI-DEC-01). Each logical fact has exactly one owner: an official due date lives only in the provider record; a personal target date only in the overlay; a calendar deadline is projected from the assignment, never copied.

**Why not extend the v1 snapshot.** Putting provider records into the v1 snapshot would be a persisted-schema change, which owner decision O-2 defers to 5.0.2. The provider store is additive: no v1 key is read, rewritten or migrated by 5.0.1. The v1 validator still accepts only `demo`/`northstar` sources, so the projected view (which contains `canvas` records) can never be saved as a v1 snapshot (test: `academic-projection.test.ts` "can never be saved as a v1 snapshot").

## 2. Identity

| Rule | Implementation |
|---|---|
| Stable canonical ID independent of provider ID | `canonicalIdFor(ref)` = `ns-<type>-<14 base-36 chars>`: a deterministic FNV-1a (two 32-bit lanes) hash of the namespaced external key, so two tabs mapping the same object agree |
| External IDs namespaced by provider, tenant/account and type | `ExternalReference { provider, tenantScope, objectType, externalId, sourceUrl }`; key `canvas|<tenant host>|<type>|<id>`; index `ProviderState.externalIndex` |
| Provider IDs are strings; 64-bit IDs never become numbers | `idString()` accepts digit strings and safe integers only; the BFF requests `application/json+canvas-string-ids`; a number beyond 2^53 rejects the record (test: "keeps 64-bit IDs as strings") |
| Identity collision | A second external key that hashes to an occupied ID gets a suffixed ID and an `identity-ambiguous` ConflictRecord; records are never merged |
| Matching never by title | Upserts key on the external reference only |
| Cross-store links | v1 records may reference canonical provider IDs (`isCanonicalProviderReference`, pattern `ns-(crs|asg)-…`) for course/assignment links of flashcards, events, drafts, personal grade records and resources. Attachments stay local-only (NSX-029) |

## 3. Record envelope (`ProviderRecordOf<T>`)

| Field | Meaning |
|---|---|
| `id`, `entityType`, `schemaVersion` (1) | Canonical identity and contract version |
| `localRevision` | Monotonic per record; increases only when an official field or the lifecycle changes |
| `lifecycle` | `active` · `unavailable` (absent from one complete read, or its container 404s) · `tombstoned` (absent from `TOMBSTONE_AFTER_MISSING_READS` = 2 consecutive complete reads) · `archived` (concluded Canvas course; kept as history; returns to `active` if Canvas makes it available again) |
| `externalRef`, `scopeKey` | Namespaced identity; the read scope whose complete reads own the record's membership |
| `createdAt`, `updatedAt`, `observedAt` | NORTHSTAR UTC instants: first seen, last official change, last validated read that included it |
| `sourceUpdatedAt`, `transformVersion` | Provider `updated_at` when supplied (never a global clock); mapping rule version `canvas-map-1` |
| `fieldChangedAt` | Per-field time of the last observed value change (field-level provenance) |
| `missingReads`, `missingSince` | Deletion-detection evidence |
| `fields` | Provider-authoritative values only (per-type table below). Optional or permission-dependent values are `null`, never 0/false/"" |

## 4. Entity catalogue

| Entity | Fields (all provider-owned) | Relationships |
|---|---|---|
| **term** | name, startAt, endAt | 1 → 0..N course |
| **course** | name (official, never the user's nickname), courseCode, workflowState, termId, startAt, endAt, timeZone, instructors (null = not shared), htmlUrl, uuid | term; 1 → 0..N enrollment, assignment group, assignment, module, page, file, calendar event; 0..1 overlay |
| **enrollment** (own only) | courseId, enrollmentType, enrollmentState, sectionExternalId, currentScore, finalScore, currentGrade, finalGrade, gradesHtmlUrl | course |
| **assignment-group** | courseId, name, position, groupWeight | course; 1 → 0..N assignment |
| **assignment** | courseId, assignmentGroupId, title, descriptionText, descriptionLinks, dueAt, unlockAt, lockAt, pointsPossible, gradingType, submissionTypes (descriptive only), published, lockedForUser, lockExplanation, htmlUrl, externalToolUrl, allowedAttempts, omitFromFinalGrade, rubric, providerUpdatedAt | course, group; 0..1 submission state; 0..N module items; 0..1 overlay |
| **submission-state** (read-only, own) | courseId, assignmentId, workflowState, submittedAt, gradedAt, postedAt, late, missing, excused, score, grade, attempt, comments (feedback), rubricAssessment | assignment |
| **module** | courseId, name, position, unlockAt, state, requireSequentialProgress, itemCount, published | course; 1 → 0..N module item |
| **module-item** | courseId, moduleId, title, itemType (supported vocabulary or `Unknown`), rawType, position, indent, htmlUrl, externalUrl, contentExternalId, pageSlug, completionRequirement, lockedForUser, published | module; 0..1 target (assignment/page/file) |
| **page** | courseId, title, slug, htmlUrl, providerUpdatedAt, published, frontPage, lockedForUser, bodyText (null until read on demand), bodyLinks, bodyTruncated, bodyVersion | course |
| **file** (metadata) | courseId, displayName, contentType, sizeBytes, providerUpdatedAt, locked, hidden, lockedForUser, htmlUrl (Canvas UI URL; signed download URLs are never stored) | course |
| **calendar-event** | courseId, contextCode, title, startAt, endAt, allDay, locationName, descriptionText, htmlUrl, workflowState, timeZone | course |

## 5. NORTHSTAR-owned records in the provider store

| Record | Fields | Rules |
|---|---|---|
| **PersonalOverlay** (assignment) | priority, personalStatus (not_started/in_progress/missing — never submitted/graded), personalNotes, estimatedMinutes, personalTargetAt | `validateOverlayPatch` rejects any other key, so an official field cannot be written; `fieldRevisions` per field; `basis` = the official facts it was last reconciled against; `reconciliation` state |
| **PersonalOverlay** (course) | personalLabel, color, personalNotes | as above |
| **QueuedOperation** | operationId, idempotencyKey, entity, patch, base overlay/record revisions, createdOffline, state, description | Offline queue contract §7 (local edits only; no provider write) |
| **ConflictRecord** | kind, entity, field, base/local/provider values, revisions, state machine transitions, allowed choices, resolution | CONFLICT-AND-RECONCILIATION.md |
| **SyncCheckpoint**, **SyncRun** | see SYNCHRONIZATION-STATE-MACHINES.md | no tokens, bodies or headers |
| **HistoryEntry** | entity, kind (created/changed/unavailable/restored/tombstoned/archived/unarchived), changed field names, from/to only for schedule fields | grades, feedback, bodies and notes are never copied into history |

## 6. Relationship and integrity rules (implemented)

1. A provider record's children are projected only while their course is visible; a tombstoned course takes its coursework out of the working lists but deletes nothing (test: "a tombstoned course leaves the working lists").
2. Provider disappearance never deletes NORTHSTAR data: an overlay whose record becomes unavailable or tombstoned raises an `orphaned-overlay` review item and is kept until the user decides.
3. Module items link to assignments by `contentExternalId`, to pages by `pageSlug`; quiz, discussion and external-tool items are links only.
4. Grade items are projected from the submission state of an assignment with positive official points; `null` score stays `null` (pending/hidden), never 0.
5. Calendar deadlines come from assignments only; provider calendar events are a separate entity (`kind: "institution"`), and `workflow_state: deleted` events leave the agenda.

## 7. Derived values

All are recomputed from canonical inputs on every projection and carry a rule name (field authority matrix, derived rows): `status-1`, `overdue-1`, `progress-1` (WC-03), `workload-1`, `grade-summary-1`, `freshness-1`, projection `projection-1`.
