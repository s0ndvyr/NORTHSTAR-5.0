#!/usr/bin/env node
// Pre-deployment guard (.github/workflows/northstar-505-deploy.yml): refuses to deploy unless apps/worker/wrangler.jsonc
// is the approved Stage A configuration of the approved target. It reads the configuration only.
//   - Worker name northstar-505; D1 database northstar-505 with the recorded id; workers.dev address only;
//   - no route, custom domain or other binding that could touch other Cloudflare infrastructure;
//   - Canvas off (no Canvas origin, client id, resources or NSX-027 record), no AI binding, no AI switch.
// A later stage changes these deliberately, with its own owner authorization, and this guard with it.
import { readFileSync } from "node:fs";

export const APPROVED = Object.freeze({
  name: "northstar-505",
  databaseName: "northstar-505",
  databaseId: "3bf7063f-3945-45c9-a9c9-d1e6c8c78968",
  publicOrigin: "https://northstar-505.s0ndvyr.workers.dev",
});

/** JSON with comments: removes // and /* *\/ comments outside strings, and trailing commas. */
export function parseJsonc(text) {
  let out = "", inString = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i], next = text[i + 1];
    if (inString) { out += c; if (c === "\\") { out += next; i++; } else if (c === "\"") inString = false; continue; }
    if (c === "\"") { inString = true; out += c; continue; }
    if (c === "/" && next === "/") { while (i < text.length && text[i] !== "\n") i++; out += "\n"; continue; }
    if (c === "/" && next === "*") { i += 2; while (i < text.length && !(text[i] === "*" && text[i + 1] === "/")) i++; i++; continue; }
    out += c;
  }
  return JSON.parse(out.replace(/,(\s*[}\]])/g, "$1"));
}

export function stageAProblems(config) {
  const problems = [];
  const expect = (ok, message) => { if (!ok) problems.push(message); };
  expect(config.name === APPROVED.name, `Worker name must be ${APPROVED.name} (found ${JSON.stringify(config.name)})`);
  expect(config.workers_dev === true, "workers_dev must be true (the approved address is the workers.dev one)");
  for (const key of ["route", "routes", "custom_domain"]) expect(config[key] === undefined, `"${key}" is not allowed: no route, domain or DNS change is authorized`);
  const allowed = new Set(["$schema", "name", "main", "compatibility_date", "compatibility_flags", "workers_dev", "preview_urls", "keep_vars", "assets", "d1_databases", "vars", "observability"]);
  for (const key of Object.keys(config)) expect(allowed.has(key), `"${key}" is not part of the approved Stage A configuration (no extra binding, route or service)`);
  const dbs = config.d1_databases ?? [];
  expect(dbs.length === 1 && dbs[0].binding === "DB" && dbs[0].database_name === APPROVED.databaseName && dbs[0].database_id === APPROVED.databaseId,
    `exactly one D1 binding DB -> ${APPROVED.databaseName} (${APPROVED.databaseId}) is allowed`);
  expect(config.assets?.binding === "ASSETS" && config.assets?.directory === "../web/dist", "assets must be the app build (../web/dist) bound as ASSETS");
  const vars = config.vars ?? {};
  expect(vars.NORTHSTAR_BFF_MODE === "off", "NORTHSTAR_BFF_MODE must be \"off\" (Canvas stays off in Stage A)");
  expect(vars.NORTHSTAR_PUBLIC_ORIGIN === APPROVED.publicOrigin, `NORTHSTAR_PUBLIC_ORIGIN must be ${APPROVED.publicOrigin}`);
  for (const name of ["NORTHSTAR_CANVAS_ORIGIN", "NORTHSTAR_CANVAS_CLIENT_ID", "NORTHSTAR_CANVAS_RESOURCES", "NORTHSTAR_CANVAS_AUTHORIZATION_RECORD",
    "NORTHSTAR_AI_ZERO_SPEND_VERIFICATION", "NORTHSTAR_AI_MODEL", "NORTHSTAR_AI_DAILY_NEURON_CAP", "NORTHSTAR_AI_MODEL_TESTS_AUTHORIZATION"]) {
    expect(vars[name] === "", `${name} must be empty in Stage A`);
  }
  return problems;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const config = parseJsonc(readFileSync(new URL("../wrangler.jsonc", import.meta.url), "utf8"));
  const problems = stageAProblems(config);
  if (problems.length) {
    for (const problem of problems) console.log(`::error title=Deployment refused (configuration)::${problem}`);
    process.exitCode = 1;
  } else {
    console.log(`Deployment target confirmed: Worker ${config.name}, D1 ${APPROVED.databaseName}, ${APPROVED.publicOrigin}; Canvas off; no AI binding; no route or domain.`);
  }
}
