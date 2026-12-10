import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode, type RefObject } from "react";
import { NavLink, useSearchParams } from "react-router-dom";
import { Activity, AlertTriangle, ArrowLeft, Copy, Download, Gauge, ListFilter, Network, RefreshCw, Settings2, ShieldCheck } from "lucide-react";
import { BUILD_INFO } from "../domain/build-info";
import { diagnostics, recordDiagnosticEvent, type HubSnapshot } from "../domain/diagnostic-hub";
import { DIAGNOSTIC_SEVERITIES, DIAGNOSTIC_SUBSYSTEMS, SUBSYSTEM_LABELS, likelyLayer, suggestedStep, type DiagnosticEvent, type DiagnosticSeverity, type DiagnosticSubsystem } from "../domain/diagnostics";
import { errorViewOf, filterEvents, type DeveloperSettings, type ErrorGroup, type ErrorView } from "../domain/diagnostic-store";
import { buildDiagnosticReport, newReportId, type DeviceObservation, type ReportScope } from "../domain/diagnostic-report";
import { deriveSystemHealth, HEALTH_LABELS, overallHealth, type BridgeObservation, type HealthRow, type ServerObservation, type ServiceWorkerObservation } from "../domain/system-health";
import { CANVAS_CLASSIFICATION_LABELS, type CanvasClassification } from "../domain/canvas-response-classification";
import type { SafeValue } from "../domain/diagnostic-sanitize";
import { useDataSource, useProvider } from "../provider/useProviderStore";
import { downloadText } from "../DataUpgradePanel";

/**
 * NORTHSTAR 5.0.5.7 Developer Console (Settings › Advanced, and the dashboard shortcut). Six sections, all built from real
 * observations: the diagnostics hub (this device's sanitized event history), the browser's own state, the Canvas status
 * route and the owner-only server snapshot. Nothing here is decorative or assumed: what was not observed says so.
 * It observes NORTHSTAR; it never changes academic data, and it can never show the Canvas token or any key.
 */
export const CONSOLE_SECTIONS = [
  { id: "monitor", label: "System Monitor", icon: Gauge },
  { id: "events", label: "Diagnostic Console", icon: ListFilter },
  { id: "connections", label: "Connection Inspector", icon: Network },
  { id: "errors", label: "Error Center", icon: AlertTriangle },
  { id: "settings", label: "Developer Settings", icon: Settings2 },
  { id: "export", label: "Diagnostic Export", icon: Copy },
] as const;
type SectionId = (typeof CONSOLE_SECTIONS)[number]["id"];
const isSection = (value: string | null): value is SectionId => CONSOLE_SECTIONS.some(section => section.id === value);

const hub = diagnostics();
const subscribe = (listener: () => void) => hub.subscribe(listener);
const read = () => hub.snapshot();

function useHub(live: boolean): [HubSnapshot, () => void] {
  const current = useSyncExternalStore(subscribe, read, read);
  const [frozen, setFrozen] = useState(current);
  useEffect(() => { if (live) setFrozen(current); }, [live, current]);
  return [live ? current : frozen, () => setFrozen(hub.snapshot())];
}

const time = (iso: string | null | undefined) => {
  if (!iso) return "—";
  const date = new Date(iso);
  return Number.isFinite(date.getTime()) ? new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit", second: "2-digit" }).format(date) : "—";
};
const obj = (value: SafeValue | undefined): Record<string, SafeValue> | null => (value && typeof value === "object" && !Array.isArray(value) ? value : null);
const text = (value: SafeValue | undefined) => (value === null || value === undefined ? "—" : typeof value === "object" ? JSON.stringify(value) : String(value));

function deviceObservation(storageEstimate: string | null): DeviceObservation {
  const nav = typeof navigator !== "undefined" ? navigator : null;
  const media = (query: string) => (typeof window !== "undefined" && window.matchMedia ? window.matchMedia(query).matches : null);
  return {
    userAgent: nav?.userAgent ?? null, platform: (nav as Navigator & { userAgentData?: { platform?: string } } | null)?.userAgentData?.platform ?? nav?.platform ?? null,
    language: nav?.language ?? null, timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone ?? null,
    viewport: typeof window !== "undefined" ? window.innerWidth + "×" + window.innerHeight : null, screen: typeof screen !== "undefined" ? screen.width + "×" + screen.height : null,
    devicePixelRatio: typeof window !== "undefined" ? window.devicePixelRatio : null, touchPoints: nav?.maxTouchPoints ?? null,
    standalone: media("(display-mode: standalone)") ?? ((nav as Navigator & { standalone?: boolean } | null)?.standalone ?? null),
    reducedMotion: media("(prefers-reduced-motion: reduce)"), online: nav?.onLine ?? null, cookiesEnabled: nav?.cookieEnabled ?? null, storageEstimate,
  };
}

/** The service worker as this page sees it (registration, control, waiting update). */
function useServiceWorker(): ServiceWorkerObservation | null {
  const [value, setValue] = useState<ServiceWorkerObservation | null>(null);
  useEffect(() => {
    let cancelled = false;
    const observe = async () => {
      if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) { if (!cancelled) setValue({ supported: false, controlled: false, registration: "none", updateWaiting: false }); return; }
      try {
        const registration = await navigator.serviceWorker.getRegistration();
        if (!cancelled) setValue({ supported: true, controlled: Boolean(navigator.serviceWorker.controller), registration: registration ? "registered" : "none", updateWaiting: Boolean(registration?.waiting) });
      } catch { if (!cancelled) setValue({ supported: true, controlled: Boolean(navigator.serviceWorker.controller), registration: "unknown", updateWaiting: false }); }
    };
    void observe();
    navigator.serviceWorker?.addEventListener?.("controllerchange", observe);
    return () => { cancelled = true; navigator.serviceWorker?.removeEventListener?.("controllerchange", observe); };
  }, []);
  return value;
}

function Pill({ state }: { state: HealthRow["state"] }) {
  return <span className={"dc-pill dc-" + state}><i aria-hidden="true"/>{HEALTH_LABELS[state]}</span>;
}
function Severity({ severity }: { severity: DiagnosticSeverity }) {
  return <span className={"dc-sev dc-sev-" + severity}>{severity}</span>;
}

