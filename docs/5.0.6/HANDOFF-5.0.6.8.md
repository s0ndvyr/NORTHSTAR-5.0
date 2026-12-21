# Handoff — application 5.0.6.8 (unique Theme Worlds)

Branch `development/5.0.6.8-unique-theme-worlds`, from `f3a160f` (5.0.6.7, accepted and closed, D-5067-01). Decisions:
- **D-5068-01:** own shell and components per world.
- **D-5068-02:** on-demand world styles and first-load budgets.

What changed and how it is built: UNIQUE-WORLDS-5.0.6.8.md.

Not changed:
- academic data and behaviour, Canvas, BFF, Worker and D1;
- authentication and persistence (no new storage keys);
- Dashboard Studio and production.

## Qualification

| Run | Commit | Result |
| --- | --- | --- |
| Local `qualify.sh` | `adeb4ee` | **Failed, 1 journey**. Steps 1–26 passed, including the default and CSP browser passes (178/2 and 179/1). In the third pass (O-2 gate closed), J110 (scheduled sync) timed out waiting for its second automatic refresh after a 31-minute mocked-clock jump. It passed in the other two passes. It also passed 12/12 alone and 16/16 under parallel load on the same build. Not reproducible; J110 had rare timeouts under load before (5.0.6.5 §7.1). Recorded as an observed flake, not waived: qualification was re-run in full |
| Local `qualify.sh` | `adeb4ee` | Aborted before testing: port 4173 was still held by a preview server left from my own J110 load run. Environment, not code. The stray server was stopped |
| Local `qualify.sh` (28 steps) | **`adeb4ee`** | **ALL STEPS PASSED**, exit 0. Vitest 756/756; Worker 114/114 and journeys 12/12; browser default 178 passed / 2 skipped, CSP 179 / 1, gate closed 176 / 4 |
| GitHub run [50703195615](https://github.com/s0ndvyr/NORTHSTAR-5.0/actions/runs/50703195615) | **`b878933` (5.0.6.8, frozen)** | **Qualification passed**: 26/26; browser 178 passed / 2 skipped, CSP 179 / 1, gate closed 176 / 4; Worker journeys 12/12. Approval check passed. Approved by the owner. **Deployed 2026-12-21 05:33 UTC**: Cloudflare version `a3063577`, 25/25 live checks |

Bundle (D-5068-02):
- JavaScript: 975.16 / 990 KiB raw, 288.77 / 294 KiB gzip.
- CSS first load (base 124.48 + Nebula 4.95): 129.43 / 140 KiB raw, 24.42 / 30 KiB gzip.
- Total gzip: 313.19 / 320 KiB.
- Largest world: 4.95 / 12 KiB.

## Preview

The freeze commit starts the "NORTHSTAR preview deploy" workflow. GitHub qualification runs first. The deploy then waits in
the `northstar-preview` environment for the owner's approval, and deploys only `northstar-preview` and its own D1
database. Production (`northstar-505`, 5.0.5.6) is never touched. **Deployed and verified (2026-12-21).**
- Deploy log:
  - migrations: "No migrations to apply"
  - BFF_SECRET and CREDENTIAL_KEY_G1: "already set; kept"
  - owner passphrase: reinstalled from the GitHub environment secret; A-4h confirms the Worker uses it
  - live checks: 25/25, including A-2j (the deployed bundle is served)
- Independent browser check of the live preview (landscape and portrait, every world, four pages each):
  - badge `PREVIEW · 5.0.6.8 · b878933`; health reports northstar-preview 5.0.6.8
  - `index.html` lists all six world files; Midnight fetched none of them
  - every shell as designed: Ember, Frost and Light docked at x=0; Nebula's rail 100 px; Glass inset 16 px; Ember in serif
  - the same navigation in every world
  - no sideways or page scrolling and nothing off screen
  - no script errors
- Production `northstar-505` still reports 5.0.5.6.

**Defect found in this check (not caught by the journeys).** The world badge styling is partly overridden. The shared badge rule is `.cw-status.cw-status` (doubled for specificity), which out-ranks the worlds' `[data-theme] :where(.cw-status)` overrides. Affected:
- Ember: square badge corners.
- Frost: solid borderless chips.
- Light: borderless badges.

Nebula's and Glass's badge glow is unaffected, because the base rule does not set that property. This is visual only: badge text, colour and status are correct. The fix belongs in the next version: raise the world selectors to `.cw-status.cw-status`, and add a journey assertion on a badge per world.

## Physical iPad checklist (not yet performed)

1. Settings › Appearance and Worlds: does every preview show a different shell? Choose each world in turn:
   - Nebula: slim capsule rail.
   - Ember: docked serif sidebar.
   - Liquid Glass: floating capsule top bar.
   - Frost: white docked sidebar with a blue selection.
   - Aurora: no rail panel.
   - Light: classic docked layout.
   - Midnight: floating rail.
2. In each world, in landscape and portrait: Dashboard, Assignments, a course and Calendar.
   - Is everything reachable and readable?
   - Does anything feel cramped (Nebula's captions, Ember's portrait labels)?
3. Motion character: compare Frost (quickest) and Liquid Glass (most fluid) when changing pages and moving a dashboard card.
4. Offline: open the Home Screen app once online, then switch off Wi-Fi and choose a different world. It should restyle fully.
5. With Reduce Motion on, nothing slides or scales in any world. With Reduce Transparency on, Liquid Glass becomes
   nearly opaque.

No frame-rate claim is made. That can only come from this check.

## Known limitations

- Midnight remains the base design. Its shell is in the shared stylesheets, not in a world file.
- The world gallery fetches all six world files (about 8 KiB gzip in total) the first time Settings opens. Offline, they come
  from the service worker.
- Carried forward: 43 selectors still refine each other across shared files; Canvas Files and Pages limitations
  (D-5063-01); the production deploy workflow's secret-creation decision remains open.
