import { useEffect, useMemo, useState } from "react";
import { NavLink } from "react-router-dom";
import { ArrowUpRight } from "lucide-react";
import { describeAiAvailability } from "../../domain/ai-contract";
import { canvasFreshness, type WidgetContext } from "../../domain/dashboard-data";
import { createBffClient, type AiAvailability } from "../../domain/provider-transport";
import { useServerStatus } from "../ServerStatus";
import { workspaceKind } from "../../domain/workspace-kind";
import { useDataSource, useProvider } from "../../provider/useProviderStore";

const FRESHNESS: Record<string, string> = { "never-synced": "connected, not synced yet", current: "connected, up to date", aging: "connected, refresh due", stale: "connected, data is stale" };

/**
 * Dashboard "Connections & AI" (5.0.5, AC-12): which workspace is open, the Canvas connection state and AI availability,
 * each as reported by the app and the server, never assumed. 5.0.5.2: the NORTHSTAR server itself (GET /health, owner session). Practice readiness links to the Study Lab self-check.
 */
export function ServicesCard({ ctx }: { ctx: WidgetContext }) {
  const provider = useProvider();
  const client = useMemo(() => createBffClient(), []);
  const [ai, setAi] = useState<AiAvailability | null>(null);
  useEffect(() => { let live = true; void client.aiStatus().then(value => { if (live) setAi(value); }); return () => { live = false; }; }, [client]);
  const server = useServerStatus();
  const serverState = server.view;
  const connection = provider.state.connection;
  const freshness = canvasFreshness(ctx.index, ctx.now);
  const canvas = connection?.state === "connected"
    ? (connection.mode === "simulated" ? "Simulated provider (test data, not Canvas)" : "Canvas " + (FRESHNESS[freshness] ?? "connected"))
    : connection?.state === "needs-reauthorization" ? "Canvas needs you to authorize again"
    : provider.bridge && !provider.bridge.available && provider.bridge.reason === "owner-sign-in" ? "Sign in to this server to use Canvas"
    : "Canvas not connected";
  const aiState = describeAiAvailability(ai);
  const cards = (ctx.fullView.studyCards ?? []).length;
  // 5.0.5.7: the source of the records on screen (domain/data-source.ts); the workspace kind alone only applies without Canvas records.
  const source = useDataSource();
  const kind = workspaceKind(ctx.fullView);
  const sourceTitle = source && source.hidesLocalDemo ? source.label.charAt(0) + source.label.slice(1).toLowerCase() : kind === "demo" ? "Demo workspace" : "Personal workspace";
  const sourceDetail = source && source.hidesLocalDemo ? (source.hidden.hiddenDemoRecords ? "Demo records hidden (kept in this browser)" : "Official records from " + (source.providerName ?? "Canvas")) : kind === "demo" ? "Illustrative data" : "Your own records";
  return <ul className="dash-list" aria-label="Connections and AI">
    <li className={"dash-row" + (serverState.attention ? " is-attention" : "")} data-server-state={server.kind}><span><b>{serverState.title}</b><small>{serverState.detail}</small></span><NavLink to="/integrations/canvas">Server <ArrowUpRight size={12}/></NavLink></li>
    <li className="dash-row" data-source-kind={source?.kind ?? kind}><span><b>{sourceTitle}</b><small>{sourceDetail}</small></span><NavLink to="/settings">Settings <ArrowUpRight size={12}/></NavLink></li>
    <li className="dash-row"><span><b>{canvas}</b><small>Read-only connection</small></span><NavLink to="/integrations/canvas">Canvas <ArrowUpRight size={12}/></NavLink></li>
    <li className={"dash-row" + (aiState.live ? "" : " is-attention")}><span><b>{aiState.title}</b><small>{aiState.lines[0] ?? ""}</small></span><NavLink to="/ai">AI <ArrowUpRight size={12}/></NavLink></li>
    <li className="dash-row"><span><b>{cards} study card{cards === 1 ? "" : "s"} for a self-check</b><small>Personal practice, ungraded</small></span><NavLink to="/study">Study Lab <ArrowUpRight size={12}/></NavLink></li>
  </ul>;
}