export function DeveloperConsole() {
  const provider = useProvider();
  const [params, setParams] = useSearchParams();
  const section: SectionId = isSection(params.get("section")) ? params.get("section") as SectionId : "monitor";
  const from = params.get("from");
  const [snapshot, refreshFrozen] = useHub(hub.snapshot().settings.liveMonitoring);
  const settings = snapshot.settings;
  const [server, setServer] = useState<ServerObservation>({ kind: "not-requested" });
  const [loadingServer, setLoadingServer] = useState(false);
  const [storageEstimate, setStorageEstimate] = useState<string | null>(null);
  const serviceWorker = useServiceWorker();
  const [now, setNow] = useState(() => new Date());
  const [selected, setSelected] = useState<Set<string>>(() => new Set());
  const [traceFilter, setTraceFilter] = useState<string | null>(null);
  const [report, setReport] = useState<{ title: string; text: string; copied: "yes" | "failed" | null; reportId: string } | null>(null);
  const reportRef = useRef<HTMLTextAreaElement | null>(null);

  const go = (next: SectionId, extra?: Record<string, string>) => setParams(previous => { const params = new URLSearchParams(previous); params.set("section", next); for (const [key, value] of Object.entries(extra ?? {})) params.set(key, value); return params; }, { replace: false });

  // The provider controller is a new object whenever provider state changes (including after recheck()), so it is read
  // through a ref: depending on it would re-run the mount effect and re-read the server in a loop (found by J124–J130).
  const providerRef = useRef(provider);
  providerRef.current = provider;
  const frozenRef = useRef(refreshFrozen);
  frozenRef.current = refreshFrozen;
  const refreshServer = useCallback(async () => {
    setLoadingServer(true);
    try {
      const current = providerRef.current;
      const [result] = await Promise.all([current.serverDiagnostics(), current.recheck().catch(() => undefined)]);
      const at = new Date().toISOString();
      setServer(result.ok ? { kind: "ok", snapshot: result.snapshot, durationMs: result.durationMs, at } : { kind: "failed", reason: result.reason, status: result.status, at });
      recordDiagnosticEvent(result.ok
        ? { severity: "debug", subsystem: "worker", code: "worker.snapshot", outcome: "success", durationMs: result.durationMs, trace: result.trace, recoveryKey: "worker:snapshot", message: "Server snapshot read" }
        : { severity: result.reason === "offline" ? "warning" : "info", subsystem: "worker", code: "worker.snapshot", outcome: result.reason === "offline" ? "failure" : "unknown", recoveryKey: "worker:snapshot", message: "Server snapshot unavailable: " + result.reason, context: { status: result.status } });
    } finally {
      setLoadingServer(false);
      setNow(new Date());
      frozenRef.current();
    }
  }, []);

  useEffect(() => { void refreshServer(); }, [refreshServer]);
  useEffect(() => {
    void navigator.storage?.estimate?.().then(estimate => setStorageEstimate(estimate.usage !== undefined && estimate.quota ? Math.round(estimate.usage / 1048576) + " MB of " + Math.round(estimate.quota / 1048576) + " MB" : null)).catch(() => setStorageEstimate(null));
  }, []);
  // Live monitoring: re-read the server every 30 s while the console is visible; the clock ticks every 10 s.
  useEffect(() => {
    if (!settings.liveMonitoring) return;
    const tick = window.setInterval(() => setNow(new Date()), 10_000);
    const poll = window.setInterval(() => { if (document.visibilityState === "visible") void refreshServer(); }, 30_000);
    return () => { window.clearInterval(tick); window.clearInterval(poll); };
  }, [settings.liveMonitoring, refreshServer]);

  const dataSource = useDataSource();
  const probe = provider.bridge;
  const bridge = useMemo((): BridgeObservation | null => probe ? (probe.available
    ? { available: true, mode: probe.status.mode, state: probe.status.state, authMode: probe.status.authMode ?? "oauth", encryptionReady: probe.status.encryption?.ready ?? null, keyGeneration: probe.status.encryption?.keyGeneration ?? null, credentialState: probe.status.authMode === "personal-token" ? probe.status.credential?.state ?? "none" : null }
    : { available: false, reason: probe.reason }) : null, [probe]);
  const health = useMemo(() => deriveSystemHealth({
    build: BUILD_INFO, production: import.meta.env.PROD, events: snapshot.state.events, errors: snapshot.state.errors, settings, startedAt: snapshot.startedAt, now,
    online: provider.online, serviceWorker, displayMode: typeof window !== "undefined" && window.matchMedia?.("(display-mode: standalone)").matches ? "standalone" : "browser",
    bridge, server, syncing: provider.syncing !== null,
    dataSource: dataSource ? { kind: dataSource.kind, label: dataSource.label, detail: dataSource.detail, hiddenDemoRecords: dataSource.hidden.hiddenDemoRecords, hiddenPersonalRecords: dataSource.hidden.hiddenPersonalRecords, scopes: { total: dataSource.coverage.total, succeeded: dataSource.coverage.succeeded, restricted: dataSource.coverage.restricted, failed: dataSource.coverage.failed } } : null,
  }), [snapshot, settings, now, provider.online, provider.syncing, serviceWorker, bridge, server, dataSource]);
  const overall = overallHealth(health);

  const makeReport = (scope: ReportScope) => buildDiagnosticReport({
    scope, reportId: newReportId(), now: new Date(), build: BUILD_INFO, production: import.meta.env.PROD, device: deviceObservation(storageEstimate), health, server,
    serverIncluded: settings.exportIncludeServer, events: snapshot.state.events, errors: snapshot.state.errors, settings, persistence: snapshot.persistence,
  });
  const copy = async (scope: ReportScope) => {
    const built = makeReport(scope);
    let copied: "yes" | "failed" = "failed";
    try {
      if (!navigator.clipboard?.writeText) throw new Error("no clipboard");
      await navigator.clipboard.writeText(built.text);
      copied = "yes";
    } catch { copied = "failed"; }
    setReport({ title: built.title, text: built.text, copied, reportId: built.reportId });
    recordDiagnosticEvent({ severity: copied === "yes" ? "info" : "warning", subsystem: "app", code: "export.report", outcome: copied === "yes" ? "success" : "partial", message: built.title + (copied === "yes" ? " copied" : " shown for manual copy (the clipboard refused)"), context: { reportId: built.reportId, events: built.eventCount, scrubbed: built.scrubbed } });
    if (section !== "export") go("export");
  };
  useEffect(() => { if (report?.copied === "failed" && reportRef.current) { reportRef.current.focus(); reportRef.current.select(); } }, [report]);

  const back = from === "dashboard" ? { to: "/", label: "Dashboard" } : from === "canvas" ? { to: "/integrations/canvas", label: "Canvas" } : { to: "/settings", label: "Settings" };
  const activeErrors = snapshot.state.errors.filter(group => errorViewOf(group) === "active").length;

  return <div className="content dc" data-testid="developer-console">
    <header className="dc-head">
      <div>
        <NavLink className="dc-back" to={back.to}><ArrowLeft size={14}/> {back.label}</NavLink>
        <div className="eyebrow"><i/> ADVANCED · {BUILD_INFO.version}</div>
        <h1>Developer Console<em>.</em></h1>
        <p>What NORTHSTAR observed on this device and its server. It never shows your Canvas token, keys, cookies or course content.</p>
      </div>
      <div className="dc-head-actions">
        <span className={"dc-overall dc-" + overall.state} data-testid="dc-overall"><i aria-hidden="true"/>{HEALTH_LABELS[overall.state]}</span>
        <button type="button" className="quiet-action" onClick={() => void refreshServer()} disabled={loadingServer} data-testid="dc-refresh"><RefreshCw size={14}/> {loadingServer ? "Checking…" : "Refresh"}</button>
        <button type="button" className="primary-action" onClick={() => void copy({ kind: "full" })} data-testid="dc-copy-full"><Copy size={14}/> Copy full diagnostic report</button>
      </div>
    </header>
    <nav className="dc-tabs" aria-label="Developer Console sections">
      {CONSOLE_SECTIONS.map(({ id, label, icon: Icon }) => <button key={id} type="button" aria-current={section === id ? "page" : undefined} className={section === id ? "active" : ""} onClick={() => go(id)}>
        <Icon size={15}/><span>{label}</span>{id === "errors" && activeErrors > 0 && <em aria-label={activeErrors + " active"}>{activeErrors}</em>}</button>)}
    </nav>
    {!settings.liveMonitoring && <p className="dc-note" role="note">Live monitoring is off: this view changes only when you press Refresh.</p>}
    {snapshot.persistence !== "saved" && snapshot.persistence !== "pending" && snapshot.persistence !== "loading" && <p className="dc-note" role="status">Diagnostics storage: {snapshot.persistence}. Recording continues for this page.</p>}
    <section className="dc-body" aria-label={CONSOLE_SECTIONS.find(item => item.id === section)!.label}>
      {section === "monitor" && <Monitor rows={health} counts={overall.counts} startedAt={snapshot.startedAt} onInspect={id => go(id === "canvas-connection" || id === "canvas-auth" || id === "encryption" || id === "worker" || id === "database" || id === "network" || id === "deployment" ? "connections" : id === "errors" ? "errors" : "events")}/>}
      {section === "events" && <EventsView events={snapshot.state.events} selected={selected} setSelected={setSelected} trace={traceFilter} setTrace={setTraceFilter} onCopySelected={() => void copy({ kind: "events", ids: [...selected] })}/>}
      {section === "connections" && <Connections events={snapshot.state.events} server={server} bridge={bridge} health={health} online={provider.online}
        canSync={Boolean(provider.bridge?.available && provider.bridge.status.state === "connected")} syncing={provider.syncing !== null}
        onSync={() => void provider.refresh("manual").then(() => refreshServer())} onCopyCanvas={() => void copy({ kind: "canvas" })} onTrace={trace => { setTraceFilter(trace); go("events"); }}/>}
      {section === "errors" && <ErrorCenter errors={snapshot.state.errors} onCopy={fingerprint => void copy({ kind: "error", fingerprint })} onTrace={trace => { setTraceFilter(trace); go("events"); }}/>}
      {section === "settings" && <SettingsView settings={settings} persistence={snapshot.persistence} count={snapshot.state.events.length}/>}
      {section === "export" && <ExportView report={report} reportRef={reportRef} selectedCount={selected.size} onCopy={scope => void copy(scope)} onDownload={() => report && downloadText(report.text, "northstar-" + report.reportId + ".md", "text/markdown")}/>}
    </section>
  </div>;
}

