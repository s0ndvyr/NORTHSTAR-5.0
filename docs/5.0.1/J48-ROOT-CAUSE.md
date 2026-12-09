# J48 Qualification Failure — Root Cause and Resolution (2026-11-30)

**Reported:** the owner's Codespaces qualification of the handoff commit `4b000de` passed every step except one CSP-enforced browser test: J48 ("official record and personal plan stay separate; a provider refresh never overwrites the plan"). The assertion `region "Official Simulated provider record"` → `toContainText("Changed: dueAt")` failed.

**Artifacts.** The owner's `error-context.md`, `trace.zip` and qualification log are in the owner's Codespace. They were not available in this session, so they could not be inspected; the failure was reproduced independently instead. The report cites `provider.pw.mjs:132:1`. No committed revision of the file declares J48 at line 132: it is declared at line 86 at `0c66ae3`/`4b000de` and at line 82 at `c9b45bd`, where line 132 is a J50 assertion. The quoted assertion and the artifact folder name (`provider.pw.mjs-J48-offici-df68e-…`) do match J48. The line reference is therefore recorded as unverified.

## Reproduction

| Run | Result |
|---|---|
| J48 ×15, CSP-enforced build, at `4b000de` | **5 failed / 10 passed**, three failure modes: "Changed: dueAt" missing (the reported failure, sometimes with "Stale" data); "Reauthorize" right after connecting; "Refresh now" not re-enabled within 30 s |
| Instrumented J48 ×12 (provider store dumped after the refresh) | In every failing iteration the manual run was still `running 0/0` when the test moved on |

## Root causes

The test was not merely flaky. Two product defects and one test-infrastructure defect combined:

| ID | Defect | Effect |
|---|---|---|
| **D1** (product, NS-CAI-008) | The UI learned that a sync was in progress only after its first scope finished. Between the click and that point, "Refresh now" was enabled and no "Syncing…" was shown | J48's helper took the enabled button as "refresh finished", navigated away, and the page unload killed the sync before the assignments scope (with the changed due date) was committed. A user could also start a second refresh that silently became "queued" |
| **D2** (product, NS-CAI-007/008) | A sync interrupted by a reload, navigation or closed tab stayed `running` forever and kept the sync lease for up to 120 s. A refresh in the reloaded page then became "queued" and did nothing | Stale "Synchronizing" in the run history; refreshes silently ignored; the 30 s timeouts |
| **D3** (test infrastructure) | The simulated upstream kept one global access/refresh token, so a new authorization invalidated other sessions' tokens. Real Canvas grants are independent | Spurious "Reauthorize" after connecting when a previous session's request was still in flight |

## Fixes

| Fix | Code |
|---|---|
| D1: the run is reported in progress before the first request (engine `onProgress` at lease acquisition); the hook shows the run as starting the moment Refresh is pressed | `provider-sync.ts`, `useProviderStore.ts` |
| D2: lease 60 s, renewed on every page save and progress; runs and checkpoints left `running` by a tab that no longer holds the lease are marked `cancelled` (checkpoints keep cursor and staged pages, so reads resume); best-effort release on `pagehide`; **liveness probe**: before waiting for an unexpired lease, the engine asks its holder over BroadcastChannel `northstar-provider-lease-v1`, and a holder that does not answer within 400 ms is taken over; a refresh that is genuinely queued behind a live tab retries once when the lease expires | `provider-sync.ts` (`cancelInterruptedRuns`, `releaseSyncLease`, `isHolderAlive`), `useProviderStore.ts` |
| D3: independent grants per authorization (access tokens mapped to their refresh token; refresh and revocation affect only that grant) | `server/fixtures/fixture-canvas.ts` |
| Test: J48's refresh helper now waits for the manual run to reach a successful terminal state, and asserts the D1 behaviour (the button is disabled as "Synchronizing" immediately). The intended J48 assertions are unchanged | `e2e/provider.pw.mjs` |

## Regression coverage

| Test | Proves | Fails on the pre-fix code |
|---|---|---|
| `provider-sync.test.ts` "D1: the run is reported in progress before the first provider request is sent" | D1 | Yes (verified) |
| `provider-sync.test.ts` "D2: a run left running by a closed tab is cancelled by the next run, which completes and resumes interrupted reads" | D2 recovery and resume | Yes (verified) |
| `provider-sync.test.ts` "D2: a tab releases its lease on pagehide; a live lease still blocks other tabs; renewal keeps it while reading" | lease rules | — |
| `provider-sync.test.ts` "D2: a live lease holder keeps the lease; a holder that does not answer the liveness probe is taken over" | takeover | — (new behaviour) |
| `bff-security.test.ts` "two browser sessions hold independent authorizations…" | D3 | Yes (verified against the old fixture) |
| Journey **J56** "a sync interrupted by a reload is cancelled, never left running, and the next refresh completes (D2)" | D1 + D2 end to end with the new `slow-responses` fixture scenario | — |

## Verification after the fix

| Run | Default build | CSP-enforced build |
|---|---|---|
| J48 ×15 | 15/15 passed | 15/15 passed |
| J48 ×8 + J56 ×8 (with the liveness probe) | 16/16 passed | 16/16 passed |
| Full qualification | see PHASE-5.0.1-COMPLETION-REGISTER.md §3 | |
