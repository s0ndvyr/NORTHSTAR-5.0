import { createRequire } from "node:module";
const require = createRequire((process.env.TOOLS_NODE_MODULES || "/opt/npm-tools/node_modules") + "/");
const esbuild = require("esbuild");
const common = { bundle: true, format: "iife", platform: "browser", target: "es2022", logLevel: "warning", nodePaths: [process.env.TOOLS_NODE_MODULES || "/opt/npm-tools/node_modules"], define: { "process.env.NODE_ENV": '"production"' } };
await esbuild.build({ ...common, entryPoints: ["domain-entry.ts"], globalName: "NS", outfile: "site/domain.js" });
await esbuild.build({ ...common, entryPoints: ["panel-entry.tsx"], jsx: "automatic", outfile: "site/panel.js" });
console.log("bundles built");
