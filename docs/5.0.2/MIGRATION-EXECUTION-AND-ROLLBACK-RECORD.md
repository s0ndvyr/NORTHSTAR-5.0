# Phase 5.0.2 — Saved-Data Upgrade (O-2): Execution Plan, Authorization Request and Rollback Record

**Specification followed:** `docs/5.0.0/V1-TO-V2-MIGRATION-SPECIFICATION.md`. Deviations are listed in §6.
**Status (2026-12-01):** implemented and qualified; **not executed on any real data.** The O-2 gate is closed: `OWNER_AUTHORIZATION = null` in `apps/web/src/domain/data-upgrade-gate.ts`.

## 1. What the upgrade changes

The stored workspace (`northstar-5-academic-demo-v1`) goes from schema version 1 to 2.

| Item | v1 | v2 |
|---|---|---|
| Assignment status | one field `status` | `personalStatus` (not_started, in_progress, **completed**, missing) and `providerState` (`{ status: submitted or graded, source, observedAt }`) |
| Assignment personal target | — | optional `personalTargetAt` |
| Term | no origin | `source` (NS-DATA-004 gap) |
| Writing draft | `savedAt` only | `updatedAt` (equal to `savedAt`; NS-DATA-004 gap) |
| Everything else | unchanged | unchanged |

Conversion rule (spec §4):
- A personal v1 status becomes `personalStatus`.
- A v1 `submitted` or `graded` becomes `providerState { source: "demo", observedAt: updatedAt }`, with no personal status invented.

v1 → v2 → v1 reproduces the stored v1 text **byte for byte**. Tested: demo seed, drafts, attachments metadata, and a key order differing from this build's.

## 2. Exact execution plan (what happens on each device after authorization)

1. **Opening the app** (T-M5): the stored v1 text is converted in memory only. Nothing is written, and an unchanged save writes nothing.
2. **First change you make** (spec §5.2), inside `saveAcademicSnapshotResult` → `upgradeStoredWorkspace` → `runMigration`:
   1. Convert the stored text to v2 at the **same revision**. Verify that it validates and downgrades back to exactly the stored v1 text.
   2. **Archive first.** Append `{ id, archivedAt, revision, raw: <exact v1 text> }` to `northstar-5-academic-premigration-v1`, then read it back. If that fails (for example storage is full): **no v2 write.**
      - A change v1 can hold is still saved as v1.
      - A change v1 cannot hold stays in this session with a visible notice.
      - The original is untouched.
   3. Write the v2 text, read it back and verify. If verification fails, **restore the exact v1 text** and report the failure.
   4. Save your change on top, as v2.
   - The same-revision upgrade write never passes through the conflict rule (T-M10). A real two-tab conflict is still preserved.
3. A **dismissible notice** offers "Download original" (BR-3; decision D-502-02).
4. **Attachments are never touched.** No IndexedDB read, write or delete (BR-6, T-M15). Pre-upgrade copies protect any attachment they name, like conflict and recovery copies.
5. **Other tabs:**
   - A tab of the same build with older in-memory data has its save preserved as a conflict (existing behaviour, T-M10).
   - A 5.0.1 tab sees the v2 text as "saved by a different version" (unsupported-version recovery path, T-M4). It never overwrites it.

## 3. Rollback (spec §8)

| Stage | Rollback | Tested by |
|---|---|---|
| Before the first v2 write | Nothing to undo: still v1 | T-M5, J59, J66 |
| After the upgrade | Settings › Saved data › **Restore original copy**:<br>• writes the exact archived v1 text back;<br>• the replaced v2 text is first kept in the recovery store, so the rollback can itself be undone;<br>• confirmation required. | T-M13, J66 |
| After Completed was used | **Export for an older NORTHSTAR:**<br>• a v1 backup that lists every loss, in the file and on screen ("Completed (marked by you)" becomes In progress);<br>• provider-owned states round-trip exactly. | T-M12, J66 |
| App build rollback only | A 5.0.1 build shows the unsupported-version banner and preserves the data. Then use one of the rows above | T-M4, J67 (newer-version analogue) |

