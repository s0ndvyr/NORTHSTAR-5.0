# Phase 5.0.4: Phase Tracker (final, for closure review)

Status as of 2026-12-06: **Phase 5.0.4 formally closed** (owner approval). Columns other than the last are unchanged from the closure package of 2026-12-05. Each column means exactly this. A cell is marked complete only where the cited evidence supports it.

- **Implemented:** the code is committed on branch `claude/northstar-5-0-1-impl-re525z`.
- **Automated tests passed:** the cited unit tests and browser journeys passed in a qualified build. For 5.0.4.2 rows this is `qualify.sh` on `96d946b` (QUALIFICATION-EVIDENCE-RECONCILIATION-5.0.4.md); earlier rows were qualified on `a15a922`. These are Chromium tests with the simulated provider, not a physical device.
- **Owner tested:** the owner reported testing it on their Codespaces preview of 5.0.4.2 (OWNER-TESTING-RECORD-5.0.4.md). **Owner-reported**, overall and not item by item. "Not reported" means the owner did not mention the area; it does not mean it failed.
- **Deployed:** a hosted preview or deployment of this build exists. **None does**: nothing was pushed or deployed (Request D, optional and deferred).
- **Real Canvas verified:** verified against a real Canvas tenant. **Not possible** until NSX-027. All Canvas-related tests used the simulated provider.
- **Formally accepted / closed:** the owner has signed off the phase (Request C). **Yes, 2026-12-06** (PHASE-5.0.4-CLOSURE-REPORT.md §9).

The development-time local runs by Claude (production build, screenshots) are part of development and are not listed as a separate kind of verification.

| Workstream | Implemented | Automated tests passed | Owner tested | Deployed | Real Canvas verified | Formally accepted / closed |
|---|---|---|---|---|---|---|
| D1 Version 5.0.4; bundle headroom (CSS page transition) | Yes (`6f87bc2`) | Yes | Not reported separately (part of the app the owner used) | No | n/a | **Yes** (closed 2026-12-06) |
| D2 Dashboard domain: registry, layouts, modes, snapshots, validation, storage, data selectors | Yes (`877ae4a`) | Yes (dashboard-model 24, dashboard-data 12 tests) | n/a (domain); exercised through the dashboard the owner tested | No | No (simulated provider only) | **Yes** (closed 2026-12-06) |
| D3 Dashboard Studio UI: grid, widgets, library, settings, layouts, modes, drag and resize, undo, autosave | Yes (`66412d4`) | Yes (J78–J86) | **Yes (owner-reported):** dashboard operation, moving and rearranging, Apple Pencil; no defects | No | No | **Yes** (closed 2026-12-06) |
| D4 Universal calendar event editing: direct edit, Canvas personal adjustment, deadlines through the assignment | Yes (`ab8ef1a`, `66412d4`) | Yes (calendar-event-adjustment 4 tests; J87–J89) | **Not reported** (iPad checks 17–19 not reported) | No | **No** (simulated Canvas events only; NSX-027) | **Yes** (closed 2026-12-06) |
| 5.0.4.1 Accessibility fix after the failed 5.0.4 qualification; J86 gradient sampling | Yes (`c6afe77`, `a15a922`) | Yes | Not reported separately (no VoiceOver, text size or Reduce Motion results) | No | n/a | **Yes** (closed 2026-12-06) |
| D5 Negative controls (NC-504-1..12), old-build compatibility, documents | Yes (`3936ad8`, `13ce01b`) | Yes (12 of 12 controls caught) | n/a | n/a | n/a | **Yes** (closed 2026-12-06) |
| **5.0.4.2** E1 Layout model: unsaved changes, Save / Save as new / Discard, starters, Reset to Default, empty layout, replacement, gap-aware sizes | Yes (`0e3c49e`, `8e9d8cd`) | Yes (dashboard-layouts 26 tests; NC-5042 12 of 12) | n/a (domain); exercised through the dashboard the owner tested | No | n/a (no Canvas change) | **Yes** (closed 2026-12-06) |
| **5.0.4.2** E2 Editor: toolbar, card menus, card library (add and replace), layout library, empty state, touch sizes, drag performance | Yes (`0e3c49e`) | Yes (J78–J86 on the new editor; J90–J98) | **Yes (owner-reported):** switching between cards, replacing and interacting with cards, moving and rearranging, Apple Pencil; no defects | No | No | **Yes** (closed 2026-12-06) |
| **5.0.4.2** E3 Rollback check against 5.0.4.1; 24-layout limit kept; J47 weekday fix; documents | Yes (`8e9d8cd`, `7e9093e`) | Yes | n/a | n/a | n/a | **Yes** (closed 2026-12-06) |
| Owner decisions | — | — | — | — | — | **A approved; B accepted** (2026-12-05); **C approved, closed** (2026-12-06); D deferred |
| Closure package (documentation only) | Yes: one documentation-only local commit after approval | n/a (no code change; no test rerun) | — | No | — | **Yes** |
| Official Canvas event writes | **No**: not built, by owner decision A (keep the read-only boundary) | — | — | — | — | Resolved by decision |
| Final visual refinement | Deferred to 5.0.6 (assignment) | — | — | — | — | — |

**Phase status: FORMALLY CLOSED (2026-12-06).** 5.0.4.2 is implemented, qualified and owner-tested (owner-reported); decisions A and B are recorded and C is approved.

Gaps that remain open regardless of closure:

- physical-device results for VoiceOver, text size, Reduce Motion, rotation, offline and calendar editing;
- real Canvas (NSX-027);
- any hosted preview.

See PHASE-5.0.4-CLOSURE-REPORT.md §6.
