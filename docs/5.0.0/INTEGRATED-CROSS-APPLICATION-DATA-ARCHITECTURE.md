# NORTHSTAR 5.0 — Integrated Cross-Application Data Architecture Master Specification

**Parent stage:** NORTHSTAR 5.0.0 — Engineering Foundation Planning  
**Workstream:** Cross-Application Intelligence  
**Status:** **Accepted by the owner on 2026-11-28 (decision D-5)** as the Phase 5.0.0 architecture baseline. Live-provider sections remain planning for 5.0.1; nothing in them is implemented or authorized (5.0.1 still requires the NSX-027 written authorization).  
**Owner dispositions applied 2026-11-28:** O-2 migration deferred to 5.0.2 (not executed); NSX-029 attachment ownership protocol accepted, archive/restore deferred to 5.0.2; WC-03 course progress always derived; WC-04 no course deletion (archive/hide in 5.0.3); WC-05 "Scored" display label, stored value unchanged; D-4 hosting and headers deferred to 5.0.6; NSX-028 legacy 4.4 frozen. Full record: `PHASE-5.0.0-OWNER-DECISION-PACKET.md`.  
**Decision sources:** CAI-DEC-01 through CAI-DEC-05; DAP-DEC-01 through DAP-DEC-05; EFP-DEC-01 through EFP-DEC-05  
**Authorization (current, 2026-11-27):** bounded local/demo implementation in `apps/web/` and development-branch CI/build/test are authorized (see §17 and `IMPLEMENTATION-READINESS-AND-TRANSITION-PLAN.md`). Still not authorized: live provider access, provider sync services, physical persistence redesign, persisted data migration (O-2, deferred to 5.0.2), production deployment, production changes and legacy retirement (NSX-028, frozen; retirement decided at 5.0.6). An owner-run, isolated development preview is documented in `CLOUDFLARE-PAGES-ISOLATED-PREVIEW-GUIDE.md`; it is not a hosting decision (D-4).
**Authorization (original planning checkpoint, superseded for local implementation by §17):** Planning only. No application code, physical schema, migration, dependency installation, live provider access, deployment, or runtime qualification is authorized.

## 1. Purpose and authority

This master specification integrates the five detailed data-architecture specifications into one coherent planning baseline. It defines the intended system boundaries, conventional technology recommendations, data ownership, synchronization, offline behavior, migration controls, verification gates, and unresolved evidence requirements.

The five supporting specifications remain the detailed source documents:
1. [Canonical Academic Data Model](CANONICAL-ACADEMIC-DATA-MODEL.md)
2. [Canvas Capability and Authority Matrix](CANVAS-CAPABILITY-AND-AUTHORITY-MATRIX.md)
3. [Offline Cache, Retention, Backup and Recovery Policy](OFFLINE-CACHE-RETENTION-AND-RECOVERY-POLICY.md)
4. [Legacy Capability and Data Migration Map](LEGACY-CAPABILITY-AND-DATA-MIGRATION-MAP.md)
5. [Data Architecture Verification Blueprint](DATA-ARCHITECTURE-VERIFICATION-BLUEPRINT.md)

Where a detailed document defines a narrower rule, that document supplements this master specification. Conflicts must be resolved in the decision register; no implementation should infer a decision from an outdated document.

## 2. Approved architecture principles

- One canonical identity and domain owner for each shared academic entity.
- Workspace-specific screens consume projections and do not create competing authoritative copies.
- Provider facts, personal overlays, and system-derived values remain distinguishable.
- Every sourced or derived field has explicit authority and provenance.
- Provider capabilities are evidence-based; unsupported or unverified behavior is not simulated as confirmed.
- Internal propagation is event-driven and idempotent; external synchronization adapts to documented provider capabilities.
- Conflicting versions are preserved; no silent last-write-wins behavior.
- Offline user work is durable and protected; queued provider actions are revalidated before replay.
- Consequential external actions require explicit confirmation and provider-confirmed receipts.
- Migration is capability-led, reversible, and evidence-gated.
- Planning approval is not implementation authorization.

## 3. System context and boundaries

### 3.1 Client application
The client is an iPad-first React + TypeScript + Vite PWA. It presents the Dashboard, Courses, Assignments, Calendar, Gradebook, Resources, Study Lab, Review Center, and AI Workspace. Workspaces read canonical domain data through typed domain interfaces and render rebuildable projections.

The browser client may store user-owned local work and approved offline snapshots. It must not contain privileged Canvas credentials, server secrets, or unrestricted provider access tokens.

