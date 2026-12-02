# Phase 5.0.2 — Test Evidence Map

All results below were produced in the Claude Code cloud container:
- Node 22.23.5, npm 11.6.2;
- Vitest 4.1.12, Vite 6.4.6;
- `@playwright/test` 1.56.1 with Chromium build 1194.

## 1. Final qualification (authorized code)

`bash apps/web/scripts/qualify.sh`, unmodified, on **`99fa7ce5600d0c0430b29ca28ce66d3a0b184ad8`** (tree `71c9d6bebf07d8c9372eb813cfeb633b4309916c`), the commit that records the owner's O-2 authorization: **RESULT: ALL STEPS PASSED** (20 of 20). Log: `evidence/qualification-99fa7ce.log`, SHA-256 `7c897c642e65ad877424aed45cde20ae2114a756637c65fae14389bd508394bb`.

| Step | Result |
|---|---|
| Preconditions (Node 22, ignored outputs, clean tree) | pass |
| Typecheck; architecture guard; tooling self-test (26/26); production audit | pass; 0 vulnerabilities |
| Vitest | 29 files, **290 tests** passed |
| Production build; bundle budget | JS 702.19/800 raw, 210.49/250 gzip; CSS 98.31/125 raw, 18.33/30 gzip; total gzip 228.82/300 KiB |
| Browser, **default build (owner-authorized: upgrade enabled)** | **67 passed**, 2 skipped (the CSP journey; J59, which needs a build that may not upgrade) |
| Browser, CSP enforced (authorized) | **68 passed**, 1 skipped (J59) |
| Browser, **O-2 verification build** (`NORTHSTAR_O2_GATE=closed`, a build that may not upgrade) | **65 passed**, 4 skipped (the CSP journey; J66, J67, J69, which need the upgrade) |
| Working tree clean afterwards | pass |

**Additional evidence for this run: real old-build compatibility.** The actual 5.0.1 build (`412f955`, built in a temporary worktree) was run against data upgraded by this build: 11 of 11 checks passed (`evidence/old-build-compat-check.cjs`, `evidence/old-build-compat-result.txt`).
- 5.0.1 seeds v1.
- The authorized 5.0.2 build writes nothing on open, upgrades archive-first on the first change, and keeps the original byte for byte.
- 5.0.1 shows its recovery banner, never overwrites the v2 text or the copies, and imports the older-version export, keeping the replaced v2 text in its recovery store.
- The completed item reads "In progress" in 5.0.1, as the export states.

Before the authorization:
- `ca4b98605df064d0e6321dff74b0e8a42225ee09` passed all steps (`evidence/qualification-ca4b986.log`) with the gate closed.
- Its O-2 runs used the `qualification` override, which the closed verification build has since replaced.

Earlier formal runs, kept as evidence:

| Run | Result | Root cause | Resolution |
|---|---|---|---|
| `evidence/qualification-ed8f7c3-FAILED.log` | Failed: J58 (default build) and J52 (CSP build) | The simulated fixture has one global scenario. The new coursework journeys set it while provider and recovery journeys ran in another worker | `b15f891`: the three files that use the fixture run in one Playwright project with one worker. No assertion changed |
| `evidence/qualification-b15f891-FAILED.log` | Failed: draft journey (O-2 build). Both fields were reset after typing | R-501-05: owner-accepted route-transition input loss, 5.0.6. 0 of 30 isolated repeats reproduced it | `ca4b986`: the journey types after the page settles. No assertion changed |

## 2. Domain and script tests (Vitest)

29 files, **290 tests**. The 5.0.1 baseline was 25 files and 246 tests. Every 5.0.1 test still runs; tests that asserted the retired v1 `status` field now assert the v2 fields, with the same intent (§5).

| File | Tests | Covers |
|---|---|---|
| `src/domain/workspace-upgrade.test.ts` (new) | 26 | O-2 gate authorized by the recorded owner decision; T-M5 (both gate states); spec 5.2.2 no-room path (exact-text check, verification and restore); closed-gate v1 saves and refusal of v1-incompatible data; T-M6..T-M11 and T-M13 on the wired path; BR-2; T-M15 text part; T-M12 backups (v1, v2, lossy export, unverified provider state); NS-DATA-004; T-M4; key-order regressions |
| `src/domain/workspace-archive.test.ts` (new) | 12 | CRC-32; ZIP round trip; damaged, truncated, compressed and unsafe archives; safe names; archive contents and manifest; inspection refusals (tampered file, tampered workspace, extra file, inconsistent metadata, newer version, not a ZIP); restore order of effects; reuse of identical bytes; refusals that write nothing (identity, space, journal); storage-full cleanup; refused-save cleanup; interrupted vs completed classification |
| `scripts/zip-interop.test.mjs` (new) | 1 | Python `zipfile` verifies the archive's CRCs and bytes |
| `src/domain/assignment-destination.test.ts` (new) | 5 | Destination routing rules |
| `src/domain/assignment-lifecycle.test.ts` | 10 | T-M1..T-M3: byte-identical v1 round trip of every demo record; lifecycle selector |
| `src/domain/assignment-lifecycle-v1.test.ts` | 2 | Finished-for-planning; CS-3: provider state can never be created, changed or cleared |
| `src/domain/academic-repository.test.ts` | 48 | Commands, guards (v2), notifications including the "not confirmed" nudge, course progress including personal Completed, conflicts |
| `src/domain/academic-projection.test.ts` | 15 | status-1 (v2): provider state only from the submission record; personal status only from the overlay; Completed stays personal |
| `scripts/docs-5.0.1.test.mjs` | 2 | Generated docs equal the code (field authority now checked in `docs/5.0.2/FIELD-AUTHORITY-MATRIX-5.0.2.md`) |
| other 5.0.0 / 5.0.1 files (20) | 169 | unchanged suites, except the forced-restore test in `academic-recovery.test.ts`, which now expects the version an authorized build writes (2) |

