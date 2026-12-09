import { estimateNeurons, estimateTokens, MESSAGE_OVERHEAD_TOKENS, qualifiedModels, PAID_BILLING_REQUIRED, type ModelEntry } from "./ai-models";

/**
 * Strict $0 inference policy (Master §3; Addendum §8). Pure and shared: the Worker enforces it before any model call,
 * and the app uses it to explain why AI is unavailable. Defence in depth:
 *   1. live inference needs an owner-recorded account verification (ZERO-SPEND-VERIFICATION-5.0.5.md);
 *   2. only qualified, free-eligible models (ai-models.ts), never a paid-billing model, never a fallback to another model;
 *   3. a hard daily cap no higher than 9,000 Neurons (Cloudflare's published free allocation is 10,000/day);
 *   4. usage is reserved at its upper bound BEFORE the call, atomically, and the request is refused if it would cross
 *      the cap;
 *   5. bounded input, output, message count and request rate; no automatic retry of inference;
 *   6. fail closed whenever the usage state, the verification or the model cannot be established.
 */
export const HARD_DAILY_NEURON_CAP = 9_000;
export const MAX_INPUT_CHARS = 24_000;
export const MAX_OUTPUT_TOKENS = 1_024;
export const MAX_MESSAGES = 12;
/** Requests per owner session per 10 minutes. */
export const AI_REQUESTS_PER_WINDOW = 30;

export type AiRefusal =
  | "verification-missing"   // the owner has not recorded the strict-$0 account verification
  | "no-qualified-model"     // no model has passed qualification
  | "model-not-allowed"      // the configured model is not a qualified, free-eligible model
  | "ai-not-bound"           // the server has no AI binding (local qualification, or not configured)
  | "usage-unknown"          // the usage ledger could not be read: fail closed
  | "cap-reached"            // the daily cap would be crossed
  | "input-too-large";

export const REFUSAL_MESSAGES: Record<AiRefusal, string> = {
  "verification-missing": "AI is off: the Cloudflare account has not been verified for strict $0 use.",
  "no-qualified-model": "AI is off: no model has passed NORTHSTAR's qualification yet.",
  "model-not-allowed": "AI is off: the configured model is not a qualified free model.",
  "ai-not-bound": "AI is off: this server has no AI service configured.",
  "usage-unknown": "AI is off for now: today's usage could not be checked, so no request is made.",
  "cap-reached": "Today's free AI allowance in NORTHSTAR is used up. It resets at 00:00 UTC.",
  "input-too-large": "This request is too large. Select less context and try again.",
};

/** A verification reference is a short label (date and wording), never a secret or account identifier. */
export function validVerification(value: string | null | undefined): string | null {
  const text = value?.trim() ?? "";
  return /^[A-Za-z0-9 ._:#/-]{3,120}$/.test(text) ? text : null;
}

/** The owner may lower the cap; nothing can raise it above the hard limit. Invalid or missing values give the hard limit. */
export function effectiveDailyCap(configured: string | number | null | undefined): number {
  const value = Number(configured);
  return Number.isFinite(value) && value > 0 ? Math.min(Math.floor(value), HARD_DAILY_NEURON_CAP) : HARD_DAILY_NEURON_CAP;
}

export interface ServerAiConfiguration {
  verification: string | null;
  aiBound: boolean;
  /** The model the owner configured, if any (NORTHSTAR_AI_MODEL). */
  modelId: string | null;
  registry?: readonly ModelEntry[];
}

/** The model to use, or the reasons none can be used. Never substitutes another model for the configured one. */
export function resolveAiModel(config: ServerAiConfiguration): { model: ModelEntry; refusals: [] } | { model: null; refusals: AiRefusal[] } {
  const refusals: AiRefusal[] = [];
  if (!validVerification(config.verification)) refusals.push("verification-missing");
  if (!config.aiBound) refusals.push("ai-not-bound");
  const qualified = qualifiedModels("text", config.registry);
  let model: ModelEntry | null = null;
  if (qualified.length === 0) refusals.push("no-qualified-model");
  else {
    model = config.modelId ? qualified.find(entry => entry.id === config.modelId) ?? null : qualified[0];
    if (!model || PAID_BILLING_REQUIRED.includes(model.id)) { model = null; refusals.push("model-not-allowed"); }
  }
  return refusals.length === 0 && model ? { model, refusals: [] } : { model: null, refusals };
}

export interface InferencePlan { inputTokens: number; maxOutputTokens: number; reservedNeurons: number }

/** Upper-bound plan for one request, or a refusal. `usedToday` is null when the ledger could not be read. */
export function planInference(model: ModelEntry, inputText: string, usedToday: number | null, cap: number, messageCount = 1): { ok: true; plan: InferencePlan } | { ok: false; refusal: AiRefusal } {
  if (inputText.length > MAX_INPUT_CHARS) return { ok: false, refusal: "input-too-large" };
  if (usedToday === null || !Number.isFinite(usedToday) || usedToday < 0) return { ok: false, refusal: "usage-unknown" };
  const inputTokens = estimateTokens(inputText) + messageCount * MESSAGE_OVERHEAD_TOKENS;
  const reservedNeurons = estimateNeurons(model, inputTokens, MAX_OUTPUT_TOKENS);
  if (usedToday + reservedNeurons > cap) return { ok: false, refusal: "cap-reached" };
  return { ok: true, plan: { inputTokens, maxOutputTokens: MAX_OUTPUT_TOKENS, reservedNeurons } };
}

/** Neurons actually consumed, from the model's reported token usage; null when the model reported none. */
export function measuredNeurons(model: ModelEntry, usage: { prompt_tokens?: unknown; completion_tokens?: unknown } | null | undefined): number | null {
  const input = Number(usage?.prompt_tokens);
  const output = Number(usage?.completion_tokens);
  if (!Number.isFinite(input) || !Number.isFinite(output) || input < 0 || output < 0) return null;
  return (input * model.neuronsPerMInput + output * model.neuronsPerMOutput) / 1_000_000;
}

/** The UTC day key Cloudflare's daily allocation resets on. */
export function usageDay(now: Date): string {
  return now.toISOString().slice(0, 10);
}
