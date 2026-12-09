# Phase 5.0.1 — Conflict Preservation and Reconciliation

Deliverable 9. Requirements: NS-CAI-005, NS-CAI-004. Decision: CAI-DEC-04 (never silently overwrite). Code: `provider-store.ts` (`applyOverlayOperation`, `reconcileOverlays`, `resolveConflict`), `ProviderViews.tsx` (`ConflictReview`). The 5.0.0 two-snapshot conflict mechanism for the v1 workspace is unchanged.

## 1. Why provider-vs-local field conflicts cannot arise

Authority is per field and structural: official fields are written only by validated reads, overlay fields only by NORTHSTAR edits. The same field therefore never has two writers across systems. What remains, and is handled, is: two NORTHSTAR writers of the same overlay field (tabs, devices via restore), official changes that invalidate a personal plan, records that disappear under personal data, and ambiguous identity.

## 2. Conflict kinds

| Kind | Trigger | Classification | Kept | Choices |
|---|---|---|---|---|
| `overlay-concurrent-edit` | The edit's base overlay revision is older than the field's last write (another tab, or a restore) and the values differ | NORTHSTAR-owned, review required | Saved value stays; the other value is preserved in the record | Keep the saved value · Use the other value |
| `official-change-after-plan` | A validated read moves the official due date before the personal target date | Notice | Both dates (never merged) | Acknowledge |
| `orphaned-overlay` | The official record becomes unavailable or tombstoned while personal data exists | NORTHSTAR-owned | All personal data | Acknowledge (keep) · Remove my personal data (confirmed) |
| `identity-ambiguous` | Two external identities map to one canonical ID | Provider-owned | Both records | Acknowledge |

Disjoint fields edited concurrently merge deterministically (lossless). There is no last-write-wins fallback, and no choice can write an official value into an overlay (`resolveConflict` refuses `use-mine` on notices; test "Official values can never be chosen into an overlay").

## 3. Review state machine

`detected → classified → awaiting-user-review → resolution-selected → applying-resolution → resolved` (or stays `awaiting-user-review`). Every transition is time-stamped in `transitions`; the resolution records the choice, time and resulting overlay revision. Resolving the last open conflict of an entity marks its overlay `reconciled` against the current official record.

## 4. Persistence, history and recovery

Conflicts are stored in the provider store (class B, never evicted), survive reloads and appear in the Canvas page and the top-bar count. Resolution is one atomic compare-and-swap update; an interrupted resolution leaves the conflict open, and repeating it is safe (resolving a resolved conflict is a no-op). Open conflicts are included in the personal-data export.

## 5. Stale-value protection

* Stale events: `createAcademicEventConsumer` rejects events whose revision is not newer than the known one.
* Stale commits: the IndexedDB compare-and-swap re-reads the newer state and re-applies the pure update; overlay edits carry their base revision, so a lost race becomes a merge or a conflict, never an overwrite (test "a commit that loses a compare-and-swap race is re-applied").
* Failed reads never roll back a newer snapshot or touch overlays.
