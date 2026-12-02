# Phase 5.0.2 — Data Model and Lifecycle Changes

## 1. Assignment state model (NS-DATA-008; PERSONAL-COMPLETED-STATE-SPECIFICATION.md)

| Field | Owner | Values | Written by |
|---|---|---|---|
| `personalStatus` | NORTHSTAR (the student) | `not_started`, `in_progress`, `completed`, `missing`; or absent | `updateAssignmentStatus` / `updateAssignment` (local); the overlay service for Canvas records |
| `providerState` | Provider (or demo data) | `{ status: "submitted" \| "graded", source: "demo" \| "canvas", observedAt }`; or absent | The projection from the provider's submission record. In the local workspace it is demo data only. **No local command can create, change or clear it** (runtime guard rejects any patch naming `providerState` or the retired `status`) |
| `personalTargetAt` | NORTHSTAR | ISO time, optional | Local editor (v2 only) or the Canvas overlay. Never replaces the official due date |

**Single selector:** `selectAssignmentLifecycle` (`src/domain/academic.ts`). It returns:
- `provider` and `providerSource`;
- `personal`;
- `providerComplete` and `personallyCompleted`;
- `finishedForPlanning`, used for queues and counts only;
- `completedWithoutProviderConfirmation`;
- `markedMissing`.

The architecture guard fails the build if any workspace module reads `personalStatus` or `providerState` directly (rule NS-DATA-008 / CS-4, with a negative control).

**Labels never share words.** Personal: "Completed (marked by you)" / "Completed by you", with "Not confirmed as submitted" when no provider state exists. Provider: "Submitted" / "Graded", with "DEMO DATA" or "FROM CANVAS".

**Transitions** (spec §3):
- Any personal status can change to any other, and Completed is reversible.
- A personal status may sit next to a provider state.
- Nothing changes one from the other automatically.

## 2. Schema versions of the local workspace

| Version | Who writes it | Contents |
|---|---|---|
| 1 | Every build up to 5.0.1; the 5.0.2 builds before the owner's authorization; the closed verification build. An authorized build keeps writing v1 until the first change on that device triggers the upgrade | as 5.0.0 |
| 2 | Authorized 5.0.2 builds (from `99fa7ce`, D-502-01): after the archive-first upgrade on a device's first change, and for a new browser | §1, plus term `source` and draft `updatedAt` |

The in-memory workspace is always v2. `academic-schema.ts` holds the reversible conversions:
- `upgradeSnapshot` and `downgradeSnapshot` preserve key order;
- losses are classified as personal data or as metadata;
- `sameSnapshot` gives order-independent equality.

## 3. NS-DATA-004 required-field gaps (ENTITY-IMPLEMENTATION-MAPPING.md §3)

| Entity · field | 5.0.0 disposition | 5.0.2 resolution |
|---|---|---|
| AcademicTerm · `sourceKind` | Add with the v2 schema | **Added** as `term.source` (`demo` for the demo term, `northstar` otherwise; projected provider terms are `canvas`) |
| WritingDraft · `updatedAt` | Rename candidate for v2 | **Added** `updatedAt` (equal to `savedAt`, which is kept for compatibility; not renamed, so no data is rewritten) |
| ProviderAssignmentState | Blocked by O-2 | **Resolved** as `providerState` on the assignment (status, source, observedAt). The provider's own record remains the 5.0.1 `submission-state` entity |
| FileAsset · `ownerType`, `storageRef` | Equivalent while attachments have one owner type | **No schema change needed.** Still exactly one owner type (assignment), and the storage reference is the id in IndexedDB. The archive manifest records owner, size and SHA-256 |
| StudyArtifact · `kind` | Add when a second kind is approved | **No schema change needed.** No second kind is approved |

## 4. Field authority (generated)

FIELD-AUTHORITY-MATRIX-5.0.2.md, drift-tested against `field-authority-matrix.ts`. Changes in 5.0.2:
- the overlay `personalStatus` includes "completed by you";
- `assignment.lifecycle` (rule status-1, v2) replaces the merged `displayStatus`;
- `overdue` and `course.progress` use "finished for planning". The progress label says it includes work marked complete.

## 5. New persisted names (SOURCE-TREE-AND-PERSISTENCE-INVENTORY.md §12)

- `northstar-5-academic-premigration-v1`: pre-upgrade copies.
- `northstar-5-archive-restore-journal-v1`: restore journal.
- No other new key or database.

## 6. Lifecycle summary

| Data | Created | Changed | Removed |
|---|---|---|---|
| Pre-upgrade copy | Only by the upgrade, before the first v2 write | Never | Only by the user (Settings › Saved data, with confirmation) |
| Restore journal | At the start of an archive restore | Phase update | When the restore ends, or when the user resolves an interrupted one |
| Recovery copy of a rolled-back v2 workspace | "Restore original copy" | Never | Only by the user (Storage health) |
| Attachment bytes | Attach, or archive restore (add-only) | Never | Through the NSX-029 rule, or on confirmation |
