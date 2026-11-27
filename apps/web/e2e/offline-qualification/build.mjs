import { createRequire } from "node:module"; import fs from "node:fs"; import path from "node:path";
const require = createRequire((process.env.TOOLS_NODE_MODULES || "/opt/npm-tools/node_modules") + "/"); const esbuild = require("esbuild");
const APP = process.argv[2]; const OUT = path.resolve("dist"); const SH = path.resolve("shims");
fs.rmSync(OUT, { recursive: true, force: true }); fs.cpSync(path.join(APP, "public"), OUT, { recursive: true });
const alias = { "react-router-dom": SH + "/react-router-dom.tsx", "framer-motion": SH + "/framer-motion.tsx", "lucide-react": SH + "/lucide-react.ts" };
const base = (fs.readFileSync(path.join(APP, "vite.config.ts"), "utf8").match(/base:\s*"([^"]*)"/) || [, "/"])[1];
const r = await esbuild.build({ entryPoints: { app: path.join(APP, "src/main.tsx") }, bundle: true, format: "esm", splitting: false, outdir: path.join(OUT, "assets"), entryNames: "[name]-[hash]", minify: true, sourcemap: false, target: "es2022", jsx: "automatic", alias, nodePaths: [process.env.TOOLS_NODE_MODULES || "/opt/npm-tools/node_modules"], external: ["https://*"], define: { "import.meta.env.PROD": "true", "import.meta.env.DEV": "false", "import.meta.env.BASE_URL": JSON.stringify(base), "import.meta.env.MODE": '"production"', "process.env.NODE_ENV": '"production"' }, metafile: true, logLevel: "warning" });
const outs = Object.keys(r.metafile.outputs).map(p => path.relative(OUT, p)); const js = outs.find(p => p.endsWith(".js")); const css = outs.find(p => p.endsWith(".css"));
let html = fs.readFileSync(path.join(APP, "index.html"), "utf8").replace('<script type="module" src="/src/main.tsx"></script>', `<script type="module" crossorigin src="${base}${js}"></script>`).replace("</head>", `  <link rel="stylesheet" crossorigin href="${base}${css}">\n  </head>`);
if (process.env.NORTHSTAR_CSP === "enforce") {
  // Same builder vite.config.ts uses; bundled on the fly because this script runs without TypeScript tooling.
  const tmp = path.resolve("csp-builder.mjs");
  await esbuild.build({ entryPoints: [path.join(APP, "src/domain/content-security-policy.ts")], bundle: true, format: "esm", outfile: tmp, logLevel: "warning" });
  const csp = await import(tmp + "?" + Date.now()); fs.rmSync(tmp);
  html = csp.injectCspMeta(html, csp.serializeCsp(csp.northstarCspDirectives()));
}
fs.writeFileSync(path.join(OUT, "index.html"), html); console.log("built base=" + base + " csp=" + (process.env.NORTHSTAR_CSP || "off"), js, css, fs.statSync(path.join(OUT, js)).size);
