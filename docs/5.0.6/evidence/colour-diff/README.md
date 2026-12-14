# Colour-diff harness (5.0.6.2 evidence)

The tools used to migrate NORTHSTAR's stylesheets to semantic colour roles and to prove the migration changed nothing
visible (DESIGN-SYSTEM-5.0.6.2.md §2–§4). Not part of CI; kept so the 5.0.6.3 Midnight work can re-run them.

Run from `apps/web`:

1. `npx vite build --outDir /tmp/before` on the reference commit, then `node <here>/snap.cjs /tmp/before before.json`
   (serves the build, records computed colour properties of every rendered element on 50 screens: 21 routes and four
   overlays, Midnight and Light, 1194×834, reduced motion).
2. The same for the changed build into `after.json`.
3. `python3 <here>/group.py before.json after.json 0.01` groups every difference by theme, element, property and value,
   aligning elements by tag sequence. `diff.py` holds the CIE76 ΔE helpers it uses.

`migrate.py <ΔE>` is the migration itself (run against the 5.0.6.1 stylesheets in `src/`): it pairs base declarations
with their Light overrides, clusters the pairs (text exactly, other properties within the given ΔE), writes roles into
`tokens.css`, rewrites the declarations, removes the replaced Light overrides and writes `roles.json` next to itself.
The later steps of the 5.0.6.2 migration (outlier names, palette pruning, single-use palette values written into roles,
Light values equal to Midnight not repeated, the `--ns-role-` → `--ns-` rename) were small one-off scripts described in
DESIGN-SYSTEM-5.0.6.2.md §2.
