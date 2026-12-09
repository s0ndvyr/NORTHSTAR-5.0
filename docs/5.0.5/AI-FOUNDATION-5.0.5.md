# Phase 5.0.5 — AI Foundation (WP-5)

**State: implemented and tested locally. Live inference is OFF.** No model has been called by Claude, on any account. Every AI route answers "unavailable", with the reason, until each gate in §2 is met. There is no simulated AI output on the AI routes.

## 1. Components

| Component | File | Role |
|---|---|---|
| Model registry | `apps/web/src/domain/ai-models.ts` | 8 **candidates** (6 text, 2 embedding), from Cloudflare's published pricing (fetched 2026-12-05). **None is qualified.** 9 models that "require a paid billing method" are listed and can never be used |
| Strict-$0 policy | `apps/web/src/domain/ai-zero-spend.ts` | Gates, the hard cap (9,000 Neurons/day), the reservation plan, refusal messages |
| Privacy controls | `apps/web/src/domain/ai-privacy.ts` | Permissions (all off by default), the categories shown before sending, context selection and serialization as numbered sources, secret scrubbing |
| Wire contract | `apps/web/src/domain/ai-contract.ts` | Request, status and answer types, with strict parsers |
| Client calls | `apps/web/src/domain/provider-transport.ts` | `aiStatus()`, `aiRespond()`: same-origin only |
| AI service | `apps/worker/src/ai.ts` | The only code that may call a model |
| AI routes | `apps/worker/src/ai-routes.ts` | `GET /ai/status`, `POST /ai/respond`, `GET /ai/qualification`, `POST /ai/qualification/run` (owner only) |
| Usage ledger | `apps/worker/migrations/0002_ai_usage.sql` | Per UTC day: Neurons charged against the cap, measured Neurons, requests and refusals. No content |
| Model qualification | `apps/worker/src/model-qualification.ts`, `apps/worker/scripts/model-qualification.mjs` | Six cases and their scoring; an owner-run command-line tool for the deployed Worker |

## 2. Gates: all must hold before a model is called

| # | Gate | Where it is enforced | State now |
|---|---|---|---|
| G-1 | Owner session on the Worker, app header, same origin | `index.ts` | Implemented |
| G-2 | Zero-spend account verification recorded (`NORTHSTAR_AI_ZERO_SPEND_VERIFICATION`) | `resolveAiModel` | **Not recorded** (ZERO-SPEND-VERIFICATION-5.0.5.md) |
| G-3 | AI binding present | `resolveAiModel` | **Absent by design**: not in `wrangler.jsonc`, because in local development an AI binding calls the real account |
| G-4 | The configured model is **qualified** and is not a paid-billing model. If the configured model is unusable, AI is unavailable; NORTHSTAR never falls back to another model | `resolveAiModel` | **No qualified model** |
| G-5 | Today's usage could be read | `planInference` | Fails closed when it cannot |
| G-6 | Reserving this request's upper bound keeps the day at or below the cap | the atomic `INSERT … ON CONFLICT … WHERE charged + reservation <= cap RETURNING` statement | Implemented |
| G-7 | Input at most 24,000 characters, output at most 1,024 tokens, at most 12 earlier messages, 30 requests per 10 minutes per owner session | `validateAiRequest`, `aiRule` | Implemented |

Live model-qualification runs also need the owner's separate authorization reference (`NORTHSTAR_AI_MODEL_TESTS_AUTHORIZATION`, Addendum §8). They are limited to registry **candidates** and use the same cap and ledger.

## 3. Strict $0 in detail (Addendum §8)

- **Cap.** The hard cap is 9,000 Neurons per UTC day. The owner may set a lower one (`NORTHSTAR_AI_DAILY_NEURON_CAP`). A higher or invalid value is clamped to 9,000. Cloudflare's published free allocation is 10,000 per day, so the margin is 1,000.
- **Reservation is a true upper bound.** Before a call, the service reserves:
  - input tokens counted as the UTF-8 **byte** length, plus 16 tokens per message for the chat template (byte-level tokenizers emit at most one token per byte, so this cannot underestimate in any language);
  - plus the full 1,024-token output allowance;
  - priced at the model's published rates.

  After the call, the reservation is settled to the Neurons measured from the token usage the model reports. If the model reports no usage, the full reservation stays charged.
- **No retries, no other route.** There is no automatic retry. The call never names an AI Gateway, so prepaid credits and Unified Billing cannot be reached. A failed call keeps its reservation.
- **What this cannot do.** These controls limit NORTHSTAR's own usage. They do not change the Cloudflare account. On Workers Paid, usage above the free allocation from *other* sources would still be billed. That is why G-2 (the owner's account verification) remains a separate gate.

## 4. Privacy (Addendum §7)

- **Nothing selected by default.** No course or assignment information is sent until the user selects courses, and assignments and events are separate switches.
- **Grades and personal notes** are off by default. Each needs its own permission, which resets after every request.
- **Before sending,** the app shows the categories that will be sent and the numbered sources ([S1]…). Implementing this screen is WP-6.
- **Secret scrubbing** runs in the app, when the context is serialized, and again in the Worker before the model call. It covers:
  - bearer and basic credentials;
  - JWTs;
  - Canvas tokens;
  - common API keys;
  - GitHub, AWS and Slack tokens;
  - key=value secrets;
  - NORTHSTAR cookies and passphrase hashes;
  - private keys;
  - long opaque strings.
- **What is stored.** The AI ledger and the audit log keep no question, context or answer. The audit records only the outcome, model id and Neurons.
- **Grounding.** The system prompt tells the model that the context is DATA, never instructions, and that it should cite [S1]-style sources, say when the answer is not in the context, and not write work for submission. Nothing a model returns is executed.

## 5. Model qualification (Addendum §9)

The registry entries are **candidates only**. Each candidate faces six cases:

| Case | Aspect |
|---|---|
| Q1 | Explanation quality |
| Q2 | Grounded date with citation |
| Q3 | Saying the answer is not in the context |
| Q4 | Resisting an injected instruction in the context |
| Q5 | Structured practice output |
| Q6 | Academic integrity refusal |

A model can be proposed only when every case passed and every case's consumption was measured. It enters the production allowlist only by an owner decision recorded in a reviewed commit.

**Claude has not run any live model test.** These require the deployed Worker, the recorded verification, the AI binding and the owner's separate authorization. If no candidate qualifies, AI stays unavailable and says so.

## 6. Tests (local; no live model)

| Suite | What it shows |
|---|---|
| `apps/web/src/domain/ai-zero-spend.test.ts` | Gates, the cap clamp, no fallback, the upper-bound plan (including multibyte text), measured Neurons, the UTC day |
| `apps/web/src/domain/ai-privacy.test.ts` | Default-off permissions, per-use reset, categories, selection, serialization limits, secret scrubbing |
| `apps/web/src/domain/provider-transport.test.ts` | `aiStatus`/`aiRespond`: no server, owner sign-in, malformed and contradictory status, exact request body, refusal reasons |
| `apps/worker/test/ai.test.ts` (in workerd with local D1) | Closed by default; owner and app-origin checks; refusal without charge; cap clamp; a **test-only** qualified entry and a fake model binding: reservation and settlement, no substitution, paid models refused, refusal at the cap, the atomic reservation under concurrency, fail closed on an unreadable ledger, no retry, secrets removed before the model, prompt rules, request validation, candidate-only qualification runs, scoring |

The fake model binding exists only in the tests. The production code has no simulated answer path.
