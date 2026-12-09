# Snapshot Schema v1 → v2 — Migration Specification (NSX-030, NSX-012, NSX-022)

> **Phase 5.0.2 update (2026-12-01):** implemented, wired and qualified (`ca4b986`, all steps passed), and **authorized by the owner on 2026-12-01 ET (2026-12-02 UTC; D-502-01)**: enabled in normal builds from `99fa7ce` (qualified, all steps passed). A device's data is migrated only when an authorized build runs there and a change is made. Current status, deviations and the execution plan: `docs/5.0.2/MIGRATION-EXECUTION-AND-ROLLBACK-RECORD.md`. The status lines below record the 5.0.0 state.

**Requirements:** NS-DATA-005, NS-DATA-008, NS-CAI-009/010 · **Related:** `ASSIGNMENT-STATUS-OWNERSHIP-ANALYSIS.md`, `PERSONAL-COMPLETED-STATE-SPECIFICATION.md`, `LOCAL-CONFLICT-RECOVERY.md`
**Status:** Specified. **Not authorized to run (O-2 pending) and not implemented in the application.** The record-level conversion exists as unwired code with tests (`assignment-lifecycle.ts`, `3d2f4c0`). No stored data has been changed and none will be until the owner authorizes it.

## 1. Goal and constraints

Split the single assignment `status` field into `personalStatus` (NORTHSTAR-owned, now including `completed`) and `providerState` (provider/demo-owned). The migration must be **reversible and non-destructive**: no stored byte is deleted or overwritten until a verified copy of the originals exists, and the user can always return to the pre-migration data.

## 2. What is stored today (the surface the migration must respect)

| Store | Key / name | Content | Affected |
|---|---|---|---|
| localStorage | `northstar-5-academic-demo-v1` | One `AcademicSnapshot` with `schemaVersion: 1` and `revision` | **Yes** (assignments change shape) |
| localStorage | `northstar-5-academic-conflicts-v1` | Array of `{ id, detectedAt, localSnapshot, persistedSnapshot }`, each a v1 snapshot | Must stay readable |
| localStorage | `northstar-5-academic-recovery-v1` | Byte-for-byte copies of unreadable data (`148ae8d`) | Untouched |
| localStorage | `northstar-theme` | `midnight` or `light` | No |
| IndexedDB | attachment `files` store | Binary attachment bytes | **No** (not part of this migration) |
| JSON backup | `format: "northstar-academic-backup"`, `version: 1` | A snapshot | Importer must accept old and new |
| Conflict bundle | `northstar-academic-conflict`, `version: 1` | Backups of both sides | Importer unchanged |

New key introduced by this migration (not created yet): `northstar-5-academic-premigration-v1`, holding the exact pre-migration v1 text.

## 3. Target schema (v2)

`schemaVersion: 2`. Every field is identical to v1 except each assignment, which loses `status` and gains optional `personalStatus` (`not_started | in_progress | completed | missing`) and optional `providerState` (`{ status: submitted | graded, source: demo | canvas, observedAt }`). `revision` keeps its meaning. Everything else (courses, terms, resources, events, grades, study cards, drafts, artifacts metadata) is unchanged.

## 4. Conversion rule (record level, implemented and tested)

| v1 `status` | v2 |
|---|---|
| `not_started`, `in_progress`, `missing` | `personalStatus` = same value |
| `submitted`, `graded` | `providerState = { status, source: "demo", observedAt: updatedAt }`; `personalStatus` unset |

No v1 record can be provider-sourced because no provider connection has ever existed. A v1 record with `source: "northstar"` and a provider-owned status can only come from a hand-edited backup; it converts as above and is flagged for review in the UI, never trusted. Reverse conversion: `status = providerState?.status ?? personalStatus ?? "not_started"`, with `completed` degrading to `in_progress` and reported lossy.

## 5. Procedure (when authorized)

1. **Read time (no write).** `loadAcademicSnapshotResult` parses the stored text. A valid v1 snapshot is converted in memory and returned with a `migrated: true` marker. **Stored bytes stay v1.** If the stored text is already v2, load normally. If it is any other version, WC-09 behavior applies (unreadable, preserved).
2. **First save after migration** (the only point where bytes change):
   1. Compute the v2 text and verify it: it parses, passes the v2 validator, and every record downgrades back to its v1 original (lossy only where the user has since set `completed`, which cannot occur before step 3).
   2. Copy the exact current v1 text to `northstar-5-academic-premigration-v1`. If that write fails (for example quota), **do not write v2**. The session continues in memory with a visible notice, and the user may download a JSON backup and confirm, as with the start-fresh path (`allowWithoutArchive`).
   3. Write the v2 text.
   4. Read it back and re-verify. If verification fails, restore the v1 text from the pre-migration key and report the failure.
3. The pre-migration copy is never deleted automatically; only an explicit user action may remove it.

