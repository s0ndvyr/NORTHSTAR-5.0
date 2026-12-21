/** A new id for a NORTHSTAR-owned record (schedule periods, exceptions, planner tasks). */
export const newId = (prefix: string) => `${prefix}-${typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : Math.random().toString(36).slice(2) + Date.now().toString(36)}`;
