# NORTHSTAR 5.0.6 — Owner decisions

(Renamed from DECISIONS-5.0.6.md on 2026-12-14, as the 5.0.6.2 authorization asks. The contents and numbering are unchanged; 5.0.6.x decisions are numbered D-506N-NN by mini-phase.)

| ID | Date | Decision | Source |
|---|---|---|---|
| D-2 | 2026-12-11 | Academic information architecture approved, with refinements. Home stays the overview and customizable dashboard. Courses is the course discovery and organization destination. Each course gets a workspace with six tabs: Overview, Work, Calendar, Grades, Materials and Notes. Global tools remain independently accessible. Course tabs reuse existing components and data. Settings is regrouped. Official Canvas and personal NORTHSTAR information stay visibly distinct. Navigation preserves context and makes switching courses easy. | 5.0.6.1 authorization §2 |
| D-5 | 2026-12-11 | Version numbering: docs/VERSIONING-POLICY.md controls. The seven mini-phases are development identifiers, not versions. The first application build of the 5.0.6 phase is **5.0.6**; later application changes take 5.0.6.1, 5.0.6.2 and so on. | 5.0.6.1 authorization §2 |
| D-6 | 2026-12-11 | Personal course presentation preferences approved: colour, icon, pinning and custom order. They are NORTHSTAR-owned and never written into Canvas records. Cover art is deferred. This phase builds validated persistence and the minimum controls; the polished editor belongs to 5.0.6.6. | 5.0.6.1 authorization §2 |
| D-5061-01 | 2026-12-11 | Amend OD-501-06 for 5.0.6: JavaScript raw 890 → 925 KiB, JavaScript gzip 262 → 272 KiB. CSS raw 135, CSS gzip 30 and total gzip 300 are unchanged. Measured before the amendment: 904.7 raw and 265.4 gzip. About 11 KiB is new features; about 8 KiB is the model-hook split, whose object property names the minifier cannot shorten. The total gzip limit (300) now binds before JS gzip 272 and CSS gzip 30 are both used, and the budget test states this. The longer-term world-chunk policy (audit D-4) stays open for 5.0.6.2. | Owner answer in session, 2026-12-11 ("Raise JS to 925 / 272 KiB") |
| D-5061-02 | 2026-12-11 | 5.0.5.7 is frozen in the version ledger as accepted (preview `0b64e6d9`, report NSR-20261211-sa28ga). | Owner acceptance of 5.0.5.7, 2026-12-11 |
| D-5062-01 | 2026-12-14 | **Archived and concluded course pinning.** Active, accessible pinned courses appear in the main Pinned section. Archived, concluded or otherwise inactive courses do not appear in the main Pinned section. Their personal pin preferences are retained. They remain accessible through the Archived section. If a course becomes active and accessible again, its previous pin preference is restored. No Canvas record or official academic course data may be changed to implement this behavior. No preference may be deleted merely because a course is archived, concluded or temporarily inaccessible. | 5.0.6.2 authorization §2 (recorded exactly) |
| D-5062-02 | 2026-12-14 | 5.0.6.1 mini-phase closed (application version 5.0.6, frozen in the ledger); 5.0.6.2 authorized. First application build of 5.0.6.2 is version 5.0.6.1 (D-5). No deployment authorized. | 5.0.6.2 authorization §1–§3 |
| D-5063-01 | 2026-12-17 | **5.0.6.2 accepted and closed.** Every item of the owner's physical iPad acceptance checklist passed on the preview (Worker `northstar-preview`, https://northstar-preview.s0ndvyr.workers.dev, application 5.0.6.1, deployment commit `5a3d4ab`, run 50058427170). 5.0.6.1 is frozen in the version ledger. Accepted limitations carried forward: Canvas Files (403) and Pages (404) restricted by the school; latin-only fonts; the items in HANDOFF-5.0.6.2.md. | Owner, "Experience Transformation" directive, 2026-12-17 |
| D-5063-02 | 2026-12-17 | **New development model.** The former mini-phases 5.0.6.3–5.0.6.6 (Midnight, Theme Worlds architecture, official worlds, customization) become workstreams of one continuous initiative, the Experience Transformation, without approval gates between them. Engineering decisions inside the established boundaries are delegated; the owner is asked only about product direction, user data, security, spending or irreversible operations. Preview deployments to `northstar-preview` continue behind the existing approval gate; production (`northstar-505`) stays untouched. Application versions continue under VERSIONING-POLICY.md (first build: 5.0.6.2). | Same |
| D-5063-03 | 2026-12-17 | **D-1 (Midnight reference) resolved as a documented proposal.** The locked Midnight reference is not recoverable (audit F.3: no image or design file exists in the repository or its history). The owner supplied three new inspiration images, explicitly not approved layouts. Midnight is therefore developed as a documented design proposal (DESIGN-LANGUAGE.md) anchored on the accepted 5.0.6.2 Midnight, the brand mark and those images; the owner reviews it on the iPad preview. | Same; audit F.3 |

**Not changed by 5.0.6.1.**
- Canvas allowlist (12 GET resources), BFF and Worker.
- Token encryption, D1 schema, academic domain model.
- Dashboard Studio storage schema and the frozen 4.4 app.
- No production deployment, and no AI work.

**Still open (audit 5.0.6.0).**
- D-1 Midnight reference: resolved as a documented proposal (D-5063-03).
- D-3 Light theme.
- D-4 world bundle policy.
- D-7 animation technology.
- D-8 sixth world and world navigation scope.
- D-9 performance bar.
