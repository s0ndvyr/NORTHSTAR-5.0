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

QUALIFICATION_TABLE

## Preview

The freeze commit starts the "NORTHSTAR preview deploy" workflow. GitHub qualification runs first. The deploy then waits in
the `northstar-preview` environment for the owner's approval, and deploys only `northstar-preview` and its own D1
database. Production (`northstar-505`, 5.0.5.6) is never touched.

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