### 3.2 Domain layer
Domain modules own entity validation, field authority, lifecycle transitions, derived calculations, and domain events. Initial logical domains are:
- Academic structure: terms, courses, enrollments.
- Coursework: assignments, submissions, attempts, draft state.
- Gradebook: grade items, rubrics, feedback, projections.
- Calendar: source events, personal events, reminders.
- Resources/materials: resources, files, attachments.
- Personal workflow: notes, priorities, checklists, planning.
- Study: study artifacts, sessions, review history.
- Governance: provenance, conflicts, audit events.
- Synchronization: external references, operations, cursors, retry/reconciliation.

A workspace is not a domain owner merely because it displays an entity.

### 3.3 Integration boundary
Canvas and future providers are accessed through provider adapters behind a server-side integration boundary. The server-side boundary owns secret handling, provider authentication, scope enforcement, rate limiting, request validation, audit-safe logging, and provider-specific normalization. Browser-to-provider direct privileged calls are prohibited.

The exact deployment topology and hosting provider remain subject to the broader Engineering Foundation plan. A backend-for-frontend (BFF) or equivalent narrowly scoped server API is the recommended conventional boundary for privileged provider operations.

### 3.4 Persistence boundary
Use a local-first persistence design for the single-user PWA:
- IndexedDB is the recommended browser persistence foundation for structured offline records and queued operations.
- A small, established IndexedDB wrapper may be selected during implementation planning to improve transaction handling and schema evolution; do not hand-roll a storage engine.
- Browser storage is not treated as an infallible backup. Export/restore and device-loss recovery are separate requirements.
- If cross-device synchronization, secure provider proxying, or durable server-side recovery requires a server database, use a conventional relational database with explicit migrations and backups. PostgreSQL is the recommended default if that backend is selected.
- Do not introduce a server database solely to mirror every local record before the multi-device and backend requirements are finalized.

## 4. Conventional engineering baseline recommendations

The user selected the conventional-approach path for unresolved technical decisions. The following are the recommended planning defaults because they are widely used, interoperable, and maintainable in a React/TypeScript PWA. These are architecture recommendations, not installed dependencies or implementation claims.

| Concern | Recommended default | Reason / constraint |
|---|---|---|
| Language and app build | TypeScript + React + Vite | Matches approved target architecture |
| Package manager | npm with committed lockfile | Conventional Node workflow; reproducible dependency resolution |
| Routing | React Router | Established React routing convention; route-level workspace boundaries |
| Remote/server state | TanStack Query where server-backed data exists | Standard query caching, invalidation, retry and request lifecycle |
| Local UI state | React state/context first; Zustand only for genuinely shared client interaction state | Avoid global-store sprawl and duplicate server state |
| Runtime validation | Zod at external and persistence boundaries | Runtime validation complements TypeScript's compile-time checks |
| Browser persistence | IndexedDB; use a maintained wrapper such as Dexie if transaction/schema ergonomics justify it | Native browser durable structured storage; avoid localStorage for academic records |
| API boundary | Typed REST-style server API / BFF with provider adapters | Keeps secrets and provider-specific behavior out of browser code |
| Server persistence, if required | PostgreSQL with versioned migrations | Conventional relational integrity and backup ecosystem |
| Unit/component tests | Vitest + Testing Library | Vite-aligned test workflow and user-facing component tests |
| Browser end-to-end tests | Playwright | Repeatable cross-browser workflow and failure-path testing |
| PWA service worker | Workbox-based integration through a Vite-compatible PWA plugin | Established caching/update lifecycle; cache only intentionally classified assets |
| Logging/observability | Structured, privacy-minimized logs with correlation IDs | Supports sync diagnosis without exposing coursework or credentials |

### 4.1 Rules for applying these defaults
- Prefer native React and browser APIs until a library solves a demonstrated requirement.
- Do not keep the same server-backed entity independently authoritative in TanStack Query, Zustand, and IndexedDB.
- IndexedDB is the durable client data layer; query cache is a transient server-request cache; UI state is ephemeral.
- Do not cache authenticated HTML/API responses indiscriminately in the service worker.
- Do not put secrets in Vite environment variables that are bundled into the browser.
- Pin toolchain versions and commit the lockfile only after implementation is separately authorized.
- Any departure from these recommendations requires a short ADR describing the problem, alternatives, trade-offs, migration impact, and verification plan.

## 5. Canonical data and field authority

The canonical entity catalogue and field contract are defined in the supporting data model. Every entity must have:
- stable NORTHSTAR identity;
- namespaced provider references;
- owning domain;
- explicit relationships and lifecycle;
- field-level authority and editability;
- source/provenance metadata;
- schema and local revision context;
- sensitivity and retention classification;
- validation and verification criteria.

