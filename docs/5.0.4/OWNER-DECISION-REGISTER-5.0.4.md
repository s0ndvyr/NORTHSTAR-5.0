# Phase 5.0.4 — Owner Decision Register

**Status (2026-12-05, closure preparation):** the owner has decided **Request A (approved: keep the existing Canvas event boundary)** and **Request B (limitation accepted)**. **Request C (formal closure) is APPROVED: Phase 5.0.4 is formally closed (2026-12-06).** **Request D (hosted preview) is optional and deferred;** it does not block closure.

The owner gave no decision IDs, so none is assigned here. Earlier phases used the pattern D-50N-NN; if the owner wants IDs, they assign them at sign-off (closure report §9). The requests keep their reference letters A–D.

## 0. Decisions recorded (2026-12-05)

| Request | Decision | Owner's words (verbatim, from the 5.0.4 closure-preparation assignment received 2026-12-05; exact time not recorded) | Effect |
|---|---|---|---|
| **A** Canvas event boundary | **APPROVED / RESOLVED: option A1, keep the existing boundary** | "The owner explicitly approved retaining the existing boundary: Canvas events remain authoritative and read-only. NORTHSTAR personal event adjustments remain separate. NORTHSTAR must not modify Canvas events. Personal adjustments must not be written back to Canvas. This decision does not authorize changes to the existing Canvas integration." | No Canvas write path will be built under this decision. Requirement EV-03 is closed as "not implemented by owner decision". Risk R-504-02 is resolved by decision. The read-only allowlist and the server code stay as they are (no change in Phase 5.0.4: `git diff --stat 3279a7f 96d946b -- apps/web/server apps/web/src/domain/canvas-resources.ts` is empty). Options A2 (a design study for writes) and A3 were not chosen. Any future Canvas write capability needs a new owner decision and NSX-027 |
| **B** Rollback limitation | **ACCEPTED WITH DOCUMENTED LIMITATION: option B1** | "The owner explicitly approved accepting the documented rollback limitation for 5.0.4." | The limitation and the safe rollback procedure are in [ROLLBACK-LIMITATION-AND-PROCEDURE-5.0.4.md](ROLLBACK-LIMITATION-AND-PROCEDURE-5.0.4.md). The records are kept, not deleted; 5.0.3 cannot verify or restore data containing 5.0.4 adjustments. No 5.0.3.1 (option B2 not chosen); 5.0.3 stays closed. Risk R-504-03 is accepted. The 5.0.4.2 → 5.0.4.1 note (R-504-09), listed with Request B, is covered by the same document (§8) |
| **C** Formal closure | **APPROVED: Phase 5.0.4 FORMALLY CLOSED** (2026-12-06) | "The owner has formally approved closing Phase 5.0.4." Also: "Create one documentation-only local Git commit for the closure package. Do not push this commit to GitHub." (5.0.5 owner decision addendum, received 2026-12-06 UTC) | Closure recorded in PHASE-5.0.4-CLOSURE-REPORT.md §0 and §9, in one documentation-only local commit. Not pushed |
| **D** Hosted preview | **OPTIONAL, DEFERRED (current state D1: no hosted preview)** | The assignment says it "is optional and may remain deferred. It must not prevent closure." | Nothing pushed or deployed. Publishing still needs the owner's explicit authorization |

The original request texts follow, unchanged, for the record.

## 1. The requests as put to the owner (original text; decisions in §0)

### Request A — Official Canvas event writes: **APPROVED A1 (2026-12-05): keep the existing boundary**

