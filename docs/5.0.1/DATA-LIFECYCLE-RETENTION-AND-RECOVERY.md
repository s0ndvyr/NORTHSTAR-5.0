# Phase 5.0.1 — Data Lifecycle, Retention, Migration and Recovery

Deliverables 12 (lifecycle and retention) and 13 (migration and recovery). Requirements: NS-CAI-006, NS-CAI-007, NS-DATA-003, NS-DATA-005, NS-MIG-001. Policy source: `docs/5.0.0/OFFLINE-CACHE-RETENTION-AND-RECOVERY-POLICY.md`.

## 1. Record lifecycle

| From → to | Trigger | Effect on NORTHSTAR data |
|---|---|---|
| (new) → active | first validated read | — |
| active → unavailable | absent from one complete scope read, or the scope's container 404s | overlays kept; `orphaned-overlay` review item if one exists |
| unavailable → tombstoned | absent from 2 consecutive complete reads | kept; record leaves working lists |
| unavailable/tombstoned → active | returned again | review items can be acknowledged |
| active ↔ archived | course concluded / available again | coursework stays as history (concluded courses are not re-polled after their first read) |
| any → (removed) | only the user's explicit "Disconnect and remove cached records" or "Remove all Canvas data" | both remove provider-sourced data only; personal plans and notes are kept as orphaned personal data (exportable; they re-attach on reconnect). "Remove all" also removes runs, history, checkpoints and the connection (`removeProviderSourcedData`; acceptance test B, J58). Personal plans are deleted only by the separate, confirmed "Delete my plans for Canvas items" |

Course archival here is the **provider's** lifecycle. Personal archive/hide of courses (WC-04) remains a 5.0.3 entry criterion and is not implemented.

## 2. Retention by data class

| Class | 5.0.1 data | Retention |
|---|---|---|
| A — user-authored | overlays (plans, notes, labels) | until the user removes them; never evicted; exported on request |
| B — pending/review metadata | queued operations, conflicts | until resolved; resolved operations bounded at 100; never evicted while open |
| C — official snapshot | provider records, cached page bodies | while connected; stale after disconnect; under quota pressure page bodies, staged pages and old history are evicted first |
| E — derived | projections, workload, freshness | never stored |
| F — credentials | tokens | server-side only, sealed; forgotten on disconnect/revocation; sessions expire after 30 days |
| History / runs | provider history, sync runs | 400 entries / 30 runs (rolling) |

Numeric values were **approved by the owner on 2026-11-30 (decision A)**: freshness current ≤ 6 h, aging ≤ 24 h; automatic refresh 30 minutes; history 400 records; sync-run retention 30 runs; session 30 days; maximum text length 20,000 characters. Device quota measurement remains D-6 (5.0.6).

## 3. Schema versions and migration

* **Provider store:** schema version 1 (`PROVIDER_SCHEMA_VERSION`), database version 1. An unknown or malformed stored format is never overwritten: the transaction aborts, the UI reports the problem, and a read-only raw download is offered (`readRawProviderData`). A future schema change adds a versioned upgrade step in `openProviderDatabase` / `withDefaults`.
* **Transform version:** `canvas-map-1` on every record and checkpoint. A checkpoint from another transform version restarts its read instead of resuming; records are re-mapped by the next validated read.
* **v1 workspace:** unchanged schema; no migration was run (O-2 → 5.0.2). The only v1-side change is that validators now also accept canonical provider references in course/assignment link fields; existing stored data is unaffected and older data still validates.
* **Migration from existing NORTHSTAR data:** none is needed for 5.0.1 (additive store). The legacy 4.4 stores are not read or changed (NSX-028).

## 4. Backup and recovery

| Need | Mechanism | Evidence |
|---|---|---|
| Back up Canvas-related personal data | Canvas page → Export my plans and notes (`createProviderPersonalExport`: overlays by external identity, open conflicts, checksum; no Canvas content, grades or credentials) | `provider-lifecycle.test.ts` |
| Restore safely | Staged preview (format, version, checksum, every patch validated, match/unmatch/change counts, tenant mismatch warning) → explicit apply through the overlay service; idempotent; a value saved since the export becomes a conflict | `provider-lifecycle.test.ts` |
| Recover official data | Not backed up by design: it is re-read from Canvas after reauthorization | — |
| Interrupted sync | Checkpoint with cursor and staged pages; resumed next run | `provider-sync.test.ts` outage case |
| Interrupted write / tab closed mid-update | Single IndexedDB transaction per update; either all or nothing | design; browser IndexedDB semantics |
| Cross-tab race | Compare-and-swap re-apply | `provider-store.test.ts` |
| Integrity verification | Canvas page → Verify data integrity (`verifyProviderIntegrity`) | `provider-lifecycle.test.ts` |
| Unreadable provider store | Never written; recovery panel under the warning; read-only raw download inspected (records, personal plans, format); a new store only after the download and a confirmation | Acceptance test A (J57) |
| v1 workspace backup/restore, conflict bundles, unreadable-data recovery | Unchanged 5.0.0 mechanisms | 5.0.0 evidence |

Rollback: 5.0.1 can be removed without data loss to the v1 workspace (its store is separate); the provider database can be deleted from the Canvas page.