/* ---- 1. System Monitor ------------------------------------------------------------------------------------------- */
function Monitor({ rows, counts, startedAt, onInspect }: { rows: HealthRow[]; counts: Record<HealthRow["state"], number>; startedAt: string; onInspect: (id: HealthRow["id"]) => void }) {
  return <>
    <p className="dc-summary" data-testid="dc-counts">{counts.healthy} healthy · {counts.degraded} degraded · {counts.unavailable} unavailable · {counts["not-verified"]} not verified · {counts.disabled} disabled · recording since {time(startedAt)}</p>
    <div className="dc-grid">
      {rows.map(row => <button type="button" key={row.id} className={"dc-card dc-card-" + row.state} onClick={() => onInspect(row.id)} data-testid={"dc-row-" + row.id} data-state={row.state}>
        <span className="dc-card-top"><b>{row.label}</b><Pill state={row.state}/></span>
        <span className="dc-card-detail">{row.detail}</span>
        <small>{row.source} · {row.observedAt ? time(row.observedAt) : "not observed"}</small>
      </button>)}
    </div>
  </>;
}

/* ---- 2. Diagnostic Console --------------------------------------------------------------------------------------- */
function EventsView({ events, selected, setSelected, trace, setTrace, onCopySelected }: { events: DiagnosticEvent[]; selected: Set<string>; setSelected: (next: Set<string>) => void; trace: string | null; setTrace: (trace: string | null) => void; onCopySelected: () => void }) {
  const [search, setSearch] = useState("");
  const [minimum, setMinimum] = useState<DiagnosticSeverity>("debug");
  const [subsystem, setSubsystem] = useState<DiagnosticSubsystem | "">("");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [limit, setLimit] = useState(100);
  const filtered = useMemo(() => filterEvents(events, {
    search, severities: DIAGNOSTIC_SEVERITIES.slice(DIAGNOSTIC_SEVERITIES.indexOf(minimum)), subsystems: subsystem ? [subsystem] : [],
    from: fromDate ? new Date(fromDate + "T00:00:00").toISOString() : null, to: toDate ? new Date(toDate + "T23:59:59.999").toISOString() : null, trace,
  }), [events, search, minimum, subsystem, fromDate, toDate, trace]);
  const toggle = (id: string) => { const next = new Set(selected); if (next.has(id)) next.delete(id); else next.add(id); setSelected(next); };
  return <>
    <div className="dc-filters" role="search">
      <label className="dc-field dc-search">Search<input type="search" value={search} onChange={event => setSearch(event.target.value)} placeholder="Message, code, trace…" data-testid="dc-search"/></label>
      <label className="dc-field">Severity at least<select value={minimum} onChange={event => setMinimum(event.target.value as DiagnosticSeverity)} data-testid="dc-severity">{DIAGNOSTIC_SEVERITIES.map(item => <option key={item} value={item}>{item}</option>)}</select></label>
      <label className="dc-field">Subsystem<select value={subsystem} onChange={event => setSubsystem(event.target.value as DiagnosticSubsystem | "")} data-testid="dc-subsystem"><option value="">All</option>{DIAGNOSTIC_SUBSYSTEMS.map(item => <option key={item} value={item}>{SUBSYSTEM_LABELS[item]}</option>)}</select></label>
      <label className="dc-field">From<input type="date" value={fromDate} onChange={event => setFromDate(event.target.value)}/></label>
      <label className="dc-field">To<input type="date" value={toDate} onChange={event => setToDate(event.target.value)}/></label>
    </div>
    <div className="dc-toolbar">
      <span data-testid="dc-event-count">{filtered.length} of {events.length} events</span>
      {trace && <button type="button" className="dc-chip" onClick={() => setTrace(null)}>trace {trace} ✕</button>}
      <span className="dc-spacer"/>
      {selected.size > 0 && <button type="button" className="quiet-action" onClick={() => setSelected(new Set())}>Clear selection</button>}
      <button type="button" className="quiet-action" disabled={!filtered.length} onClick={() => setSelected(new Set(filtered.slice(0, limit).map(event => event.id)))}>Select shown</button>
      <button type="button" className="primary-action" disabled={!selected.size} onClick={onCopySelected} data-testid="dc-copy-selected"><Copy size={14}/> Copy selected ({selected.size})</button>
    </div>
    {!events.length ? <p className="dc-empty">No events recorded yet. Events appear as NORTHSTAR starts, navigates, talks to its server and synchronizes. Verbosity and switches are in Developer Settings.</p>
      : !filtered.length ? <p className="dc-empty">No event matches these filters.</p>
      : <ol className="dc-events" data-testid="dc-events">
        {filtered.slice(0, limit).map(event => <li key={event.id} className={"dc-event dc-event-" + event.severity}>
          <details>
            <summary>
              <input type="checkbox" aria-label="Select event" checked={selected.has(event.id)} onChange={() => toggle(event.id)} onClick={click => click.stopPropagation()}/>
              <Severity severity={event.severity}/><time>{time(event.at)}</time><span className="dc-sub">{SUBSYSTEM_LABELS[event.subsystem]}</span>
              <span className="dc-msg">{event.message}</span>{typeof event.durationMs === "number" && <span className="dc-ms">{event.durationMs} ms</span>}
            </summary>
            <dl className="dc-kv">
              <dt>Code</dt><dd>{event.code}</dd><dt>Outcome</dt><dd>{event.outcome ?? "—"}</dd><dt>Source</dt><dd>{event.source}</dd>
              <dt>Trace</dt><dd>{event.trace ? <button type="button" className="dc-link" onClick={() => setTrace(event.trace)}>{event.trace}</button> : "—"}</dd>
              {Object.entries(event.context).map(([key, value]) => <ContextRow key={key} name={key} value={value}/>)}
            </dl>
          </details>
        </li>)}
      </ol>}
    {filtered.length > limit && <button type="button" className="quiet-action dc-more" onClick={() => setLimit(limit + 100)}>Show 100 more</button>}
  </>;
}
function ContextRow({ name, value }: { name: string; value: SafeValue }): ReactNode {
  return <><dt>{name}</dt><dd>{text(value)}</dd></>;
}

