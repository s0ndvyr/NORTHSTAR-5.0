# Phase 5.0.5 — Owner Decision Register

**Sources:**

- The owner's assignment "NORTHSTAR 5.0.5 — Master Implementation Prompt", received 2026-12-05 (UTC).
- The owner's "NORTHSTAR 5.0.5 — Owner Decision & Audit Resolution Addendum", received 2026-12-06 (UTC). The addendum states it is binding. The exact times were not recorded.

The decisions below quote the owner. **No decision ID was supplied by the owner**, so each decision is referenced by its addendum section (for example "Addendum §2"). None is assigned an invented D-505-NN number.

## 1. Decisions recorded

| Ref | Subject | Decision | Owner's words (verbatim extracts) | Effect on implementation |
|---|---|---|---|---|
| Master §3 | AI spending | **Strictly $0** | "NORTHSTAR must never incur paid AI inference costs." "Changing this policy requires a new explicit owner decision." | Paid inference is prohibited in code (fail closed). See Addendum §8 |
| Master §3 | Initial configuration | **Managed providers / infrastructure** | "Initial configuration: Managed providers/infrastructure" | Cloudflare Workers AI through the 5.0.5 Worker binding. No user-supplied model API key needed |
| Master §3 | Priority | **Balanced intelligence, speed and free availability** | "Balanced intelligence, speed and free availability" | Model qualification weighs quality, latency and free eligibility (Addendum §9) |
| Addendum §1 | 5.0.4 closure | **Approved** | "The owner has formally approved closing Phase 5.0.4." "Create one documentation-only local Git commit for the closure package. Do not push this commit to GitHub." | Done: commit `c3e3b5c` (local; not pushed) |
| Addendum §2 | Canvas authorization | **SEEK** | "Actively prepare the materials needed to obtain written authorization for the intended Canvas API use." "The existing NSX-027 authorization gate remains binding." "Until the required written authorization is obtained and recorded: Do not connect to the live Canvas account. Do not run live Canvas API requests." | CANVAS-AUTHORIZATION-REQUEST-5.0.5.md. Gate unchanged. Fixtures only. OAuth with a school-issued developer key is the preferred path |
| Addendum §3 | Personal access tokens (OD-501-07) | **Not approved** | "OD-501-07 is not approved for implementation as a live-access shortcut. Do not build or enable PAT authentication in this phase unless a later explicit owner decision authorizes it" | No PAT code. The GET-only allowlist stays mandatory |
| Addendum §4 | Hosting | **WORKER: a separate 5.0.5 Cloudflare Worker**; **deployment NOT authorized** | "Create a separately named 5.0.5 Worker and its own configuration." "Keep the frozen 4.4 northstar-bridge Worker unchanged." "Deployment is not authorized yet." "Do not interpret approval to build the Worker as approval to deploy it." | `apps/worker` (name `northstar-505`): built and qualified locally only |
| Addendum §5 | Study practice | **ALLOW, with strict boundaries** | "The owner approves personal, ungraded study practice and mock-exam experiences." Not permitted: "Official Canvas quizzes or assessments", "Graded attempts or graded assessment records", "A general-purpose question-bank engine", "A timed assessment engine", "Any representation that NORTHSTAR practice results are official grades." | NS-SCOPE-001 is narrowed only as quoted. Practice is personal, ungraded and untimed, and is stored separately from Canvas records |
| Addendum §6 | Announcements and discussions | **Stay deferred (D-503-01)** | "Keep announcements and discussions deferred under D-503-01." | Allowlist unchanged. Links or truthful unavailable states only |
| Addendum §7 | AI privacy defaults | **As specified** | Course content and assignment information: "only when the user explicitly selects or enables the relevant academic context". Grades: "Off by default." Personal notes: "Off by default." "Never send credentials, tokens, cookies, or secrets to an AI model." | Context permissions in the client and the Worker. Secret scrubbing. A visible context preview |
| Addendum §8 | Strict $0, verification | **Verify the account before any live inference** | "Do not infer the plan from documentation or assume the account is on Workers Free." "If the account cannot be verified as compatible with strict $0, keep live inference disabled." "initially no more than 9,000 Neurons/day" "Fail closed when usage state or billing eligibility cannot be verified." | Live inference is disabled until an owner-recorded account verification exists (gate `NORTHSTAR_AI_ZERO_SPEND_VERIFICATION`) |
| Addendum §9 | Model qualification | **Candidates only** | "All models named in the audit are candidates only. None is automatically approved." "Only models that pass the required tests and satisfy the $0 policy may enter the production allowlist." | The model registry ships with **no qualified model**. A qualification harness exists; live runs need owner authorization |
| Addendum §10 | Demo and personal workspace | **Archive the demo; personal starts empty** | "Preserve the existing demo workspace by archiving it. Do not delete demo records" "New personal workspaces must start empty unless the user explicitly imports or synchronizes real data." "Never merge demo courses, assignments, events, grades, or other fixture records into a real personal workspace." | Workspace kind (demo / personal); demo records are excluded wherever real Canvas data is shown |
| Addendum §11 | Missing planning archive | **Use the master assignment and repository requirements as authority** | "Do not fabricate missing decisions or claim that the absent detailed archive has been recovered. Record this documentation limitation in the phase record." | PHASE-5.0.5-SCOPE-AND-BASELINE.md §2 |
| Addendum §12 | Sequence | **As listed (1–9)** | "Do not reopen completed phases or redesign working 5.0.4 features without a documented defect or approved scope change." | Work packages follow §12 |
| Addendum §13 | Status reporting | **13 separate statuses** | "Never mark a status complete without evidence." | PHASE-TRACKER-5.0.5.md |
| 5.0.5.1 master (2026-12-07) §1 | Release identity | **NORTHSTAR 5.0.5.1**; the Worker keeps the name `northstar-505` | "The target release is: NORTHSTAR 5.0.5.1" "Do not treat this as a simple folder rename or cosmetic version-number change." "The existing approved Cloudflare Worker is named northstar-505. Keep this infrastructure identity" | Version bumped with the project tool; see RELEASE-5.0.5.1.md |
| 5.0.5.1 master §2, §9 | GitHub | **Push the implementation branch authorized** | "Pushing the authorized NORTHSTAR implementation branch to GitHub." "Do not force-push, overwrite unrelated branches, or merge into the default branch" | The owner's GitHub commit `b0979b7` was merged (no force-push); branch pushed |
| 5.0.5.1 master §2, §10–§12 | Deployment | **Stage A authorized: the `northstar-505` Worker with its own D1 database on its workers.dev address; Canvas and AI off** | "Cloudflare authorization covers Stage A only." "Canvas must remain disabled throughout Stage A." "AI must remain disabled throughout Stage A." "No AI binding added to the Worker." "Do not configure a Canvas client secret." "Do not change DNS." "Do not configure a custom domain." | Stage A carried out as recorded in RELEASE-5.0.5.1.md. A Worker test fails if any later-stage switch is committed |
| 5.0.5.1 master §15 | Stages B, C, D | **Not authorized** | "The following stages remain separate and are NOT authorized by this prompt" | Gates unchanged: zero-spend verification, live model tests, model activation, NSX-027 |
| Owner message 2026-12-07 (deployment approval) | Deployment of 5.0.5.1 | **Approved: deploy the qualified commit `63412d6fda1473641da0bd4f3a56fbc01566202c`, `northstar-505` only** | "I approve deployment of NORTHSTAR 5.0.5.1." "You are authorized to deploy the qualified commit: 63412d6fda1473641da0bd4f3a56fbc01566202c" "Deploy only the new northstar-505 Worker." "Do not modify, delete, or replace the frozen northstar-bridge Worker." "Do not change DNS, custom domains, routes, or other existing Cloudflare infrastructure." "Keep Canvas and AI disabled." "Set NORTHSTAR_BFF_SECRET securely without displaying its value." | Deploy attempted. It failed at the static-file upload (RELEASE-5.0.5.2.md §3); nothing was deployed. No other resource changed |
| Owner assignment 2026-12-07 ("Backend Connectivity, Cloudflare Deployment & Full Integration Completion") | Connectivity, integration and deployment | **Authorized: complete the remaining 5.0.5 connectivity and integration work, and deploy `northstar-505` after a successful dry-run** | "You are authorized to execute the remaining NORTHSTAR 5.0.5 connectivity and integration work." "Do not replace or expand the existing API token." "Development and production must remain isolated." "Never allow a development preview to accidentally modify production academic data." "Do not claim Canvas is connected until a real authenticated Canvas API request succeeds." "Do not enable AI until the $0 policy can be enforced technically." "Verify an actual inference request only after the configuration has been proven safe." "If deployment requires an owner authentication action, stop at that exact step and explain what the owner must do." | Release 5.0.5.2 (server status, development backend; RELEASE-5.0.5.2.md). The token is unchanged.<br>**Canvas:** the NSX-027 gate is unchanged.<br>**AI:** "proven safe" is read as the recorded zero-spend verification (ZERO-SPEND-VERIFICATION-5.0.5.md). Until it is recorded, AI stays off and no inference is made |

