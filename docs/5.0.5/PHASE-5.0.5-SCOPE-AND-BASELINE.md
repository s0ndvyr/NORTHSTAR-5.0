# Phase 5.0.5 — Scope, Baseline and Acceptance Criteria

**Phase:** 5.0.5 — AI & Intelligent Academic Assistance (application version **5.0.5**).

**Authority:**

- the owner's 5.0.5 master implementation assignment (2026-12-05);
- the binding Owner Decision & Audit Resolution Addendum (2026-12-06);
- the requirements already in the repository.

The decisions are in OWNER-DECISION-REGISTER-5.0.5.md.

## 1. Baseline

| Item | Value |
|---|---|
| Branch | `claude/northstar-5-0-1-impl-re525z` (local; not pushed) |
| Starting commit | `c3e3b5c`: the Phase 5.0.4 closure record (documentation only) on top of the 5.0.4.2 handoff `7e9093e`; qualified 5.0.4.2 build `96d946b` |
| Phase 5.0.4 | **Formally closed** (owner approval 2026-12-06) |
| Canvas | Server-side OAuth bridge (BFF) with a 12-entry GET allowlist. **Real but never connected**: NSX-027 gate closed. Simulated provider for all tests |
| AI | Simulation only (`ai-assistance.ts`, AI Workspace "SIMULATION ONLY"). A real, deterministic context builder (`buildAssistantContext`) |
| Hosting | The BFF runs only inside `vite dev` / `vite preview` (Node). Its sessions are in memory. The frozen 4.4 Worker `northstar-bridge` is a separate product |
| Bundle | JavaScript 769.53 / 800 KiB raw, 225.72 / 250 gzip; CSS 122.68 / 125 raw, 22.18 / 30 gzip; total 247.90 / 300 (5.0.4.2 qualification) |

## 2. Documentation limitation: missing planning archive (Addendum §11)

The owner's master assignment refers to an approved 5.0.5 planning phase: 110 planning rounds, 550 planning decisions and 24 planning modules. **That archive is not in this repository or in any branch available to this session.** Every local branch and every branch on GitHub was searched (`git ls-tree`, `git ls-remote`, 2026-12-05).

The repository holds only:

- the status "5.0.5 — AI & Intelligent Academic Assistance: Approved planning" (docs/5.0.0/README.md);
- requirements NS-AI-001 (provider-neutral AI boundary), NS-AI-002 (relevant, course-bounded context with source transparency) and NS-AI-003 (approval before consequential AI actions), in docs/5.0.0/REQUIREMENTS-TRACEABILITY.md.

By the owner's instruction, the master assignment, the addendum and these repository requirements are the working authority. **No planning decision has been reconstructed or invented. The archive has not been recovered.** If the archive is supplied later, it will be reconciled before any conflicting detail is treated as binding.

## 3. Scope (in this phase)

| # | Area | Scope | Gate |
|---|---|---|---|
| S1 | 5.0.4 closure | Documentation-only commit | Done (`c3e3b5c`) |
| S2 | Phase records | This set; version 5.0.5 | — |
| S3 | **5.0.5 Worker** (`apps/worker`, name `northstar-505`) | The app's static files, the existing BFF handler, the AI service, owner authentication, durable storage (D1), rate limiting, audit log; local qualification only | **Deployment not authorized** |
| S4 | Canvas | Continue the read-only integration against fixtures. Durable, sealed session storage. SEEK authorization materials | **NSX-027:** no live Canvas |
| S5 | AI foundation | Provider and model registries, the Workers AI adapter, the zero-spend policy, usage accounting (Neurons), privacy classification and context permissions, the audit log, the AI settings screen, the model qualification harness | **Live inference** needs zero-spend account verification and qualified models; **live model tests** need owner authorization |
| S6 | Academic AI | Grounded assistance with visible sources. Personal, ungraded, untimed study practice and mock exams | Inference gate (S5) |
| S7 | Workspaces and dashboard | Demo workspace archived and a personal workspace that starts empty. Dashboard cards show real sources and truthful availability | — |
| S8 | Qualification | Security, reliability, regression and accessibility (Chromium); the iPad checklist for the owner | — |
| S9 | Live verification and deployment | Instructions only | **Owner authorization** |

