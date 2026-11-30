# Phase 5.0.1 — Offline Operation and Queued Reconciliation

Deliverable 10. Requirements: NS-CAI-006, NS-CAI-007. Decision: CAI-DEC-05. The 5.0.0 offline app shell (service worker) is unchanged except that `/api/` is never handled by it.

## 1. Offline reads

Every provider record, overlay and conflict is in IndexedDB, so the full canonical view renders offline after the service worker serves the shell (journey J51). Cached official data is never presented as freshly verified: the top bar says "Offline · cached", each item's source note shows its freshness and observation time, and the Canvas page explains that refreshes wait for the network.

## 2. Permitted offline writes

Only NORTHSTAR-owned data: v1 local records (5.0.0 behaviour) and overlays of provider records (plan, status, priority, estimate, target date, notes; course label/colour). There is no queue of Canvas writes because none exist (NS-SCOPE-001).

## 3. Queue contract (`QueuedOperation`)

operationId and idempotencyKey · target entity and patch · base overlay revision · base record revision · created time and `createdOffline` · state (`saved-locally`, `pending-reconciliation`, `reconciled`, `conflict`, `superseded`) · user-visible description. Applying an operation id twice is a no-op. Resolved entries are kept (bounded at 100 resolved) for the history; unresolved entries are never evicted.

## 4. What the user sees

| Situation | Label |
|---|---|
| Edit saved while the official record is current and online | "Saved on this device" → overlay "checked against current Canvas data" |
| Edit saved offline, disconnected or while data is stale | "Saved on this device. It will be checked against Canvas when data is current." → "pending check against Canvas"; Canvas page counts "personal edits pending a check" |
| Reconciled after a validated read | "checked against current Canvas data" |
| Reconciliation found a problem | "Needs your review" + Conflicts and notices |
| Storage failure | "Not saved: this device could not store the change." (nothing is reported as saved) |
| Official data | Current · Aging · Stale — not verified recently · No longer returned by Canvas · Not yet synchronized |

No label ever says Canvas received a NORTHSTAR value.

## 5. Reconnect algorithm (contract §8, read-only form)

1. `online` event → probe the bridge (authentication state).
2. If a refresh was queued offline, or overlays are pending, run a `reconnect` sync.
3. Each validated scope commit re-evaluates overlays whose record changed or that are pending: lossless → `reconciled`; plan invalidated → `official-change-after-plan`; record gone → `orphaned-overlay`.
4. Personal values are never discarded; failed reads leave them pending.

## 6. Storage limits and integrity

* Data classes (approved policy §2): A/B (overlays, conflicts, operations) never evicted; C (official cache) — page bodies, staged pages and older history/runs are evicted first by `evictRebuildableCache` when a write hits `QuotaExceededError`, then the write is retried once; E (projections) are never stored.
* Text bodies are bounded (20 000 characters); history 400 entries; runs 30.
* `navigator.storage.persist()` is requested after the first authorization; the Canvas page shows usage, quota and whether storage is protected.
* On-demand integrity verification (`verifyProviderIntegrity`). If the store cannot be read it is never written: the recovery panel offers a read-only raw download (inspected for records, personal plans and format), and a new store can replace it only after that download and an explicit confirmation (acceptance test A, J57).
* Measured iPad Safari quota and eviction behaviour remain D-6 (5.0.6) work.
