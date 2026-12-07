import type { AiRefusal } from "./ai-zero-spend";

/**
 * Wire contract of the 5.0.5 Worker's AI routes (apps/worker/src/ai-routes.ts), shared by the Worker and the app.
 * The app only ever talks to its own same-origin server; it never calls a model provider.
 */
export type AiTask = "ask" | "explain" | "practice" | "study-guide";

export interface AiRequestBody {
  task: AiTask;
  question: string;
  /** Serialized, user-selected, secret-scrubbed context (ai-privacy.ts serializeContext). Empty when none was shared. */
  context: string;
  history: { role: "user" | "assistant"; content: string }[];
}

export interface AiServerStatus {
  live: boolean;
  refusals: AiRefusal[];
  messages: string[];
  model: string | null;
  verificationRecorded: boolean;
  usage: { day: string; cap: number; charged: number | null; remaining: number | null };
  registry: { candidates: number; qualified: number; pricingSource: string };
}

export interface AiAnswer { text: string; model: string; neurons: { reserved: number; charged: number; measured: number | null } }

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null;

/** Strict parse of GET /ai/status; anything unexpected is null (shown as "unavailable", never as live). */
export function parseAiStatus(value: unknown): AiServerStatus | null {
  if (!isObject(value) || typeof value.live !== "boolean" || !Array.isArray(value.refusals) || !Array.isArray(value.messages)) return null;
  const usage = value.usage, registry = value.registry;
  if (!isObject(usage) || typeof usage.day !== "string" || typeof usage.cap !== "number") return null;
  if (!isObject(registry) || typeof registry.candidates !== "number" || typeof registry.qualified !== "number") return null;
  const num = (item: unknown) => (typeof item === "number" && Number.isFinite(item) ? item : null);
  const refusals = value.refusals.filter((item): item is AiRefusal => typeof item === "string");
  return {
    // Live only if the server says so AND reports no refusal.
    live: value.live && refusals.length === 0,
    refusals,
    messages: value.messages.filter((item): item is string => typeof item === "string").map(item => item.slice(0, 300)),
    model: typeof value.model === "string" ? value.model : null,
    verificationRecorded: value.verificationRecorded === true,
    usage: { day: usage.day, cap: usage.cap, charged: num(usage.charged), remaining: num(usage.remaining) },
    registry: { candidates: registry.candidates, qualified: registry.qualified, pricingSource: typeof registry.pricingSource === "string" ? registry.pricingSource : "" },
  };
}

export function parseAiAnswer(value: unknown): AiAnswer | null {
  if (!isObject(value) || typeof value.text !== "string" || typeof value.model !== "string" || !isObject(value.neurons)) return null;
  const n = value.neurons;
  if (typeof n.reserved !== "number" || typeof n.charged !== "number") return null;
  return { text: value.text, model: value.model, neurons: { reserved: n.reserved, charged: n.charged, measured: typeof n.measured === "number" ? n.measured : null } };
}

/** What the AI Workspace says about availability. Pure, so every state is unit-tested. Never "available" unless the server says so with no refusal. */
export function describeAiAvailability(availability: { kind: string; status?: AiServerStatus } | null): { live: boolean; title: string; lines: string[]; signIn: boolean } {
  if (!availability) return { live: false, title: "Checking AI availability…", lines: [], signIn: false };
  const usage = (status: AiServerStatus) => status.usage.charged === null
    ? ["Today's usage could not be read."]
    : ["Today: " + Math.round(status.usage.charged).toLocaleString("en-US") + " of " + status.usage.cap.toLocaleString("en-US") + " Neurons used (NORTHSTAR's free daily cap; resets at 00:00 UTC)."];
  switch (availability.kind) {
    case "server": {
      const status = availability.status!;
      if (status.live) return { live: true, title: "AI is available", lines: ["Model: " + status.model + " (qualified, free tier only).", ...usage(status)], signIn: false };
      return { live: false, title: "AI is off", lines: [...(status.messages.length ? status.messages : ["The server reported that AI is unavailable."]), ...usage(status)], signIn: false };
    }
    case "owner-sign-in":
      return { live: false, title: "Sign in to this NORTHSTAR server", lines: ["AI is available only to the owner of this server. Sign in on the Canvas page, then check again."], signIn: true };
    case "no-server":
      return { live: false, title: "AI is unavailable", lines: ["This copy of NORTHSTAR is not running on a NORTHSTAR server, so there is no AI service here. Everything else works without AI."], signIn: false };
    case "offline":
      return { live: false, title: "AI is unavailable", lines: ["The NORTHSTAR server could not be reached. Check your connection and try again."], signIn: false };
    default:
      return { live: false, title: "AI is unavailable", lines: ["The server's answer could not be read, so AI stays off."], signIn: false };
  }
}

/** Earlier turns sent with a follow-up: the most recent ones that fit the server's limits (12 messages, 6,000 characters). */
export function historyFor(turns: { question: string; answer?: string }[], maxMessages = 12, maxChars = 6_000): AiRequestBody["history"] {
  const history: AiRequestBody["history"] = [];
  let chars = 0;
  for (const turn of [...turns].reverse()) {
    if (!turn.answer) continue;
    const size = turn.question.length + turn.answer.length;
    if (history.length + 2 > maxMessages || chars + size > maxChars) break;
    history.unshift({ role: "user", content: turn.question }, { role: "assistant", content: turn.answer });
    chars += size;
  }
  return history;
}
