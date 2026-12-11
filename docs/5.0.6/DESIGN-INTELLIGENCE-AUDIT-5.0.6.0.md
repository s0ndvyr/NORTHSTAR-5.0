# NORTHSTAR 5.0.6.0 — Design Intelligence and Architecture Audit

Audit only: no application code, styles, data model, Canvas integration, configuration or deployment was changed.
Date: 2026-12-11. Auditor: Claude (Claude Code session).

**Evidence labels.**
- **VERIFIED**: read in source or shown by an executed command or test.
- **OBSERVED**: seen in screenshots of the built app, captured at iPad Pro 11" size (1194×834 landscape and 834×1194 portrait, Chromium with touch emulation).
- **INFERRED**: a reasoned conclusion that still needs validation.
- **PROPOSED**: a recommendation.
- **UNKNOWN**: not enough evidence.

Screenshots were taken of the demo workspace and of the simulated provider; none is of the owner's real Canvas account. **Nothing here was tested on a physical iPad**, and no frame rate was measured.

The owner's inspiration board, attached to the assignment, is used only as inspiration. It is not an approved design (owner, 2026-12-11).

---

## A. Executive findings

1. **The academic foundation is strong and well protected.** (VERIFIED)
   - Canvas data is read-only behind a 12-endpoint GET allowlist, with AES-256-GCM token storage on the server.
   - Provenance is tracked per record. Personal overlays never write to Canvas, and course lifecycle (archive, hide, concluded) is never-delete.
   - Coverage: 679 unit tests, 108 Worker tests and the browser journeys (130 passed and 2 build-specific skips in the default build), all passing at `1f3be7c`.
   - The redesign can, and must, sit entirely on top of this foundation.
2. **The dashboard engine is a genuine asset to keep.** (VERIFIED)
   - Dashboard Studio has a pure layout model with validated storage: 29 card types, 4 sizes, 3 modes and 3 starter presets.
   - Layouts support named saves, drafts, snapshots, undo/redo (50 steps), import/export, reset to default and empty layouts.
   - Cards can be dragged and resized by pointer and keyboard. Rearranging was always preserved across reloads in the journeys.
   - All of this is covered by journeys J78–J98.
3. **The visual system is the main obstacle to Theme Worlds.** (VERIFIED)
   - There are two themes, Midnight and Light, selected by `data-theme` and stored in `localStorage["northstar-theme"]`.
   - About half the UI still uses **398 raw palette tokens directly**: 485 palette references in `styles.css` and `workspaces.css`, against 16 role references.
   - Light mode is implemented as **144 hand-written `[data-theme="light"]` overrides**.
   - Only the newer surfaces (calendar, resources, dashboard, Developer Console) use the 20 semantic role tokens.
   - A new theme today would mean overriding hundreds of selectors. Independent layouts or navigation per theme are impossible, because the shell (sidebar, top bar, routes) is hard-coded in `App.tsx`.
4. **The application shell is monolithic.** (VERIFIED)
   - `App.tsx` (705 lines, about 77 KiB of the minified bundle) holds the shell, sidebar, top bar, command palette, notification centre, and the Assignments, Assignment detail, Study Lab, Gradebook, Review Center and Settings screens, plus all write handlers.
   - Theme Worlds need presentation separated from these data and handler paths first.
5. **iPad specifics are partly unhandled.** (VERIFIED in source, INFERRED in effect)
   - `viewport-fit=cover` and a `black-translucent` status bar are declared, but **no `env(safe-area-inset-*)` is used anywhere**. Standalone PWA content may sit under the status bar.
   - Scroll containers use `100vh`, not dynamic viewport units.
   - There is no PNG `apple-touch-icon`; the manifest has an SVG icon only.
   - Web fonts load from Google Fonts and are not cached by the service worker, so offline the app falls back to system fonts.
   - Portrait at 834 px keeps a 205 px sidebar, and the top bar wraps into two-line chips. (OBSERVED)
