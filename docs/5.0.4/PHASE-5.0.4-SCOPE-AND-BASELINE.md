# Phase 5.0.4 — Scope and Baseline

## 1. Baseline

| Item | Value |
|---|---|
| Previous phase | **5.0.3 — Courses, Calendar & Resources: formally closed** (owner decision D-503-04, 2026-12-03 UTC) |
| 5.0.3 closure commit (documentation) | `3279a7f` — the 5.0.3 history is kept unchanged (no 5.0.3 document was edited by 5.0.4) |
| 5.0.3 qualified application build | `3172c0fdb7b83f340a824e990a3cc88861f78ebd` (application version 5.0.3, frozen in the ledger) |
| Branch | `claude/northstar-5-0-1-impl-re525z` (local only; **not pushed**, see §5) |
| 5.0.4 opened | `6f87bc2` (2026-12-04 UTC): application version **5.0.4** recorded per docs/VERSIONING-POLICY.md |
| Application version delivered | **5.0.4.1** — 5.0.4 was frozen at `57ec885` and **failed** qualification (dashboard contrast and target size); it was never delivered. The fix is 5.0.4.1 (`c6afe77`), as the versioning policy requires for any change after a freeze |
| Frozen NORTHSTAR 4.4 | Not touched (root `package.json` 0.4.32, `release.json`, the 4.4 sources and deployments). No 4.4 file appears in any 5.0.4 commit |

## 2. Assignment

"NORTHSTAR 5.0.4 — MASTER IMPLEMENTATION ASSIGNMENT — Dashboard Studio & Personalization", with the owner's reference screenshot (a "Good morning!" header with Normal / Study / Exam Prep, cards for Upcoming Schedule, Course Progress ring, Tasks, Academic Overview chart, Calendar and Quick Links, a "Customize Your Dashboard" panel with Save Layout / Duplicate / Done, a widget library with search, categories and previews, Layout Options 2 / 3 / 4 columns, and "5.0.4 • Preview" in the sidebar).

## 3. In scope (what was delivered)

| Area | Delivered | Specification |
|---|---|---|
| Layout engine | Responsive grid (1–4 columns from the available width, or a fixed 2 / 3 / 4); add, remove, move, resize, reorder; multiple independently configured instances; sizes small / medium / wide / large; unavailable widgets kept and shown safely | DASHBOARD-STUDIO-SPECIFICATION.md §2–§4 |
| Widget library | Search, categories, previews, descriptions, data sources, sizes, settings, add / remove | §5; WIDGET-CATALOGUE-5.0.4.md |
| Widget categories | Academic, Calendar, Tasks, Visual, Text, Lists, Time, Custom (no-code custom metric) — 28 widgets | WIDGET-CATALOGUE-5.0.4.md |
| Saved layouts | Save (restore point), create (template or blank), duplicate (deep copy), rename, switch, delete (restorable), restore, reset, export / import | §6 |
| Modes | Normal / Study / Exam Prep; each mode keeps its own layouts and remembers its active layout; switching never changes a layout's contents | §7 |
| Settings control center | Customize › Add widgets / Layouts / Display; per-widget settings sheet | §8 |
| Autosave | Honest status (Saved / Saving… / Unsaved / Not saved + Try again), read-back verification, backup copy, recovery, restore points, undo / redo (50 steps), reset | DASHBOARD-PERSISTENCE-AND-RECOVERY.md |
| Universal calendar event editing | Every displayed event has an editing path: demo and personal events edited directly (title, date, start, end, duration, location, description, reminder); Canvas events get a clearly marked **personal adjustment** stored by NORTHSTAR (Canvas is never written); assignment deadlines edited through their assignment | CALENDAR-EVENT-EDITING-SPECIFICATION.md |
| Visual design | Midnight and Light themes with role tokens only; final refinement deferred to 5.0.6 (assignment) | §9 |
| Motion and input | Spring-like easing; reduced motion respected; finger, Apple Pencil, mouse and keyboard; drag is never the only way; widget contents inert while customizing | §4 |
| Data accuracy | Widgets read the live projection; provenance labels; "no data" states; simulated provider always labelled as not Canvas | §5 |

## 4. Out of scope (honoured)

- **No official Canvas writes.** Editing an official Canvas event in Canvas would need a write scope and an allowlist expansion; this is documented as an owner request and **not implemented** (OWNER-DECISION-REGISTER-5.0.4.md, Request A).
- **No announcement content retrieval** (NSX-027; D-503-01 deferral stands). The Canvas API allowlist is unchanged.
- No quiz engine, submission system, discussion posting or document editor.
- No change to the 5.0.1 defaults: freshness current 6 h / aging 24 h, automatic refresh 30 min, history 400, sync-run retention 30, session 30 days, text maximum 20,000 characters.
- No persisted-data migration (DASHBOARD-PERSISTENCE-AND-RECOVERY.md §5).
- No deployment, no push, no change to the frozen NORTHSTAR 4.4 application.

## 5. Deployment and publication boundary

Nothing was pushed or deployed. **No hosted 5.0.4 preview exists.** A hosted preview would need the branch (or a bundle) published, which requires the owner's authorization (Request D). Until then, the owner runs the build privately in their Codespace from the handoff (IPAD-MANUAL-VERIFICATION-CHECKLIST-5.0.4.md, Part A).

## 6. Work plan (as executed)

| Step | Content | Commit |
|---|---|---|
| D1 | Open 5.0.4 (version 5.0.4); bundle headroom: framer-motion (126 KiB raw) replaced by a CSS page transition | `6f87bc2` |
| D2 | Dashboard Studio domain: widget registry, layout model, modes, templates, snapshots, validation of untrusted data, store with read-back, data selectors | `877ae4a` |
| D2b | Universal event editing domain: event location / reminder, calendar-event overlay (personal adjustment), projection, authority matrix rows | `ab8ef1a` |
| D3 + D4 | Dashboard Studio UI; calendar editing UI; journeys J78–J89; dead CSS removed | `66412d4` |
| D5 | Negative controls, old-build compatibility, adjustment export / restore test; freeze 5.0.4 | `3936ad8`, `57ec885` |
| Q1 | Qualification of `57ec885` (5.0.4): **failed** — 5 accessibility sweeps on the dashboard, in all three builds ([log](evidence/qualification-57ec885-FAILED.log)) | — |
| 5.0.4.1 | Fix: card entry animation without fade or scale; solid Light cards; darker Light status chips; 26 px row links. Freeze 5.0.4.1. J86 now samples text over gradients | `c6afe77`, `3884444`, `a15a922` |
| Q2 | Qualification of `a15a922` (5.0.4.1): **ALL STEPS PASSED**; documents | documentation commit |
