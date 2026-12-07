import { describe, expect, it } from "vitest";
import type { StudyCard } from "./academic";
import { buildPracticeSet, PRACTICE_DISCLAIMER, summarizePractice } from "./practice-check";

const NOW = Date.parse("2026-12-06T12:00:00Z");
const card = (id: string, change: Partial<StudyCard> = {}): StudyCard => ({ id, courseId: "c1", prompt: "P " + id, answer: "A " + id, nextReviewAt: "2026-12-10T00:00:00Z", intervalDays: 3, easeFactor: 2.5, repetitions: 2, createdAt: "2026-11-01T00:00:00Z", updatedAt: "2026-11-01T00:00:00Z", source: "northstar", ...change });

describe("personal practice check (Addendum §5; AC-10)", () => {
  it("uses only the student's own cards for the chosen course, weakest first, up to the chosen size", () => {
    const cards = [card("strong", { easeFactor: 2.9 }), card("weak", { easeFactor: 1.4 }), card("due", { nextReviewAt: "2026-12-01T00:00:00Z" }), card("other", { courseId: "c2" })];
    expect(buildPracticeSet(cards, "c1", 10, NOW, () => 0.5).map(item => item.id)).toEqual(["due", "weak", "strong"]);
    expect(buildPracticeSet(cards, "c1", 2, NOW, () => 0.5)).toHaveLength(2);
    expect(buildPracticeSet(cards, "all", 10, NOW, () => 0.5)).toHaveLength(4);
    expect(buildPracticeSet([], "c1", 5, NOW)).toEqual([]);
  });

  it("estimates readiness from self-marking only, lists missed items for review, and is labelled ungraded", () => {
    const cards = [card("a"), card("b"), card("c"), card("d")];
    const summary = summarizePractice(cards, { a: "knew", b: "missed", c: "knew" });
    expect(summary).toMatchObject({ total: 4, knew: 2, missed: 1, unmarked: 1, readinessPercent: 67 });
    expect(summary.readiness).toBe("Estimated readiness: 67% (2 of 3 marked as known).");
    expect(summary.missedCards.map(item => item.id)).toEqual(["b"]);
    expect(summary.recommendation).toMatch(/Review the 1 item you missed/);
    expect(summarizePractice(cards, {})).toMatchObject({ readinessPercent: null, readiness: "No estimate yet: mark at least one item." });
    expect(PRACTICE_DISCLAIMER).toMatch(/ungraded, not an official grade, and never sent to Canvas/);
  });

  it("has no timer, score store or submission: the module exports only pure functions and constants", async () => {
    const module = await import("./practice-check");
    expect(Object.keys(module).sort()).toEqual(["PRACTICE_DISCLAIMER", "PRACTICE_SIZES", "buildPracticeSet", "summarizePractice"]);
  });
});
