import React from "react";
import ReactDOM from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import App from "./App";
import { BUILD_INFO, serviceWorkerBuildId, shortCommit } from "./domain/build-info";
import { installInstrumentation, recordServiceWorkerRegistration } from "./diagnostics/instrumentation";
import { DiagnosticErrorBoundary, NavigationRecorder } from "./diagnostics/DiagnosticErrorBoundary";
import { installMotion } from "./motion/motion-hooks";
import { loadAppearance } from "./domain/appearance-store";
import { loadWorldStylesWithin } from "./features/appearance/world-styles";
import "./tokens.css";
import "./styles.css";
import "./workspaces.css";
import "./workspaces-503.css";
import "./dashboard-504.css";
import "./developer-console.css";
import "./academic-563.css";
import "./dashboard-507.css";
import "./design.css";

// 5.0.5.7 Developer Console: start-up, error, connectivity and service-worker observations (sanitized, device-local).
installInstrumentation();
// 5.0.6.2 motion foundation: a sampled damped spring for --ns-ease-spring where CSS linear() exists.
installMotion();
// Theme World on <html> before the first paint, so the page behind the app never flashes the default world. A world
// other than Midnight is its own stylesheet (D-5068-02): the first render waits for it, but never more than 1.5 s.
const startWorld = loadAppearance().store.theme;
document.documentElement.dataset.theme = startWorld;

// Preview identity in the browser tab (Safari tab bar on iPad): never mistaken for production.
document.title = `NORTHSTAR ${BUILD_INFO.version} · Preview ${shortCommit(BUILD_INFO)}`;

void loadWorldStylesWithin(startWorld, 1500).then(() => ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode><BrowserRouter><NavigationRecorder /><DiagnosticErrorBoundary area="app" fallback={() => <div className="render-failure app-failure" role="alert"><h1>NORTHSTAR could not start this page.</h1><p>The problem was recorded without any of your data. Your saved data is unchanged.</p><button type="button" className="primary-action" onClick={() => window.location.reload()}>Reload NORTHSTAR</button> <a className="quiet-action" href="/settings/developer?section=errors">Open the Error Center</a></div>}><App /></DiagnosticErrorBoundary></BrowserRouter></React.StrictMode>,
));

if (import.meta.env.PROD && "serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    // A new URL per build makes each deployment a new worker (see public/sw.js).
    void navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js?v=${encodeURIComponent(serviceWorkerBuildId(BUILD_INFO))}`)
      .then(registration => recordServiceWorkerRegistration({ ok: true, scope: new URL(registration.scope).pathname, waiting: Boolean(registration.waiting) }))
      .catch((error: unknown) => {
        // Offline support is progressive enhancement; the online app remains available.
        recordServiceWorkerRegistration({ ok: false, reason: error instanceof Error ? error.name : "unknown" });
      });
  });
}