Official Canvas/institution fields and NORTHSTAR personal overlays must be separate concepts. For example, an official assignment due date and a user's personal target date are not the same field. A local planning status must never imply that Canvas has accepted a submission.

## 6. Synchronization and consistency model

### 6.1 Internal changes
A domain validates and commits a transition, then emits a typed, versioned event. Consumers process events idempotently and update projections. Where storage supports it, a transactional outbox prevents a committed domain change from losing its corresponding event.

### 6.2 External refresh
Provider adapters use documented incremental cursors, pagination, webhooks, or polling only when their availability and semantics are evidenced. Manual refresh remains available. Freshness and failure states are visible. A partial page or interrupted sync cannot be marked complete.

### 6.3 Provider writes
Provider writes are commands, not ordinary record mutations. They require permission checks, explicit user approval where consequential, stable operation identity, retry classification, receipt capture, and reconciliation after ambiguous outcomes. Submission, quiz, discussion, and file-upload workflows need operation-specific contracts.

### 6.4 Conflicts
Preserve base, local, and provider versions with provenance. Resolve automatically only when field semantics prove a deterministic safe merge. Otherwise pause and request user review. A timestamp alone is not a conflict-resolution policy.

## 7. Offline, retention, and recovery

Apply the six data classes in the Offline Cache, Retention, Backup and Recovery Policy. Protect unsynced user-authored work and pending operation metadata from automatic eviction. Cached provider facts always expose freshness. Derived projections are lowest priority for storage retention.

Backup/export is distinct from provider sync. Restore uses staging, validation, identity reconciliation, duplicate detection, and explicit approval. Provider credentials are never restored from ordinary user exports. Provider disconnect pauses provider writes but does not erase local user-owned work.

Exact cache budgets, freshness thresholds, retention periods, encryption classification, and backup destination remain open pending platform constraints, privacy review, and measured use. Do not invent numeric values.

## 8. Legacy migration and preservation

Migration is capability-led, not file-led. The required inventory includes:
- routes, screens, forms, and user-visible workflows;
- browser storage keys, serialized records, files, and attachments;
- read/write call sites and event listeners;
- Canvas/API calls, auth scopes, workers, return-context and external handoffs;
- document/PDF/annotation/export and recovery behavior;
- grade/course/assignment records and derived calculations;
- notifications, diagnostics, release controls, and test fixtures;
- dependencies, shared utilities, implicit coupling, and build/deployment assumptions.

For each item, record source location, behavior, data classification, owner, canonical destination, transformation, preservation requirement, parity test, rollback and retirement condition. Unknowns must be explicitly marked **not yet inventoried**, never silently treated as absent.

Known preservation priorities include Canvas Worker/security boundaries, assignment routing and submission, external handoff/return-context validation, document persistence and PDF/annotation/export, grade/course data, file references, autosave/drafts, user-created study materials, and regression tests.

No legacy item is deleted or disabled under this planning authorization.

## 9. Verification and acceptance gates

The verification blueprint defines static architecture, unit, contract, integration, end-to-end, failure/recovery, security/privacy, accessibility/iPad, and operational evidence.

The Cross-Application Intelligence design gate requires:
1. Field-level entity and relationship catalogue reviewed.
2. Field authority/provenance matrix reviewed.
3. Canvas capability evidence classified and dated.
4. Offline/cache/retention/backup/recovery policy reviewed.
5. Legacy inventory and source-to-target map reconciled.
6. Threat and privacy risks reviewed.
7. Requirements traceability complete.
8. Open decisions have owners, rationale, and disposition.
9. Acceptance scenarios and evidence templates are complete.
10. User completes the phase sign-off checkpoint.

Passing this planning gate does not mean implementation, tests, live Canvas verification, physical iPad acceptance, or release gates have passed.

## 10. Risks and mitigations

| Risk | Mitigation / gate |
|---|---|
| Canvas API or tenant behavior differs from assumptions | Dated official docs, capability evidence classes, separately authorized tenant verification |
| Browser storage eviction or device loss | Protected write policy, export/restore, recovery rehearsal |
| Conflicting official and personal fields | Separate fields, field-level authority, conflict preservation |
| Duplicate submissions after timeout/retry | Operation IDs, provider receipt reconciliation, no blind retry |
| Legacy data loss or hidden workflow regression | Full source/call-site inventory, parity fixtures, backup and rollback |
| Over-engineered client state | Separate canonical persistence, remote query cache, and ephemeral UI state |
| Service-worker cache exposes private/stale content | Explicit cache allowlist, auth-aware rules, purge and update tests |
| Unbounded file/cache growth | Data-class quotas, user controls, protected unsynced records |
| Secret exposure in client bundle/logs | Server-side adapter boundary, secret scanning, redacted structured logs |
| Documentation mistaken for proof | Evidence classes and explicit not-verified statuses |

