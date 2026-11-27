# Assignment Status Ownership — Persisted-Model Analysis (NSX-030)

**Requirement:** NS-DATA-008 · **Related:** NS-SCOPE-001, NS-CAI-004, NSX-008
**Date:** 2026-11-26 · **Status:** Analysis complete. Domain-API hole closed (commit `36e0ffa`). **Persisted-schema change is needed but not implemented**; design below. No migration, destructive or otherwise, has been performed.

## 1. Question

Is the personal-versus-provider status split only a TypeScript guard, or does the persisted data model itself need to change?

## 2. Evidence from source

| Fact | Where |
|---|---|
| One stored field `AcademicAssignment.status: AssignmentStatus` holds both personal values (`not_started`, `in_progress`, `missing`) and provider-owned values (`submitted`, `graded`) | `domain/academic.ts` lines 1–2, 25 |
| Validation accepts all five values for stored records | `isValidAssignment`, `VALID_STATUSES` |
| `PersonalAssignmentStatus` is a compile-time `Exclude<>`; `updateAssignmentStatus` has a runtime allowlist and refuses to change a record already `submitted`/`graded` | `academic-repository.ts` |
| **Gap found and fixed:** `updateAssignment` accepted `AssignmentPatch.status` of any `AssignmentStatus`, so a local call could create or overwrite Submitted/Graded. The UI never sent `status`, so the hole was in the domain API only | fixed in `36e0ffa`, with regression test |
| Provider-owned state exists only as seeded demo records (`a-eng-02`, `a-bio-05`, `a-his-03`, `a-mat-07`) | `demo-data.ts` lines 26–29 |
| Eight consumers read `status` to mean "finished": dashboard counts, sidebar badge, course progress, study-guide open work, search/notifications, AI context summary | `App.tsx` 44, 107–112, 132; `workspace-intelligence.ts` 63, 72, 127, 134; `ai-assistance.ts` |

## 3. Conclusion

**Yes, the stored model needs to change.** A single field cannot represent the legitimate case "provider says Submitted, student's own planning note says In progress", and any future provider sync would overwrite the student's personal state (or be blocked by it). The type guard keeps local code honest today, but it does not give provider data a place to live, and it makes the field's meaning depend on who last wrote it. Today there is also no provenance for the provider value (when observed, from which source).

A second consequence to decide (see §6, O-1): the personal vocabulary has no "I finished my work" state, so a locally created assignment can never count as complete in the dashboard, course progress or notifications.

## 4. Proposed model (schema version 2, additive and reversible)

```
AcademicAssignment {
  ...existing fields minus `status`...
  personalStatus?: "not_started" | "in_progress" | "missing"   // NORTHSTAR-owned, locally editable
  providerState?: {                                            // provider/demo-owned, read-only to local commands
    status: "submitted" | "graded"
    source: "demo" | "canvas"
    observedAt: string
  }
}
```

**Migration v1 → v2 (pure, deterministic, performed in memory on load; stored bytes are not rewritten until the next normal save, and a v1 backup remains valid):**

| v1 `status` | v2 result |
|---|---|
| `not_started`, `in_progress`, `missing` | `personalStatus = status`; no `providerState` |
| `submitted`, `graded` | `providerState = { status, source: "demo"*, observedAt: updatedAt }`; `personalStatus` left unset |

\* No v1 record can be provider-sourced, because no provider connection has ever existed; every `submitted`/`graded` value in v1 data is demo data. A v1 record with `source: "northstar"` and `submitted`/`graded` can only arise from a hand-edited backup and is imported as `providerState.source: "demo"` and flagged for review rather than trusted.

**Reverse (v2 → v1):** `status = providerState?.status ?? personalStatus ?? "not_started"`. For every valid v1 record, v1 → v2 → v1 is the identity, so the migration is reversible and no information is destroyed. `personalStatus` is deliberately left unset for provider-owned records, because the earlier personal value was overwritten in v1 and cannot be recovered; inventing `not_started` would be a false statement.

## 5. Required code changes (not yet made)

1. `academic.ts`: new types; `AcademicSnapshot.schemaVersion: 1 | 2` during transition.
2. `isAcademicSnapshot`, `parseAcademicBackup`, `createAcademicBackup`: accept v1 and v2; export v2 with `version` bump only after a round-trip test.
3. One shared selector `selectAssignmentLifecycle(assignment)` returning `{ provider, personal, isProviderComplete }`, replacing the eight scattered `status` checks. **Progress 2026-11-27 (`f05a41c`):** for v1, the scattered checks now go through `isProviderOwnedStatus`/`isAssignmentClosed` in `academic.ts`, so the v2 switch changes one place; the v2 selector exists unwired in `assignment-lifecycle.ts`.
4. UI: show provider state and personal state as two labelled badges with provenance.
5. Tests: v1 fixture → v2 → v1 identity for all demo and sample records; rejection tests retained; a backup exported before the change imports after it.

## 6. Owner decisions needed (not assumed)

- **O-1 (resolved 2026-11-27):** The owner confirmed the student needs a personal `completed` state distinct from provider Submitted/Graded. Exact model and implications: `PERSONAL-COMPLETED-STATE-SPECIFICATION.md`.
- **O-2 (pending; owner directed on 2026-11-27 not to migrate yet):** Authorization to implement the v1 → v2 migration. Full specification, backup/recovery requirements, compatibility analysis, rollback strategy and test plan: `V1-TO-V2-MIGRATION-SPECIFICATION.md`. The pure record conversion exists unwired with tests (`3d2f4c0`); no stored data has been changed.

## 7. Verification status

Domain regression test for the `updateAssignment` hole: fails on the previous code, passes now (local test shim 63/63; real Vitest/CI not run locally). The v2 design has no implementation and therefore no verification.
