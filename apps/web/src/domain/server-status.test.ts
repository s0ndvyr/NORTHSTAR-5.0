import { describe, expect, it } from "vitest";
import { describeServer } from "./server-status";

const connected = { kind: "connected" as const, worker: "northstar-505", version: "5.0.5.2" };

describe("the NORTHSTAR server line (5.0.5.2) says what was observed, never more", () => {
  it("connected, with owner sign-in reported separately", () => {
    expect(describeServer(connected, { configured: true, authenticated: true }, "5.0.5.2")).toEqual({ title: "NORTHSTAR server connected", detail: "Version 5.0.5.2 · signed in", connected: true, attention: false });
    expect(describeServer(connected, { configured: true, authenticated: false }, "5.0.5.2").detail).toBe("Version 5.0.5.2 · sign in for Canvas and AI");
    expect(describeServer(connected, { configured: false, authenticated: false }, "5.0.5.2").detail).toBe("Version 5.0.5.2 · owner sign-in is not set up on this server");
    expect(describeServer(connected, null, "5.0.5.2").detail).toBe("Version 5.0.5.2 · owner sign-in could not be checked");
  });
  it("a server running another version than this app is named, so a stale installed app is visible", () => {
    expect(describeServer({ ...connected, version: "5.0.5.3" }, { configured: true, authenticated: true }, "5.0.5.2").detail).toBe("Server 5.0.5.3, this app 5.0.5.2 (reload to update) · signed in");
  });
  it("no server, unreachable and malformed are distinct and never 'connected'", () => {
    for (const kind of ["no-server", "offline", "invalid-response"] as const) {
      const view = describeServer({ kind }, null, "5.0.5.2");
      expect(view.connected).toBe(false);
      expect(view.attention).toBe(true);
      expect(view.title).not.toMatch(/connected/i);
    }
    expect(describeServer(null, null, "5.0.5.2")).toMatchObject({ title: "Checking the NORTHSTAR server…", connected: false });
  });
});
