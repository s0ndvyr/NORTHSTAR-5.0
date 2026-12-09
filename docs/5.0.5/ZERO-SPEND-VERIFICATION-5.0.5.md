# Phase 5.0.5 — Zero-Spend Account Verification (Addendum §8)

**Status: NOT VERIFIED.** Live inference stays **disabled** in every NORTHSTAR 5.0.5 build until the owner completes this checklist and records the result (§4). Claude has no access to the owner's Cloudflare account and has not inspected it. Nothing here is inferred from documentation as a fact about the owner's account.

## 1. Why this is needed

The owner decided: "NORTHSTAR must never incur paid AI inference costs" (Master §3) and "Do not infer the plan from documentation or assume the account is on Workers Free" (Addendum §8).

What Cloudflare's public documentation says (fetched 2026-12-05; these are general terms, **not** facts about the owner's account):

| Topic | Documentation says | Consequence for strict $0 |
|---|---|---|
| Workers AI free allocation | "a total of 10,000 Neurons per day at no charge" on both Workers Free and Workers Paid | NORTHSTAR's own cap is **9,000 Neurons/day**, below the allocation |
| Above the allocation, Workers Free | "N/A - Upgrade to Workers Paid" (requests fail) | Overuse fails instead of billing |
| Above the allocation, Workers Paid | "$0.011 / 1,000 Neurons for any usage above the free allocation" | **Overuse is billed.** On Workers Paid, NORTHSTAR's own cap is the only protection |
| Workers Paid plan | "a minimum charge of $5 USD per month" | Being on Workers Paid is itself a charge the owner must already have accepted or avoid |
| Models that "require a paid billing method" | Listed by name (for example kimi, glm, deepseek-v4 families) | Never eligible for NORTHSTAR's allowlist |
| AI Gateway prepaid credits / "Unified billing" | Can pay for Workers AI inference when the gateway's billing setting is "Unified billing" | Must be **off** / unused; NORTHSTAR never names a gateway in its AI binding |
| D1 on Workers Free | 5 million rows read / day, 100,000 rows written / day, 5 GB; Free-plan limits fail rather than bill | Usage, audit and session storage stay well inside these |

## 2. Checklist for the owner (in the Cloudflare dashboard)

Record the answer to each item. **Do not paste API tokens, account IDs, billing details or screenshots containing them into chat or the repository.** A plain yes/no and the plan name are enough.

| # | Check | Where (dashboard) | Required answer for strict $0 |
|---|---|---|---|
| Z-1 | Which Workers plan is the account on? | Workers & Pages → Plans (or Account → Billing → Subscriptions) | **Workers Free**. If Workers Paid: stop and decide (§3) |
| Z-2 | Is any payment method on the account? | Account → Billing → Payment info | Preferably none. If one exists, note it; it does not by itself enable Workers AI overage on Workers Free |
| Z-3 | Is there any AI Gateway with prepaid credits or with Workers AI billing set to "Unified billing"? | AI → AI Gateway → each gateway → Settings / Billing | **No credits loaded; Unified billing off** |
| Z-4 | Any other paid subscription or add-on that changes Workers AI billing? | Account → Billing → Subscriptions | None |
| Z-5 | Workers AI usage page shows the daily Neuron allocation | AI → Workers AI → Usage / Analytics | Shows the free daily allocation and current usage |
| Z-6 | Which text-generation models are offered to the account without a paid billing method? | AI → Workers AI → Models (each model page states whether it needs Workers Paid) | Note the candidate names; models marked as needing a paid method are excluded |
| Z-7 | Billing notifications | Notifications → add a "Usage-based billing" alert, if offered | Optional extra safeguard |

## 3. If the account is on Workers Paid

On Workers Paid, usage above 10,000 Neurons/day is billed, so the account itself does not prevent charges. NORTHSTAR's own cap (9,000/day, fail closed) still applies, but the addendum asks whether "the account configuration can incur charges". The honest answer on Workers Paid is **yes**. Live inference therefore stays disabled until the owner makes a new explicit decision. The options are listed for that decision; none is chosen here:

- move the AI workload to a separate Cloudflare account on Workers Free;
- downgrade the account to Workers Free (affects every Worker on it, including the frozen 4.4 `northstar-bridge`; not recommended without checking 4.4);
- explicitly accept the residual risk, relying on NORTHSTAR's cap (this would be a change to the strict-$0 policy and needs the owner's words).

## 4. Recording the result

When the checklist is complete, give Claude (in chat, no secrets):

- the date of the check;
- the answers to Z-1 … Z-6 (plan name, yes/no, model names);
- the words "I verified the Cloudflare account configuration for strict $0 on <date>".

Claude then records the reference in OWNER-DECISION-REGISTER-5.0.5.md and in PHASE-TRACKER-5.0.5.md ("Zero-spend account configuration verified"). At deployment (separately authorized) the same reference is set as the Worker variable `NORTHSTAR_AI_ZERO_SPEND_VERIFICATION`. Without it, the Worker's AI routes answer "unavailable" and make no model call.

## 5. Recorded verifications

| Date | Reference | Result | Recorded by |
|---|---|---|---|
| — | — | **None. Live inference disabled.** | — |