## 11. Open evidence and decisions

The following remain outstanding and block final workstream sign-off:
- source-level inventory of every legacy route, storage key, file workflow, call site, dependency and integration;
- dated endpoint-by-endpoint Canvas capability research against current official documentation;
- target-tenant verification, only after separate explicit authorization;
- final entity enum, timezone, grade-calculation and file-classification decisions;
- measured iPad/PWA cache budgets, freshness thresholds, retention periods and backup destination;
- hosting/BFF topology and whether server-side relational persistence is necessary;
- finalized threat model, privacy review and data export/deletion rules;
- requirement-by-requirement evidence and acceptance review.

Each open item must be tied to requirement IDs and resolved before the relevant gate. This document intentionally does not claim these items are complete.

## 12. Change control and authorization

This specification is a planning baseline. It does not authorize application code, package installation, physical database schema or migrations, data migration, live Canvas or AI access, legacy deletion, production changes, deployment, or runtime qualification. Those require separate explicit authorization.

**Disposition:** Integrated architecture planning baseline drafted; detailed supporting specifications linked; final design review and evidence closure pending.


## 13. Secure BFF decision and integration readiness

The user approved defining the secure BFF requirement before choosing hosting or database technology. All privileged Canvas/provider operations must pass through a narrowly scoped server-side BFF or equivalent trusted integration service. It must enforce exact allowed origins, authentication and authorization, endpoint/method allowlists, request/response validation, bounded redirects, rate limits, secret isolation, safe diagnostics, and auditable operation identity. It must not become an unrestricted generic proxy.

Hosting/runtime and persistence are deferred until deployment constraints, provider requirements, data durability, backup/recovery and cross-device needs are evidenced. A BFF does not automatically imply a database; PostgreSQL remains conditional on a demonstrated server-persistence requirement.

Integration readiness must be specified across Assignments, Courses, Calendar, Gradebook, Resources, Study Lab and AI Workspace. Each workspace contract must identify canonical entities consumed, domain commands emitted, provider-backed versus local-only fields, event subscriptions, offline behavior, conflict presentation, freshness indicators, permission boundaries, and acceptance scenarios. The detailed integration contract set remains future planning work.

## 14. Source evidence update

The initial selected-file source review is recorded in [LEGACY-SOURCE-INVENTORY-INITIAL-REVIEW.md](LEGACY-SOURCE-INVENTORY-INITIAL-REVIEW.md). It is not a complete repository audit. The exact migration source branch must be reconciled, all storage keys/object stores and read/write call sites enumerated, all Worker routes and provider operations mapped, and dependencies/CDN imports inventoried before migration design can be accepted.



## 15. Current owner scope and external authorization gates — 2026-11-25

The owner reaffirmed NS-SCOPE-001: NORTHSTAR 5.0 is an academic organizer/intelligence layer, not a Canvas/LMS replacement. Academic workspaces and the personal course editor remain approved. Native quiz/test engines, assignment submissions/turn-in, provider write workflows and general-purpose document editors are excluded. Canvas/external services retain those native workflows.

The architecture's earlier provider-write and pending-submission sections are preserved as historical planning context. For the target 5.0 implementation:
- the Canvas adapter is read-only and remains unconfigured until NS-CAN-011 is resolved;
- no Canvas POST/PUT/PATCH/DELETE command, submission/quiz attempt lifecycle or offline provider-write queue is exposed;
- provider-owned assignment status, if needed and authorized, is read-only with provenance/freshness;
- local organizer state remains NORTHSTAR-owned and separate from official Canvas fields;
- Study Lab supports flashcards/spaced repetition/study guides; Review Center is limited writing feedback/drafts; no general document editor is included.

The current Instructure Canvas API Policy effective 2026-11-25 requires an authorization/partnership determination before live API access. Public documentation research is captured in the Canvas matrix, but no live tenant request is authorized or claimed. Legacy Worker/UI write routes remain in the 4.4.x source and are tracked separately; do not disable or delete them without NSX-028 approval.

