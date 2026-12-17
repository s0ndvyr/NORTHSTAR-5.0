import { describe, expect, it } from "vitest";
import tokens from "../tokens.css?raw";
import { WORLDS, WORLD_IDS, isWorldId, worldOf } from "./worlds";
import { THEMES, parseAppearanceStore, setTheme, defaultAppearance } from "./appearance-store";


describe("Experience Transformation: Theme Worlds registry", () => {
  it("has the six official worlds and the classic Light appearance, with unique ids", () => {
    expect(WORLDS.filter(world => world.official).map(world => world.id)).toEqual(["midnight", "nebula", "ember", "glass", "frost", "aurora"]);
    expect(new Set(WORLD_IDS).size).toBe(WORLDS.length);
    expect(worldOf("light").official).toBe(false);
  });
  it("every world has a token block in tokens.css (Midnight is :root) and a light world also gets the light course shades", () => {
    for (const world of WORLDS.filter(world => world.id !== "midnight")) expect(tokens).toContain(`[data-theme="${world.id}"]{`);
    for (const world of WORLDS.filter(world => world.scheme === "light")) expect(tokens).toMatch(new RegExp(`\\[data-theme="${world.id}"\\][^{]*\\{\\s*/\\* 5\\.0\\.6\\.2: same-hue course shades|\\[data-theme="[a-z]+"\\],\\[data-theme="${world.id}"\\]\\{`));
  });
  it("recognizes only known world ids", () => {
    expect(isWorldId("aurora")).toBe(true);
    expect(isWorldId("sepia")).toBe(false);
    expect(isWorldId(undefined)).toBe(false);
    expect(worldOf("glass").name).toBe("Liquid Glass");
  });
});

describe("Experience Transformation: the appearance store keeps any world, and nothing else", () => {
  const NOW = "2026-12-17T12:00:00.000Z";
  it("accepts every world as the theme and refuses unknown values", () => {
    expect(THEMES).toEqual(WORLD_IDS);
    const base = defaultAppearance(NOW);
    for (const id of WORLD_IDS) expect(setTheme(base, id).theme).toBe(id);
    expect(setTheme(base, "sepia" as never)).toBe(base);
  });
  it("reads a stored world back, and an unknown stored theme falls back to Midnight with a problem reported", () => {
    const stored = { ...defaultAppearance(NOW), theme: "ember" };
    expect(parseAppearanceStore(stored, NOW)?.store.theme).toBe("ember");
    const unknown = parseAppearanceStore({ ...defaultAppearance(NOW), theme: "sepia" }, NOW)!;
    expect(unknown.store.theme).toBe("midnight");
    expect(unknown.problems.join(" ")).toMatch(/Unknown theme/);
  });
});