**Revision hazard to resolve in implementation:** the migration write keeps the same `revision`, but `saveAcademicSnapshot` currently treats an equal revision with different content as a conflict. The migration save needs an explicit, narrow exception: allow it only when the persisted bytes equal the exact v1 text that was just archived. Without this the migration would preserve itself as a conflict instead of saving.

## 6. Multi-tab and mixed-build behavior

| Situation | Result |
|---|---|
| Old build (v1 only) opens v2 data | `unsupported-version` (WC-09): clear banner, bytes preserved, recovery available. Verified today with a `schemaVersion: 2` fixture (`148ae8d`) |
| New build tab and old build tab open together | The old tab shows the existing "another tab saved newer data" notice and must reload; it will then show the unsupported-version banner. No data is overwritten |
| Two new-build tabs, one has migrated | The other holds an in-memory migrated copy of the same v1; its save is detected as a same-revision conflict and preserved (existing behavior) |
| Conflict entries recorded before migration (v1 snapshots) | Stay readable: the conflict validator must accept both versions; they are never rewritten |

## 7. Backup and recovery requirements

| ID | Requirement |
|---|---|
| BR-1 | The exact pre-migration v1 text is stored before any v2 write, and the v2 write is refused if it cannot be |
| BR-2 | The pre-migration copy survives reset, import and start-fresh; only an explicit user action removes it |
| BR-3 | The first save after migration offers (does not force) a JSON backup download of the v1 workspace |
| BR-4 | Backup import accepts v1 and v2; export is v2 and states that attachments are not included |
| BR-5 | Exporting a v2 workspace in v1 form is available for rollback and states what is lossy (`completed`) |
| BR-6 | Attachments (IndexedDB) are never read, written or deleted by the migration |
| BR-7 | A failed or interrupted migration leaves the readable pre-migration data in place and the app usable |

## 8. Rollback strategy

| Stage | Rollback |
|---|---|
| Before the first v2 write | Nothing to undo: stored bytes are still v1 |
| After the v2 write, no `completed` used | Restore the pre-migration copy ("Restore pre-migration data" action). Edits made after the migration are lost unless first exported; the action must say so and offer the export first |
| After the v2 write, `completed` used | Export a v1-format JSON via the lossy downgrade (completed shown as In progress, flagged), then restore it into the older build. Provider state round-trips exactly |
| App build rollback only | The older build reports `unsupported-version` and preserves the data; follow one of the two rows above |

## 9. Test plan

| ID | Test | Status |
|---|---|---|
| T-M1 | Every v1 status and every seeded demo assignment round-trips to an identical record | **Passing (shim)** |
| T-M2 | Provider-owned values never gain an invented personal status; input not mutated | **Passing (shim)** |
| T-M3 | Lossy downgrades are flagged | **Passing (shim)** |
| T-M4 | A v2 snapshot is unreadable (`unsupported-version`) to the v1 validator and its bytes are preserved | **Passing (shim)**, `148ae8d` |
| T-M5 | Loading a v1 snapshot returns migrated data and writes nothing | To write with the implementation |
| T-M6 | First save archives v1 text exactly, then writes v2 | **Passing (shim)** for the unwired procedure `migration-procedure.ts` |
| T-M7 | Archive failure (quota) blocks the v2 write and leaves v1 untouched | **Passing (shim)** for the unwired procedure `migration-procedure.ts` |
| T-M8 | Interrupted write between archive and v2 write leaves v1 readable and retries cleanly | **Passing (shim)** for the unwired procedure `migration-procedure.ts` |
| T-M9 | Read-back verification failure restores v1 | **Passing (shim)** for the unwired procedure `migration-procedure.ts` |
| T-M10 | Same-revision migration save is not misclassified as a conflict; a real conflict still is | To write |
| T-M11 | Conflict entries from v1 remain valid; clearing does not drop unreadable entries | Partly passing (`148ae8d`) |
| T-M12 | v1 backup imports; v2 backup imports; lossy v1 export is flagged | To write |
| T-M13 | Restore-pre-migration action returns the exact original text | **Passing (shim)** for the unwired procedure `migration-procedure.ts` |
| T-M14 | Browser journeys: open with v1 data, edit, reload, verify v2; old-build simulation shows the banner | Playwright, to write, needs CI |
| T-M15 | Attachment bytes unchanged across the migration | Text-store part passing (shim); IndexedDB part needs browser/CI |

Real Vitest and Playwright runs in CI are required before any T-M item is called qualified.

## 10. Authorization gate and open items

- **O-2 (owner): authorize implementing the migration as specified.** Until then only the pure conversion code and this specification exist.
- Decide whether the first-save backup offer (BR-3) is a blocking step or a dismissible prompt. Recommendation: dismissible, since the pre-migration copy already protects the data.
- Decide the retention UI for the pre-migration copy (recommendation: Settings lists it with Download and Remove, and never removes it automatically).
