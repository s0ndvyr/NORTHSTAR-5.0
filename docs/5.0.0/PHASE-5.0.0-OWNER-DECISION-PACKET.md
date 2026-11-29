# Phase 5.0.0 — Owner Decision Packet

**Packet issued:** 2026-11-27 · **Owner answers received and recorded:** 2026-11-28 · **Register:** `PHASE-5.0.0-COMPLETION-REGISTER.md` §3, §4 and §6

**Status: ALL 11 DECISIONS APPROVED BY THE OWNER ON 2026-11-28. A-1 PASSED ON 2026-11-29 (run 2, commit `c9ea27f`). PHASE 5.0.0 CLOSED ON 2026-11-29.** The closure re-checked every decision below against the register, the contracts, the architecture, the ADR, the risk register and the checklists, and found them consistent (`PHASE-5.0.0-CLOSURE-RECORD.md` §4).

Approved deferrals are recorded as explicit, owner-approved boundaries. Each one leaves the 5.0.0 gate and becomes an **entry criterion of the phase named** (§3). None of them is described anywhere as completed implementation.

## 1. Approved decisions (owner authorization 2026-11-28)

| ID | Approved decision | Disposition in 5.0.0 | Implemented in | Future-phase dependency (entry criterion) |
|---|---|---|---|---|
| O-2 | Defer the v1→v2 persisted-data migration to **5.0.2** | **Deferred (owner-approved).** Not executed. No persisted user data is modified. The v1 guards (provider-owned states cannot be changed locally) remain the 5.0.0 behaviour. The tested, unwired migration procedure stays unwired | No code change (deliberately) | **5.0.2:** written owner authorization to run the migration; T-M5..T-M15 green in CI on the wiring commit; archive-first, reversible procedure as designed |
| NSX-029 | Accept the current attachment ownership protocol; defer binary archive/restore to **5.0.2** | **Accepted** for the protocol (bytes freed only after the saved workspace no longer owns them; orphans removed only after confirmation; files named by conflict or recovery copies protected). **Deferred (owner-approved)** for binary archive/restore and cross-store atomicity. No archive/restore code added | Existing protocol, unchanged (`4e833b7`, `909088a` and earlier) | **5.0.2:** specification and implementation of binary attachment archive/restore; cross-store atomicity design (moving the workspace into IndexedDB would also need the O-2 authorization). R-07 is an accepted residual risk until then |
| WC-03 | Remove the manual course-progress field; progress is always derived | **Implemented.** The course editor has no progress field. Progress = closed assignments ÷ assignments, rounded; a course with no assignments shows **0%**. The stored `course.progress` value is kept untouched and never shown; no migration | `selectCourseProgress` (`src/domain/workspace-intelligence.ts`), `CourseEditor` (`src/App.tsx`); tests `course-progress-and-grade-labels.test.ts`, journey J43 | None |
| WC-04 | No course deletion in 5.0.0; archive/hide belongs to **5.0.3** | **Deferred (owner-approved), by design.** There is no delete command, so no linked record can be orphaned. No deletion code added | No code change (deliberately) | **5.0.3:** archive/hide for courses (not deletion), with the rule that no linked assignment, event, grade, resource or study card is orphaned or silently deleted |
| WC-05 | Display "Scored" in the Gradebook; keep the stored value | **Implemented.** Personal grade records with stored status `graded` are shown as **"Scored"** (select option, row label, value cell). The stored value stays `graded`. Provider-owned assignment states and their label "Graded" are unchanged | `GRADE_ITEM_STATUS_LABELS` (`src/domain/academic.ts`), Gradebook (`src/App.tsx`); tests `course-progress-and-grade-labels.test.ts`, journey J44 | None |
| D-2 | Accept the seven workspace integration contracts, incorporating WC-03/04/05 | **Accepted.** `WORKSPACE-INTEGRATION-CONTRACTS.md` records WC-03 and WC-05 as closed and WC-04 as deferred to 5.0.3 | Contracts document | NS-INT-001..003 close when A-1 passes; WC-04 carried by 5.0.3 |
| D-4 | Defer the hosting target and deployment security headers to **5.0.6** | **Deferred (owner-approved).** No host is chosen and nothing is deployed to production. 5.0.0 keeps the build-only meta CSP. The Cloudflare Pages *preview* guide added on 2026-11-28 is an owner-run development preview, not a hosting decision | No code change (deliberately) | **5.0.6:** hosting target chosen; response headers including `frame-ancestors` and CSP reporting configured on that host (R-11, hosting part of NS-ARCH-005) |
| D-5 | Accept the integrated cross-application architecture package | **Accepted** as the 5.0.0 architecture baseline, including the entity-implementation mapping and the reconciled risk register. Live-provider sections remain planning for 5.0.1; nothing in them is implemented or authorized | Architecture documents | 5.0.1 still needs the separate NSX-027 written authorization before any provider work |
| ADR-0001 | Accept the web toolchain decision record | **Accepted** (React 19, TypeScript 5.7 strict, Vite 6, Vitest 4, Playwright, npm with lockfile) | `ADR-0001-WEB-TOOLCHAIN.md` | A change of toolchain needs a new ADR |
| NSX-028 | Keep NORTHSTAR 4.4 frozen and unchanged | **Accepted.** No legacy file, workflow, deployment or domain is changed. The 4.4 GitHub Pages workflow is not reused for 5.0 | No code change (deliberately) | **5.0.6:** retirement decision for 4.4, taken after release and after any legacy data-import decision |
| D-6 | Defer physical iPad Safari and manual accessibility qualification to **5.0.6** | **Deferred (owner-approved).** The automated parts of NS-UX-002, NS-UX-003 and NS-OFF-002 stay in 5.0.0 and close with A-1. The physical-device and manual assistive-technology parts are **not** done and are not claimed | No code change | **5.0.6:** every check in `DEVICE-AND-ACCESSIBILITY-QUALIFICATION-CHECKLISTS.md` (checklist A, 15 iPad Safari checks; checklist B, 11 manual AT checks) executed on a physical iPad with results recorded; failures fixed and re-checked before 5.0.6 closes |

