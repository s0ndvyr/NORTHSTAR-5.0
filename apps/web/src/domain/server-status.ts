import type { ServerHealth, ServerOwner } from "./provider-transport";

export interface ServerStatusView { title: string; detail: string; connected: boolean; attention: boolean }

/**
 * The "NORTHSTAR server" line (5.0.5.2): derived only from the server's own answers (GET /health and GET /owner/session),
 * never assumed. A server is "connected" only when it answered with its identity; owner sign-in is reported separately,
 * because Canvas and AI need it while everything stored on the device does not.
 */
export function describeServer(health: ServerHealth | null, owner: ServerOwner | null, appVersion: string): ServerStatusView {
  if (health === null) return { title: "Checking the NORTHSTAR server…", detail: "", connected: false, attention: false };
  switch (health.kind) {
    case "connected": {
      const signIn = owner?.authenticated ? "signed in"
        : owner?.configured ? "sign in for Canvas and AI"
        : owner ? "owner sign-in is not set up on this server" : "owner sign-in could not be checked";
      const version = health.version === appVersion ? "Version " + health.version : "Server " + health.version + ", this app " + appVersion + " (reload to update)";
      return { title: "NORTHSTAR server connected", detail: version + " · " + signIn, connected: true, attention: !owner?.authenticated };
    }
    case "no-server":
      return { title: "No NORTHSTAR server at this address", detail: "This device's own data works; Canvas and AI need the server", connected: false, attention: true };
    case "offline":
      return { title: "NORTHSTAR server unreachable", detail: "Offline, or the server did not answer; this device's data still works", connected: false, attention: true };
    case "invalid-response":
      return { title: "NORTHSTAR server answered unexpectedly", detail: "Not treated as connected", connected: false, attention: true };
  }
}