The 5.0 app's localStorage/IndexedDB persistence is now mapped in the source inventory. Important unresolved architecture gaps include plaintext local snapshot/artifacts, no cross-store transaction, JSON backup exclusion of attachment bytes, conflict-bundle acknowledgement, quota/eviction limits and physical Safari evidence. NS-DATA-007 / NSX-029 owns attachment lifecycle and backup/recovery closure.


## 16. Provider and application mapping — observed source state

| Provider / system | Legacy 4.4.x source behavior | Target NORTHSTAR 5.0 behavior | Authority / gate |
|---|---|---|---|
| **Canvas (Instructure)** | Legacy Worker and root UI support course/assignment/grade reads, quiz APIs, submissions, file uploads, discussions and LTI launch | New app exposes an unconfigured read-only adapter stub for courses, assignments and grades; no network call, credentials or write method | Canvas remains authoritative; read-only live use blocked by NS-CAN-011; legacy write routes disposition blocked by NSX-028 |
| **StudentVUE** | User-selected CSV/JSON import, normalized and stored locally; no StudentVUE API integration found | No StudentVUE connector/import flow in the current `apps/web/` app | Imported data is user-supplied/unverified until validation; any future import needs provenance and deletion/retention rules |
| **Gemini / Google AI** | Legacy root scripts include Gemini API calls and a locally vaulted API key/model preference | New app uses deterministic local simulation/heuristics; no real AI provider call or API key | No external AI provider in 5.0; future use requires separate authorization, privacy/retention and Instructure AI transparency compliance if Canvas data is involved |
| **Local browser storage** | localStorage JSON stores notes, periods, hidden assignments, draft/staging/return context; IndexedDB vault and document store | localStorage stores the canonical academic snapshot/conflict records/theme; IndexedDB stores local assignment attachment Blobs; service worker caches static shell | User-owned local data; current snapshot and blobs are plaintext at rest; attachment backup/recovery remains open under NS-DATA-007 |
| **User-selected files** | Legacy PDF editor stores source bytes and annotation drafts; Canvas upload staging can send files through legacy Worker | New app stores assignment reference attachments locally only; no Canvas upload or submission | User-owned file data; file bytes not included in current JSON backup; no provider transfer |
| **External tools / LTI** | Legacy Worker supports assignment-specific sessionless launch | New app may expose a safe external resource link only; no signed launch, credential forwarding or tool session | External provider remains authoritative; any launch beyond ordinary URL navigation needs separate authorization |
| **Cloudflare Pages / Workers** | Hosting/deployment platform for legacy Pages and Canvas bridge Worker | New app qualification workflow only; no 5.0 deployment/release workflow or 5.0 release entry found | Infrastructure provider, not academic data authority; deployment changes require separate release authorization |

No other live academic provider connector was found in the audited source. This is a static source inventory, not an exhaustive account-connector audit.

### 16.1 Data-flow restrictions

- No provider data enters the 5.0 app until an explicitly authorized read adapter is configured.
- No Canvas write route, Gemini API request, StudentVUE API request, LTI signed launch or external file upload is invoked by the 5.0 app.
- User-supplied CSV/JSON and local file attachments remain user-owned; source/provenance and backup semantics must be explicit.
- Provider-derived and user-authored fields remain separate; derived forecasts are labeled and never written back to a provider.
- Cloudflare deployment state is not academic data and does not establish provider authorization.




## 17. Authorization supersession and current architecture status

The planning-only authorization statements in Sections 1 and 12 record the earlier architecture checkpoint. A later separate owner authorization, documented in `IMPLEMENTATION-READINESS-AND-TRANSITION-PLAN.md` and the development-branch README, permits bounded local/demo implementation in `apps/web/` and development-branch CI/build/test. This does not reopen Phase 0.

**Implemented under that bounded authorization (local only, no provider), as of 2026-11-27:** one canonical snapshot with pure commands (CAI-DEC-01); typed, versioned, idempotent internal events between tabs (`academic.snapshot.saved.v1`, CAI-DEC-02, `src/domain/academic-events.ts`); record-level provenance and provider-owned status guards (CAI-DEC-03, partial); local conflict preservation (CAI-DEC-04); durable local writes with archive-first recovery (CAI-DEC-05, local part); an opt-in build-only CSP. Status and evidence for each are in `PHASE-5.0.0-COMPLETION-REGISTER.md`; none is CI-qualified yet.

This integrated architecture remains a **planning specification** for live provider integration, provider SyncRun/SyncCheckpoint services, physical persistence redesign, data migration, external tenant access, production deployment and legacy runtime retirement. Those remain gated by the task-specific approvals in the execution plan. The secure BFF decision remains the required boundary if any live provider access is later authorized; the current app has no provider token or live API request.
