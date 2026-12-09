# Phase 5.0.4 — Risk Register

Every risk still open at the 5.0.3 closure is carried here with its original ID. Nothing was silently closed: a row that changed status says why.

## New in 5.0.4

| ID | Risk | Likelihood · Impact | Mitigation | Status / owner action |
|---|---|---|---|---|
| R-504-01 | **Physical iPad verification of Dashboard Studio and event editing not done.** Safari on iPadOS, finger and Apple Pencil drag and resize, rotation while customizing, VoiceOver names, text size and Reduce Motion may differ from emulated Chromium | Medium · Medium | J86 at 11" portrait / landscape and 12.9" landscape (columns, no overflow, 24 px targets, names, unique ids, AA contrast in both themes); button and keyboard alternatives for every drag | **Reduced, open:** the owner reported testing 5.0.4.2 on their Codespaces preview with Apple Pencil, with no dashboard defects (OWNER-TESTING-RECORD-5.0.4.md, owner-reported, not item by item). VoiceOver, text size, Reduce Motion, rotation, offline and event editing (checks 13–20) have no recorded device result |
| R-504-02 | **Official Canvas event edits are not possible.** A student may expect a change to reach Canvas | Medium · Medium | The adjustment editor states that Canvas is not changed; Canvas's values are shown beside yours; "your adjustment" labels | **Resolved by owner decision A (2026-12-05):** the read-only boundary is kept on purpose; personal adjustments are never written to Canvas |
| R-504-03 | **Rollback to 5.0.3 with event adjustments present:** 5.0.3's "Verify data integrity" throws and its restore refuses a 5.0.4 personal export containing adjustments (no data loss) | Low · Low | Documented procedure (DASHBOARD-PERSISTENCE-AND-RECOVERY.md §6); evidence/old-build-compat-result-5.0.4.txt | **Accepted by owner decision B (2026-12-05):** the limitation is accepted; procedure in ROLLBACK-LIMITATION-AND-PROCEDURE-5.0.4.md. The records are kept, not deleted |
| R-504-04 | **Dashboard layouts are per device and browser** (no sync); clearing website data removes them | Medium · Low | Layout export / import; restore points; backup copy | Accepted (by design; single-user local app) |
| R-504-05 | **Reminders are in-app only**; a student may expect a system notification | Medium · Low | The Reminders widget and event detail say when; the specification says no notification is sent | Open — candidate for a later phase (would need the owner's decision on notifications) |
| R-504-06 | **localStorage size.** A dashboard with many long notes approaches the 1.5 M-character limit or the browser quota (5.0.4.2: unsaved changes can double a layout's size while they exist) | Low · Low | Limits (40 cards, 24 layouts, 20,000-character notes, 10 restore points per layout); "Not saved: the dashboard is too large" shown honestly; nothing is lost from the previous copy | Accepted |
| R-504-08 | **Qualification failure of 5.0.4 (occurred):** five accessibility sweeps failed on the dashboard (Light text over the card gradient 4.1–4.49:1; Light status chips 4.27 / 4.32:1; 24 px links measured mid-animation at 23.5 px). J86 had checked solid backgrounds only | Occurred · Medium | Fixed in 5.0.4.1 (no fade or scale on entry; solid Light cards; darker chips; 26 px links); J86 now samples gradients; the failed log is kept | **Closed** by 5.0.4.1 and its qualification |
| R-504-09 | **Rollback from 5.0.4.2 to 5.0.4.1 drops unsaved layout changes and the starter tag** on 5.0.4.1's first save (saved layouts are all kept; verified against the untouched 5.0.4.1 code) | Low · Low | Layout limit kept at 24 (a higher limit would have lost layouts silently: found by the check and avoided); the Unsaved badge and bar; the 5.0.4.2 text stays in the backup copy until 5.0.4.1's second save; LAYOUT-MANAGEMENT-5.0.4.2.md §9 | **Documented** (acknowledged with Request B, 2026-12-05): Save or Discard before rolling back (ROLLBACK-LIMITATION-AND-PROCEDURE-5.0.4.md §8) |
| R-504-10 | **Physical iPad verification of the 5.0.4.2 editor not done** (card menus, Replace, layout library, Pencil on the new controls, VoiceOver menu semantics) | Medium · Medium | J90–J98, J86 on every editor surface; touch and pen emulation in Chromium (J96) is not an iPad | **Reduced, open:** owner-reported testing of the editor (card switching, replacement, moving and rearranging, Apple Pencil; no defects). VoiceOver menu semantics (14), text size and zoom (30) and the 40-card check (29) were not reported |
| R-504-11 | **A legacy Everyday in the 5.0.4 order** no longer matches the default exactly, so Reset to Default adds "Everyday 2" instead of showing it | Low · Low | Stated in the confirmation ("a new layout … will be added"); nothing deleted; unit test | Accepted (documented) |
| R-504-12 | **Test defect (occurred, fixed):** J47 assumed tomorrow is in the current calendar week and failed on Saturdays — also on the untouched 5.0.4.1 build (checked) | Occurred · Low | J47 moves to the next week on a Saturday (assertion unchanged); recorded in the evidence map | **Closed** by 5.0.4.2 |
| R-504-07 | A widget's derived figure could be read as official (e.g. progress as a grade) | Low · Medium | Same rules as 5.0.3 ("not a grade", official vs completed by you, Canvas grade only when Canvas shows it); source labels | Mitigated |

## Carried from 5.0.3 (original IDs kept)

| ID | Risk | Status in 5.0.4 |
|---|---|---|
| R-503-02 | NSX-027 institutional authorization; no real Canvas verification | **Open** — unchanged; all Canvas tests use the simulated provider |
| R-503-03 | Bundle headroom (JavaScript 780.87 / 800 KiB raw at 5.0.3) | **Improved, open (monitored):** framer-motion removed; the 5.0.4 build is measured in TEST-EVIDENCE-MAP-5.0.4.md §1; budgets unchanged |
| R-503-11 (= R-501-05, R-502-14) | Route-transition input loss (the leaving page briefly rendered the new route) | **Cause removed, open until owner confirmation:** the CSS transition has no exit render, so the new route is rendered once. The journey that types after the page settles is kept as it was (no assertion changed). Not separately verified on a physical device |
| R-503-14 (= R-502-07, R-501-07) | Local data and archives are not encrypted | **Open, carried** to 5.0.6 (security review). 5.0.4 adds the dashboard store (personal widget text) to what is stored in plaintext |
| R-503-15 (= R-501-06) | In-memory BFF sessions | **Open, carried** to 5.0.6 (unchanged; no server change in 5.0.4) |
| R-503-04 | Older builds ignore newer fields | Extended by R-504-03; 5.0.3 keeps every 5.0.4 field (verified) |
| R-503-05, -06, -07, -08, -12 | Time-zone database, recurrence bound, version history, same-module suggestions, fixed demo term | Accepted, unchanged |
| R-503-10 | Announcements not retrieved | **Deferred** by D-503-01 (unchanged) |
| R-503-16 | A version number mistaken for a release | Mitigated (unchanged): PREVIEW in every build; no deployment |

Product boundary (unchanged): Canvas stays authoritative for official academic information; no quiz engine, submission system, discussion posting or document editor; no unauthorized Canvas writes.
