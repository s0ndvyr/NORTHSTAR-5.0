# Personal "Completed" State — Specification (NSX-030, owner decision O-1 resolved)

> **Phase 5.0.2 update (2026-12-01):** implemented and qualified (`ca4b986`). Canvas assignments have the personal Completed state now (provider overlay); NORTHSTAR (local) assignments have it in authorized builds since the owner's O-2 authorization (D-502-01, 2026-12-01 ET / 2026-12-02 UTC; qualified on `99fa7ce`). Evidence: `docs/5.0.2/REQUIREMENTS-COMPLETION-REGISTER-5.0.2.md` (R-502-04). Section 8 below records the 5.0.0 state.

**Decision source:** owner, 2026-11-27: "The student needs a personal completed state, distinct from provider-owned Submitted and Graded. Document the exact state model and implications before implementing it."
**Requirements:** NS-DATA-008, NS-SCOPE-001, NS-ACAD-002 · **Related:** `ASSIGNMENT-STATUS-OWNERSHIP-ANALYSIS.md`, `V1-TO-V2-MIGRATION-SPECIFICATION.md`
**Status:** Specified. **Not implemented in the application.** The executable model exists as unwired code and tests (`apps/web/src/domain/assignment-lifecycle.ts`, `3d2f4c0`). Implementation in the app is gated on owner authorization O-2 (see §8).

## 1. Meaning and boundary

"Completed" means **"I have finished my own work on this."** It is a personal planning marker, like In progress. It does not mean the work was submitted, accepted or graded, it never calls a provider, and it never produces a submit action. This stays inside NS-SCOPE-001: NORTHSTAR tracks planning; the provider owns submission and grading.

## 2. State model

Two independent fields per assignment (schema version 2):

| Field | Owner | Values | Written by |
|---|---|---|---|
| `personalStatus` | NORTHSTAR (student) | `not_started`, `in_progress`, `completed`, `missing`; or unset | Local commands only |
| `providerState` | Provider (or demo simulation) | `{ status: "submitted" \| "graded", source: "demo" \| "canvas", observedAt }`; or unset | Provider read adapter only; never a local command |

New local assignments start with `personalStatus: "not_started"` and no `providerState`. Today only seeded demo data has provider-owned values (source `"demo"`).

Student-facing labels (fixed so the two concepts never share a word):

| State | Label | Badge note |
|---|---|---|
| personal `not_started` | Not started | — |
| personal `in_progress` | In progress | — |
| personal `completed` | Completed (marked by you) | "Not confirmed as submitted" when no provider state |
| personal `missing` | Missing | — |
| provider `submitted` | Submitted | "Demo data" while source is `demo`; "From Canvas, as of <time>" when real |
| provider `graded` | Graded | same provenance note |

## 3. Transitions

- Personal statuses are freely changeable among the four values by an explicit student action (any to any). `completed` is reversible; there is no one-way door.
- No automatic transitions: a provider observation never changes `personalStatus`, and `personalStatus` never changes `providerState`.
- Provider state is read-only to every local command, as enforced today by `updateAssignmentStatus`/`updateAssignment` (`36e0ffa`).
- Both may hold values at once (for example personal `in_progress` while provider `submitted`; or personal `completed` and provider `graded`). Both badges are shown with their own provenance.

## 4. Derived lifecycle (single selector)

All workspaces must read `selectAssignmentLifecycle` instead of a raw status field:

| Output | Definition |
|---|---|
| `providerComplete` | provider state is `submitted` or `graded` |
| `personallyCompleted` | `personalStatus === "completed"` |
| `finishedForPlanning` | either of the above |
| `completedWithoutProviderConfirmation` | `personallyCompleted && !providerComplete` |

`finishedForPlanning` is for queues and counts only. It must never be rendered as "submitted".

## 5. Implications by consumer

| Consumer | Behavior |
|---|---|
| Dashboard open/overdue/due-today counts and priority queue | Exclude `finishedForPlanning`. Show "Completed by you" and "Submitted/Graded" as separate counts, never one merged "done" figure |
| Sidebar badge / notifications | Suppress due and overdue alerts for `finishedForPlanning`. When the due date has passed and `completedWithoutProviderConfirmation`, show a low-key informational line ("You marked this complete; it is not confirmed as submitted") instead of an alert; this is a nudge to check the provider, not a claim |
| Course progress | Percentage counts `finishedForPlanning`; the label states that it includes work you marked complete |
| Calendar deadline entries | Shown muted with a check when `finishedForPlanning`; they stay visible |
| Study guide "open coursework" | Excludes `finishedForPlanning` |
| AI Workspace context | Reports the two counts separately and never says "submitted" for a personal completion |
| Gradebook | No effect. Completed creates no grade and changes no grade item; scores remain explicit records |
| Search / filters | Two facets: Personal status and Provider status |
| Backup / restore | v2 backups carry both fields. A v1 backup imports through the v1 to v2 conversion. Exporting a v2 workspace to v1 format is lossy for `completed` and is flagged (`downgradeAssignmentV2ToV1`) |
| Review Center, Resources, Study Lab | No change |

## 6. Edge cases

| Case | Rule |
|---|---|
| Student marks completed, later edits due date or notes | Allowed; state is unchanged |
| Student marks completed, then reopens | Any personal status may be chosen; `completed` is not sticky |
| Provider `graded` and personal `completed` | Both shown; no warning |
| Provider reports nothing (`providerState` unset) after student completed | Stays "Completed (marked by you)", with the not-confirmed note |
| Legacy v1 `submitted`/`graded` value | Converts to `providerState` (source `demo`) with `personalStatus` unset; no personal status is invented |
| Assignment moved to another course | `personalStatus` and `providerState` are unchanged |
| Imported backup claims provider state for a `northstar`-sourced assignment | Imported as `demo` provenance and flagged for review, never trusted as provider-confirmed |

## 7. Acceptance criteria and evidence

| ID | Criterion | Evidence now | Evidence needed |
|---|---|---|---|
| CS-1 | Personal `completed` never reads as provider Submitted/Graded | `assignment-lifecycle.test.ts` selector tests (shim run) | UI test per consumer |
| CS-2 | v1 to v2 to v1 is the identity for every v1 record, including all demo assignments | same file (shim run) | Run in CI with real Vitest |
| CS-3 | A local command cannot create or alter provider state | `36e0ffa` regression test | Same, plus v2 command tests |
| CS-4 | Every consumer in §5 reads the selector, not a raw status | Not implemented | Grep gate plus unit tests per projection |
| CS-5 | Separate Personal and Provider labels with provenance | Not implemented | Playwright journeys |
| CS-6 | Lossy downgrade is detected and reported | lifecycle tests | Settings export test |

## 8. Why it is not implemented yet

`completed` cannot be stored safely in the current schema:

1. **Adding `completed` to the v1 `status` union** keeps the personal and provider concepts in one field and makes every existing build reject the snapshot (`isValidAssignment` allows only five values), so the data would appear unreadable to a rollback build.
2. **A separate local "overlay" keyed by assignment ID** avoids a schema bump but splits persistence away from the snapshot's revision, backup, conflict and recovery guarantees.

So the state belongs in schema version 2 (`personalStatus`), which requires the migration in `V1-TO-V2-MIGRATION-SPECIFICATION.md`. Implementation is blocked on **O-2** (authorization of that migration). No app code consumes the lifecycle model yet and no stored data was changed.
