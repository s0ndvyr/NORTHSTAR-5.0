import { describe, expect, it } from "vitest";
import { describeAiAvailability, historyFor, parseAiStatus, type AiServerStatus } from "./ai-contract";

const status = (change: Partial<AiServerStatus> = {}): AiServerStatus => ({ live: false, refusals: ["verification-missing"], messages: ["AI is off: the Cloudflare account has not been verified for strict $0 use."], model: null, verificationRecorded: false, usage: { day: "2026-12-06", cap: 9000, charged: 0, remaining: 9000 }, registry: { candidates: 8, qualified: 0, pricingSource: "x" }, ...change });

describe("AI availability as the AI Workspace states it (AC-09: truthful unavailable states)", () => {
  it("is never 'available' unless the server reports live with no refusal", () => {
    expect(describeAiAvailability(null)).toMatchObject({ live: false, title: "Checking AI availability…" });
    for (const kind of ["no-server", "offline", "invalid-response", "owner-sign-in"]) expect(describeAiAvailability({ kind }).live).toBe(false);
    const off = describeAiAvailability({ kind: "server", status: status() });
    expect(off).toMatchObject({ live: false, title: "AI is off" });
    expect(off.lines[0]).toMatch(/not been verified for strict \$0/);
    expect(off.lines.at(-1)).toMatch(/0 of 9,000 Neurons/);
    const live = describeAiAvailability({ kind: "server", status: status({ live: true, refusals: [], messages: [], model: "@cf/x", usage: { day: "d", cap: 9000, charged: 1234.4, remaining: 7765.6 } }) });
    expect(live).toMatchObject({ live: true, title: "AI is available" });
    expect(live.lines.join(" ")).toMatch(/@cf\/x.*1,234 of 9,000 Neurons/);
  });

  it("each unavailable state says why; only owner sign-in offers the sign-in link", () => {
    expect(describeAiAvailability({ kind: "no-server" }).lines[0]).toMatch(/not running on a NORTHSTAR server.*works without AI/);
    expect(describeAiAvailability({ kind: "owner-sign-in" })).toMatchObject({ signIn: true, title: "Sign in to this NORTHSTAR server" });
    expect(describeAiAvailability({ kind: "offline" }).signIn).toBe(false);
    expect(describeAiAvailability({ kind: "server", status: status({ usage: { day: "d", cap: 9000, charged: null, remaining: null } }) }).lines.at(-1)).toBe("Today's usage could not be read.");
  });

  it("parses status strictly and treats contradictory or malformed values as not live", () => {
    expect(parseAiStatus({ ...status(), live: true })?.live).toBe(false);
    expect(parseAiStatus({ ...status(), usage: null })).toBeNull();
    expect(parseAiStatus("x")).toBeNull();
  });
});

describe("follow-up history within the server's limits", () => {
  it("sends the most recent answered turns only, within 12 messages and 6,000 characters", () => {
    const turns = Array.from({ length: 10 }, (_, n) => ({ question: "q" + n, answer: "a" + n }));
    const history = historyFor([...turns, { question: "failed" }]);
    expect(history).toHaveLength(12);
    expect(history.at(-1)).toEqual({ role: "assistant", content: "a9" });
    expect(history[0]).toEqual({ role: "user", content: "q4" });
    expect(historyFor([{ question: "x".repeat(5000), answer: "y".repeat(2000) }])).toEqual([]);
  });
});
