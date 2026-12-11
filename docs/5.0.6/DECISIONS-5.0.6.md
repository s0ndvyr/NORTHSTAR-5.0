# NORTHSTAR 5.0.6 — Owner decisions

| ID | Date | Decision | Source |
|---|---|---|---|
| D-2 | 2026-12-11 | Academic information architecture approved, with refinements. Home stays the overview and customizable dashboard. Courses is the course discovery and organization destination. Each course gets a workspace with six tabs: Overview, Work, Calendar, Grades, Materials and Notes. Global tools remain independently accessible. Course tabs reuse existing components and data. Settings is regrouped. Official Canvas and personal NORTHSTAR information stay visibly distinct. Navigation preserves context and makes switching courses easy. | 5.0.6.1 authorization §2 |
| D-5 | 2026-12-11 | Version numbering: docs/VERSIONING-POLICY.md controls. The seven mini-phases are development identifiers, not versions. The first application build of the 5.0.6 phase is **5.0.6**; later application changes take 5.0.6.1, 5.0.6.2 and so on. | 5.0.6.1 authorization §2 |
| D-6 | 2026-12-11 | Personal course presentation preferences approved: colour, icon, pinning and custom order. They are NORTHSTAR-owned and never written into Canvas records. Cover art is deferred. This phase builds validated persistence and the minimum controls; the polished editor belongs to 5.0.6.6. | 5.0.6.1 authorization §2 |
| D-5061-01 | 2026-12-11 | Amend OD-501-06 for 5.0.6: JavaScript raw 890 → 925 KiB, JavaScript gzip 262 → 272 KiB. CSS raw 135, CSS gzip 30 and total gzip 300 are unchanged. Measured before the amendment: 904.7 raw and 265.4 gzip. About 11 KiB is new features; about 8 KiB is the model-hook split, whose object property names the minifier cannot shorten. The total gzip limit (300) now binds before JS gzip 272 and CSS gzip 30 are both used, and the budget test states this. The longer-term world-chunk policy (audit D-4) stays open for 5.0.6.2. | Owner answer in session, 2026-12-11 ("Raise JS to 925 / 272 KiB") |
| D-5061-02 | 2026-12-11 | 5.0.5.7 is frozen in the version ledger as accepted (preview `0b64e6d9`, report NSR-20261211-sa28ga). | Owner acceptance of 5.0.5.7, 2026-12-11 |

**Not changed by 5.0.6.1.**
- Canvas allowlist (12 GET resources), BFF and Worker.
- Token encryption, D1 schema, academic domain model.
- Dashboard Studio storage schema and the frozen 4.4 app.
- No production deployment, and no AI work.

**Still open (audit 5.0.6.0).**
- D-1 Midnight reference (needed for 5.0.6.3).
- D-3 Light theme.
- D-4 world bundle policy.
- D-7 animation technology.
- D-8 sixth world and world navigation scope.
- D-9 performance bar.
