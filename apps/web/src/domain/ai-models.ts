/**
 * AI model registry (5.0.5; Addendum §8 and §9). Shared by the app and the 5.0.5 Worker.
 *
 * Every model here is a CANDIDATE. "All models named in the audit are candidates only. None is automatically approved.
 * Only models that pass the required tests and satisfy the $0 policy may enter the production allowlist." (Addendum §9)
 * A model becomes usable only when its entry is changed to status "qualified" with an owner-authorized qualification
 * record, in a reviewed commit. This file ships with NO qualified model, so live inference is impossible by construction.
 *
 * Neuron rates are copied from Cloudflare's published Workers AI pricing page (PRICING_SOURCE, fetched 2026-12-05).
 * They are used only to ESTIMATE and RESERVE usage against NORTHSTAR's own daily cap; they are not a statement about
 * the owner's account. Models that Cloudflare says "require a paid billing method" are listed in PAID_BILLING_REQUIRED
 * and can never be qualified.
 */
export type ModelTask = "text" | "embedding";
export type ModelStatus = "candidate" | "qualified" | "rejected";

export interface ModelQualification {
  /** The owner's authorization reference for the live tests that qualified this model. */
  authorization: string;
  date: string;
  /** Measured, not estimated: Neurons per typical tutoring request in the qualification run. */
  measuredNeuronsPerRequest: number;
  medianLatencyMs: number;
}

export interface ModelEntry {
  id: string;
  task: ModelTask;
  /** Published Neurons per million input tokens. */
  neuronsPerMInput: number;
  /** Published Neurons per million output tokens (0 for embeddings). */
  neuronsPerMOutput: number;
  status: ModelStatus;
  qualification: ModelQualification | null;
  /** Why it is a candidate, or why it was rejected. */
  note: string;
}

export const PRICING_SOURCE = { url: "https://developers.cloudflare.com/workers-ai/platform/pricing/", fetched: "2026-12-05" } as const;

/** "Some models require a paid billing method" (PRICING_SOURCE). Never eligible. */
export const PAID_BILLING_REQUIRED: readonly string[] = [
  "@cf/moonshotai/kimi-k2.6", "@cf/moonshotai/kimi-k2.7-code", "@cf/zai-org/glm-5.2", "@cf/zai-org/glm-5.3", "@cf/zai-org/glm-5.3-flash",
  "@cf/deepseek-ai/deepseek-v4-flash-0731", "@cf/deepseek-ai/deepseek-v4.1-flash-1017", "@cf/deepseek-ai/deepseek-v4-pro-0813", "@cf/thinkingmachines/inkling-2-small",
];

const candidate = (id: string, task: ModelTask, input: number, output: number, note: string): ModelEntry => ({ id, task, neuronsPerMInput: input, neuronsPerMOutput: output, status: "candidate", qualification: null, note });

/**
 * Candidates to evaluate (balanced intelligence, speed and free availability, Master §3). Chosen from the published
 * table for low Neuron cost per request; none is approved. Qualification measures tutoring quality, latency, context,
 * structured output, safety and actual consumption (Addendum §9).
 */
export const MODEL_REGISTRY: readonly ModelEntry[] = [
  candidate("@cf/meta/llama-3.1-8b-instruct-fp8-fast", "text", 4119, 34868, "Small, fast general model; low cost per request"),
  candidate("@cf/qwen/qwen3-30b-a3b-fp8", "text", 4625, 30475, "Mixture-of-experts; low published cost for its size"),
  candidate("@cf/google/gemma-4-26b-a4b-it", "text", 9091, 27273, "Mixture-of-experts instruction model"),
  candidate("@cf/openai/gpt-oss-20b", "text", 18182, 27273, "Reasoning-oriented open-weight model"),
  candidate("@cf/mistralai/mistral-small-3.1-24b-instruct", "text", 31876, 50488, "Long-context instruction model"),
  candidate("@cf/meta/llama-3.2-3b-instruct", "text", 4625, 30475, "Very small fallback for short tasks (quality to be proven)"),
  candidate("@cf/baai/bge-m3", "embedding", 1075, 0, "Multilingual embeddings for retrieval"),
  candidate("@cf/google/embeddinggemma-2", "embedding", 154, 0, "Lowest published embedding cost"),
];

/** Only qualified, free-eligible models with a qualification record. Empty in this release. */
export function qualifiedModels(task: ModelTask, registry: readonly ModelEntry[] = MODEL_REGISTRY): ModelEntry[] {
  return registry.filter(entry => entry.task === task && entry.status === "qualified" && entry.qualification !== null && !PAID_BILLING_REQUIRED.includes(entry.id));
}

/**
 * Upper bound on the tokens of a text: its UTF-8 byte count. Byte-level BPE tokenizers emit at most one token per byte,
 * so the reservation can never be smaller than real consumption, whatever the language (real English text is about
 * 4 bytes per token, so ordinary requests are over-reserved roughly fourfold and then settled to the measured value).
 */
export function estimateTokens(text: string): number {
  return new TextEncoder().encode(text).length;
}

/** Allowance for the chat template's role markers and separators, per message. */
export const MESSAGE_OVERHEAD_TOKENS = 16;

/** Upper-bound Neurons for a request: estimated input plus the full output allowance. */
export function estimateNeurons(entry: ModelEntry, inputTokens: number, maxOutputTokens: number): number {
  return (inputTokens * entry.neuronsPerMInput + maxOutputTokens * entry.neuronsPerMOutput) / 1_000_000;
}
