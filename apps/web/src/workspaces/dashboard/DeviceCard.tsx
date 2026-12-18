import { useEffect, useState } from "react";
import { formatBytes, readDevice, type DeviceSnapshot } from "../../domain/device-info";

/** The This Device card (5.0.6.5): readings from the browser only, with plain "not available" states (device-info.ts). */
export function DeviceCard() {
  const [snapshot, setSnapshot] = useState<DeviceSnapshot | null>(null);
  useEffect(() => {
    let live = true;
    const read = () => { void readDevice({ navigator: navigator as unknown as Parameters<typeof readDevice>[0]["navigator"], matchMedia: query => window.matchMedia(query) }).then(next => { if (live) setSnapshot(next); }); };
    read();
    const timer = window.setInterval(read, 60_000);
    window.addEventListener("online", read); window.addEventListener("offline", read);
    return () => { live = false; window.clearInterval(timer); window.removeEventListener("online", read); window.removeEventListener("offline", read); };
  }, []);
  if (!snapshot) return <p className="dash-empty">Reading this device…</p>;
  const { battery } = snapshot;
  return <dl className="dash-device">
    <div><dt>Battery</dt><dd>{battery.kind === "reading" ? battery.level + "%" + (battery.charging ? " · charging" : "") : "Not shared"}</dd>
      {battery.kind !== "reading" && <small>{battery.kind === "unsupported" ? "Safari on iPad does not give web apps the battery level." : "This browser did not provide a reading."} For battery health, open Settings › Battery › Battery Health & Charging.</small>}</div>
    <div><dt>Connection</dt><dd>{snapshot.online ? "Online" : "Offline"}</dd><small>{snapshot.online ? "Canvas can be read" : "Showing what is saved on this device"}</small></div>
    <div><dt>Opened as</dt><dd>{snapshot.display === "home-screen" ? "Home Screen app" : "Browser tab"}</dd></div>
    <div><dt>Stored for NORTHSTAR</dt><dd>{snapshot.storage ? formatBytes(snapshot.storage.usageBytes) : "Not reported"}</dd>{snapshot.storage && <small>Browser estimate, of {formatBytes(snapshot.storage.quotaBytes)} available</small>}</div>
  </dl>;
}
