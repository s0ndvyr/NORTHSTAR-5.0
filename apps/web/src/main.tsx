import React from "react";
import ReactDOM from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import App from "./App";
import { BUILD_INFO, serviceWorkerBuildId, shortCommit } from "./domain/build-info";
import "./tokens.css";
import "./styles.css";
import "./workspaces.css";
import "./workspaces-503.css";
import "./dashboard-504.css";

// Preview identity in the browser tab (Safari tab bar on iPad): never mistaken for production.
document.title = `NORTHSTAR ${BUILD_INFO.version} · Preview ${shortCommit(BUILD_INFO)}`;

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode><BrowserRouter><App /></BrowserRouter></React.StrictMode>,
);

if (import.meta.env.PROD && "serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    // A new URL per build makes each deployment a new worker (see public/sw.js).
    void navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js?v=${encodeURIComponent(serviceWorkerBuildId(BUILD_INFO))}`).catch(() => {
      // Offline support is progressive enhancement; the online app remains available.
    });
  });
}