/* ---- 3. Connection Inspector ------------------------------------------------------------------------------------- */
interface CanvasStep { at: string; trace: string | null; stage: string; resource: string; status: string; classification: string; detail: string; durationMs: number | null; ok: boolean }

function canvasSteps(events: DiagnosticEvent[]): CanvasStep[] {
  return events.filter(event => event.code === "canvas.request").sort((a, b) => (a.at < b.at ? 1 : -1)).slice(0, 60).map(event => {
    const c = event.context;
    const classification = String(c.classification ?? "unknown");
    return {
      at: event.at, trace: event.trace, stage: String(c.stage ?? "—"), resource: String(c.resource ?? "—"), status: c.status === null || c.status === undefined ? "no answer" : String(c.status),
      classification: CANVAS_CLASSIFICATION_LABELS[classification as CanvasClassification] ?? classification,
      detail: [c.mediaType ? "type " + String(c.mediaType) : c.contentType ? "type " + String(c.contentType) : null, c.edge && c.edge !== "none" ? "edge " + String(c.edge) : null, c.ray ? "ray " + String(c.ray) : null,
        c.mitigated ? "challenge" : null, c.canvasHeaders === true ? "Canvas headers present" : c.canvasHeaders === false ? "no Canvas headers" : null, c.canvasError ? "Canvas error: " + String(c.canvasError) : null,
        c.pageTitle ? "page “" + String(c.pageTitle) + "”" : null, c.userAgentSent ? "User-Agent: " + String(c.userAgentSent) : null].filter(Boolean).join(" · "),
      durationMs: event.durationMs, ok: event.outcome === "success",
    };
  });
}

