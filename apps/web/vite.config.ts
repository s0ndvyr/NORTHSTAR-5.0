import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { injectCspMeta, northstarCspDirectives, serializeCsp } from "./src/domain/content-security-policy";
import { resolveBuildIdentity } from "./src/domain/build-info";
import { northstarBffPlugin } from "./server/vite-plugin";
import { forwardedOrigin, parseDevBackend } from "./server/dev-backend";
import { BFF_BASE_PATH } from "./src/domain/bff-contract";
import { VITE_CHUNK_WARNING_KB } from "./scripts/bundle-budget.mjs";
import { assertAppVersion } from "./scripts/app-version.mjs";
import { WORLD_IDS } from "./src/domain/worlds";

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

/**
 * 5.0.6.8 (D-5068-02): Theme World stylesheets load on demand (src/features/appearance/world-styles.ts). Each built world
 * file is listed in index.html with an inert rel, so browsers never fetch it until it is chosen, while the service
 * worker (public/sw.js), which precaches and pins every stylesheet index.html names, keeps all worlds available offline.
 */
function northstarOnDemandAssets(): Plugin {
  const worldFile = new RegExp("^assets/(" + WORLD_IDS.join("|") + ")-[A-Za-z0-9_-]+\\.css$");
  return {
    name: "northstar-on-demand-assets",
    apply: "build",
    transformIndexHtml: {
      order: "post",
      handler: (html, context) => {
        const bundle = context.bundle ?? {};
        const links = Object.keys(bundle).sort().flatMap(fileName => {
          const world = worldFile.exec(fileName)?.[1];
          return world ? [`<link rel="x-northstar-world" data-world="${world}" href="/${fileName}">`] : [];
        });
        // 5.0.7 (D-507-02): screens loaded on demand. Every JavaScript chunk the entry does not load statically is listed
        // the same way, so the service worker precaches it and every screen opens offline.
        const firstLoad = new Set<string>();
        const visit = (fileName: string) => {
          const chunk = bundle[fileName];
          if (!chunk || chunk.type !== "chunk" || firstLoad.has(fileName)) return;
          firstLoad.add(fileName);
          for (const imported of chunk.imports) visit(imported);
        };
        for (const [fileName, chunk] of Object.entries(bundle)) if (chunk.type === "chunk" && chunk.isEntry) visit(fileName);
        const firstLoadCss = new Set([...firstLoad].flatMap(fileName => { const chunk = bundle[fileName]; return chunk.type === "chunk" ? [...(chunk.viteMetadata?.importedCss ?? [])] : []; }));
        for (const [fileName, chunk] of Object.entries(bundle).sort(([a], [b]) => a.localeCompare(b))) {
          if (chunk.type !== "chunk" || firstLoad.has(fileName)) continue;
          links.push(`<link rel="x-northstar-chunk" href="/${fileName}">`);
          // A screen's own stylesheet (loaded with it) is precached the same way.
          for (const css of chunk.viteMetadata?.importedCss ?? []) if (!firstLoadCss.has(css)) links.push(`<link rel="x-northstar-chunk" href="/${css}">`);
        }
        return links.length ? html.replace("</head>", "    " + links.join("\n    ") + "\n  </head>") : html;
      },
    },
  };
}

/**
 * Development backend (5.0.5.2, server/dev-backend.ts): with NORTHSTAR_DEV_BACKEND (set by `npm run dev:server`) the dev
 * server forwards the NORTHSTAR API path, and only that path, to the LOCAL Worker. Only a loopback address is accepted.
 */
function northstarDevBackend(): Plugin {
  const backend = parseDevBackend(process.env.NORTHSTAR_DEV_BACKEND);
  return {
    name: "northstar-dev-backend",
    apply: "serve",
    config() {
      if (!backend) return;
      if (process.env.NORTHSTAR_BFF) throw new Error("Set NORTHSTAR_BFF or NORTHSTAR_DEV_BACKEND, not both.");
      return {
        server: {
          // As on the deployed Worker: no CORS. Vite's development default would echo localhost origins.
          cors: false,
          proxy: {
            [BFF_BASE_PATH]: {
              target: backend.origin, changeOrigin: true, ws: false,
              configure: proxy => proxy.on("proxyReq", (proxyRequest, request) => {
                const origin = forwardedOrigin(request.headers, backend);
                if (origin) proxyRequest.setHeader("origin", origin);
              }),
            },
          },
        },
      };
    },
  };
}

export default defineConfig({
  // The BFF is mounted on dev/preview only when NORTHSTAR_BFF is set (server/vite-plugin.ts); builds never contain it.
  plugins: [react(), northstarCsp(), northstarOnDemandAssets(), northstarBffPlugin(process.env), northstarDevBackend()],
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
  // 5.0.5.7: module/toplevel mangling and three passes (the bundle is one ES module; measured about 6 KiB smaller raw).
  // 5.0.5.4: terser (Vite's supported alternative minifier) instead of the esbuild default: about 13 KiB smaller output
  // for the same code, which keeps the owner-approved bundle budget (scripts/bundle-budget.mjs) without raising it.
  build: { outDir: "dist", emptyOutDir: true, chunkSizeWarningLimit: VITE_CHUNK_WARNING_KB, minify: "terser", terserOptions: { module: true, toplevel: true, ecma: 2020, compress: { passes: 3, pure_getters: true, unsafe_arrows: true }, format: { comments: false } } },
});
