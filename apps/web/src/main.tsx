import React from "react";
import ReactDOM from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import App from "./App";
import { BUILD_INFO, shortCommit } from "./domain/build-info";
import "./tokens.css";
import "./styles.css";
import "./workspaces.css";

// Preview identity in the browser tab (Safari tab bar on iPad): never mistaken for production.
document.title = `NORTHSTAR ${BUILD_INFO.version} · Preview ${shortCommit(BUILD_INFO)}`;

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode><BrowserRouter><App /></BrowserRouter></React.StrictMode>,
);

if (import.meta.env.PROD && "serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    void navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`).catch(() => {
      // Offline support is progressive enhancement; the online app remains available.
    });
  });
}
