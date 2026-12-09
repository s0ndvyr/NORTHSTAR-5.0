import { useEffect, useMemo, useState } from "react";
import { NavLink } from "react-router-dom";
import { ArrowUpRight } from "lucide-react";
import { BUILD_INFO } from "../domain/build-info";
import { createBffClient, type ServerHealth, type ServerOwner } from "../domain/provider-transport";
import { describeServer, type ServerStatusView } from "../domain/server-status";

/** The NORTHSTAR server as this app reached it (GET /health, then the owner session), re-checked when the device comes back online. */
export function useServerStatus(): { kind: ServerHealth["kind"] | "checking"; view: ServerStatusView } {
  const client = useMemo(() => createBffClient(), []);
  const [state, setState] = useState<{ health: ServerHealth; owner: ServerOwner | null } | null>(null);
  useEffect(() => {
    let live = true;
    const check = () => void client.health().then(async health => {
      const owner = health.kind === "connected" ? await client.serverOwner() : null;
      if (live) setState({ health, owner });
    });
    check();
    window.addEventListener("online", check);
    return () => { live = false; window.removeEventListener("online", check); };
  }, [client]);
  return { kind: state?.health.kind ?? "checking", view: describeServer(state?.health ?? null, state?.owner ?? null, BUILD_INFO.version) };
}

/** Settings panel (5.0.5.2): always present, so the server's state never depends on a dashboard widget being chosen. */
export function ServerStatusPanel() {
  const { kind, view } = useServerStatus();
  return <section className="panel settings-panel" aria-labelledby="server-status-title" data-server-state={kind}>
    <div><span className="eyebrow">NORTHSTAR SERVER</span><b id="server-status-title">{view.title}</b><small>{view.detail || "Checking…"}</small></div>
    <NavLink className="quiet-action" to="/integrations/canvas">Server sign-in <ArrowUpRight size={13}/></NavLink>
  </section>;
}