/** Server audit rows of Canvas requests, parsed from their safe key:value detail. */
function serverCanvasRows(server: ServerObservation): Array<Record<string, string>> {
  if (server.kind !== "ok" || !Array.isArray(server.snapshot.events)) return [];
  return server.snapshot.events.map(obj).filter((row): row is Record<string, SafeValue> => Boolean(row) && String(row!.event) === "canvas-request").slice(0, 30).map(row => {
    const fields: Record<string, string> = { at: String(row.at ?? ""), outcome: String(row.outcome ?? "") };
    for (const pair of String(row.detail ?? "").split(" ")) { const index = pair.indexOf(":"); if (index > 0) fields[pair.slice(0, index)] = pair.slice(index + 1); }
    return fields;
  });
}


function Connections({ events, server, bridge, health, online, canSync, syncing, onSync, onCopyCanvas, onTrace }: {
  events: DiagnosticEvent[]; server: ServerObservation; bridge: BridgeObservation | null; health: HealthRow[]; online: boolean; canSync: boolean; syncing: boolean;
  onSync: () => void; onCopyCanvas: () => void; onTrace: (trace: string) => void;
}) {
  const steps = canvasSteps(events);
  const failure = events.filter(event => event.code === "canvas.request" && event.outcome !== "success").sort((a, b) => (a.at < b.at ? 1 : -1))[0];
  const attribution = failure ? { layer: likelyLayer(failure), next: suggestedStep(failure) } : null;
  const snap = server.kind === "ok" ? server.snapshot : null;
  const canvas = snap ? obj(snap.canvas) : null;
  const database = snap ? obj(snap.database) : null;
  const deployment = snap ? obj(snap.deployment) : null;
  const signIn = snap ? obj(snap.signIn) : null;
  const encryption = canvas ? obj(canvas.encryption) : null;
  const rowOf = (id: HealthRow["id"]) => health.find(row => row.id === id)!;
  const apiEvents = events.filter(event => event.code === "api.request" || event.subsystem === "network").sort((a, b) => (a.at < b.at ? 1 : -1)).slice(0, 25);
  const serverRows = serverCanvasRows(server);
  const lastConnect = events.filter(event => event.code === "canvas.connect").sort((a, b) => (a.at < b.at ? 1 : -1))[0];
  const migrations = Array.isArray(database?.migrations) ? database!.migrations.map(item => obj(item)).filter(Boolean) as Record<string, SafeValue>[] : [];
  const serverNote = server.kind === "failed" ? "Server snapshot: " + server.reason + (server.reason === "owner-sign-in" ? " — sign in on the Canvas page, then Refresh." : "") : server.kind === "not-requested" ? "Server snapshot not requested yet." : null;

  return <div className="dc-connections">
    <article className="panel dc-panel" data-testid="dc-canvas">
      <header><b>Canvas</b><Pill state={rowOf("canvas-auth").state}/></header>
      <dl className="dc-kv">
        <dt>Institution</dt><dd>{canvas ? text(canvas.tenantHost) : "—"}</dd>
        <dt>Server mode</dt><dd>{canvas ? (canvas.available === false ? "off (" + text(canvas.reason) + ")" : text(canvas.mode) + " · " + text(canvas.authMode)) : bridge ? (bridge.available ? bridge.mode + " · " + bridge.authMode : "status unavailable: " + bridge.reason) : "—"}</dd>
        <dt>Token</dt><dd data-testid="dc-token-state">{canvas ? (canvas.credentialState === "none" ? "Not saved" : canvas.credentialState === "not-applicable" ? "Not used (OAuth mode)" : "Saved encrypted · " + text(canvas.credentialState)) : bridge?.credentialState ? bridge.credentialState : "Not observed"} <small>(never shown)</small></dd>
        {canvas && canvas.credentialSavedAt !== null && canvas.credentialSavedAt !== undefined && <><dt>Saved / checked</dt><dd>{time(String(canvas.credentialSavedAt))} / {time(String(canvas.credentialValidatedAt))}</dd></>}
        <dt>Profile</dt><dd>{canvas ? text(canvas.credentialProfile) : "—"}</dd>
        <dt>Authorization gate</dt><dd>{canvas ? (obj(canvas.gate)?.open === true ? "open" : "closed: " + text(obj(canvas.gate)?.reason)) : "—"}</dd>
        <dt>Resources allowed</dt><dd>{canvas ? text(canvas.enabledResources) + " of 12 read-only (GET)" : "—"}</dd>
        <dt>User-Agent policy</dt><dd>{canvas ? text(canvas.userAgentPolicy) : "—"}</dd>
        <dt>Last connection check</dt><dd>{lastConnect ? lastConnect.message + " · " + time(lastConnect.at) : "None on this device"}</dd>
      </dl>
      {attribution && failure && <div className="dc-attribution" role="note" data-testid="dc-attribution"><b>Latest failure: {attribution.layer}</b><span>{failure.message}</span><span>Next step: {attribution.next}</span>{failure.trace && <button type="button" className="dc-link" onClick={() => onTrace(failure.trace!)}>All events of trace {failure.trace}</button>}</div>}
      <div className="dc-actions">
        <button type="button" className="primary-action" disabled={!canSync || syncing || !online} onClick={onSync} data-testid="dc-canvas-test">{syncing ? "Synchronizing…" : "Run a read-only Canvas check"}</button>
        <NavLink className="quiet-action" to="/integrations/canvas">Canvas page (enter or replace the token)</NavLink>
        <button type="button" className="quiet-action" onClick={onCopyCanvas} data-testid="dc-copy-canvas"><Copy size={14}/> Copy Canvas report</button>
      </div>
      {!canSync && <p className="dc-hint">The read-only check runs a normal synchronization with the saved token (GET requests to the 12 approved resources only). It needs a saved, connected token. To check a new token, enter it on the Canvas page: each step of that check appears below.</p>}
      <h4>Request timeline (this device)</h4>
      {!steps.length ? <p className="dc-empty">No Canvas request has been observed on this device yet.</p> : <div className="dc-table-wrap"><table className="dc-table" data-testid="dc-canvas-timeline">
        <thead><tr><th>Time</th><th>Stage</th><th>Resource</th><th>Method</th><th>Status</th><th>Classification</th><th>ms</th><th>Evidence</th><th>Trace</th></tr></thead>
        <tbody>{steps.map((step, index) => <tr key={index} className={step.ok ? "" : "dc-bad"}><td>{time(step.at)}</td><td>{step.stage}</td><td>{step.resource}</td><td>GET</td><td>{step.status}</td><td>{step.classification}</td><td>{step.durationMs ?? "—"}</td><td>{step.detail || "—"}</td>
          <td>{step.trace ? <button type="button" className="dc-link" onClick={() => onTrace(step.trace!)}>{step.trace.slice(0, 8)}</button> : "—"}</td></tr>)}</tbody>
      </table></div>}
      <h4>Recorded on the server</h4>
      {!serverRows.length ? <p className="dc-empty">{serverNote ?? "The server has no Canvas request records in its recent log."}</p> : <div className="dc-table-wrap"><table className="dc-table" data-testid="dc-server-canvas">
        <thead><tr><th>Time</th><th>Stage</th><th>Resource</th><th>Status</th><th>Outcome</th><th>Type</th><th>Edge</th><th>Ray</th><th>Canvas headers</th><th>UA</th><th>ms</th></tr></thead>
        <tbody>{serverRows.map((row, index) => <tr key={index} className={row.outcome === "ok" ? "" : "dc-bad"}><td>{time(row.at)}</td><td>{row.stage}</td><td>{row.resource}</td><td>{row.status}</td><td>{row.outcome}</td><td>{row.ct}</td><td>{row.edge}</td><td>{row.ray}</td><td>{row.canvas}</td><td>{row.ua}</td><td>{row.ms}</td></tr>)}</tbody>
      </table></div>}
    </article>

    <article className="panel dc-panel" data-testid="dc-worker">
      <header><b>NORTHSTAR server (Cloudflare Worker)</b><Pill state={rowOf("worker").state}/></header>
      <dl className="dc-kv">
        <dt>Worker</dt><dd>{snap ? text(snap.worker) : "—"}</dd><dt>Version</dt><dd>{snap ? text(snap.version) : "—"}</dd><dt>Environment</dt><dd>{snap ? text(snap.environment) : "—"}</dd>
        <dt>Deployment</dt><dd>{deployment ? text(deployment.versionId) + (deployment.timestamp ? " · " + text(deployment.timestamp) : "") : "not reported"}</dd>
        <dt>Response time</dt><dd>{server.kind === "ok" ? server.durationMs + " ms" : "—"}</dd>
        <dt>Owner sign-in</dt><dd>{signIn ? "signed in " + time(String(signIn.createdAt)) + " · expires " + time(String(signIn.expiresAt)) + (signIn.reauthenticatedRecently === true ? " · recent (may save a token)" : " · not recent (saving a token needs a fresh sign-in)") : "—"}</dd>
        <dt>Observed</dt><dd>{server.kind === "not-requested" ? "—" : time(server.at)}</dd>
      </dl>
      {serverNote && <p className="dc-hint">{serverNote}</p>}
    </article>

    <article className="panel dc-panel" data-testid="dc-database">
      <header><b>Database (D1)</b><Pill state={rowOf("database").state}/></header>
      <dl className="dc-kv">
        <dt>Reachable</dt><dd>{database ? (database.reachable === true ? "yes" : "no — " + text(database.error)) : "not observed"}</dd>
        <dt>Round trip</dt><dd>{database && database.roundTripMs !== null ? text(database.roundTripMs) + " ms" : "—"}</dd>
        <dt>Migrations</dt><dd>{migrations.length ? migrations.map(item => text(item.name)).join(", ") : database ? "not readable" : "—"}</dd>
      </dl>
      <p className="dc-hint">The console only reads the migration list; it never applies a migration.</p>
    </article>

    <article className="panel dc-panel" data-testid="dc-encryption">
      <header><b>Credential encryption</b><Pill state={rowOf("encryption").state}/></header>
      <dl className="dc-kv">
        <dt>Self-test</dt><dd>{encryption ? (encryption.ready === true ? "passed (AES-256-GCM)" : "failed or no key") : bridge?.encryptionReady === true ? "passed" : bridge?.encryptionReady === false ? "failed" : "not observed"}</dd>
        <dt>Key generation</dt><dd>{encryption ? text(encryption.keyGeneration) : bridge?.keyGeneration ?? "—"}</dd>
        <dt>Previous key kept</dt><dd>{encryption ? (encryption.previousKey === true ? "yes (rotation)" : "no") : "—"}</dd>
        <dt>Saved token's key</dt><dd>{canvas ? text(canvas.credentialKeyGeneration) : "—"}</dd>
      </dl>
      <p className="dc-hint">Keys never leave the server; only the self-test result and generation numbers are shown.</p>
    </article>

    <article className="panel dc-panel" data-testid="dc-network">
      <header><b>Network and application API</b><Pill state={rowOf("network").state}/></header>
      <p className="dc-hint">{rowOf("network").detail}</p>
      {!apiEvents.length ? <p className="dc-empty">No request recorded yet (API requests are recorded at the Standard and Detailed verbosity).</p> : <div className="dc-table-wrap"><table className="dc-table" data-testid="dc-api">
        <thead><tr><th>Time</th><th>Request</th><th>Status</th><th>ms</th><th>Outcome</th><th>Trace</th></tr></thead>
        <tbody>{apiEvents.map(event => <tr key={event.id} className={event.outcome === "failure" ? "dc-bad" : ""}><td>{time(event.at)}</td><td>{text(event.context.method)} {text(event.context.endpoint)}</td><td>{text(event.context.status)}</td><td>{event.durationMs ?? "—"}</td><td>{event.outcome}</td>
          <td>{event.trace ? <button type="button" className="dc-link" onClick={() => onTrace(event.trace!)}>{event.trace.slice(0, 8)}</button> : "—"}</td></tr>)}</tbody>
      </table></div>}
    </article>
  </div>;
}