6. **The bundle budget is a real constraint.** (VERIFIED)
   - JavaScript is at 884.1 of 890 KiB raw and 258.6 of 262 KiB gzip, and CSS at 134.2 of 135 KiB raw.
   - The redesign cannot add an animation library or several theme bundles without either deleting old styles, splitting the code by theme (loading each world's styles only when it is used, which makes the per-file budget question an owner decision), or an owner-approved budget change.
7. **The locked Midnight reference image is not in the repository.** (VERIFIED absent) See F.3; this is an owner decision.

**Readiness:** the redesign is feasible and safe if 5.0.6.1–5.0.6.2 first separate presentation from data, finish the token migration and introduce a theme-world contract. Redesigning surfaces before that would multiply the 144-override pattern.

---

## B. Repository and architecture map

### B.1 Repository state (VERIFIED, 2026-12-11)

| Item | Value |
|---|---|
| GitHub repository | `s0ndvyr/NORTHSTAR-5.0`. The local clone's `origin` still says `NORTHSTAR-2.0`; GitHub redirects after the rename. |
| Branch | `development/5.0.5.7-developer-console` |
| HEAD | `23c1a85` (documentation: owner acceptance), on top of `1f3be7c` (the last application code) |
| Working tree | clean |
| Application version | `5.0.5.7` (`apps/web/package.json`, the single source per `docs/VERSIONING-POLICY.md`) |
| Accepted baseline | `1f3be7cee6c8a108c2c6f434a7ca14c3c8f23502`, deployed to `northstar-preview` (Cloudflare `0b64e6d9`), accepted 2026-12-11 (report NSR-20261211-sa28ga). HEAD differs only by documentation. **The tree matches the accepted baseline.** |
| Production | Worker `northstar-505` serves **5.0.5.6**; 5.0.5.7 was never authorized for production |
| Frozen 4.4 app | Repository root (`index.html`, `styles/`, `scripts/`, `release.json` 4.4.8.3.1, `canvas-bridge/`, `native/ios`). Not touched since 5.0.0. |
| Toolchain | Node 22.23 (CI pins 22; `engines >=20.19`), npm 11.6. React 19.1, react-router-dom 7, Vite 6, TypeScript 5.7, Vitest 4, terser 5.51, Playwright (pre-installed), Wrangler for `apps/worker`. |
| Runtime dependencies | Only `react`, `react-dom`, `react-router-dom` and `lucide-react`. There is no animation, state or UI library; framer-motion was removed in 5.0.4. |
| Qualification | `bash apps/web/scripts/qualify.sh` runs 28 steps: typecheck, architecture guard, version ledger, audit, unit tests, build and bundle budget, browser journeys over three builds (default, CSP, O-2 closed), and Worker tests, migrations, dry-run deploy and journeys. GitHub workflow `northstar-preview-deploy.yml` deploys only after owner approval. |
| Records | `docs/5.0.0` … `docs/5.0.5.7` (scope, decisions, trackers, evidence, handoffs); `docs/VERSIONING-POLICY.md` |

### B.2 Front-end architecture (VERIFIED)

```
apps/web/src
├── main.tsx                 imports 6 stylesheets in order, mounts <App/>, registers the service worker
├── App.tsx                  shell + 7 screens + handlers + contexts (monolith, see A.4)
├── tokens.css               398 palette tokens + 20 semantic roles (Midnight in :root, Light in [data-theme=light])
├── styles.css               shell: sidebar, top bar, panels (palette tokens, minified on one line)
├── workspaces.css           5.0.1–5.0.2 screens (418 palette, 14 role references, 144 light overrides)
├── workspaces-503.css       calendar, course hub, resources, sheets (role tokens)
├── dashboard-504.css        Dashboard Studio, menus (role tokens)
├── developer-console.css    console (role tokens)
├── workspaces/              CoursesWorkspace, CalendarWorkspace, ResourceLibraryWorkspace, AIWorkspace, PracticeCheck,
│   │                        ServerStatus, WorkspaceKindPanel, shared.tsx (useSwipe, usePrefersReducedMotion)
│   └── dashboard/           DashboardStudio, widgets, CardPicker, CustomizePanel, LayoutLibrary, MenuButton,
│                            ServicesCard, useDashboardStudio
├── provider/                useProviderStore (Canvas state, sync, contexts), ProviderViews (Canvas page, labels)
├── diagnostics/             DeveloperConsole, DiagnosticErrorBoundary, instrumentation
└── domain/                  ~60 pure modules: academic model, repository, projection, Canvas mapping and sync,
                             dashboard model and storage, calendar model, course lifecycle, resources, data source,
                             diagnostics, system health, versions …
```

The data flow is the key boundary to keep (VERIFIED):

1. `localStorage` workspace and the IndexedDB provider store
2. → `projectWorkspace()`, which builds a never-persisted view
3. → the contexts `ProjectionIndexContext`, `ProviderContext` and `DataSourceContext`
4. → the screens.

Writes go through `workspace.apply` or the provider overlay APIs, never through presentation code. That is the seam Theme Worlds can plug into.

### B.3 Persistence (VERIFIED)

| Store | Key or database | Owner |
|---|---|---|
| Academic workspace (v1/v2 schema) | `localStorage["northstar-5-academic-demo-v1"]` + conflicts, recovery, premigration and archive keys | `academic-repository.ts` |
| Canvas records, overlays, checkpoints, runs | IndexedDB `northstar-5-provider-v1` | `provider-persistence.ts` |
| Dashboard layouts | `northstar-5-dashboard-v1`, a backup copy, and an unreadable-data key | `dashboard-storage.ts` |
| Theme | `northstar-theme` (`midnight` or `light`) | `App.tsx` lines 458–459 |
| Diagnostics | IndexedDB `northstar-5-diagnostics`; settings in `northstar-5-developer-settings-v1` | diagnostics modules |
| Attachments | IndexedDB (assignment artifacts) | `assignment-artifact-storage.ts` |
| Server | D1 (Canvas credential, encrypted), Worker secrets | `apps/worker` |

---

## C. UI inventory

Routes are listed in `App.tsx` `Routed`, and navigation in `links` (lines 41–52). The sidebar nav is flat with 10 entries; Settings is pinned at the bottom. Labels: **P** = preserve, **I** = improve, **R** = redesign.

| Area (route / component) | Purpose and behaviour (VERIFIED) | Data / persistence | Responsive and limits (OBSERVED unless noted) | Verdict |
|---|---|---|---|---|
| Shell: `Sidebar`, `Topbar` (`App.tsx` 67–100) | Brand mark, 9 nav links + Settings, outstanding count, current-term card, profile. Top bar: breadcrumb, online state, sync indicator, data-source badge, preview badge, search (⌘K), notifications | Projection, data source, provider | Fixed 240 px sidebar (205 px under 1100 px; horizontal strip under 740 px). The top bar crowds and wraps chips onto two lines at 1194 px when Canvas is connected, and its crumb shows raw paths ("Integrations/canvas"). No safe-area padding. | R |
| Overview `/`: `DashboardStudio` | Greeting, connection and diagnostics chips, mode switch (Normal / Study / Exam Prep), layout selector, Layouts sheet, Customize. Grid of cards | Dashboard store + live projection | Grid with 1–4 columns by width; 3 columns at 1194 and 2 at 834. Cards are uniform panels. | P engine, R visuals |
| Customize (edit bar, `CustomizePanel`, `CardPicker`, `LayoutLibrary`, `MenuButton`) | Drag, resize corner, per-card swap and menu (move, resize, duplicate, replace, settings, remove); Add card, Display, Save / Save as new / Discard, undo/redo; layout library with search and mode filter | Drafts, snapshots | Edit chrome is functional but visually heavy: dashed borders, many 40 px buttons per card | P behaviour, R presentation |
| 29 dashboard cards (`dashboard-widgets.ts`, `widgets.tsx`) | Academic, calendar, task, visual, text, list, time and custom cards (listed in WIDGET-CATALOGUE-5.0.4.md) | Read the live projection; personal text in the layout | Sizes small / medium / wide / large; unknown types are kept and shown as unavailable | P, R styling |
| Assignments `/assignments` (`Assignments`) | Stats strip, filters (search, personal and official status, course, include archived, sort, grouping), groups (Needs attention, Next 7 days …), personal status select, link to draft workspace | Projection; personal overlays | Filter row overflows at 1194 (search collapses to "Se", "Grouped" is cut); dates and links run together ("Dec 1, 2026Open draft workspace") | R |
| Assignment detail `/assignments/:id` (`AssignmentDetail`) | Official record and personal plan, destination routing, attachments | Overlays, artifacts | — | I |
| Courses `/courses` (`CoursesWorkspace`) | Course cards (code, provenance, edit, hide, archive, progress, "Open course hub"); Active / Hidden / Archived / Concluded-in-Canvas segments (only non-empty ones are shown); add personal course | Course record + `visibility`, `personalLabel`, `color` | 2 columns; 4 icon buttons crowd each card header | R |
| Course hub `/courses/:id` | Official course record (term, enrollment, grade, assignment groups), modules with items and states, course content, goals and notes | Provider records + personal fields | Long single column; no course-level tabs | R (core of 5.0.6.1) |
| Calendar `/calendar` (`CalendarWorkspace`) | Day / Week / Month / Semester / Agenda; filters; event sheet editing; personal adjustments to Canvas events; swipe to page | Calendar model, overlays | Week grid with side summary; swipe left/right (finger or Pencil) | P behaviour, R visuals |
| Study Lab `/study` | Study cards, spaced rating, practice check | Study cards (personal) | — | I |
| Gradebook `/gradebook` | Official grades vs personal grade records | Provider grades + personal | — | I |
| Review Center `/review` | Writing drafts and review signals | Drafts (personal) | — | I |
| Resources `/resources` | Per-course library in Canvas module order, types, relationships, versions | Provider + personal links | — | P, R visuals |
| Settings `/settings` | About this build, Appearance (theme), Backup and Recovery, Workspace kind, data upgrade, archive, storage health, Advanced (Developer Console link) | Several stores | Long stacked panels | R (information architecture) |
| Canvas `/integrations/canvas` (`CanvasConnectionPage`) | Connection status, token form, data shown, coverage, safeguards, device data | Provider + Worker | — | P content, I visuals |
| Developer Console `/settings/developer` | 6 sections (Monitor, Console, Inspector, Errors, Settings, Export) | Diagnostics | Role tokens, 44 px targets | P |
| AI Workspace `/ai` | Present but out of scope for 5.0.6 (AI deferred) | — | — | Leave as is |
| Overlays: `CommandPalette`, `NotificationCenter`, `.sheet` (calendar, layout library, card picker), `.ns-menu`, confirm dialogs, Storage recovery banner | Keyboard reachable; focus returned to the trigger | — | Each animates with its own keyframes (`palette-in`, `sheet-in`/`sheet-up`, `ns-menu-in`) | I (one overlay system) |

**Visual inconsistencies.** (OBSERVED and VERIFIED)
1. There are two eras of styling: palette-token screens (the 5.0.1–5.0.2 assignments, courses, study, grades, review and settings) and role-token screens (calendar, resources, dashboard, console). They differ in radius, button height and text sizes.
2. Labels use three type families with many very small sizes. The mono eyebrows are 7–9 px.
3. Each surface has its own spring curve: the dashboard uses `cubic-bezier(.2,.9,.3,1.15)`, the console `…1.12`, and routes `(.2,.8,.25,1)`.
4. The top bar mixes six status chips of different styles.

---

## D. Existing functionality preservation map

| Capability | Where | Protected by (VERIFIED) | Redesign rule (PROPOSED) |
|---|---|---|---|
| Canvas read-only, 12-path allowlist, token encryption, User-Agent only to Canvas | `server/bff/*`, `apps/worker` | Worker suite 108; J111–J116, J132–J133 | No UI change may touch the BFF or Worker. Keep the Canvas page's token form behaviour. |
| Provenance and Canvas/personal separation | projection, `data-source.ts`, labels | J47–J48, J60, J135–J141; unit tests | Each world must render provenance labels; a shared `<Provenance>` primitive |
| Demo hidden behind Canvas, cached and partial labels | `data-source.ts` | J135–J141 | The data-source badge stays visible in every world |
| Course identity (Canvas id + NORTHSTAR id), cross-listing, lifecycle | `canvas-mapping.ts`, `course-lifecycle.ts` | `course-lifecycle.test.ts`, provider tests | Course colour and visuals are presentation data only, keyed by course id |
| Calendar editing and personal adjustments | `CalendarWorkspace`, `calendar-model.ts` | J87–J89 and calendar unit tests | The behaviour layer is reused by every world |
| Dashboard Studio (drag, resize, swap, named layouts, 3 presets, reset, empty layouts, undo, import/export, other-tab sync) | `dashboard-model.ts`, `dashboard-storage.ts`, `DashboardStudio.tsx` | J78–J86, J90–J98 (J96: finger and pen pointers), `dashboard-model.test.ts`, `dashboard-layouts.test.ts` | **Keep `DashboardStore` schema v1 and its keys.** World-specific placement is an additive field (K.4). |
| Recovery, backups, archives, upgrade gate | repository, archive panels | J59–J69, recovery-acceptance | Settings may be reorganized; the panels' behaviour must not change |
| Accessibility: focus rings, keyboard paths, reduced motion, contrast AA in both themes | `styles.css`, J86 contrast, `accessibility.pw.mjs` | Journeys | Each world must pass the same contrast and reduced-motion journeys (parameterized by world) |
| Bundle budgets | `scripts/bundle-budget.mjs` | budget step | See risk R-02 |

---

## E. Academic organization assessment

**Effective today** (VERIFIED and OBSERVED)
- One live projection feeds every screen, so there is no duplicated data.
- The course hub already gathers the official record, modules and personal goals.
- The Assignments queue groups by urgency.
- The calendar has five views.
- Lifecycle segments (active, archived, hidden, concluded) never delete anything.

**Unnecessary complexity** (OBSERVED and INFERRED)
1. **Flat global navigation of 10 peers.** Course-scoped things (Gradebook, Resources, Study Lab, Review Center) are global screens filtered by course. The student must re-filter instead of "going into" a course.
2. **The course hub is a long single page** with no course-level navigation: overview, work, calendar, grades, materials, notes.
3. **The dashboard and Assignments overlap.** Priority Queue, Upcoming Work and Deadlines cards repeat the Assignments queue without a clear link to the filtered view.
4. **Course identity is weak visually.** `AcademicCourse.color` exists but is barely used; courses are told apart by code text.
5. **Settings mixes daily preferences** (appearance) with recovery and engineering panels.

**Proposed information architecture for 5.0.6.1** (PROPOSED, to be specified there; nothing implemented)

| Level | Content | Notes |
|---|---|---|
| 1. Home (the dashboard) | Overview cards. Each card deep-links into a course or the global queues. | Dashboard Studio engine unchanged |
| 2. Courses (a course switcher) | Pinned and active courses first; archived, concluded and hidden behind a filter. Course identity: personal colour, icon or art (presentation data keyed by course id). | Pinning and order are new **personal** presentation preferences, never Canvas fields |
| 3. Course workspace `/courses/:id/{overview,work,calendar,grades,materials,notes}` | Tabs reuse the existing global components, scoped by course id | Gradebook, Resources and Study Lab become course tabs **and** remain global views |
| 4. Global views | Assignments (queue), Calendar, Study Lab, Review Center, Grades | Reached from Home and the switcher |
| 5. Settings | Appearance and Worlds · Dashboard · Canvas and data · Backup and recovery · Advanced | Same panels, regrouped |

Official (Canvas) and personal information stay visibly distinct through one shared provenance treatment. This is already modelled; it needs a single visual language across worlds.

---

## F. Theme Worlds assessment

### F.1 Current capability (VERIFIED)
- **Themes.** Two themes, set on `.app[data-theme]` and `<html data-theme>`, toggled in Settings › Appearance and stored in `localStorage["northstar-theme"]`. There is no transition between them.
- **Tokens** (`tokens.css`). Layer 1 has 398 palette tokens named by hue and lightness. Layer 2 has 20 roles: surfaces 3, text 3, border, accent, focus, nav-active, states 5, charts 4. `scripts/check-architecture.mjs` rejects colour literals outside `tokens.css`, which is a strong existing guard.
- **Background.** A single radial gradient on `body`. Two unused keyframes (`cloud-drift`, `star-breathe`) are left over from 4.x and referenced nowhere.
- **Typography.** DM Sans for the body, Manrope for display and DM Mono for labels, loaded from Google Fonts.
- **Materials.** Panels are gradient-filled with 1 px hairlines. Exactly **one** `backdrop-filter`, on the top bar (OBSERVED: 1 element at runtime). There are no shadows on resting cards.

### F.2 Limitations that prevent independent Theme Worlds (VERIFIED)
1. Half the CSS references palette tokens directly, so a theme cannot be expressed by roles alone. Light needed 144 selector overrides.
2. There are no tokens for radius, spacing, type scale, elevation, blur, motion curves or durations. These are literal values in every stylesheet.
3. The shell layout is fixed in JSX and CSS. No world could, for example, use a floating sidebar or a bottom dock.
4. Screens contain both data logic and markup. A world cannot swap a card's or page's presentation without copying its logic.
5. All CSS ships in one bundle, at 134.2 of 135 KiB.

### F.3 Midnight reference
- **UNKNOWN / not in the repository.** No reference image or locked design file was found. The records say "Premium Midnight visual design — Done, owner check (final refinement deferred to 5.0.6)" (REQUIREMENTS-COMPLETION-REGISTER-5.0.4.md, X-06). The 5.0.4 scope describes the owner's dashboard reference screenshot in words only.
- The available sources are: the current 5.0.5.7 Midnight implementation, the frozen 4.4 styles (`styles/northstar-premium.css`, `styles/main.css`), the brand mark (orbit rings and a glowing core, in `styles.css`) and the owner's new inspiration board.
- **Owner decision D-1:** supply the locked Midnight reference, or confirm which source is authoritative.

### F.4 Recommended Theme World architecture (PROPOSED; detailed in K)
A **World** is a typed definition with five layers. Academic behaviour stays in shared hooks and domain modules, so a world can change *how* things look and move, never *what* data is or where it is written.

1. **Tokens**: a full role set covering colour, type, radius, spacing, elevation, material, blur and motion.
2. **Materials**: a set of surface recipes, such as solid, frosted, glass or ember.
3. **Shell**: a navigation presentation such as a sidebar, floating rail or dock, plus the top-bar arrangement.
4. **Compositions**: the default dashboard presets and per-card presentation variants.
5. **Motion profile and ambient layer**: an optional, budgeted, pausable background.

---

## G. Animation and interaction assessment

**Current** (VERIFIED)
- **Libraries:** none. Motion is CSS keyframes and transitions only, since framer-motion was removed in 5.0.4.
- **Route enter:** an opacity + 7 px translate over 0.18 s; reduced motion changes it to an opacity fade (`route-transition.ts`, `dashboard-504.css`).
- **Overlays:** sheets slide in, the palette scales in and menus fade in.
- **Dashboard drag:** pointer events with a threshold of 8 px; the dragged card follows via `transform` at one update per animation frame; the drop target is a hit test. The drop itself is not animated: cards jump to their new grid positions. A corner handle snaps resize to the nearest allowed size. Keyboard and menu alternatives exist (J80, J98).
- **Swipe:** `useSwipe` in `shared.tsx` turns calendar pages with a horizontal swipe of more than 70 px, by touch or Pencil; mouse drags are ignored.
- **Reduced motion:** a global `prefers-reduced-motion` rule sets all animation and transition durations to 0.01 ms, plus per-surface overrides. It is tested by `accessibility.pw.mjs` and J97.
- **Theme change:** instant, with no transition.

**Limitations**
- There is no layout animation (FLIP) for reorder, resize, add or remove, so changes in the grid snap. (VERIFIED)
- Spring curves are approximated with overshooting cubic-béziers, and there is no shared motion token set. (VERIFIED)
- No velocity-aware gestures: flick to dismiss, rubber-banding, momentum. (VERIFIED absent)
- The 120 Hz capability is **UNKNOWN**. Safari on ProMotion iPads has historically been limited to 60 Hz for web content unless a Safari feature flag was enabled, so this must be measured on the owner's device before any 120 Hz claim. (INFERRED; the external sources could not be loaded here, see §10 note)

**Recommended strategy** (PROPOSED)
1. Keep CSS as the default engine: `transform` and `opacity` only, so movement stays on the GPU compositor.
2. Add one small in-house motion module: spring tokens; FLIP for grid reorder and resize, using the Web Animations API (`element.animate`) with linear-timing-generated springs; and a velocity-aware pointer gesture helper.
3. This should cost a few KiB and no dependency, which fits the budget.
4. Evaluate a library (Motion One or Framer Motion) only if the in-house module proves insufficient, as an owner decision with budget impact. Framer Motion was previously measured at 126 KiB raw.
5. Make reduced motion part of the motion tokens: under it, every spring becomes an opacity crossfade or an instant change.
6. Give continuous ambient effects (nebula drift, glass shimmer) a frame budget. Pause them when hidden, on battery saver where detectable, and under reduced motion.

---

## H. Customization assessment

**Existing** (VERIFIED)
- **Layouts:** up to 24, each with up to 40 cards. Named layouts with drafts, Save / Save as new / Discard, rename, duplicate, delete and restore. Snapshots: 10 per layout, 80 in total. Undo/redo up to 50 steps.
- **Presets and modes:** 3 starter presets; Reset to Default, which never deletes saved layouts; empty layouts with guidance; per-mode active layout.
- **Display:** column preference (auto, 2, 3, 4); density (comfortable or compact); source labels, greeting and remove-confirmation toggles.
- **Cards:** per-card settings (course scope, ranges, limits, text, checklists); card replacement keeps place and size.
- **Exchange:** import and export, with validated JSON.
- **Theme:** one choice, Midnight or Light.
- **Courses:** a course nickname, archive and hide.

**Gaps and requirements** (PROPOSED)
1. Theme choice per world, plus world-specific options such as ambient intensity, glass strength and accent.
2. Course appearance: colour, icon, cover art and pinning, as personal presentation data.
3. Layouts tied to a world (or "follow world"), without breaking existing layouts. See K.4.
4. User-created themes, later: a world definition is data (JSON) validated like `parseDashboardStore`. That makes a future editor or import possible without code. Restrict it to tokens and materials from an allowlist (no arbitrary CSS) for safety and contrast checks.
5. Progressive disclosure: everyday settings first, advanced options behind "More".

---

## I. iPad experience assessment

| Topic | Finding | Label |
|---|---|---|
| Viewport and safe areas | `viewport-fit=cover`, status bar `black-translucent`, **no `env(safe-area-inset-*)`**; content can underlap the status bar and home indicator in standalone mode | VERIFIED (source), INFERRED (effect) |
| Viewport height | `.scroll{height:calc(100vh - 66px)}`; iPad Safari's dynamic toolbars make `100vh` too tall in a browser tab | VERIFIED, INFERRED |
| Portrait 834 px | The sidebar stays 205 px and the top bar wraps; the dashboard shows 2 columns, which is usable | OBSERVED |
| Touch targets | `pointer:coarse` raises grips to 40 px and menu items to 44 px; the console uses 44 px; some shell chips are 33 px and eyebrow text is 7–9 px | VERIFIED |
| Pencil | Pointer Events unify finger, Pencil and mouse; drag threshold 8 px; swipe ignores the mouse; no hover-specific Pencil affordances | VERIFIED |
| Keyboard | ⌘K palette, focus rings, keyboard card moves, skip link | VERIFIED |
| PWA | Manifest standalone with orientation any; service worker caches the app shell; only an SVG icon (iOS uses `apple-touch-icon`, missing); fonts are not cached offline | VERIFIED; home-screen icon on iOS INFERRED |
| Blur and transparency cost | Currently one blurred element. Glass worlds with many `backdrop-filter` layers over animated backgrounds are the main GPU risk on iPad Safari. | VERIFIED count, INFERRED risk |
| Background work | Automatic sync every 30 min while visible, with backoff; the console polls every 30 s only while open | VERIFIED |
| DOM size | The dashboard has about 444 elements (runtime count) | VERIFIED |

---

## J. Technical risks

| ID | Severity | Risk | Cause | Consequence | Mitigation (PROPOSED) |
|---|---|---|---|---|---|
| R-01 | Critical | Redesign breaks academic behaviour or provenance | Screen logic and markup are mixed in `App.tsx` and the workspaces | Lost writes, wrong data source, Canvas and personal records confused | Extract behaviour into hooks first (5.0.6.1), with unchanged journeys as the safety net; no domain or BFF change |
| R-02 | Critical | Bundle budgets block the redesign | JS 884/890, CSS 134/135 KiB | A failed qualification, or quietly cut features | Delete superseded CSS as worlds replace it; split code per world (lazy CSS and JS); owner decision on budget policy (D-4) |
| R-03 | High | Theme Worlds become skin-deep | Palette tokens and the 144 light overrides | Worlds differ only in colours, which the owner rejects | Finish the role migration (5.0.6.2) and the world contract with shell and composition slots |
| R-04 | High | Dashboard layouts lost or corrupted by world-specific layouts | Changing the `DashboardStore` schema | Saved layouts lost (the 5.0.4.1 rollback lesson: older builds drop unknown data) | Additive fields only; keep schema v1 readable by 5.0.5.7; run compatibility tests against the old build, as in 5.0.4.2 |
| R-05 | High | Glass and ambient effects drop frames or drain the battery on iPad | Stacked `backdrop-filter`, large blurred shadows, continuous animation | Janky scrolling, heat | A per-world performance budget (blurred layers ≤ 2, no blur over animating content); pause when hidden or under reduced motion; measure on device |
| R-06 | High | The Midnight identity drifts | No locked reference in the repository | The owner rejects Midnight | D-1, then a baseline screenshot set kept as visual regression |
| R-07 | Medium | Safe-area and viewport bugs in the standalone PWA | No `env()`, `100vh` | Controls under the status bar or home indicator | Fix in 5.0.6.2 (shell), checked on the physical iPad |
| R-08 | Medium | Accessibility regressions across worlds | Contrast and motion differ per world | AA failures | Run the contrast and reduced-motion journeys for every world; add a reduced-transparency fallback |
| R-09 | Medium | Version numbering ambiguity | Mini-phases are named 5.0.6.x, but the policy says 5.0.6 is a phase's first build and 5.0.6.1 its first update | Version reuse or confusion | D-5 |
| R-10 | Medium | Offline typography | Google Fonts not cached | The offline PWA changes fonts | Self-host fonts (a CSP option already exists: `selfHostedFonts`); counts toward the bundle |
| R-11 | Low | External references not consulted directly | The Apple HIG pages render with JavaScript; MDN and web.dev are blocked by this environment's network | Guidance taken partly from general knowledge | Re-read in 5.0.6.2 with network access, or the owner provides excerpts |
| R-12 | Low | Leftover CSS and the 4.4 brand drift | Unused keyframes; 4.4 styles in the root | Confusion | Remove in 5.0.6.2 when superseded (an application change, so it needs a version) |

---

## K. Recommended architecture

**Confirmed existing** (VERIFIED): domain modules → projection → contexts → screens; the Dashboard Studio model; tokens with a colour-literal guard; CSS-only motion; pointer-event gestures.

**Proposed**

1. **Behaviour and presentation split.**
   - Every screen becomes `useXxxModel()`, holding data, derived state and handlers, plus a presentational component.
   - Hooks live in `src/features/<area>/`; presentation lives in `src/worlds/<world>/` or a shared `src/ui/` primitive.
   - No domain change.
2. **The World contract** (`src/worlds/types.ts`):
   ```ts
   interface WorldDefinition {
     id: "midnight" | "nebula" | "ember" | "liquid-glass" | "frost" | string;
     tokens: RoleTokens;            // colour, type scale, radius, spacing, elevation, blur, motion
     materials: Record<"base" | "panel" | "raised" | "overlay" | "chrome", MaterialRecipe>;
     shell: "sidebar" | "floating-rail" | "dock" | …;  // which Shell component renders navigation
     compositions: { presets: LayoutPreset[]; cardVariants?: Partial<Record<WidgetType, string>> };
     motion: MotionProfile;         // springs, durations, reduced-motion mapping
     ambient?: AmbientLayer;        // lazy, pausable, budgeted
     performance: { maxBlurLayers: number; ambientFps: 30 | 60 | "native" };
   }
   ```
   A world chooses components from a registry. It never imports domain modules directly.
3. **Tokens.** Make roles complete and the only API: colour roles plus type, radius, space, elevation, blur and motion. Palette tokens become private to `tokens.css`, and the architecture guard enforces it. Light becomes a world, or a Midnight variant (D-3), defined by tokens.
4. **Persistence.**
   - New key `northstar-5-appearance-v1`: `{ world, variant, perWorldOptions, courseAppearance: Record<courseId, { color?, icon?, art?, pinned?, order? }> }`, validated like the dashboard store. `northstar-theme` is read once for migration and kept.
   - Dashboard: an **optional** `worldId` on layouts, plus world presets. Existing layouts are shown in every world. No schema bump; additive and tested against the 5.0.5.7 build.
5. **Motion.** `src/ui/motion.ts` holds spring tokens, FLIP and gesture helpers, all CSS/WAAPI-based, reduced-motion-aware and dependency-free.
6. **Loading.** The world's CSS and JS chunk is loaded lazily, and Midnight is bundled as the fallback. This is the budget mitigation (R-02), and the budget measurement must define how per-world chunks count (D-4).

---

## L. Seven-phase implementation plan

| Phase | Objective | Scope and deliverables | Depends on | Risks | Tests | Acceptance | Owner decisions |
|---|---|---|---|---|---|---|---|
| **5.0.6.0 Audit** (this) | Establish facts | This report and the handoff | — | — | — | Owner review | D-1 … D-9 |
| **5.0.6.1 Academic Experience Architecture** | IA and behaviour/presentation split | Spec and implementation of: course workspace routes and tabs, course switcher with pinning and order (personal presentation data), regrouped Settings, `useXxxModel` extraction for every screen; visuals stay Midnight-current | 5.0.6.0 decisions D-2, D-6 | R-01, R-04 | All existing journeys unchanged; new journeys for course tabs and pinning; unit tests for appearance store parsing | Same data and behaviour, new structure; zero journey regressions | D-2, D-6 |
| **5.0.6.2 Visual and Motion Foundation** | The token and motion system | Complete role tokens (type, space, radius, elevation, blur, motion); migrate `styles.css` and `workspaces.css` off palette tokens and remove the 144 light overrides; motion module (springs, FLIP, gestures); safe areas and `dvh`; self-hosted fonts; remove leftover CSS; bundle plan | 5.0.6.1 | R-02, R-07, R-10 | Computed-style diff journeys (Midnight unchanged at pixel level within a tolerance), reduced-motion, contrast, budget | No visual change to Midnight except intended fixes; budgets met | D-4, D-7 |
| **5.0.6.3 Midnight Master Experience** | The reference world | Midnight redesign of shell, dashboard, course workspace, overlays and motion, per the locked reference | 5.0.6.2, D-1 | R-06, R-05 | Visual baselines, contrast, motion, iPad checklist, performance trace | Owner sign-off on the physical iPad | D-1 |
| **5.0.6.4 Theme Worlds Architecture** | The world contract | `WorldDefinition`, registry, shell variants, lazy loading, appearance store, world-aware presets and card variants; Midnight ported as the first world; a test world proves independence | 5.0.6.3 | R-03, R-04, R-02 | World-switch journeys; layout compatibility with 5.0.5.7; budget per chunk | Switching world changes shell, composition, materials and motion, with data identical | D-3, D-8 |
| **5.0.6.5 Official Theme Worlds** | Nebula, Ember, Liquid Glass, Frost (+ sixth) | Each world's tokens, materials, shell, compositions, motion and ambient layer, within budget | 5.0.6.4 | R-05, R-08 | Each world: contrast AA, reduced motion and transparency, performance budget, visual baseline | Owner sign-off per world on the iPad | D-8, D-9 |
| **5.0.6.6 Customization, Integration, Qualification, Acceptance** | Finish and close | Per-world options, course appearance UI, layouts per world, data-ready user-theme format (no editor), full qualification, docs, preview deployment | 5.0.6.5 | All | Full `qualify.sh`, all worlds, iPad checklist | Owner acceptance; production stays an owner decision | Production authorization |

---

## M. Outstanding owner decisions

| ID | Decision | Why it matters |
|---|---|---|
| D-1 | **Midnight reference**: provide the locked reference image or files, or name the authoritative source (current 5.0.5.7, 4.4, or a new design) | 5.0.6.3 cannot start without it |
| D-2 | Approve the information architecture in E: course workspace tabs, pinning and order, Settings regrouping, and which global screens remain in navigation | 5.0.6.1 scope |
| D-3 | Light theme: keep it as its own world, make it a Midnight variant, or retire it in favour of Frost | Affects the token work and existing users |
| D-4 | Bundle policy for worlds: per-world lazy chunks and how the budget counts them, or a raised budget | R-02 |
| D-5 | Versioning for mini-phases: does phase 5.0.6.1 ship as app version 5.0.6.1 (its updates 5.0.6.1.1 …), or does 5.0.6 ship as 5.0.6 with updates 5.0.6.1 …? | `VERSIONING-POLICY.md` conflict |
| D-6 | Course appearance: may NORTHSTAR store personal course colour, icon or art and pin order (presentation only, never Canvas)? Is cover art user-chosen, generated or preset? | Personal data scope |
| D-7 | Animation technology: approve the in-house CSS/WAAPI motion module and no new dependency, or allow a library within budget | Budget, maintenance |
| D-8 | The sixth official world, and whether each world may change navigation structure (not just its presentation) | World contract scope |
| D-9 | The performance bar: target frame rate (60 fps guaranteed; 120 Hz only if measured on device), and whether ambient animation may run on battery | R-05 |

---

## N. Continuity and handoff record

**Accepted baseline**
- Application 5.0.5.7 at `1f3be7c`, branch `development/5.0.5.7-developer-console`, deployed to `northstar-preview` (`0b64e6d9`), accepted 2026-12-11.
- Production `northstar-505` = 5.0.5.6.
- Documentation HEAD `23c1a85`, plus this audit.

**Verified facts**
- The stack: React 19, Vite 6, TS 5.7, and no UI or animation dependency.
- Themes: Midnight and Light only. 398 palette tokens and 20 roles; 144 light overrides in `workspaces.css`; the shell is fixed in `App.tsx`.
- Dashboard Studio: 29 cards, 4 sizes, 3 modes, 3 presets, a 24-layout limit, journeys J78–J98.
- Budgets: JS 884/890 raw and 258.6/262 gzip; CSS 134.2/135.
- iPad: no safe-area handling and `100vh`; fonts not cached offline; no PNG touch icon.

**Owner decisions in force**
- Canvas is authoritative and read-only, with the 12-path allowlist.
- Personal workflow is separate; lifecycle is never-delete.
- AI is deferred (out of 5.0.6).
- Versioning policy; production deployment only by explicit authorization.
- The inspiration board is not an approved design.

**Deferred scope**
- AI.
- Canvas announcements and discussions.
- A user theme editor (only the data format, in 5.0.6.6).
- Production deployment.

**Proposed architecture.** See K: the behaviour/presentation split, the `WorldDefinition` contract, the completed roles, the appearance store, the in-house motion module, and lazy world chunks.

**Known limitations**
- No device measurements exist.
- External guidance was only partly retrieved: only the WWDC25 "Meet Liquid Glass" transcript was readable from this environment.
- The Midnight reference is missing.

**Outstanding questions.** D-1 … D-9.

**Next mini-phase instructions (5.0.6.1 starting specification)**
1. Wait for the owner's answers to D-1, D-2, D-5 and D-6. D-1 is needed by 5.0.6.3, not 5.0.6.1.
2. Create the branch `development/5.0.6.1-academic-architecture` from `23c1a85` or later.
3. Set the version per D-5.
4. Extract `useXxxModel` hooks for Assignments, Assignment detail, Study Lab, Gradebook, Review Center and Settings out of `App.tsx`, and the course workspace from `CoursesWorkspace.tsx`. Make no visual change, and keep every journey green.
5. Add course workspace routes `/courses/:id/{overview,work,calendar,grades,materials,notes}`, reusing the existing components scoped by course. Keep the existing routes working, redirecting where appropriate.
6. Add `northstar-5-appearance-v1` (parser, tests, migration of `northstar-theme`), with course pinning and order only. Colour and art wait for D-6.
7. Regroup Settings with the panels unchanged.
8. Add new journeys: course tabs, pinning persistence, and old-route redirects. Write the unit tests for the appearance store and run the full qualification.
9. Make no visual redesign, no token migration (that is 5.0.6.2), and no change to the BFF, Worker, domain model or Canvas.

### Note on the external references (§10 of the assignment)
- The WWDC25 "Meet Liquid Glass" transcript was read. Its translatable principles:
  - glass belongs to the navigation and control layer that floats above content, not to content;
  - avoid glass on glass;
  - use the Regular variant by default, and Clear only over media-rich content with a dimming layer;
  - tint selectively for primary actions;
  - let content scroll under glass with an edge effect;
  - Reduced Transparency makes glass frostier, Increased Contrast adds borders, and Reduced Motion removes elastic effects.
- On the web, these map to:
  - `backdrop-filter` on chrome only;
  - a solid fallback under `prefers-reduced-transparency` where supported, otherwise an in-app setting;
  - `prefers-contrast: more` → borders;
  - `prefers-reduced-motion` → no springs.
- The Apple HIG pages for iPadOS and Pencil and the Liquid Glass documentation pages render with JavaScript and returned no text here.
- MDN and web.dev are not reachable from this environment.
- Guidance from those pages is therefore **not quoted** in this audit. 5.0.6.2 should re-read them with network access.
- Linear (speed, keyboard-first density), Notion (blocks as composable content), Arc (spaces as identity per context), Google (Material motion tokens) and Apple (materials, springs) are inspirations for specific qualities only; no interface is copied.
