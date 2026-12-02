import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { injectCspMeta, northstarCspDirectives, serializeCsp } from "./src/domain/content-security-policy";
import { resolveBuildIdentity } from "./src/domain/build-info";
import { northstarBffPlugin } from "./server/vite-plugin";
import { VITE_CHUNK_WARNING_KB } from "./scripts/bundle-budget.mjs";
import { assertAppVersion } from "./scripts/app-version.mjs";

/**
 * Preview identity (src/domain/build-info.ts). Read once when the build or the dev server starts: Cloudflare Pages and
 * GitHub Actions values first, then the Git checkout (a Codespace). Restart `npm run dev` after committing to refresh it.
 */
function git(args: string[]): string | undefined {
  try { return execFileSync("git", args, { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim(); } catch { return undefined; }
}
// The application version has ONE source: package.json "version" (docs/VERSIONING-POLICY.md). A malformed version stops
// the build; scripts/app-version.test.mjs stops qualification when it falls behind the phase or the code changed under it.
const northstarBuild = resolveBuildIdentity(
  assertAppVersion(JSON.parse(readFileSync(new URL("./package.json", import.meta.url), "utf8")).version),
  process.env,
  { commit: git(["rev-parse", "HEAD"]), branch: git(["rev-parse", "--abbrev-ref", "HEAD"]), dirty: (git(["status", "--porcelain"]) ?? "") !== "" },
  new Date().toISOString(),
);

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
  // The BFF is mounted on dev/preview only when NORTHSTAR_BFF is set (server/vite-plugin.ts); builds never contain it.
  plugins: [react(), northstarCsp(), northstarBffPlugin(process.env)],
  // Root base: BrowserRouter routes are absolute, so a relative base never supported sub-path hosting, and it made the
  // built index.html request ./assets/... from deep links such as /assignments/:id (blank page; SW registered at the wrong path).
  base: "/",
  // O-2 (src/domain/data-upgrade-gate.ts): the owner authorized the saved-data upgrade (D-502-01, 2026-12-02), so a normal
  // build may upgrade. NORTHSTAR_O2_GATE=closed makes a verification build that may not (automated qualification only);
  // NORTHSTAR_O2_GATE=qualification opens the gate without an authorization. Any other value is ignored.
  define: { __NORTHSTAR_BUILD__: JSON.stringify(northstarBuild), __NORTHSTAR_O2_GATE__: JSON.stringify(["closed", "qualification"].includes(process.env.NORTHSTAR_O2_GATE ?? "") ? process.env.NORTHSTAR_O2_GATE : "") },
  // GitHub Codespaces forwards ports through https://<codespace>-<port>.app.github.dev; Vite (>= 6.0.9) answers only
  // hosts it allows. The dev port is fixed so the forwarded URL the iPad guide names is always the right one.
  server: { port: 5173, strictPort: true, allowedHosts: [".app.github.dev"] },
  preview: { allowedHosts: [".app.github.dev"] },
  // Per-chunk warning aligned with the project JavaScript budget (scripts/bundle-budget.mjs): Vite warns only when one
  // chunk alone would exceed the whole approved budget; the qualification step checks the totals.
  build: { outDir: "dist", emptyOutDir: true, chunkSizeWarningLimit: VITE_CHUNK_WARNING_KB },
});
