/**
 * 5.0.6.5 This Device card (docs/5.0.6/QUALITY-OF-LIFE-5.0.6.5.md §5). Only what the browser itself exposes, read when
 * the card is shown, never estimated and never stored or sent anywhere:
 *
 *  - Battery level and charging: the Battery Status API (`navigator.getBattery`). Safari on iPad and iPhone does not
 *    provide it, so on iPad the card says so. Battery health and maximum capacity are not available to any web app on
 *    any platform; the card points to iPadOS Settings instead and never shows a guessed value.
 *  - Online or offline (`navigator.onLine`), Home Screen app or browser tab (display-mode), and the storage this site
 *    uses on the device (`navigator.storage.estimate`, an estimate the browser itself reports).
 * No permission prompt is involved: none of these APIs asks for one.
 */
export type BatteryReading = { kind: "reading"; level: number; charging: boolean } | { kind: "unsupported" } | { kind: "unavailable" };
export interface DeviceSnapshot {
  battery: BatteryReading;
  online: boolean;
  display: "home-screen" | "browser";
  storage: { usageBytes: number; quotaBytes: number } | null;
}

interface BatteryManagerLike { level: number; charging: boolean }
export interface DeviceEnv {
  navigator: { onLine: boolean; getBattery?: () => Promise<BatteryManagerLike>; storage?: { estimate?: () => Promise<{ usage?: number; quota?: number }> }; standalone?: boolean };
  matchMedia?: (query: string) => { matches: boolean };
}

export async function readDevice(env: DeviceEnv): Promise<DeviceSnapshot> {
  let battery: BatteryReading = { kind: "unsupported" };
  if (typeof env.navigator.getBattery === "function") {
    try {
      const manager = await env.navigator.getBattery();
      battery = Number.isFinite(manager.level) && manager.level >= 0 && manager.level <= 1 ? { kind: "reading", level: Math.round(manager.level * 100), charging: Boolean(manager.charging) } : { kind: "unavailable" };
    } catch { battery = { kind: "unavailable" }; }
  }
  let storage: DeviceSnapshot["storage"] = null;
  try {
    const estimate = await env.navigator.storage?.estimate?.();
    if (estimate && Number.isFinite(estimate.usage) && Number.isFinite(estimate.quota)) storage = { usageBytes: estimate.usage!, quotaBytes: estimate.quota! };
  } catch { storage = null; }
  const standalone = env.navigator.standalone === true || Boolean(env.matchMedia?.("(display-mode: standalone)").matches);
  return { battery, online: env.navigator.onLine, display: standalone ? "home-screen" : "browser", storage };
}

export const formatBytes = (bytes: number) => bytes < 1024 * 1024 ? Math.max(1, Math.round(bytes / 1024)) + " KB" : (bytes / 1024 / 1024).toFixed(bytes < 10 * 1024 * 1024 ? 1 : 0) + " MB";
