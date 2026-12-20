import { describe, expect, it } from "vitest";
import { WORLD_IDS } from "../../domain/worlds";
import { WORLD_STYLESHEETS } from "./world-styles";

describe("on-demand Theme World stylesheets (D-5068-02)", () => {
  it("every world but Midnight (the base design) has exactly one stylesheet, and nothing else does", () => {
    expect(Object.keys(WORLD_STYLESHEETS).sort()).toEqual([...WORLD_IDS].sort());
    for (const id of WORLD_IDS) {
      if (id === "midnight") expect(WORLD_STYLESHEETS[id]).toBeNull();
      else expect(WORLD_STYLESHEETS[id], id).toMatch(new RegExp(id + "[^/]*\\.css"));
    }
    expect(new Set(Object.values(WORLD_STYLESHEETS).filter(Boolean)).size).toBe(WORLD_IDS.length - 1);
  });
});
