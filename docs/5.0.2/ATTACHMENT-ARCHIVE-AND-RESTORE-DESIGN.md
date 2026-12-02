# Phase 5.0.2 — Attachment Archive and Restore (NSX-029, NS-DATA-007)

**Code:**
- `apps/web/src/domain/zip-store.ts`
- `apps/web/src/domain/workspace-archive.ts`
- `apps/web/src/domain/assignment-artifact-storage.ts` (5.0.2 additions)
- `apps/web/src/domain/academic-repository.ts` (journal and `readStoredWorkspace`)
- `apps/web/src/WorkspaceArchivePanel.tsx`
- `apps/web/src/StorageHealthPanel.tsx` (orphan download)
- `apps/web/src/App.tsx` (interrupted-restore notice)

**Tests:**
- `workspace-archive.test.ts` (12)
- `scripts/zip-interop.test.mjs` (1)
- journeys J61, J62, J63, and J66 (attachments across the upgrade)

## 1. Accepted protocol (unchanged since 5.0.0, owner decision NSX-029)

- Attachment bytes are freed only after the saved workspace no longer references them and no conflict, recovery or pre-upgrade copy names them (`selectReleasableArtifactIds`, `releaseArtifactBytes`).
- Orphans (bytes nothing references) are removed only after the user confirms, after a fresh re-check.
- **5.0.2 strengthens the protocol in one place:** the pre-upgrade copies (`northstar-5-academic-premigration-v1`) now protect the files they name, exactly like conflict and recovery copies.

## 2. Archive format (version 1)

A standard ZIP, STORE method (uncompressed), UTF-8 names, with a CRC-32 per entry. It opens in the iPad Files app. An independent reader (Python `zipfile`) verifies it in the test suite.

| Entry | Content |
|---|---|
| `manifest.json` | `format: "northstar-workspace-archive"`, `version: 1`, creation time and app version.<br>The workspace's schema version, revision, SHA-256 and length.<br>One row per attachment: id, owning assignment, file name, MIME type, size, added time, `status` (`included` or `missing`), path, SHA-256. |
| `workspace.json` | The **exact stored workspace text** (schema v1 or v2), never re-serialized |
| `attachments/<id>/<safe file name>` | The bytes |
| `README.txt` | Plain-language contents and how to restore |

**Export** reads the workspace **as stored**, never an unsaved in-memory copy:
- If there is no readable saved workspace, no archive is made.
- An attachment whose bytes are missing from the browser is listed as `missing`, and the user is told.

## 3. Restore protocol (cross-store failure handling)

localStorage (the workspace) and IndexedDB (the bytes) cannot share a transaction. The restore is ordered so that every failure leaves a known, recoverable state.

| Step | Action | On failure |
|---|---|---|
| 0 | **Inspect** (read-only). Every check must pass before anything is written:<br>• ZIP structure and CRCs;<br>• manifest format and version;<br>• workspace SHA-256 and parse;<br>• every attachment's size and SHA-256;<br>• manifest ↔ workspace attachment metadata are identical;<br>• no unexpected files. | Refused with the reasons; nothing written (J62) |
| 1 | **Identity check.** An id already stored with identical bytes is reused; with **different** bytes, the restore is refused | Refused; nothing written |
| 2 | **Space check** (`navigator.storage.estimate`): bytes to add plus workspace text, with a 10% margin | Refused with MB needed and available; nothing written |
| 3 | **Journal** `northstar-5-archive-restore-journal-v1`: the ids being added, the ids the current workspace uses, and a fingerprint of the workspace being restored. Written and read back | Refused; nothing written |
| 4 | **Add missing bytes** in **one** IndexedDB transaction using `add`, so an existing file is never overwritten | Added bytes released through the NSX-029 rule; journal cleared; workspace unchanged ("Browser storage is full" when that is the cause) |
| 5 | **Save the workspace:**<br>• forced restore;<br>• unreadable data archived first;<br>• **O-2 gated:** (in a build that may not upgrade) a v2 archive on a device not authorized to store v2 is refused with an explanation. | Added bytes released; journal cleared; workspace unchanged |
| 6 | **Release** the replaced workspace's bytes through the NSX-029 rule: only bytes nothing saved and no copy uses | Failures are reported; the Storage health check finds them later |
| 7 | **Clear the journal** | — |

## 4. Interrupted operation recovery

At start-up, `classifyInterruptedRestore` compares the journal's fingerprint with the stored workspace.

| State | Meaning | What happens |
|---|---|---|
| none | No journal | — |
| completed | The workspace was restored; only step 6/7 was lost | The replaced workspace's bytes are released (safe rule) and the journal cleared, silently |
| interrupted | The workspace was **not** replaced | Alert: "An archive restore was interrupted. Your workspace was not changed. N attachment file(s) copied from the archive are not used by it."<br>• **Remove copied files:** asks for confirmation, then releases through the safe rule, keeping anything in use.<br>• **Keep them:** the files appear as unused in Storage health (J63). |

## 5. Quota handling

- **Attaching a file:** refused *before* writing when the browser reports less free space than the file plus a margin. A storage-full error from IndexedDB is explained in plain words.
- **Restoring:** step 2 above. A storage-full failure during step 4 is cleaned up.
- **Physical iPad eviction measurement** remains the 5.0.0 deferral D-6 (5.0.6).

## 6. Orphan detection and recovery

The Storage health check (5.0.0) now also lists each unused file with a **Download** action, so a file can be saved before anyone decides to remove it. Removal is unchanged: one confirmation, re-checked just before deleting.

## 7. Cross-store atomicity analysis (decision D-502-04)

| Option | Atomicity | Cost / risk | Decision |
|---|---|---|---|
| A. Journaled two-store protocol (implemented) | Not atomic, but every partial state is detected and repairable; no path deletes a used file or replaces the workspace with unverified data | No persisted-format change; works on v1 and v2 workspaces | **Approved by the owner (D-502-04) and implemented** |
| B. Move the workspace into IndexedDB (one database, one transaction for workspace and bytes) | Atomic | A second persisted-architecture migration (localStorage → IndexedDB), new recovery paths, and loss of the synchronous load that prevents first-run cross-tab races. Needs its own owner authorization like O-2 | **Not done, by owner decision D-502-04** ("Do not introduce another workspace data migration") |

## 8. Limits

- One archive holds at most 65,535 files and 4 GiB (no ZIP64). Each attachment is at most 25 MB (unchanged).
- The archive is not encrypted. Like JSON backups, it should be kept private (the UI says so).
- Restoring replaces this browser's workspace after confirmation. It does not merge.
