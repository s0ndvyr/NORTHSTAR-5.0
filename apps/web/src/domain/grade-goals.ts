/**
 * NORTHSTAR 5.0.7 grade goals (docs/5.0.7/ACADEMIC-INTELLIGENCE-5.0.7.md §Grade goals). A planning aid that never
 * misrepresents official results:
 *   - the official grade is only ever Canvas's own current score, shown as Canvas reports it;
 *   - every other number is a SCENARIO computed from the graded and remaining points NORTHSTAR can see, labelled so;
 *   - assignment-group weights are used when Canvas provides them for every group involved, otherwise points;
 *   - rules NORTHSTAR does not model (dropped scores, grading-scheme rounding, extra credit, excused work) are named as
 *     limits, and a scenario is refused when there is nothing to compute from.
 */
export interface GradeInput {
  /** Graded work: points earned and possible, with its assignment group when known. */
  graded: { earned: number; possible: number; groupId?: string | null }[];
  /** Work not graded yet that will count: points possible, with its group when known. */
  remaining: { possible: number; groupId?: string | null }[];
  /** Canvas assignment groups with their weights (percent), when the course weights groups. */
  groups?: { id: string; weight: number | null }[];
}

export interface Scenario {
  basis: "weighted" | "points";
  /** Computed from graded work only (a scenario figure, not the official grade); null with nothing graded. */
  computedNow: number | null;
  /** Projected final percentage if the remaining work averages `assumed` percent. */
  projected: (assumed: number) => number | null;
  /** The average needed on the remaining work to reach a target, or a reason it cannot be computed. */
  needed: (target: number) => { value: number } | { reason: "no-remaining" | "secured" | "unreachable" | "no-data"; value?: number };
  limits: string[];
}

const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);

export function gradeScenario(input: GradeInput): Scenario | null {
  const graded = input.graded.filter(g => g.possible > 0 && Number.isFinite(g.earned));
  const remaining = input.remaining.filter(r => r.possible > 0);
  if (!graded.length && !remaining.length) return null;
  const limits = ["Dropped scores, grading-scheme rounding, extra credit and excused work are not modelled: Canvas’s own calculation may differ."];
  const weights = new Map((input.groups ?? []).filter(g => g.weight !== null && g.weight! > 0).map(g => [g.id, g.weight!]));
  const groupIds = new Set([...graded, ...remaining].map(item => item.groupId ?? ""));
  const weighted = weights.size > 0 && [...groupIds].every(id => id && weights.has(id));
  if (weights.size > 0 && !weighted) limits.push("Some work has no weighted group, so points are used instead of group weights.");

  if (!weighted) {
    const earned = sum(graded.map(g => g.earned)), done = sum(graded.map(g => g.possible)), left = sum(remaining.map(r => r.possible));
    const total = done + left;
    return {
      basis: "points", limits,
      computedNow: done > 0 ? (earned / done) * 100 : null,
      projected: assumed => (total > 0 ? ((earned + (assumed / 100) * left) / total) * 100 : null),
      needed: target => {
        if (!total) return { reason: "no-data" };
        if (!left) return { reason: "no-remaining", value: done > 0 ? (earned / done) * 100 : undefined };
        const value = ((target / 100) * total - earned) / left * 100;
        return value <= 0 ? { reason: "secured", value } : value > 100 ? { reason: "unreachable", value } : { value };
      },
    };
  }
  // Weighted: each group contributes weight × (its earned + assumed share of its remaining) / its possible. Groups with
  // no work at all are left out and the remaining weights are renormalised (as Canvas does for empty groups).
  const groups = [...weights].map(([id, weight]) => ({
    weight,
    earned: sum(graded.filter(g => g.groupId === id).map(g => g.earned)), done: sum(graded.filter(g => g.groupId === id).map(g => g.possible)),
    left: sum(remaining.filter(r => r.groupId === id).map(r => r.possible)),
  })).filter(g => g.done + g.left > 0);
  const totalWeight = sum(groups.map(g => g.weight));
  const nowGroups = groups.filter(g => g.done > 0), nowWeight = sum(nowGroups.map(g => g.weight));
  const projected = (assumed: number) => (totalWeight > 0 ? sum(groups.map(g => g.weight * (g.earned + (assumed / 100) * g.left) / (g.done + g.left))) / totalWeight * 100 : null);
  return {
    basis: "weighted", limits,
    computedNow: nowWeight > 0 ? sum(nowGroups.map(g => g.weight * g.earned / g.done)) / nowWeight * 100 : null,
    projected,
    needed: target => {
      if (!totalWeight) return { reason: "no-data" };
      const a = projected(0)!, b = projected(100)! - a;
      if (b <= 0) return { reason: "no-remaining", value: a };
      const value = (target - a) / b * 100;
      return value <= 0 ? { reason: "secured", value } : value > 100 ? { reason: "unreachable", value } : { value };
    },
  };
}
