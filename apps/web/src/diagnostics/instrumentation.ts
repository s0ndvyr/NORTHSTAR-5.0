import { recordDiagnosticEvent, diagnostics } from "../domain/diagnostic-hub";
import { BUILD_INFO } from "../domain/build-info";

/**
 * NORTHSTAR 5.0.5.7 browser instrumentation: start-up timing, uncaught errors, connectivity changes, the service
 * worker's lifecycle and long main-thread tasks. Installed once from main.tsx. It records observations only (sanitized by
 * the hub), never page content, and it never throws into the app.
 */
let installed = false;

/** A route as diagnostics name it: the first segment, with identifiers replaced (no course or assignment ids). */
export function routeTemplate(pathname: string): string {
  const parts = pathname.split("/").filter(Boolean);
  if (!parts.length) return "/";
  return "/" + parts.map((part, index) => (index === 0 || /^(canvas|developer|new|edit|overview|work|calendar|grades|materials|notes)$/.test(part) ? part : ":id")).join("/");
}

const short = (file: unknown) => (typeof file === "string" ? file.replace(/^.*\//, "").replace(/\?.*$/, "").slice(0, 80) : null);

export function installInstrumentation(): void {
  if (installed || typeof window === "undefined") return;
  installed = true;
  try {
    const hub = diagnostics();
    // Start-up: the page's own navigation timing.
    const recordStart = () => {
      const entry = performance.getEntriesByType?.("navigation")[0] as PerformanceNavigationTiming | undefined;
      const ready = Math.round(performance.now());
      recordDiagnosticEvent({
        severity: ready > 4000 ? "warning" : "info", subsystem: "app", code: "app.start", outcome: "success", durationMs: ready,
        message: "NORTHSTAR " + BUILD_INFO.version + " started (" + (entry?.type ?? "navigate") + ") in " + ready + " ms",
        context: {
          navigationType: entry?.type ?? null, domContentLoadedMs: entry ? Math.round(entry.domContentLoadedEventEnd) : null, transferKiB: entry && entry.transferSize ? Math.round(entry.transferSize / 1024) : null,
          serviceWorkerControlled: Boolean(navigator.serviceWorker?.controller), standalone: window.matchMedia?.("(display-mode: standalone)").matches ?? null,
          diagnosticsStorage: hub.snapshot().persistence,
        },
      });
      if (hub.snapshot().settings.performanceMonitoring && entry) recordDiagnosticEvent({
        severity: "debug", subsystem: "performance", code: "perf.navigation", outcome: "success", durationMs: Math.round(entry.duration || ready),
        message: "Page load timing", context: { responseStartMs: Math.round(entry.responseStart), domInteractiveMs: Math.round(entry.domInteractive), loadEventMs: Math.round(entry.loadEventEnd) },
      });
    };
    requestAnimationFrame(() => requestAnimationFrame(recordStart));

    // Uncaught errors and rejected promises (the message only, sanitized; never a stack with page content).
    window.addEventListener("error", event => {
      if (!(event instanceof ErrorEvent)) return;
      recordDiagnosticEvent({ severity: "error", subsystem: "app", code: "app.uncaught-error", outcome: "failure", message: "Unexpected error: " + (event.message || "unknown"),
        context: { file: short(event.filename), line: event.lineno || null, column: event.colno || null, errorName: event.error instanceof Error ? event.error.name : null } });
    });
    window.addEventListener("unhandledrejection", event => {
      const reason = event.reason;
      recordDiagnosticEvent({ severity: "error", subsystem: "app", code: "app.unhandled-rejection", outcome: "failure",
        message: "Unhandled failure: " + (reason instanceof Error ? reason.message : typeof reason === "string" ? reason : "unknown"), context: { errorName: reason instanceof Error ? reason.name : typeof reason } });
    });

    // Connectivity.
    window.addEventListener("offline", () => recordDiagnosticEvent({ severity: "warning", subsystem: "network", code: "network.offline", outcome: "failure", recoveryKey: "network:online", message: "The device went offline" }));
    window.addEventListener("online", () => recordDiagnosticEvent({ severity: "info", subsystem: "network", code: "network.online", outcome: "success", recoveryKey: "network:online", message: "The device is back online" }));

    // Service worker lifecycle.
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.addEventListener("controllerchange", () => recordDiagnosticEvent({ severity: "info", subsystem: "pwa", code: "pwa.controller-changed", outcome: "success", message: "A new service worker took control of the page" }));
    }

    // Long main-thread tasks (where the browser reports them; Safari does not), at most one event per 30 s.
    if (typeof PerformanceObserver !== "undefined" && PerformanceObserver.supportedEntryTypes?.includes("longtask")) {
      let lastLongTask = 0;
      let skipped = 0;
      new PerformanceObserver(list => {
        if (!diagnostics().snapshot().settings.performanceMonitoring) return;
        for (const entry of list.getEntries()) {
          if (entry.duration < 200) continue;
          if (Date.now() - lastLongTask < 30_000) { skipped += 1; continue; }
          lastLongTask = Date.now();
          recordDiagnosticEvent({ severity: "warning", subsystem: "performance", code: "perf.long-task", outcome: "partial", durationMs: Math.round(entry.duration), message: "The page was unresponsive for " + Math.round(entry.duration) + " ms", context: { skippedSinceLast: skipped } });
          skipped = 0;
        }
      }).observe({ type: "longtask", buffered: true });
    }

    // Write pending history when the page is hidden (iPad app switch, Safari tab close).
    document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden") diagnostics().flush(); });
    window.addEventListener("pagehide", () => diagnostics().flush());
  } catch { /* diagnostics never stop the app */ }
}

/** Records the service worker registration outcome (main.tsx registers it). */
export function recordServiceWorkerRegistration(result: { ok: true; scope: string; waiting: boolean } | { ok: false; reason: string }): void {
  recordDiagnosticEvent(result.ok
    ? { severity: "info", subsystem: "pwa", code: "pwa.registered", outcome: "success", recoveryKey: "pwa:register", message: "Service worker registered" + (result.waiting ? "; a newer version is waiting" : ""), context: { scope: result.scope, waiting: result.waiting } }
    : { severity: "error", subsystem: "pwa", code: "pwa.register-failed", outcome: "failure", recoveryKey: "pwa:register", message: "The service worker could not be registered: " + result.reason });
}
