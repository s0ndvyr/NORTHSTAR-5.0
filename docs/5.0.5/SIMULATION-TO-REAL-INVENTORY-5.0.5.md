# Phase 5.0.5 — Simulation-to-Real Inventory

The baseline classification is from the read-only audit of 2026-12-05 (commit `7e9093e`). The "5.0.5 status" column is updated at each work-package handoff.

Classes: **1** real and verified · **2** real but unverified · **3** partially functional · **4** simulated · **5** unavailable · **6** deferred by an approved decision.

| Capability | Baseline class | Evidence (baseline) | What changes the status | 5.0.5 status |
|---|---|---|---|---|
| Canvas OAuth bridge (BFF), sealed tokens, revoke on disconnect | 2 | `apps/web/server/bff/*`; bff-security tests; gate closed (NSX-027) | NSX-027 reference + developer key + deployment + owner-run verification | 2 (unchanged; gate binding) |
| Canvas read allowlist (12 GETs) | 2 | `canvas-resources.ts`, `canvas-allowlist.ts` | Same as above | 2 |
| Sync engine: pagination, retry, rate limits, partial runs, freshness, history | 2 | provider-sync tests against the fixture | Real Canvas run | 2 |
| Simulated provider (fixture tenant) | 4 | `server/fixtures/*`; labelled "Simulated provider (not Canvas)" | Stays a test fixture | 4 (by design) |
| BFF sessions | 3 (in memory; lost on restart) | `handler.ts` session `Map` | Durable store (Worker, D1) | **2**: durable D1 store implemented and locally qualified (`6643da9`); real only once deployed |
| BFF host | 3 (Vite dev / preview only) | `server/vite-plugin.ts` | 5.0.5 Worker | **2**: `northstar-505` Worker, locally qualified; **not deployed** (owner authorization) |
| Personal-access-token mode | 5 | not built | Owner decision (Addendum §3: not approved) | 5 (by decision) |
| Announcements, discussions | 6 | D-503-01 | NSX-027 + a new owner decision | 6 |
| Demo workspace data | 4 | `demo-data.ts`; labelled demo | Archived; personal workspace starts empty (Addendum §10) | Personal workspace that starts empty; demo **archived, never deleted** (`workspace-kind.ts`, J106). The demo stays the first-run workspace and is labelled |
| Automatic refresh | 3 (only while the app is open) | `useProviderStore.ts` | Server-side schedule needs the deployed Worker and a cron (deployment gate) | 3 |
| Dashboard widgets (28) | 1 for local data; 2 for Canvas data | projection-driven; widget sources declared | Real Canvas | Unchanged sources; **Connections & AI** card added to the library (reports workspace, Canvas and AI states as reported; J107) |
| AI assistant / AI Workspace | 4 | (5.0.0: `createSimulationAssistant`, "SIMULATION ONLY"; **removed in 5.0.5**) | Workers AI adapter + verification + qualified model | Server side **implemented, closed** (AI-FOUNDATION-5.0.5.md): AI routes answer unavailable with the reason. App: AI Workspace shows the server's report, context selection and sources; **no simulated output anywhere** (J104, J108) |
| AI context builder | 1 (deterministic) | `buildAssistantContext` tests | — | 1 |
| Study Lab (self-written items, study guides) | 1 (deterministic) | study tests | AI generation: inference gate | Unchanged; AI study guides are the AI Workspace "Study guide" task (gated by live AI) |
| Practice and mock exams | 5 (excluded by NS-SCOPE-001 until Addendum §5) | — | Addendum §5 allows personal, ungraded, untimed practice | **1**: Study Lab Self-check: personal, ungraded, untimed, not stored, from the student's own cards (`practice-check.ts`, J105). AI practice questions: gated by live AI |
| Notifications | 1 (derived in the app) | `selectAcademicNotifications` tests | Push notifications: not in scope | 1 |
| Agents | 5 | — | Approval-gated agent runtime (NS-AI-003) | **5: not built in 5.0.5.** The AI service gives a model no tools and no actions; it can only return text (SECURITY-AND-PRIVACY-REVIEW §3) |
| Retrieval / embeddings | 5 | — | Embedding model qualified + inference gate | **5.** Two embedding candidates are in the registry, none qualified, and nothing calls them. Grounding uses only the context the student selects, shown as numbered sources before sending (AI-FOUNDATION §4) |
| Voice, image understanding | 5 | — | Models exist on Workers AI; inference gate | 5 until qualified |
| 4.4 `northstar-bridge` Worker | Frozen 4.4 product | `canvas-bridge/worker.js` | Not used by 5.0.5 | unchanged |
