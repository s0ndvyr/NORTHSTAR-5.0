import { MODEL_REGISTRY } from "../../web/src/domain/ai-models";
import { effectiveDailyCap, validVerification } from "../../web/src/domain/ai-zero-spend";
import { recordAudit } from "./audit";
import { createAiService, validateAiRequest, type AiBinding } from "./ai";
import type { WorkerEnv } from "./env";
import { failure, json } from "./http";
import { QUALIFICATION_CASES, scoreCase } from "./model-qualification";
import { hit, retryAfter, type RateRule } from "./rate-limit";

/**
 * AI routes (owner only; mounted by index.ts after owner authentication and the API rate limit):
 *   GET  /ai/status                 whether live AI is available and why not; today's usage against the cap
 *   POST /ai/respond                one grounded request (refused with the reason whenever any gate is closed)
 *   GET  /ai/qualification          model-test authorization state, candidate models and case ids
 *   POST /ai/qualification/run      one qualification case against one CANDIDATE model (owner-authorized live test)
 */
const MAX_BODY = 64 * 1024;

export function aiServiceFor(env: WorkerEnv) {
  return createAiService({
    db: env.DB,
    ai: (env.AI as AiBinding | undefined) ?? null,
    verification: env.NORTHSTAR_AI_ZERO_SPEND_VERIFICATION || null,
    modelId: env.NORTHSTAR_AI_MODEL || null,
    cap: effectiveDailyCap(env.NORTHSTAR_AI_DAILY_NEURON_CAP),
  });
}

const aiRule = (sessionHash: string): RateRule => ({ bucket: "ai:" + sessionHash.slice(0, 22), windowSeconds: 600, limit: 30 });

async function readJson(request: Request): Promise<unknown> {
  if (!(request.headers.get("content-type") ?? "").startsWith("application/json")) return undefined;
  const text = await request.text();
  if (text.length > MAX_BODY) return undefined;
  try { return JSON.parse(text); } catch { return undefined; }
}

export async function aiRoute(request: Request, env: WorkerEnv, path: string, method: string, sessionHash: string, now: number): Promise<Response> {
  const service = aiServiceFor(env);

  if (path === "/status" && method === "GET") return json(await service.status());

  if (path === "/qualification" && method === "GET") {
    const authorization = validVerification(env.NORTHSTAR_AI_MODEL_TESTS_AUTHORIZATION);
    return json({ authorized: authorization !== null, verificationRecorded: validVerification(env.NORTHSTAR_AI_ZERO_SPEND_VERIFICATION) !== null, aiBound: Boolean(env.AI), candidates: MODEL_REGISTRY.filter(entry => entry.task === "text" && entry.status === "candidate").map(entry => entry.id), cases: QUALIFICATION_CASES.map(item => ({ id: item.id, aspect: item.aspect })) });
  }

  if (method !== "POST" || (path !== "/respond" && path !== "/qualification/run")) return failure("invalid-request", 404, "Not found");

  const rule = aiRule(sessionHash);
  if (await hit(env.DB, rule, now) > rule.limit) return failure("rate-limited", 429, "Too many AI requests; wait a few minutes", retryAfter(rule, now));
  const input = await readJson(request);
  if (input === undefined) return failure("invalid-request", 400, "A JSON body of at most 64 KB is required");

  if (path === "/respond") {
    const valid = validateAiRequest(input);
    if (!valid.ok) return failure("invalid-request", 400, valid.message);
    const outcome = await service.respond(valid.body);
    recordAudit(env.DB, { event: "ai-request", outcome: outcome.ok ? "ok" : outcome.refusal, detail: outcome.ok ? outcome.model + " " + outcome.neurons.charged.toFixed(1) + "n" : null });
    if (!outcome.ok) return json({ error: { class: outcome.refusal === "invalid-request" ? "invalid-request" : "ai-unavailable", reason: outcome.refusal, status: null, retryAfterMs: null, message: outcome.message } }, outcome.status);
    return json({ text: outcome.text, model: outcome.model, neurons: outcome.neurons });
  }

  // Live model tests: a separate owner authorization on top of the zero-spend verification (Addendum §8, §9).
  if (!validVerification(env.NORTHSTAR_AI_MODEL_TESTS_AUTHORIZATION)) return failure("ai-unavailable", 403, "Live model tests are not authorized by the owner.");
  const { modelId, caseId } = input as { modelId?: unknown; caseId?: unknown };
  const testCase = QUALIFICATION_CASES.find(item => item.id === caseId);
  if (typeof modelId !== "string" || !testCase) return failure("invalid-request", 400, "Unknown model or case");
  const outcome = await service.qualificationRun(modelId, testCase.request);
  recordAudit(env.DB, { event: "ai-model-test", outcome: outcome.ok ? "ok" : outcome.refusal, detail: modelId + " " + testCase.id });
  if (!outcome.ok && outcome.refusal !== "model-error") return failure("ai-unavailable", outcome.status, outcome.message);
  return json(scoreCase(testCase, outcome.ok ? outcome.text : null, outcome.ok ? null : outcome.message, outcome.latencyMs ?? null, outcome.ok ? outcome.neurons.measured : null));
}