## 2. Standing decisions 5.0.5 relies on (unchanged)

| Decision | Effect |
|---|---|
| NSX-027 / NS-CAN-011 (written authorization gate) | Binding. No live Canvas request is made from any NORTHSTAR component until the authorization reference is recorded |
| 5.0.4 decision A (Canvas events read-only; personal adjustments separate) | Unchanged |
| D-503-01 (announcements link-only) | Unchanged (Addendum §6) |
| NS-SCOPE-001 (no NORTHSTAR official quizzes, submissions or document editors) | Unchanged, except personal ungraded practice as quoted in Addendum §5 |
| OD-501-06 bundle budgets (JS 800 / 250 KiB, CSS 125 / 30 KiB, total gzip 300 KiB) | Unchanged. Any increase needs a new owner decision |
| 5.0.1 data defaults (freshness 6 h / 24 h, refresh 30 min, history 400, runs 30, session 30 days, text 20,000) | Unchanged |
| docs/VERSIONING-POLICY.md | 5.0.5, then 5.0.5.1, 5.0.5.2 … |
| Frozen NORTHSTAR 4.4 (including the `northstar-bridge` Worker) | Unchanged |

## 3. Requests still open for the owner

| Request | Needed for |
|---|---|
| Record the written Canvas authorization (NSX-027) and a school-issued developer key | Any live Canvas access (Addendum §2) |
| Verify the Cloudflare account configuration for strict $0 (Addendum §8 checklist, ZERO-SPEND-VERIFICATION-5.0.5.md) | Any live inference |
| Authorize live model-qualification tests | Entering any model into the production allowlist (Addendum §9) |
| ~~Authorize deployment of the `northstar-505` Worker~~ | Granted for Stage A on 2026-12-07 (above) |
| ~~Authorize pushing the branch to GitHub~~ | Granted for the implementation branch on 2026-12-07 (above) |