## 4. Safety requirements (assignment §4A) and evidence

| # | Protection | Where | Test |
|---|---|---|---|
| 1 | Never overwrite v1 before preserving the exact bytes | archive step precedes the write (`runMigration`) | T-M6 (write order asserted), NC-1, NC-3 |
| 2 | Archive the original v1 text before the first v2 write | `archivePremigrationText` (append, read back) | T-M6, J66 (`copies[0].raw === original`) |
| 3 | If archival fails, do not migrate | `archive-failed` outcome; v1 kept | T-M7 |
| 4 | Validate and read back v2 | `verifyUpgradeText` and read-back in `tryWrite` | T-M6, T-M9 |
| 5 | Restore v1 if verification fails | `restored-after-failed-readback` | T-M9 |
| 6 | Keep the pre-migration copy until the owner removes it | removal only by `removePremigrationEntry` after confirmation; survives import and reset | BR-2 test, T-M13 |
| 7 | Preserve conflict and recovery records | v1 conflict entries never rewritten; unreadable entries kept | T-M11 |
| 8 | Preserve attachment bytes | no IndexedDB access in the upgrade; copies protect named files | T-M15 (text part and IndexedDB part J66) |
| 9 | Preserve backup import compatibility | v1 and v2 backups import; a v1 device exports v1 | T-M12 |
| 10 | Disclose lossy downgrade | `createLossyV1Backup` states every loss, in the file and on screen | T-M12, J66 |

## 5. Test plan status (spec §9)

| ID | Status (2026-12-01) |
|---|---|
| T-M1..T-M4 | Passing (Vitest), including the byte-identical v1 round trip and key-order independence |
| T-M5 | Passing: `workspace-upgrade.test.ts` (both gate states) and J66 in the browser |
| T-M6..T-M9 | Passing at procedure level (`migration-procedure.test.ts`) **and on the wired path** (`workspace-upgrade.test.ts`) |
| T-M10 | Passing (wired path) |
| T-M11 | Passing |
| T-M12 | Passing (Vitest) and the J66 older-version export |
| T-M13 | Passing (Vitest) and J66 rollback in the browser |
| T-M14 | Passing: J66 and J67 in the qualification build with the gate open (real Chromium, disposable profile) |
| T-M15 | Passing: text part (Vitest) and IndexedDB part (J66: attachment bytes identical before and after) |

The negative controls (NC-1..NC-8b) are in `evidence/negative-controls-5.0.2.log`. **CI note:** the spec asks for T-M items green in CI. The qualification script and the CI workflow both run them, and `qualify.sh` passed in this environment (TEST-EVIDENCE-MAP-5.0.2.md §1). The repository's GitHub Actions run happens when the branch is pushed, which you control.

## 6. Deviations from the 5.0.0 specification (deliberate, and safer)

- **Pre-upgrade copies are a list of entries, not one key holding the text.** Each `raw` is the exact text. A later upgrade of different v1 text never replaces an earlier copy, which strengthens BR-2.
- **"Restore original copy" keeps the replaced v2 text in the recovery store first.** The spec did not require this; it makes the rollback itself undoable.
- **v2 also closes the two NS-DATA-004 gaps** (term `source`, draft `updatedAt`) and adds the optional personal target date, as 5.0.0 planned ("add with the v2 schema"). All three are reversible, and the lossless-downgrade checks cover them.

## 7. Authorization request (D-502-01)

> "I authorize the NORTHSTAR saved-data upgrade (O-2, schema v1 → v2) as described in MIGRATION-EXECUTION-AND-ROLLBACK-RECORD.md, on my devices."

When you send that sentence, two things follow:
1. A one-line commit sets `OWNER_AUTHORIZATION` to your message reference and date.
2. That commit is qualified with `qualify.sh`.

No other code changes. Each device upgrades on your next change there, keeping the exact original copy.