**Out of scope or gated:**

- Personal access tokens (Addendum §3).
- Announcement and discussion retrieval (D-503-01).
- Canvas writes of any kind.
- Official quizzes, submissions and document editors.
- Optional non-Cloudflare AI providers (not built; disabled).
- Deployment, DNS and production bindings.
- Pushing to GitHub.

## 4. Acceptance criteria (5.0.5)

Each criterion names the evidence it needs. "Gated" criteria cannot be met until the named owner action happens. They are reported as **not met**, never as passed.

| ID | Criterion | Evidence | Gated by |
|---|---|---|---|
| AC-01 | Version 5.0.5 everywhere (UI, title, build metadata, backups) | version check, preview-identity journey | — |
| AC-02 | 5.0.5 Worker builds, starts locally in the Cloudflare runtime and serves the app and the API | Worker local qualification log | — |
| AC-03 | Owner authentication: no API route works without a valid owner session; login is rate-limited; sessions expire; logout revokes | Worker tests | — |
| AC-04 | Durable storage for BFF sessions, AI usage, audit and rate limits. Secrets are only ever sealed or hashed | Worker tests (D1 in the local runtime) | — |
| AC-05 | Canvas read-only boundary unchanged; NSX-027 gate enforced in the Worker | BFF and Worker tests; allowlist diff empty | — |
| AC-06 | Paid inference impossible by construction: only allowlisted, qualified, free models; no paid fallback; daily cap ≤ 9,000 Neurons; fail closed when the usage state or verification is missing | unit tests, negative controls | — |
| AC-07 | Live inference **disabled** until the zero-spend verification is recorded | tests; status screen | Owner: account verification |
| AC-08 | AI context permissions: course and assignment content only when selected; grades and notes off by default with separate permission; secrets never sent; context visible before sending | unit and browser tests | — |
| AC-09 | Grounded assistance UI with sources, and truthful unavailable states | browser tests | Real answers: AC-07 |
| AC-10 | Study practice and mock exams: personal, ungraded, untimed, stored apart from Canvas records, labelled | unit and browser tests | AI-generated questions: AC-07 |
| AC-11 | Personal workspace starts empty; demo archived, never deleted; no demo record mixed with real Canvas data | unit and browser tests | — |
| AC-12 | Dashboard: every card's source and availability are truthful; new AI, sync and practice cards | browser tests | — |
| AC-13 | No regression of 5.0.4.2 (layouts, Pencil and touch, persistence) | full qualification | — |
| AC-14 | Bundle within the approved budgets (OD-501-06) | qualification | — |
| AC-15 | Security and privacy review documented | review document | — |
| AC-16 | Real provider verified (actual inference, measured Neurons) | owner-authorized test record | Owner: AC-07 plus test authorization |
| AC-17 | Canvas authorization obtained and recorded | NSX-027 reference | District |
| AC-18 | Real Canvas connection and sync verified | owner-run verification record | AC-17, deployment |
| AC-19 | Owner tested; iPad Safari / PWA tested | owner record | Owner |
| AC-20 | Deployed | deployment record | Owner authorization |
| AC-21 | Formally accepted | owner sign-off | Owner |

## 5. Phase-completion standard (from the master assignment §29)

The master assignment states: "Phase 5.0.5 is not ready for closure if its core Canvas connection or AI functionality is still simulated."

Under the gates the owner set, live Canvas (NSX-027) and live inference (zero-spend verification) cannot be enabled by Claude. The phase can therefore reach "implemented and locally qualified, live gates pending". It **cannot reach closure until the owner clears those gates**. This is stated in every handoff.