/* ---- 4. Error Center --------------------------------------------------------------------------------------------- */
const ERROR_VIEWS: Array<{ id: ErrorView | "all"; label: string }> = [
  { id: "active", label: "Active" }, { id: "acknowledged", label: "Acknowledged" }, { id: "dismissed", label: "Dismissed" }, { id: "recovered", label: "Recovered" }, { id: "all", label: "All history" },
];

function ErrorCenter({ errors, onCopy, onTrace }: { errors: ErrorGroup[]; onCopy: (fingerprint: string) => void; onTrace: (trace: string) => void }) {
  const [view, setView] = useState<ErrorView | "all">("active");
  const shown = errors.filter(group => view === "all" || errorViewOf(group) === view).sort((a, b) => (a.lastAt < b.lastAt ? 1 : -1));
  const count = (id: ErrorView | "all") => errors.filter(group => id === "all" || errorViewOf(group) === id).length;
  return <>
    <div className="dc-segment" role="group" aria-label="Error view">{ERROR_VIEWS.map(item => <button key={item.id} type="button" aria-pressed={view === item.id} onClick={() => setView(item.id)}>{item.label} <em>{count(item.id)}</em></button>)}</div>
    <p className="dc-hint">Acknowledge or dismiss only changes how an error is listed: the problem is still unresolved until NORTHSTAR observes the same operation succeed (then it moves to Recovered). A new occurrence brings it back to Active.</p>
    {!shown.length ? <p className="dc-empty" data-testid="dc-errors-empty">{view === "active" ? "No active errors." : "Nothing here."}</p> : <ul className="dc-errors" data-testid="dc-errors">
      {shown.map(group => { const state = errorViewOf(group); return <li key={group.fingerprint} className={"panel dc-error dc-error-" + state} data-testid="dc-error" data-view={state}>
        <header><Severity severity={group.severity}/><b>{group.title}</b><span className="dc-chip">{state === "dismissed" || state === "acknowledged" ? state + " · unresolved" : state}</span></header>
        <dl className="dc-kv">
          <dt>Subsystem</dt><dd>{SUBSYSTEM_LABELS[group.subsystem]} · {group.code}</dd>
          <dt>Occurrences</dt><dd>{group.count} · first {time(group.firstAt)} · last {time(group.lastAt)}</dd>
          {group.recoveredAt && <><dt>Recovered</dt><dd>{time(group.recoveredAt)}</dd></>}
          <dt>Likely layer</dt><dd>{group.layer}</dd>
          <dt>Next step</dt><dd>{group.suggestion}</dd>
          {group.traces.length > 0 && <><dt>Traces</dt><dd className="dc-traces">{group.traces.slice(-5).map(trace => <button key={trace} type="button" className="dc-link" onClick={() => onTrace(trace)}>{trace}</button>)}</dd></>}
        </dl>
        <div className="dc-actions">
          {state === "active" && <button type="button" className="quiet-action" onClick={() => hub.acknowledge(group.fingerprint)}>Acknowledge</button>}
          {(state === "active" || state === "acknowledged") && <button type="button" className="quiet-action" onClick={() => hub.dismiss(group.fingerprint)}>Dismiss</button>}
          <button type="button" className="quiet-action" onClick={() => onCopy(group.fingerprint)} data-testid="dc-copy-error"><Copy size={14}/> Copy error report</button>
        </div>
      </li>; })}
    </ul>}
  </>;
}