## 3. Browser journeys (Playwright, Chromium 1194)

Three builds, each running the whole suite:

| Build | Result |
|---|---|
| Default (owner-authorized) | 67 passed, 2 skipped by design |
| CSP enforced (`NORTHSTAR_CSP=enforce`) | 68 passed, 1 skipped |
| O-2 verification (`NORTHSTAR_O2_GATE=closed`, a build that may not upgrade) | 65 passed, 4 skipped |

New journeys (`e2e/coursework.pw.mjs`):

| Journey | Requirement |
|---|---|
| J59 (verification build, a build that may not upgrade): stored data stays v1; Completed and target date unavailable with the reason; Settings states format and gate | O-2 gate, R-502-04/07 |
| J60 personal Completed on a Canvas assignment: separate badge, "not confirmed", official record unchanged, facets, survives refresh, dashboard counts apart | NS-DATA-008, CS-1/CS-5 |
| J61 archive round trip: bytes identical after reset and restore; file download identical | NSX-029 |
| J62 a damaged archive is refused and nothing changes | NSX-029 |
| J63 interrupted restore: reported at start-up; copied files removed only after confirmation | NSX-029 |
| J64 regression D-502-D1: backup export while Canvas is connected | defect fix |
| J65 planning groups; calendar keeps finished work visible and muted | NS-ACAD-002, spec §5 |
| J66 @o2 T-M14/T-M15: v1 opens unchanged; first change upgrades archive-first; attachment bytes identical; original download; reload; older-version export; rollback to the exact original | O-2 |
| J67 @o2 an unknown newer schema version is preserved with the recovery banner | O-2 (mixed builds) |
| J68 work destinations: Google document, external tool through Canvas, writing to Canvas, quiz | routing principles |
| J69 @o2 spec 5.2.2: browser storage filled so the copy cannot be stored; nothing is upgraded until the exact original is downloaded and the user confirms; declining changes nothing | O-2 failure safety |

Changed 5.0.1 journeys:
- **J47** asserts the separate provider badge ("Graded" with "FROM CANVAS") and that no personal state is invented.
- **Four workspace journeys** read stored text that is v1 on a normal build and v2 on the qualification build. They now accept the version the build must write.

No assertion was removed.

## 4. Negative controls (`evidence/negative-controls-5.0.2.log`)

| Control | Injected defect | Caught by |
|---|---|---|
| NC-1 | v2 written without the archive | T-M6, T-M7, T-M8, T-M13, BR-2 (5 tests) |
| NC-2 | v1 lossy guard removed | 3 tests |
| NC-3 | archive claims success without writing | 7 tests |
| NC-4 | default version ignores the gate | seed test |
| NC-5 | rollback without preserving the replaced data | T-M13 |
| NC-6 / NC-7 | gate check removed on the save path / in the upgrade itself | NC-6: not caught, because the second layer holds. NC-7: caught |
| NC-8 / NC-8b | order-sensitive equality | NC-8: not caught by the first test. NC-8b: caught after the reordered-text test was added |
| NC-9 | D-502-D1 reintroduced | J64 (no download) |
| NC-10 | without-copy upgrade accepts any text | spec 5.2.2 test |
| NC-11 | without-copy exception not reset after the call | not caught: the exception is also reassigned at the start of every call (redundant layer, like NC-6) |
| NC-12 | archive skipped always | 9 tests |
| Guard | raw `personalStatus` read in App; test gate override in App | architecture check fails with the named rule |

## 5. Assertions changed by the 5.0.2 specification (not weakened)

| 5.0.1 assertion | 5.0.2 assertion | Reason |
|---|---|---|
| A personal status could not be set on a Submitted/Graded record (`toBe(snapshot)`) | A personal status may be set beside it, and `providerState` stays exactly equal | Spec §3: both states may hold values. CS-3 (provider state immutable) is asserted more strictly than before |
| `status === "graded"` in stored data | `providerState.status === "graded"` (v2) or `status` (v1) | Field split |
| Future version fixture `schemaVersion: 2` | `schemaVersion: 3` | v2 is now supported |

## 6. External verification still required

- Real Canvas (V-501-01..05, NSX-027).
- Physical iPad and manual assistive technology (D-6, 5.0.6), including the new surfaces and archive download/restore in iPad Safari and the Files app.
