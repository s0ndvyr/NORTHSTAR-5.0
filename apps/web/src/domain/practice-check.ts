import type { StudyCard } from "./academic";

/**
 * Personal practice check (Addendum §5: "mock exams for personal preparation", "self-assessment and estimated
 * readiness", "review of incorrect answers"). Built only from the student's OWN study cards.
 *
 * What it is not, by construction: not a Canvas quiz or assessment, not graded, not timed (there is no clock anywhere
 * in this module), not stored (the result lives only in the page and is gone on reload), never sent to Canvas, and not
 * a question bank (it creates no questions; it reuses cards the student wrote or saved).
 */
export const PRACTICE_SIZES = [5, 10, 20] as const;
export type SelfMark = "knew" | "missed";

/** Weakest first: cards due for review, then lower ease, then fewer successful reviews; ties in random order. */
export function buildPracticeSet(cards: readonly StudyCard[], courseId: string, size: number, now = Date.now(), random: () => number = Math.random): StudyCard[] {
  const pool = cards.filter(card => courseId === "all" || card.courseId === courseId).map(card => ({ card, tie: random() }));
  const due = (card: StudyCard) => (Date.parse(card.nextReviewAt) <= now ? 0 : 1);
  pool.sort((a, b) => due(a.card) - due(b.card) || a.card.easeFactor - b.card.easeFactor || a.card.repetitions - b.card.repetitions || a.tie - b.tie);
  return pool.slice(0, Math.max(0, size)).map(entry => entry.card);
}

export interface PracticeSummary {
  total: number;
  knew: number;
  missed: number;
  unmarked: number;
  /** Share of the MARKED items the student marked as known; null when nothing was marked. */
  readinessPercent: number | null;
  readiness: string;
  recommendation: string;
  missedCards: StudyCard[];
}

export const PRACTICE_DISCLAIMER = "A personal estimate from your own self-marking: ungraded, not an official grade, and never sent to Canvas.";

export function summarizePractice(cards: readonly StudyCard[], marks: Readonly<Record<string, SelfMark>>): PracticeSummary {
  const knew = cards.filter(card => marks[card.id] === "knew").length;
  const missedCards = cards.filter(card => marks[card.id] === "missed");
  const marked = knew + missedCards.length;
  const readinessPercent = marked ? Math.round((knew / marked) * 100) : null;
  return {
    total: cards.length, knew, missed: missedCards.length, unmarked: cards.length - marked, readinessPercent,
    readiness: readinessPercent === null ? "No estimate yet: mark at least one item." : "Estimated readiness: " + readinessPercent + "% (" + knew + " of " + marked + " marked as known).",
    recommendation: missedCards.length
      ? "Review the " + missedCards.length + " item" + (missedCards.length === 1 ? "" : "s") + " you missed below. You can schedule them for review sooner in Practice."
      : marked ? "Every marked item was known. Keep reviewing on your normal schedule." : "",
    missedCards,
  };
}