/* ---- 5. Developer Settings --------------------------------------------------------------------------------------- */
function SettingsView({ settings, persistence, count }: { settings: DeveloperSettings; persistence: string; count: number }) {
  const set = (patch: Partial<DeveloperSettings>) => hub.setSettings({ ...settings, ...patch });
  const toggle = (key: "liveMonitoring" | "canvasDiagnostics" | "networkDiagnostics" | "syncDiagnostics" | "performanceMonitoring" | "exportIncludeServer", label: string, help: string) =>
    <label className="dc-toggle"><input type="checkbox" checked={settings[key]} onChange={event => set({ [key]: event.target.checked } as Partial<DeveloperSettings>)} data-testid={"dc-set-" + key}/><span><b>{label}</b><small>{help}</small></span></label>;
  return <div className="dc-settings">
    <article className="panel dc-panel">
      <header><b>Diagnostic verbosity</b></header>
      <div className="dc-segment" role="radiogroup" aria-label="Verbosity">{(["basic", "standard", "detailed"] as const).map(level => <button key={level} type="button" role="radio" aria-checked={settings.verbosity === level} aria-pressed={settings.verbosity === level} onClick={() => set({ verbosity: level })} data-testid={"dc-verbosity-" + level}>{level[0].toUpperCase() + level.slice(1)}</button>)}</div>
      <p className="dc-hint">Basic records warnings and errors. Standard adds normal operations (requests, synchronizations, start-up). Detailed adds navigation and timing details. Every level is sanitized the same way: detail never includes a token, key, cookie or course content.</p>
    </article>
    <article className="panel dc-panel">
      <header><b>Monitoring</b></header>
      {toggle("liveMonitoring", "Live monitoring", "Updates this console as events arrive and re-reads the server every 30 s while it is open. Off: the view changes only on Refresh.")}
      {toggle("canvasDiagnostics", "Canvas diagnostics", "Records Canvas connection checks and each request's classification (status, content type, edge, which User-Agent was sent).")}
      {toggle("networkDiagnostics", "Network diagnostics", "Records each request to the NORTHSTAR server and connectivity changes.")}
      {toggle("syncDiagnostics", "Synchronization diagnostics", "Records when synchronizations start and finish, with counts.")}
      {toggle("performanceMonitoring", "Performance monitoring", "Records start-up timing, slow requests and unresponsive moments.")}
      <p className="dc-hint">Errors, critical events and security events are always recorded. These switches never turn off the server's security audit, sign-in protections or the app's own error handling.</p>
    </article>
    <article className="panel dc-panel">
      <header><b>History and export</b></header>
      <label className="dc-field">Keep events for<select value={settings.retentionDays} onChange={event => set({ retentionDays: Number(event.target.value) as DeveloperSettings["retentionDays"] })} data-testid="dc-set-retention">{[1, 7, 30].map(days => <option key={days} value={days}>{days} day{days > 1 ? "s" : ""}</option>)}</select></label>
      <label className="dc-field">Keep at most<select value={settings.maxEvents} onChange={event => set({ maxEvents: Number(event.target.value) as DeveloperSettings["maxEvents"] })} data-testid="dc-set-max">{[250, 500, 1000].map(value => <option key={value} value={value}>{value} events</option>)}</select></label>
      <label className="dc-field">Events in a full report<select value={settings.exportEventLimit} onChange={event => set({ exportEventLimit: Number(event.target.value) as DeveloperSettings["exportEventLimit"] })}>{[50, 200, 500].map(value => <option key={value} value={value}>{value}</option>)}</select></label>
      {toggle("exportIncludeServer", "Include the server snapshot in reports", "Adds the server's state and its recent safe audit records (needs the owner sign-in).")}
      <p className="dc-hint">{count} event(s) stored on this device · {persistence}. The history is stored only in this browser.</p>
      <button type="button" className="quiet-action dc-danger" onClick={() => { if (window.confirm("Clear this device's diagnostic history? Your academic data is not affected.")) { hub.clear(); recordDiagnosticEvent({ severity: "info", subsystem: "app", code: "diagnostics.cleared", outcome: "success", message: "Diagnostic history cleared" }); } }} data-testid="dc-clear">Clear diagnostic history</button>
    </article>
  </div>;
}

