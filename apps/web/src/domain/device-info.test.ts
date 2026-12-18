import { describe, expect, it } from "vitest";
import { formatBytes, readDevice } from "./device-info";
import { parseCardLibrary, toggleFavorite, withRecent } from "./dashboard-storage";

describe("5.0.6.5 This Device card: only what the browser exposes", () => {
  it("iPad Safari (no Battery Status API): battery is 'unsupported', never a guess; Home Screen app is recognised", async () => {
    const snapshot = await readDevice({ navigator: { onLine: true, standalone: true, storage: { estimate: async () => ({ usage: 2_621_440, quota: 1_000_000_000 }) } } });
    expect(snapshot).toEqual({ battery: { kind: "unsupported" }, online: true, display: "home-screen", storage: { usageBytes: 2_621_440, quotaBytes: 1_000_000_000 } });
    expect(formatBytes(2_621_440)).toBe("2.5 MB");
  });
  it("a browser with the API reports level and charging; a failing or invalid reading is 'unavailable'", async () => {
    expect((await readDevice({ navigator: { onLine: false, getBattery: async () => ({ level: 0.734, charging: true }) }, matchMedia: () => ({ matches: false }) }))).toMatchObject({ battery: { kind: "reading", level: 73, charging: true }, online: false, display: "browser", storage: null });
    expect((await readDevice({ navigator: { onLine: true, getBattery: async () => { throw new Error("denied"); } } })).battery).toEqual({ kind: "unavailable" });
    expect((await readDevice({ navigator: { onLine: true, getBattery: async () => ({ level: Number.NaN, charging: false }) } })).battery).toEqual({ kind: "unavailable" });
  });
});

describe("5.0.6.5 card library favorites and recent cards", () => {
  const known = (type: string) => ["note", "month", "missing-work", "device"].includes(type);
  it("keeps only known card types, without duplicates, within the limits; anything else reads as empty", () => {
    expect(parseCardLibrary({ favorites: ["note", "gone", "note", 5], recent: ["month"] }, known)).toEqual({ favorites: ["note"], recent: ["month"] });
    expect(parseCardLibrary("broken", known)).toEqual({ favorites: [], recent: [] });
    expect(parseCardLibrary({ recent: Array(20).fill("note") }, known).recent).toEqual(["note"]);
  });
  it("the card just added moves to the front of Recent; a favorite toggles", () => {
    const prefs = withRecent(withRecent({ favorites: [], recent: ["note", "month"] }, "device"), "month");
    expect(prefs.recent).toEqual(["month", "device", "note"]);
    expect(toggleFavorite(toggleFavorite(prefs, "note"), "note").favorites).toEqual([]);
    expect(toggleFavorite(prefs, "missing-work").favorites).toEqual(["missing-work"]);
  });
});
