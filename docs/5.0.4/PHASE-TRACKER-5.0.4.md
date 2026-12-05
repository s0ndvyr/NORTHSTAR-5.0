# Phase 5.0.4 — Phase Tracker

Each status is separate and means exactly this:

- **Implemented** — the code is committed on the branch.
- **Automated tests passed** — the cited unit tests and browser journeys passed in the qualified build (`qualify.sh`, a15a922).
- **Locally tested** — Claude ran the production build in the development environment (Chromium, iPad-size windows, simulated provider) and looked at it with screenshots during development. This is not a physical-device test.
- **Deployed to preview** — a hosted preview of this build exists. **None does** (nothing pushed or deployed; Request D).
- **Real Canvas verified** — verified against a real Canvas tenant. **Not possible** until NSX-027.
- **Physical iPad verified** — the owner completed the iPad checklist on a real iPad. **Not yet**; Claude cannot do this.

Status as of 2026-12-05. The **Automated tests passed** column for 5.0.4.2 rows refers to the 5.0.4.2 qualification (`96d946b`); earlier rows to a15a922.

| Workstream | Implemented | Automated tests passed | Locally tested | Deployed to preview | Real Canvas verified | Physical iPad verified |
|---|---|---|---|---|---|---|
| D1 Version 5.0.4; bundle headroom (CSS page transition) | Yes (`6f87bc2`) | Yes | Yes | No | n/a | No (owner) |
| D2 Dashboard domain: registry, layouts, modes, snapshots, validation, storage, data selectors | Yes (`877ae4a`) | Yes (dashboard-model 24, dashboard-data 12 tests) | Yes | No | No (simulated provider only) | n/a (domain) |
| D3 Dashboard Studio UI: grid, widgets, library, settings, layouts, modes, drag / resize, undo, autosave | Yes (`66412d4`) | Yes (J78–J86) | Yes | No | No | **No (owner)** |
| D4 Universal calendar event editing: direct edit, Canvas personal adjustment, deadlines via assignment | Yes (`ab8ef1a`, `66412d4`) | Yes (calendar-event-adjustment 4 tests; J87–J89) | Yes | No | **No** (simulated Canvas events only; NSX-027) | **No (owner)** |
| 5.0.4.1 Accessibility fix after the failed 5.0.4 qualification (contrast, target size); J86 gradient sampling | Yes (`c6afe77`, `a15a922`) | Yes | Yes | No | n/a | **No (owner)** |
| D5 Negative controls (NC-504-1..12), old-build compatibility, documents | Yes (`3936ad8`, documentation commit) | Yes (12 of 12 controls caught) | n/a | n/a | n/a | n/a |
| **5.0.4.2** E1 Layout model: unsaved changes, Save / Save as new / Discard, starters, Reset to Default, empty layout, replacement, gap-aware sizes | Yes (`0e3c49e`, `8e9d8cd`) | Yes (dashboard-layouts 26 tests; 12 of 12 negative controls NC-5042) | Yes | No | n/a (no Canvas change) | n/a (domain) |
| **5.0.4.2** E2 Editor: toolbar, card menus, card library (add / replace), layout library, empty state, touch sizes, drag performance | Yes (`0e3c49e`) | Yes (J78–J86 moved to the new editor; J90–J98 new) | Yes (screenshots during development) | No | No | **No (owner; checks 21–30 added)** |
| **5.0.4.2** E3 Rollback check against untouched 5.0.4.1; 24-layout limit kept; J47 weekday fix; documents | Yes (`8e9d8cd`, documentation commit) | Yes | n/a | n/a | n/a | n/a |
| Official Canvas event writes | **No** — not authorized (Request A) | — | — | — | — | — |
| Final visual refinement | Deferred to 5.0.6 (assignment) | — | — | — | — | — |

Phase status: **5.0.4.2 implemented and qualified; awaiting owner review.** Not closed (Request C).