| | |
|---|---|
| Need | The assignment asks that official Canvas edits happen "only via an existing authorized API; otherwise explain the limitation and offer a clearly distinguished personal override". |
| What exists today | NORTHSTAR's Canvas bridge is **read-only**: the BFF allowlist (5.0.1) permits only read-only GET requests to the approved endpoints, and the stored token is never exposed to the browser. **No authorized write path exists.** |
| What 5.0.4 does instead | A **personal adjustment** stored by NORTHSTAR (provider overlay; CALENDAR-EVENT-EDITING-SPECIFICATION.md §3). The editor says "NORTHSTAR cannot change Canvas events"; Canvas's values stay visible beside yours; nothing is sent to Canvas. |
| What writing to Canvas would take | (1) Canvas's public REST API has calendar-event endpoints (create / update / delete under `/api/v1/calendar_events`); per Canvas's own documentation, a student can normally change only events on their **own user calendar**, not course events created by instructors — **not verified against the institution's Canvas**; (2) an OAuth scope / developer-key configuration that allows writes, which the institution controls; (3) an **allowlist expansion** in the BFF (new method and path) with tests; (4) institutional authorization (NSX-027 is still open); (5) conflict handling when Canvas changes the event at the same time. |
| Options | **A1** keep personal adjustments only (current behaviour; recommended until NSX-027 is resolved). **A2** authorize a design study (documentation only) for writes to the student's own user-calendar events, to be implemented in a later phase after NSX-027. **A3** other. |
| Implemented | **Nothing.** The read-only allowlist (`apps/web/src/domain/canvas-resources.ts`, enforced by `apps/web/server/bff/canvas-allowlist.ts`) and all server code are unchanged: `git diff 3279a7f..HEAD -- apps/web/server apps/web/src/domain/canvas-resources.ts` is empty. |

### Request B — Acknowledge the 5.0.3 rollback limitation for Canvas event adjustments: **ACCEPTED B1 (2026-12-05)**