Informal review of the live preview on the owner's iPad (`LIVE-DEVELOPMENT-PREVIEW-GUIDE.md`) is welcome at any time. It is **not** the D-6 qualification and is not recorded as device evidence.

## 2. Mandatory action (not a decision)

| ID | Action | Status |
|---|---|---|
| A-1 | Run `bash apps/web/scripts/qualify.sh` in a GitHub Codespace (or any machine with npm registry access) on the **final delivered commit**, and return `apps/web/qualification-<sha7>.log`. Alternatively, push the branch yourself and return the `NORTHSTAR Web Qualification` run ID for that commit. Step-by-step from an iPad: `CODESPACES-IPAD-SETUP-GUIDE.md` §7 | **PASSED.** Run 1 on `e17c252` failed and was remediated. Run 2 on `c9ea27fb0f6219ddf60f0bfa9050b81a27d3e0f7` / tree `e217e1de094cbd0bfa3cb8488faa6df13d898c6c` passed all 18 checks on 2026-11-29; log `evidence/A-1-run-2-qualification-c9ea27f.log` |

## 3. Entry criteria created by the approved deferrals

| Phase | Entry criteria carried from 5.0.0 |
|---|---|
| 5.0.2 Assignment & Coursework | O-2 migration authorization and CI evidence (T-M5..T-M15); NSX-029 binary attachment archive/restore and cross-store atomicity; NS-DATA-008 schema split and personal `completed` state; NS-DATA-004 required-field gaps that need a schema change |
| 5.0.3 Courses, Calendar & Resources | WC-04 course archive/hide with the no-orphan rule |
| 5.0.6 Visual Refinement & Release | D-4 hosting target and response headers (R-11), and making the CSP default-on in production builds (the approved D-4 disposition keeps 5.0.0 on the build-only meta CSP; the CSP-enforced suite passed with the real libraries in A-1 run 2, so this is now only a deployment decision; clarified at the 5.0.0 closure); D-6 checklists A and B on a physical iPad (NS-UX-002 device part, NS-UX-003 manual AT part, NS-OFF-002 measured quota/eviction, R-05 device part, R-19, R-20); NSX-028 legacy retirement decision |

## 4. Original packet (2026-11-27), kept for the record

The questions, recommendations and consequences the owner answered are unchanged below. Each item's outcome is in §1.

| ID | Question (short) | Recommendation given | Owner answer 2026-11-28 |
|---|---|---|---|
| O-2 | Authorize the v1→v2 persisted migration now? | Defer to 5.0.2 | Defer to 5.0.2 |
| NSX-029 | Scope of binary attachment archive/restore and cross-store transactions | Defer archive/restore to 5.0.2; accept the current ownership protocol | As recommended |
| WC-03 | What the editable course progress field means | Remove the field; progress always derived | As recommended |
| WC-04 | Course deletion and cascade | No deletion in 5.0.0; archive/hide in 5.0.3 | As recommended |
| WC-05 | Gradebook "graded" wording versus provider Graded | "Scored" in the UI only | As recommended |
| D-2 | Accept the seven workspace integration contracts | Accept | Accept |
| D-4 | Hosting target and security headers | Defer to 5.0.6 | Defer to 5.0.6 |
| D-5 | Accept the integrated architecture package | Accept | Accept |
| ADR-0001 | Accept the toolchain decision record | Accept | Accept |
| NSX-028 | Legacy 4.4 app: frozen or retired? | Keep frozen; decide retirement at 5.0.6 | Keep frozen |
| D-6 | Physical iPad and manual AT sessions now, or defer? | Run now | **Defer to 5.0.6** (permitted by the gate as a formally accepted deferral) |

Detailed reasoning given with each recommendation (2026-11-27):
- **O-2:** the migration has no user-facing consumer until the personal `completed` state ships in 5.0.2, so running a stored-data migration earlier adds risk and no benefit.
- **NSX-029:** true atomicity is not achievable across localStorage and IndexedDB without moving the workspace into IndexedDB, which is itself a persisted-data change under O-2.
- **WC-03:** the editor implied a value the app mostly ignored (it was used only for courses with no assignments).
- **WC-04:** there was no delete command, so nothing could be orphaned.
- **WC-05:** the stored value `graded` read like the provider's "Graded" assignment state; renaming stored data would need O-2.
- **D-4:** choosing a host has no effect while nothing is deployed.
- **D-6:** some foundation behaviour (storage quota, Home Screen data, service-worker update on Safari, VoiceOver) can only be observed on real Safari; deferring moves that observation to 5.0.6.
