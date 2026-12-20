import { describe, expect, it } from "vitest";
import { WORLD_IDS } from "../../domain/worlds";
import { WORLD_STYLESHEETS } from "./world-styles";

describe("on-demand Theme World stylesheets (D-5068-02)", () => {
  it("every world but Midnight (the base design) has exactly one stylesheet, and nothing else does", () => {
    expect(Object.keys(WORLD_STYLESHEETS).sort()).toEqual([...WORLD_IDS].sort());
    // Vitest stubs stylesheet imports (the URL is empty here); the built URLs are checked by J175 in a real build.
    for (const id of WORLD_IDS) expect(WORLD_STYLESHEETS[id], id).toEqual(id === "midnight" ? null : expect.any(String));
  });
});