| | |
|---|---|
| Finding | Old-build compatibility check (evidence/old-build-compat-result-5.0.4.txt). If the device is taken back to the closed 5.0.3 build after Canvas event adjustments were made in 5.0.4: no data is lost (5.0.3 keeps the adjustments, shows Canvas's values, and 5.0.4 shows the adjustments again), but **two 5.0.3 functions do not work while an adjustment record exists**: Canvas page › "Verify data integrity" (throws; no message appears) and restoring a 5.0.4 personal export that contains adjustments (refused as a whole). |
| Why it cannot be fixed in 5.0.3 | 5.0.3 is formally closed and frozen; its validator has no entry for the new overlay type. |
| Mitigation | Rollback procedure, now in ROLLBACK-LIMITATION-AND-PROCEDURE-5.0.4.md (summary in DASHBOARD-PERSISTENCE-AND-RECOVERY.md §6); risk R-504-03. |
| Options | **B1** accept the limitation as documented (recommended). **B2** require a 5.0.3.1 compatibility update to the closed phase (would reopen 5.0.3; not recommended). **B3** other. |

### Request C — Owner acceptance and formal closure of Phase 5.0.4: **APPROVED (2026-12-06)**

After the physical iPad checklist (IPAD-MANUAL-VERIFICATION-CHECKLIST-5.0.4.md), the owner decides whether Phase 5.0.4 is closed. **(Decided 2026-12-06: approved, formally closed; §0.)** 2026-12-05: the owner reported testing 5.0.4.2 in Codespaces, including Apple Pencil, with no dashboard defects found. This is recorded in OWNER-TESTING-RECORD-5.0.4.md as an overall statement, not item by item. The closure package is in PHASE-5.0.4-CLOSURE-REPORT.md.

### Request D — Hosted preview (only if the owner wants one): **optional, deferred; does not block closure**

A hosted preview needs the branch or a build published, which the assignment says needs the owner's authorization first. **Nothing has been pushed or deployed.** Options: **D1** no hosted preview; continue with the private Codespace preview (current). **D2** authorize pushing the branch `claude/northstar-5-0-1-impl-re525z` so the owner's Codespace can fetch it (no deployment). **D3** other.

## 2. Earlier decisions that 5.0.4 relies on (unchanged)

| Decision | Effect in 5.0.4 |
|---|---|
| D-503-01 (C, defer announcements until NSX-027) | Announcements stay link-only; no widget retrieves announcement content |
| D-503-02 (A, concluded courses are history) | Widgets use active planning; concluded and archived courses are left out of planning widgets |
| D-503-03 (Week default) | Calendar default view unchanged |
| D-503-04 (5.0.3 formal closure) | 5.0.3 documents and its frozen version are not changed |
| 5.0.1 defaults (freshness 6 h / 24 h, refresh 30 min, history 400, runs 30, session 30 days, text 20,000) | Used as they are; the dashboard freshness chip uses the 5.0.1 freshness rule; no second freshness system |
| docs/VERSIONING-POLICY.md | 5.0.4 was frozen and failed qualification; the fix is **5.0.4.1** (the delivered build); any later application change becomes 5.0.4.2, 5.0.4.3, … |

## 3. Assignment instructions honoured

| Instruction | How |
|---|---|
| Do not deploy to production; do not change the frozen 4.4 application | No deployment; `git diff 3279a7f..HEAD` touches only `apps/web/` and `docs/` |
| Request authorization before publishing; do not assume the 5.0.3 branch was pushed | Nothing pushed; Request D |
| Do not retrieve announcement content; do not expand the allowlist | No new Canvas endpoint or method; the allowlist and the BFF server code are unchanged since 5.0.3 (empty diff, see Request A) |
| No fake Canvas records; no simulated data presented as Canvas | The simulated provider is labelled "Simulated provider (not Canvas)" on the dashboard and in its footnote; widgets show provenance labels |
| No credentials in widget code; widgets cannot bypass the bridge | Widgets read only the local projection; the widget registry has no network or URL-fetch building block (WIDGET-CATALOGUE-5.0.4.md §3) |
| Untrusted import / restore | Every stored, imported and restored layout is validated (`parseDashboardStore`, `importLayouts`, `sanitizeWidgetConfig`); NC-504-2, -3, -4 |
| No migration without documentation, backup, rollback and authorization | No migration: a new store plus optional fields (DASHBOARD-PERSISTENCE-AND-RECOVERY.md §5) |
| Do not weaken tests | No assertion was removed; the changed journeys only replaced the old dashboard heading text with the new greeting (TEST-EVIDENCE-MAP-5.0.4.md §4) |
| No claim of physical iPad or real Canvas verification | Both are listed as not done (PHASE-TRACKER-5.0.4.md) |
| Do not invent decision IDs or approvals | This register assigns none. Decisions A and B are recorded with the owner's own words (§0) |

## 4. Engineering decisions made within the assignment (reversible; listed for review)

| # | Decision | Reason |
|---|---|---|
| E1 | Remove framer-motion; use a CSS page transition driven by the same `routeTransition()` values | Bundle headroom (126 KiB raw); also removes the cause of R-501-05 (the leaving page rendering the new route) |
| E2 | Size spans: small 1×1, medium 1×2, wide 2×1, large 2×2 grid cells; columns 4 / 3 / 2 / 1 at ≥ 920 / 680 / 400 px | Matches the reference layout; 11" iPad landscape = 3 columns, 12.9" landscape = 4, portrait = 2 |
| E3 | Demo events become directly editable (they were read-only in 5.0.3); only your own events can be deleted | "Every displayed event has an editing pathway"; demo data is local, not Canvas |
| E4 | A cleared adjustment keeps its overlay record with empty (null) fields | Same as other 5.0.1 overlays; keeps the edit history |
| E5 | Undo / redo limited to 50 steps per tab; restore points limited to 10 per layout | Bounded storage |
| E6 | The fix after the failed 5.0.4 qualification is released as 5.0.4.1 rather than by un-freezing 5.0.4 | The policy forbids reusing a frozen version for different code, and `version:record` refuses it; 5.0.4 was never delivered, so nothing was shown to the owner as 5.0.4 |

## 5. 5.0.4.2 (layout management): decisions and requests

- **No owner decision was made or assumed during 5.0.4.2's implementation.** Requests A and B were decided afterwards, on 2026-12-05 (§0). Request C (acceptance and closure) and Request D (hosted preview) now concern the build 5.0.4.2.
- **Rollback note for Request B (extension):** rolling back from 5.0.4.2 to 5.0.4.1 keeps every saved layout but drops unsaved layout changes and the starter tag (R-504-09). It is listed for the owner's acknowledgement together with Request B; no action is needed unless a rollback is planned.
- **Engineering decisions within the assignment (reversible, for review):**
  1. Layouts are **saved explicitly**; changes are kept on the device as unsaved changes in between, so autosave can never lose work and a layout changes only when the student says so.
  2. **Layout limit kept at 24.** A first draft raised it to 48. The rollback check showed that 5.0.4.1 would silently drop layouts beyond 24, so it was reverted.
  3. **Everyday card order** changed so the default leaves no empty grid cells at 2, 3 and 4 columns (same cards and sizes). Existing saved layouts are not changed.
  4. **Reset to Default never overwrites** a customized default; it adds a fresh copy.
  5. **J47 test fix:** made weekday-independent (pre-existing defect, reproduced on the untouched 5.0.4.1 build).