/* ---- 6. Diagnostic Export ---------------------------------------------------------------------------------------- */
function ExportView({ report, reportRef, selectedCount, onCopy, onDownload }: {
  report: { title: string; text: string; copied: "yes" | "failed" | null; reportId: string } | null; reportRef: RefObject<HTMLTextAreaElement | null>; selectedCount: number;
  onCopy: (scope: ReportScope) => void; onDownload: () => void;
}) {
  const [subsystem, setSubsystem] = useState<DiagnosticSubsystem>("canvas-auth");
  return <div className="dc-export">
    <article className="panel dc-panel dc-export-main">
      <ShieldCheck size={22}/>
      <div><b>Copy full diagnostic report</b><small>One sanitized report with version, device, server, database, Canvas timeline, encryption readiness, PWA state, performance, settings and recent warnings and errors. Ready to paste into a chat or a GitHub issue. It never contains a token, key, cookie, authorization value, passphrase or course content.</small></div>
      <button type="button" className="primary-action" onClick={() => onCopy({ kind: "full" })} data-testid="dc-export-full"><Copy size={14}/> Copy full diagnostic report</button>
    </article>
    <div className="dc-export-grid">
      <button type="button" className="panel dc-export-option" onClick={() => onCopy({ kind: "canvas" })} data-testid="dc-export-canvas"><Activity size={16}/><b>Canvas report</b><small>Connection state, request timeline, classifications and Canvas errors.</small></button>
      <div className="panel dc-export-option"><Network size={16}/><b>Subsystem report</b>
        <select value={subsystem} onChange={event => setSubsystem(event.target.value as DiagnosticSubsystem)} aria-label="Subsystem" data-testid="dc-export-subsystem">{DIAGNOSTIC_SUBSYSTEMS.map(item => <option key={item} value={item}>{SUBSYSTEM_LABELS[item]}</option>)}</select>
        <button type="button" className="quiet-action" onClick={() => onCopy({ kind: "subsystem", subsystem })}><Copy size={14}/> Copy</button></div>
      <div className="panel dc-export-option"><ListFilter size={16}/><b>Selected events</b><small>{selectedCount ? selectedCount + " selected in the Diagnostic Console." : "Select events in the Diagnostic Console first."}</small></div>
      <div className="panel dc-export-option"><AlertTriangle size={16}/><b>Error report</b><small>Use “Copy error report” on an error in the Error Center.</small></div>
    </div>
    {report && <article className="panel dc-panel" data-testid="dc-report">
      <header><b>{report.title}</b><span className={"dc-chip" + (report.copied === "failed" ? " dc-warn" : "")} role="status" data-testid="dc-copy-status">{report.copied === "yes" ? "Copied · " + report.reportId : "Not copied: select the text below and copy it"}</span></header>
      {report.copied === "failed" && <p className="dc-hint" role="alert">The browser did not allow NORTHSTAR to use the clipboard. The report is selected below: use Copy from the menu (or ⌘C), or download it.</p>}
      <textarea ref={reportRef} readOnly value={report.text} rows={14} aria-label="Sanitized diagnostic report" data-testid="dc-report-text"/>
      <div className="dc-actions"><button type="button" className="quiet-action" onClick={() => { reportRef.current?.focus(); reportRef.current?.select(); }}>Select all</button><button type="button" className="quiet-action" onClick={onDownload}><Download size={14}/> Download</button></div>
    </article>}
  </div>;
}

/** The dashboard quick-access entry: compact, with the active error count. */
export function DiagnosticsShortcut() {
  const snapshot = useSyncExternalStore(subscribe, read, read);
  const active = snapshot.state.errors.filter(group => errorViewOf(group) === "active").length;
  return <NavLink className={"dc-shortcut" + (active ? " has-errors" : "")} to="/settings/developer?from=dashboard" data-testid="dashboard-diagnostics" aria-label={"Developer Console" + (active ? ", " + active + " active error" + (active > 1 ? "s" : "") : "")}>
    <Gauge size={13} aria-hidden="true"/>Diagnostics{active > 0 && <em>{active}</em>}</NavLink>;
}
