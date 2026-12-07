# Phase 5.0.5 — Grounded Assistance, Personal Practice, Workspaces and Dashboard (WP-6)

**State:** implemented and tested locally.
- No live AI answer has been produced by any build: no model is qualified, the zero-spend verification is not recorded, and the AI binding is absent (AI-FOUNDATION-5.0.5.md).
- **Real AI answers remain unverified (AC-07, AC-16).**

## 1. AI Workspace (AC-08, AC-09)

`apps/web/src/workspaces/AIWorkspace.tsx` replaces the 5.0.0 "SIMULATION ONLY" co-pilot. The simulated assistant (`domain/ai-assistance.ts`) and its test were **removed**, so no code path in the app produces simulated AI output.

| Element | Behaviour |
|---|---|
| AI status | The server's own report (`GET /ai/status`), worded by the pure `describeAiAvailability`. The states are "Checking", "AI is available", "AI is off" (with the server's reasons and today's usage against the 9,000-Neuron cap), "Sign in to this NORTHSTAR server" (with a link to the sign-in), and "AI is unavailable" (no NORTHSTAR server, offline, or an unreadable answer). It is **never "available"** unless the server reports live with no refusal |
| Request | Tasks: Ask, Explain with a worked example, Personal practice questions (ungraded), Study guide. **Send is disabled** whenever AI is not available. Follow-ups carry earlier turns within the server's limits (`historyFor`) |
| Context you share | **Nothing is selected by default.** The user picks courses. Assignments and calendar events are separate switches. "Official grades" and "Personal notes" are each **this request only**: they switch off after every request, and notes require assignments, because notes travel inside assignment items. Before sending, the page lists the categories that will be sent and the numbered sources ([S1] kind · label (provenance, freshness)), including how many sources the size limit left out |
| Answer | Plain text (never HTML, never executed). Each answer is labelled "AI-GENERATED · check it against your course materials" and shows the model and Neurons charged, with the sources that were shared |
| Storage | **None.** The conversation exists only on the page. The server keeps no question, context or answer |

## 2. Personal practice (AC-10, Addendum §5)

Study Lab adds a **Self-check** tab (`apps/web/src/workspaces/PracticeCheck.tsx`, `apps/web/src/domain/practice-check.ts`):
- It builds a set of 5, 10 or 20 items from the student's **own** study cards, for one course or all, weakest first: due cards first, then lower ease, then fewer reviews.
- For each item, the student reveals the answer and marks "I knew it" or "I missed it".
- The result is an **estimated readiness**: the percentage of marked items known. It is labelled "A personal estimate from your own self-marking: ungraded, not an official grade, and never sent to Canvas."
- Missed items are listed with their answers. They can be practised again, or scheduled sooner in the student's own spaced-repetition deck: an explicit button rates them "again".
- Not a quiz engine: no timer, no score store, no attempts, no submission, no question bank (it creates no questions). The result is **not stored**; journey J105 checks that browser storage is unchanged.
- AI-generated practice questions are the "Personal practice questions (ungraded)" task in the AI Workspace. They are unavailable until AI is live.
- The Study Lab introduction now reads: "Practice here is personal and ungraded: no timers, no official grades, and nothing is sent to Canvas." This replaces the earlier sentence that ruled out practice; Addendum §5 is the approved scope change.

## 3. Demo and personal workspaces (AC-11, Addendum §10)

`apps/web/src/domain/workspace-kind.ts` and `apps/web/src/workspaces/WorkspaceKindPanel.tsx` (Settings › Workspace):

- **Kind.** It is derived from the stored term (demo term → demo workspace), so no schema change or migration is needed. The kind survives v1 storage: the O-2-closed build derives the term source from the term id.
- **Start my personal workspace.**
  - The current workspace's exact stored text is archived in `northstar-5-archived-workspaces-v1`.
  - **Only then** is an **empty** personal workspace saved. No demo course, assignment, event, grade or study card is copied.
  - If the archive cannot be read or written, nothing is replaced.
- **Archived workspaces.** Each can be opened, after the current one is archived first, or downloaded. They are **never deleted** by the app. Attachment files they name stay protected from cleanup (`readProtectedText`).
- **Signalling.** The top bar shows "LOCAL DEMO DATA" or "PERSONAL WORKSPACE". "Reset demo workspace" is offered only while the demo is open, so a reset can no longer replace a personal workspace.
- **Persistence record.** The need, backup, rollback and authorization are recorded in `docs/5.0.0/SOURCE-TREE-AND-PERSISTENCE-INVENTORY.md` §15. The architecture guard registers the new owner.

## 4. Dashboard (AC-12)

Every existing card already names its data sources (5.0.4). One card is **added to the card library**: **Connections & AI** (`ServicesCard.tsx`). The default layouts are not changed (no Dashboard Studio redesign). The card shows:
- the open workspace kind;
- the Canvas connection state as the provider store reports it, with "Simulated provider (test data, not Canvas)" for the simulated mode;
- AI availability from the server;
- the number of study cards available for a self-check.

## 5. Tests

| Suite | What it shows |
|---|---|
| `ai-contract.test.ts` | Availability wording for every state; never "available" without a live, refusal-free report; strict parsing; follow-up history limits |
| `ai-privacy.test.ts` | (updated) Notes are listed only when assignments are shared |
| `practice-check.test.ts` | Own cards only, weakest first, size limit; readiness from self-marking; missed list; the module exports no timer or store |
| `workspace-kind.test.ts` | The kind; archive byte for byte, then empty; nothing replaced on an archive failure or an unreadable archive; restore archives first; no deletion; no duplicate archive entries; unknown or unreadable entries restore nothing; archived files protected |
| Journeys J104–J107 (`e2e/assistance.pw.mjs`) | AI unavailable without a server, nothing simulated, Send disabled, context and sources shown, only same-origin status requests; the self-check end to end with nothing stored; personal workspace empty, demo archived and reopened, persistence across reload; the Connections & AI card |
| Journey J108 (`e2e/worker.pw.mjs`, Worker local runtime) | Owner sign-in first; then the Worker's own reasons that AI is off and 0 of 9,000 Neurons; Send disabled; a direct request refused with `verification-missing` |
| Updated journeys (`e2e/workspaces.pw.mjs`) | The simulation assertions are replaced by the truthful unavailable state. The Study Lab guard still asserts no timed practice and no "QUESTION n OF" quiz wording |

## 6. Known limitations

- **Bundle headroom.** After WP-6, the JavaScript is 792.55 / 800 KiB raw. Further UI work needs savings elsewhere or an owner decision on the budget (OD-501-06).
- **Copying your own records out of the demo.** Records the user created inside the demo workspace stay with the archived demo. They are not copied into the personal workspace, which by decision starts empty. The user can reopen the demo or download it. A selective import is not built.
- **Real AI answers** (grounding quality, citations, refusals) are verified only by the owner-authorized model qualification on a deployment.
