import { Component, useEffect, useRef, type ErrorInfo, type ReactNode } from "react";
import { useLocation } from "react-router-dom";
import { recordDiagnosticEvent } from "../domain/diagnostic-hub";
import { routeTemplate } from "./instrumentation";

/**
 * NORTHSTAR 5.0.5.7: records a screen that failed to render (React error) as a diagnostic event and shows a recovery
 * panel instead of a blank page. The rest of the app (navigation, Settings, the Developer Console) keeps working.
 */
interface Props { children: ReactNode; area: string; resetKey?: string; fallback?: (reset: () => void, eventId: string | null) => ReactNode }
interface State { failed: boolean; eventId: string | null; resetKey?: string }

export class DiagnosticErrorBoundary extends Component<Props, State> {
  state: State = { failed: false, eventId: null, resetKey: this.props.resetKey };

  static getDerivedStateFromProps(props: Props, state: State): Partial<State> | null {
    return props.resetKey !== state.resetKey ? { failed: false, eventId: null, resetKey: props.resetKey } : null;
  }

  static getDerivedStateFromError(): Partial<State> { return { failed: true }; }

  componentDidCatch(error: unknown, info: ErrorInfo): void {
    const component = (info.componentStack ?? "").split("\n").map(line => line.trim()).find(line => /^at [A-Z]/.test(line))?.replace(/^at\s+/, "").split(" ")[0] ?? null;
    let eventId: string | null = null;
    try {
      recordDiagnosticEvent({ severity: "critical", subsystem: "react", code: "react.render-failed", outcome: "failure", recoveryKey: "react:" + this.props.area,
        message: "A screen failed to render (" + this.props.area + "): " + (error instanceof Error ? error.message : "unknown error"),
        context: { area: this.props.area, component, errorName: error instanceof Error ? error.name : typeof error } });
      eventId = "recorded";
    } catch { eventId = null; }
    this.setState({ eventId });
  }

  private reset = () => this.setState({ failed: false, eventId: null });

  render(): ReactNode {
    if (!this.state.failed) return this.props.children;
    if (this.props.fallback) return this.props.fallback(this.reset, this.state.eventId);
    return <div className="content render-failure" role="alert"><div className="eyebrow"><i/> SOMETHING WENT WRONG</div><h1>This screen could not be shown<em>.</em></h1>
      <p>NORTHSTAR recorded the problem (without any of your data) so you can see it in Settings › Developer Console › Error Center. Your saved data is unchanged.</p>
      <div className="render-failure-actions"><button type="button" className="primary-action" onClick={this.reset}>Try again</button><a className="quiet-action" href="/settings/developer?section=errors">Open Error Center</a><button type="button" className="quiet-action" onClick={() => window.location.reload()}>Reload NORTHSTAR</button></div></div>;
  }
}

/** Records route changes (template only, at debug level) and keeps the boundary keyed by route. */
export function NavigationRecorder(): null {
  const location = useLocation();
  const previous = useRef<{ route: string; at: number } | null>(null);
  useEffect(() => {
    const route = routeTemplate(location.pathname);
    const now = performance.now();
    const from = previous.current;
    if (from && from.route !== route) recordDiagnosticEvent({ severity: "debug", subsystem: "navigation", code: "nav.route", outcome: "success", message: "Opened " + route, context: { from: from.route, to: route, afterMs: Math.round(now - from.at) } });
    previous.current = { route, at: now };
  }, [location.pathname]);
  return null;
}
