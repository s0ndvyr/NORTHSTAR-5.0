import { describe, expect, it } from "vitest";
import { MESSAGE_OVERHEAD_TOKENS, MODEL_REGISTRY, PAID_BILLING_REQUIRED, estimateNeurons, estimateTokens, qualifiedModels, type ModelEntry } from "./ai-models";
import { HARD_DAILY_NEURON_CAP, MAX_INPUT_CHARS, MAX_OUTPUT_TOKENS, effectiveDailyCap, measuredNeurons, planInference, resolveAiModel, usageDay, validVerification } from "./ai-zero-spend";

const qualified: ModelEntry = { ...MODEL_REGISTRY[0], id: "@cf/test/q", status: "qualified", qualification: { authorization: "t", date: "2026-12-06", measuredNeuronsPerRequest: 20, medianLatencyMs: 900 } };

describe("strict $0 policy (Master §3, Addendum §8)", () => {
  it("the cap can be lowered but never raised above 9,000; invalid values give 9,000", () => {
    expect(HARD_DAILY_NEURON_CAP).toBe(9000);
    expect(effectiveDailyCap(undefined)).toBe(9000);
    expect(effectiveDailyCap("")).toBe(9000);
    expect(effectiveDailyCap("abc")).toBe(9000);
    expect(effectiveDailyCap("-5")).toBe(9000);
    expect(effectiveDailyCap("12000")).toBe(9000);
    expect(effectiveDailyCap("2500")).toBe(2500);
  });

  it("verification references are short labels; anything else counts as missing", () => {
    expect(validVerification("verified 2026-12-06")).toBe("verified 2026-12-06");
    expect(validVerification("")).toBeNull();
    expect(validVerification("x")).toBeNull();
    expect(validVerification("<script>")).toBeNull();
    expect(validVerification("a".repeat(121))).toBeNull();
  });

  it("this release can never run inference: no qualified model, whatever else is configured", () => {
    expect(qualifiedModels("text")).toEqual([]);
    expect(resolveAiModel({ verification: "verified 2026-12-06", aiBound: true, modelId: null })).toEqual({ model: null, refusals: ["no-qualified-model"] });
    expect(resolveAiModel({ verification: null, aiBound: false, modelId: null }).refusals).toEqual(["verification-missing", "ai-not-bound", "no-qualified-model"]);
  });

  it("uses only the configured qualified model, never a fallback, never a paid-billing model", () => {
    const registry = [qualified, { ...qualified, id: "@cf/test/q2" }];
    expect(resolveAiModel({ verification: "v 1", aiBound: true, modelId: "@cf/test/q2", registry }).model?.id).toBe("@cf/test/q2");
    expect(resolveAiModel({ verification: "v 1", aiBound: true, modelId: "@cf/other", registry })).toEqual({ model: null, refusals: ["model-not-allowed"] });
    expect(resolveAiModel({ verification: "v 1", aiBound: true, modelId: null, registry: [{ ...qualified, id: PAID_BILLING_REQUIRED[0] }] }).refusals).toEqual(["no-qualified-model"]);
  });

  it("plans at the upper bound and refuses before crossing the cap, on unknown usage and on oversized input", () => {
    const plan = planInference(qualified, "x".repeat(3000), 0, 9000);
    expect(plan).toMatchObject({ ok: true, plan: { inputTokens: 3000 + MESSAGE_OVERHEAD_TOKENS, maxOutputTokens: MAX_OUTPUT_TOKENS } });
    if (plan.ok) expect(plan.plan.reservedNeurons).toBeCloseTo(estimateNeurons(qualified, 3000 + MESSAGE_OVERHEAD_TOKENS, MAX_OUTPUT_TOKENS), 9);
    // A strict upper bound in any script: never fewer tokens than UTF-8 bytes (one token per byte at worst).
    expect(estimateTokens("é")).toBe(2);
    expect(estimateTokens("学")).toBe(3);
    expect(planInference(qualified, "ab", 0, 9000, 3)).toMatchObject({ ok: true, plan: { inputTokens: 2 + 3 * MESSAGE_OVERHEAD_TOKENS } });
    expect(planInference(qualified, "x", 8999.99, 9000)).toEqual({ ok: false, refusal: "cap-reached" });
    expect(planInference(qualified, "x", null, 9000)).toEqual({ ok: false, refusal: "usage-unknown" });
    expect(planInference(qualified, "x", Number.NaN, 9000)).toEqual({ ok: false, refusal: "usage-unknown" });
    expect(planInference(qualified, "x".repeat(MAX_INPUT_CHARS + 1), 0, 9000)).toEqual({ ok: false, refusal: "input-too-large" });
  });

  it("measures Neurons from reported usage at the published rates; unreported usage is null (the reservation stands)", () => {
    expect(measuredNeurons(qualified, { prompt_tokens: 1_000_000, completion_tokens: 0 })).toBe(qualified.neuronsPerMInput);
    expect(measuredNeurons(qualified, null)).toBeNull();
    expect(measuredNeurons(qualified, { prompt_tokens: "a", completion_tokens: 1 })).toBeNull();
  });

  it("the day resets at 00:00 UTC, as Cloudflare's allocation does", () => {
    expect(usageDay(new Date("2026-12-06T23:59:59Z"))).toBe("2026-12-06");
    expect(usageDay(new Date("2026-12-07T00:00:00Z"))).toBe("2026-12-07");
  });
});
