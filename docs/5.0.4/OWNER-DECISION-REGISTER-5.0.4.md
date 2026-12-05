# Phase 5.0.4 — Owner Decision Register

**No owner decision has been made in Phase 5.0.4.** This register records the requests that need one. Each request is labelled A–D for reference only; **no decision ID has been assigned** and no approval is implied. When the owner decides, the decision is recorded here with the owner's own words, date and the ID the owner chooses (earlier phases used D-50N-NN).

## 1. Requests awaiting the owner

### Request A — Official Canvas event writes (not implemented; authorization needed before any work)

| | |
|---|---|
| Need | The assignment asks that official Canvas edits happen "only via an existing authorized API; otherwise explain the limitation and offer a clearly distinguished personal override". |
| What exists today | NORTHSTAR's Canvas bridge is **read-only**: the BFF allowlist (5.0.1) permits only read-only GET requests to the approved endpoints, and the stored token is never exposed to the browser. **No authorized write path exists.** |
| What 5.0.4 does instead | A **personal adjustment** stored by NORTHSTAR (provider overlay; CALENDAR-EVENT-EDITING-SPECIFICATION.md §3). The editor says "NORTHSTAR cannot change Canvas events"; Canvas's values stay visible beside yours; nothing is sent to Canvas. |
| What writing to Canvas would take | (1) Canvas's public REST API has calendar-event endpoints (create / update / delete under `/api/v1/calendar_events`); per Canvas's own documentation, a student can normally change only events on their **own user calendar**, not course events created by instructors — **not verified against the institution's Canvas**; (2) an OAuth scope / developer-key configuration that allows writes, which the institution controls; (3) an **allowlist expansion** in the BFF (new method and path) with tests; (4) institutional authorization (NSX-027 is still open); (5) conflict handling when Canvas changes the event at the same time. |
| Options | **A1** keep personal adjustments only (current behaviour; recommended until NSX-027 is resolved). **A2** authorize a design study (documentation only) for writes to the student's own user-calendar events, to be implemented in a later phase after NSX-027. **A3** other. |
| Implemented | **Nothing.** The read-only allowlist (`apps/web/src/domain/canvas-resources.ts`, enforced by `apps/web/server/bff/canvas-allowlist.ts`) and all server code are unchanged: `git diff 3279a7f..HEAD -- apps/web/server apps/web/src/domain/canvas-resources.ts` is empty. |

### Request B — Acknowledge the 5.0.3 rollback limitation for Canvas event adjustments

| | |
|---|---|
| Finding | Old-build compatibility check (evidence/old-build-compat-result-5.0.4.txt). If the device is taken back to the closed 5.0.3 build after Canvas event adjustments were made in 5.0.4: no data is lost (5.0.3 keeps the adjustments, shows Canvas's values, and 5.0.4 shows the adjustments again), but **two 5.0.3 functions do not work while an adjustment record exists**: Canvas page › "Verify data integrity" (throws; no message appears) and restoring a 5.0.4 personal export that contains adjustments (refused as a whole). |
| Why it cannot be fixed in 5.0.3 | 5.0.3 is formally closed and frozen; its validator has no entry for the new overlay type. |
| Mitigation | Rollback procedure in DASHBOARD-PERSISTENCE-AND-RECOVERY.md §6; risk R-504-03. |
| Options | **B1** accept the limitation as documented (recommended). **B2** require a 5.0.3.1 compatibility update to the closed phase (would reopen 5.0.3; not recommended). **B3** other. |

### Request C — Owner acceptance and formal closure of Phase 5.0.4

After the physical iPad checklist (IPAD-MANUAL-VERIFICATION-CHECKLIST-5.0.4.md), the owner decides whether Phase 5.0.4 is closed. **The phase is not closed.**

### Request D — Hosted preview (only if the owner wants one)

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
| Do not invent decision IDs or approvals | This register assigns none |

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

- **No owner decision was made or assumed in 5.0.4.2.** Requests A–D are unchanged and still open. Request C (acceptance and closure) and Request D (hosted preview) now concern the build 5.0.4.2.
- **Rollback note for Request B (extension):** rolling back from 5.0.4.2 to 5.0.4.1 keeps every saved layout but drops unsaved layout changes and the starter tag (R-504-09). It is listed for the owner's acknowledgement together with Request B; no action is needed unless a rollback is planned.
- **Engineering decisions within the assignment (reversible, for review):**
  1. Layouts are **saved explicitly**; changes are kept on the device as unsaved changes in between, so autosave can never lose work and a layout changes only when the student says so.
  2. **Layout limit kept at 24.** A first draft raised it to 48. The rollback check showed that 5.0.4.1 would silently drop layouts beyond 24, so it was reverted.
  3. **Everyday card order** changed so the default leaves no empty grid cells at 2, 3 and 4 columns (same cards and sizes). Existing saved layouts are not changed.
  4. **Reset to Default never overwrites** a customized default; it adds a fresh copy.
  5. **J47 test fix:** made weekday-independent (pre-existing defect, reproduced on the untouched 5.0.4.1 build).
