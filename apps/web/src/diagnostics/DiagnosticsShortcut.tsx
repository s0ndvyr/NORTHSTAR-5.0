import { useSyncExternalStore } from "react";
import { NavLink } from "react-router-dom";
import { Gauge } from "lucide-react";
import { diagnostics } from "../domain/diagnostic-hub";
import { errorViewOf } from "../domain/diagnostic-store";

/**
 * The dashboard's Diagnostics entry (5.0.5.7). In its own file since 5.0.7 (D-507-02) so the dashboard does not pull the
 * whole Developer Console into the first load: the console itself loads when opened.
 */
const hub = diagnostics();
const subscribe = (listener: () => void) => hub.subscribe(listener);
const read = () => hub.snapshot();

export function DiagnosticsShortcut() {
  const snapshot = useSyncExternalStore(subscribe, read, read);
  const active = snapshot.state.errors.filter(group => errorViewOf(group) === "active").length;
  return <NavLink className={"dc-shortcut" + (active ? " has-errors" : "")} to="/settings/developer?from=dashboard" data-testid="dashboard-diagnostics" aria-label={"Developer Console" + (active ? ", " + active + " active error" + (active > 1 ? "s" : "") : "")}>
    <Gauge size={13} aria-hidden="true"/>Diagnostics{active > 0 && <em>{active}</em>}</NavLink>;
}
