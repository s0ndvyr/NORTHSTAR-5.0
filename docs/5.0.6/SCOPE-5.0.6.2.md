# NORTHSTAR 5.0.6.2 — Visual and Motion Foundation: scope

Authority: the owner's "NORTHSTAR 5.0.6.2 — Visual and Motion Foundation" authorization (2026-12-14). Where the
5.0.6.1 handoff's starting specification asked for more or less than that authorization, the authorization wins and the
difference is listed in HANDOFF-5.0.6.2.md.

## Identity

- **Branch:** `development/5.0.6.2-visual-motion-foundation`, created from `bf97a6a` (the accepted 5.0.6.1 head; verified equal to `origin/development/5.0.6.1-academic-architecture`, clean tree).
- **Application version:** **5.0.6.1** (VERSIONING-POLICY.md, D-5): 5.0.6 frozen, bumped once with the first application change. Documentation-only commits do not bump it.
- **Not deployed and not merged.** Preview runs 5.0.5.7, production 5.0.5.6.

## In scope (authorization sections 2–13)

| # | Item | Where |
|---|---|---|
| 1 | Formal closure of 5.0.6.1 | ACCEPTANCE-5.0.6.1.md |
| 2 | Owner decision on archived and concluded course pinning, recorded verbatim, implemented and tested | OWNER-DECISIONS-5.0.6.md D-5062-01; J147 |
| 3 | Semantic colour architecture: roles for surfaces, text, lines, accents, interactive states, feedback and overlays; consolidation of duplicated colours and Light overrides; theme compatibility; no destructive migration | DESIGN-SYSTEM-5.0.6.2.md |
| 4 | Contrast review of the six personal course colours | DESIGN-SYSTEM-5.0.6.2.md §5; J148 |
| 5 | In-house motion foundation with reduced-motion alternatives; no animation library | MOTION-FOUNDATION-5.0.6.2.md; J149–J152 |
| 6 | iPad and Safari: safe areas, dynamic viewport, portrait layout, Assignments filter overflow, Home Screen icon, offline fonts | IPAD-AND-PWA-5.0.6.2.md; J153–J157 |
| 7 | Performance budgets kept without raising any limit | PERFORMANCE-5.0.6.2.md |
| 8 | Full local qualification and the GitHub test-only workflow | QUALIFICATION-5.0.6.2.md |

## Protected (unchanged and re-tested)

Canvas authentication, token handling, encryption, Worker, endpoints and permissions; the database schema; the academic
domain model; the backup format; the six course workspace tabs, switching, pins, order, colours and icons; Settings
groups; Dashboard Studio (29 cards, 4 sizes, 3 modes, 3 starter layouts, named and empty layouts, drag and resize,
undo and redo, import and export, reset and recovery, touch, Pencil and keyboard, the saved-layout format); the
`northstar-theme` key and the `northstar-5-appearance-v1` store; AI stays deferred.

## Out of scope (authorization section 14)

The finished Midnight experience (5.0.6.3; needs the Midnight reference, D-1), the Theme Worlds and their architecture,
a sixth world, user themes, a full course appearance editor, a dashboard redesign, new academic features, AI and any
deployment.

## Acceptance requirements

The twenty requirements of authorization section 13 are tracked one by one in HANDOFF-5.0.6.2.md §Acceptance, each with
its evidence or the exact reason it is not met.
