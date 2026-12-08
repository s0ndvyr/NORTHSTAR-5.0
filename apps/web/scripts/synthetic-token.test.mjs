import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

// NORTHSTAR 5.0.5.4: the browser journeys use exactly the simulated fixture's SYNTHETIC personal token, and that token
// is visibly not a Canvas credential. (A separate file because the server TypeScript project has no Node types.)
const read = path => readFileSync(new URL(path, import.meta.url), "utf8");

describe("synthetic development token", () => {
  it("is the same in the fixture and the journeys, and is marked SIMULATED", () => {
    const fixture = read("../server/fixtures/fixture-canvas.ts").match(/export const FIXTURE_PERSONAL_TOKEN = "([^"]+)"/)?.[1];
    const journeys = read("../e2e/personal-token.pw.mjs").match(/const SYNTHETIC_TOKEN = "([^"]+)"/)?.[1];
    expect(fixture).toBeTruthy();
    expect(journeys).toBe(fixture);
    expect(fixture.startsWith("SIMULATED~")).toBe(true);
  });
});
