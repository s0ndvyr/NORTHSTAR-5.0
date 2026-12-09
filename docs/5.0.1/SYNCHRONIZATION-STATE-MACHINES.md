# Phase 5.0.1 — Synchronization State Machines

Deliverable 8. Implements the approved read-only contract (`docs/5.0.0/CROSS-APPLICATION-DATA-CONTRACTS-AND-STATE-MACHINES.md` §14). Requirements: NS-CAI-003, NS-CAI-008, NS-CAN-002. Code: `src/domain/provider-sync.ts`, `provider-store.ts`.

## 1. Scope (checkpoint) states

`unconfigured · idle · queued · running · partial · succeeded · waiting-for-network · waiting-for-auth · permission-denied · rate-limited · retry-scheduled · failed · stale · cancelled` — exactly the approved vocabulary (`SyncState`).

```
          ┌──────────── manual / automatic / reconnect / initial ────────────┐
          ▼                                                                    │
 idle ─▶ running ──page validated, next link──▶ running (cursor saved, partial=true, staged += page)
          │  └─ last page validated ──▶ commitScope ──▶ succeeded (lastSuccessAt, staged cleared)
          │
          ├─ 401 / gate closed ─────────▶ waiting-for-auth   (run stops; connection → needs-reauthorization)
          ├─ network lost / bridge gone ─▶ waiting-for-network (run stops; refresh queued for reconnect)
          ├─ 403 ───────────────────────▶ permission-denied  (this scope only; no retry)
          ├─ 404 on a course scope ─────▶ failed/not-found   (records of the scope counted missing)
          ├─ 429 after bounded retries ─▶ rate-limited       (retryAt from Retry-After)
          ├─ 5xx/timeout after retries ─▶ retry-scheduled    (retryAt; cursor kept; resumable)
          ├─ 400/422 ───────────────────▶ failed             (no retry)
          ├─ malformed page ────────────▶ failed/schema      (page rejected; previous snapshot kept)
          ├─ cursor rejected (409) ─────▶ restart once from page 1 (dedupe by external ID)
          └─ > 200 pages ───────────────▶ failed             (runaway pagination guard)
 disconnect / revocation: running, queued, retry-scheduled, rate-limited → cancelled (or waiting-for-auth)
```

Only `succeeded` advances `lastSuccessAt`. A successful HTTP response is not success: success is "every page validated and the scope committed". An interrupted read resumes from its saved cursor and staged pages on the next run (`resume` trigger), unless the transform version changed.

## 2. Run states and order

A `SyncRun` (bounded history of 30) aggregates its scopes: `succeeded` (all), `partial` (some failed), `failed` (none succeeded), or the stopping state (`waiting-for-auth`, `waiting-for-network`, `queued` when another tab holds the lease, `unconfigured`). Order: profile → courses → enrollments → per course (assignment groups, assignments, submissions; for active courses also modules, module-item follow-ups, pages, files) → calendar events in context chunks of 10. Concluded (archived) courses already read once are not re-polled.

## 3. Request scheduling and retry

* One request at a time in the browser (sequential loop) **and** in the BFF (per-session queue).
* `RetryPolicy`: 3 attempts; delay = Retry-After if supplied (capped), else `min(30 s, 1 s × 2^attempt) × (0.5 + 0.5·random)`; a wait longer than 30 s is not slept inline — the scope records `retryAt` instead.
* No automatic retry for 400/403/404/422, schema failures or revoked authorization.
* Cross-tab lease (`syncLease`, 120 s, renewed on progress): a second tab does not start a concurrent run.

## 4. Deletion, archival and restoration

Per scope that owns membership and read completely with every identity readable: a record of that scope not returned → `unavailable` (missingReads 1) → `tombstoned` (missingReads 2). A record that reappears → `active` ("restored"). A course with `workflow_state: completed` → `archived` ("archived"), and back to `active` ("unarchived"). Calendar deletion detection is limited to the requested date window. Every transition is a history entry and a `provider.records.changed.v1` event.

## 5. Change detection

`commitScope` compares each field of the validated object with the stored record; changed fields get `fieldChangedAt`, the record's `localRevision` increments, and a history entry lists the field names (with from/to values only for schedule fields). Re-committing identical data changes nothing (idempotent; test "a second identical sync is idempotent").

## 6. Freshness and visible status (NS-CAI-006, NS-CAI-008; owner decision A, 2026-11-30)

**Age** = now (device clock) − `lastSuccessAt` of the record's scope, i.e. the last read whose every page validated and was committed. Classes (`freshnessForAge`, `scopeFreshness`):

| Class | Rule |
|---|---|
| current | age ≤ 6 h |
| aging | 6 h < age ≤ 24 h |
| stale | age > 24 h |
| unavailable | the record is no longer returned by the provider (unavailable or tombstoned) |
| unknown | no successful read yet (missing timestamp) |

Special cases:
- **Not connected** (disconnected, revoked, needs reauthorization): the data cannot be refreshed, so it is shown as stale whatever its age.
- **Negative age** (device clock moved backwards): treated as age 0.
- **A failed refresh** (failed, retry-scheduled, rate-limited, permission-denied, waiting, partial) does not change the class, because the data is exactly as old as its last successful read. It is shown next to the freshness as "last refresh did not complete" (`scopeRefreshFailed`).
- **Offline:** the class is unchanged; the top bar says "Offline · cached".

Boundaries are unit-tested at exactly 6 h, 6 h + 1 ms, 24 h and 24 h + 1 ms.

**Surfaces:**
- **Top bar:** Syncing (shown from the moment Refresh is pressed) / Synced <time> / Offline · cached / Reauthorize, with the number of items to review.
- **Every Canvas item:** a source note.
- **Canvas page:** the scope list and run history (interrupted runs show as Cancelled).
- **Course hub:** scope status per content type.
- **Assignment:** the official panel.

## 7. Overlay reconciliation state (NORTHSTAR-owned edits)

`saved-locally → pending-reconciliation → reconciled | needs-review`. See OFFLINE-OPERATION.md.
