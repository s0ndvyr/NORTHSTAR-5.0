import { describe, expect, it } from "vitest";
import { createStudyCard, initialSnapshot, rateStudyCard } from "./academic-repository";

const NOW = new Date("2026-11-27T12:00:00.000Z");
const HOUR = 3_600_000, DAY = 24 * HOUR;

function freshCard() {
  const base = initialSnapshot();
  const snapshot = createStudyCard(base, { courseId: base.courses[0].id, prompt: "Deterministic prompt", answer: "Answer" });
  const card = snapshot.studyCards!.find(item => item.prompt === "Deterministic prompt")!;
  return { snapshot, id: card.id };
}
const reviewIn = (snapshot: ReturnType<typeof freshCard>["snapshot"], id: string) => Date.parse(snapshot.studyCards!.find(card => card.id === id)!.nextReviewAt) - NOW.getTime();

describe("Study Lab scheduling with an injected clock (NSX-014 Study Lab gap)", () => {
  it("schedules exact intervals for a new card: again 1 hour, hard/good 1 day, easy 3 days", () => {
    const { snapshot, id } = freshCard();
    expect(reviewIn(rateStudyCard(snapshot, id, "again", NOW), id)).toBe(HOUR);
    expect(reviewIn(rateStudyCard(snapshot, id, "hard", NOW), id)).toBe(DAY);
    expect(reviewIn(rateStudyCard(snapshot, id, "good", NOW), id)).toBe(DAY);
    expect(reviewIn(rateStudyCard(snapshot, id, "easy", NOW), id)).toBe(3 * DAY);
  });

  it("grows the interval on successive good ratings: 1, 3, then round(3 x ease) days", () => {
    let { snapshot, id } = freshCard();
    const days: number[] = [];
    for (let i = 0; i < 3; i++) { snapshot = rateStudyCard(snapshot, id, "good", NOW); days.push(reviewIn(snapshot, id) / DAY); }
    expect(days).toEqual([1, 3, Math.round(3 * 2.5)]);
  });

  it("records the injected time as updatedAt and refuses an invalid clock", () => {
    const { snapshot, id } = freshCard();
    expect(rateStudyCard(snapshot, id, "good", NOW).studyCards!.find(card => card.id === id)!.updatedAt).toBe(NOW.toISOString());
    expect(rateStudyCard(snapshot, id, "good", new Date("not a date"))).toBe(snapshot);
  });
});
