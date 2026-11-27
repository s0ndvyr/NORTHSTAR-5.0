import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import { injectCspMeta, northstarCspDirectives, serializeCsp } from "./src/domain/content-security-policy";

/**
 * Build-only, opt-in CSP (NSX-025, CSP-SECURITY-ASSESSMENT.md section 6). Never applied to `vite dev` (React Refresh needs
 * an inline preamble) and not applied to the default production build until a CI job with NORTHSTAR_CSP=enforce is green.
 */
function northstarCsp(): Plugin {
  return {
    name: "northstar-csp",
    apply: "build",
    transformIndexHtml: html => (process.env.NORTHSTAR_CSP === "enforce" ? injectCspMeta(html, serializeCsp(northstarCspDirectives())) : html),
  };
}

export default defineConfig({
  plugins: [react(), northstarCsp()],
  // Root base: BrowserRouter routes are absolute, so a relative base never supported sub-path hosting, and it made the
  // built index.html request ./assets/... from deep links such as /assignments/:id (blank page; SW registered at the wrong path).
  base: "/",
  build: { outDir: "dist", emptyOutDir: true, chunkSizeWarningLimit: 650 },
});
