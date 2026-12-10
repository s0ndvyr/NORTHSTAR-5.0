#!/usr/bin/env node
// Pre-deployment guard (.github/workflows/northstar-505-deploy.yml): refuses to deploy unless apps/worker/wrangler.jsonc
// is an approved configuration of the approved target. It reads the configuration only. Both stages require:
//   - Worker name northstar-505; D1 database northstar-505 with the recorded id; workers.dev address only;
//   - no route, custom domain or other binding that could touch other Cloudflare infrastructure;
//   - no AI binding and no AI switch ($0 AI policy).
// Stage A (NORTHSTAR_BFF_MODE "off"): Canvas off; no Canvas origin, client id, resources or NSX-027 record.
// Stage D (NORTHSTAR_BFF_MODE "canvas", 5.0.5.3): the read-only Canvas connection, accepted ONLY when every institutional
//   value is present and well-formed: an https Canvas origin without path, a numeric developer-key client id, the NSX-027
//   written-authorization reference, and known read-only resources. The client secret is never in this file: the deploy
//   workflow copies it from the GitHub environment secret NORTHSTAR_CANVAS_CLIENT_SECRET (standard input only).
// Canvas authentication (5.0.5.4): NORTHSTAR_CANVAS_AUTH "" / "oauth" (developer key, as above) or "personal-token"
//   (owner decision D-5054-01): then the client id must be EMPTY (no developer key is used), and the workflow creates the
//   encryption-key secret NORTHSTAR_CREDENTIAL_KEY_G<n> if missing (n = NORTHSTAR_CREDENTIAL_KEY_GENERATION, default 1).
//   The NSX-027 record, the https origin and the read-only resources are required exactly as for OAuth.
// The committed configuration is Stage A. Moving to Stage D is the owner's change, made only after NSX-027 is recorded.
// On GitHub Actions the stage is written to the step output `stage` (A or D).
import { appendFileSync, readFileSync } from "node:fs";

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

/** The read-only Canvas resources (must equal PROVIDER_RESOURCES in apps/web/src/domain/canvas-resources.ts; tested). */
export const CANVAS_RESOURCES = Object.freeze(["profile", "courses", "enrollments", "assignment-groups", "assignments", "submissions", "modules", "module-items", "pages", "page-body", "files", "calendar-events"]);
const AI_VARS = ["NORTHSTAR_AI_ZERO_SPEND_VERIFICATION", "NORTHSTAR_AI_MODEL", "NORTHSTAR_AI_DAILY_NEURON_CAP", "NORTHSTAR_AI_MODEL_TESTS_AUTHORIZATION"];
const CANVAS_VARS = ["NORTHSTAR_CANVAS_ORIGIN", "NORTHSTAR_CANVAS_CLIENT_ID", "NORTHSTAR_CANVAS_RESOURCES", "NORTHSTAR_CANVAS_AUTHORIZATION_RECORD", "NORTHSTAR_CANVAS_AUTH", "NORTHSTAR_CREDENTIAL_KEY_GENERATION"];

const vars_ok = config => config.vars?.NORTHSTAR_ENVIRONMENT === undefined || config.vars.NORTHSTAR_ENVIRONMENT === "production";

/** Target, bindings and AI checks shared by every stage. */
function structureProblems(config, stage) {
  const problems = [];
  const expect = (ok, message) => { if (!ok) problems.push(message); };
  expect(config.name === APPROVED.name, `Worker name must be ${APPROVED.name} (found ${JSON.stringify(config.name)})`);
  expect(config.workers_dev === true, "workers_dev must be true (the approved address is the workers.dev one)");
  for (const key of ["route", "routes", "custom_domain"]) expect(config[key] === undefined, `"${key}" is not allowed: no route, domain or DNS change is authorized`);
  const allowed = new Set(["$schema", "name", "main", "compatibility_date", "compatibility_flags", "workers_dev", "preview_urls", "keep_vars", "assets", "d1_databases", "vars", "observability", "version_metadata"]);
  for (const key of Object.keys(config)) expect(allowed.has(key), `"${key}" is not part of the approved Stage ${stage} configuration (no extra binding, route or service)`);
  // 5.0.5.7: the read-only version metadata binding (deployment identity for the Developer Console) is the only extra binding.
  expect(config.version_metadata === undefined || (Object.keys(config.version_metadata).length === 1 && config.version_metadata.binding === "CF_VERSION_METADATA"),
    "version_metadata may only bind CF_VERSION_METADATA");
  expect(vars_ok(config), "NORTHSTAR_ENVIRONMENT must be \"production\" in the deployed configuration");
  const dbs = config.d1_databases ?? [];
  expect(dbs.length === 1 && dbs[0].binding === "DB" && dbs[0].database_name === APPROVED.databaseName && dbs[0].database_id === APPROVED.databaseId,
    `exactly one D1 binding DB -> ${APPROVED.databaseName} (${APPROVED.databaseId}) is allowed`);
  expect(config.assets?.binding === "ASSETS" && config.assets?.directory === "../web/dist", "assets must be the app build (../web/dist) bound as ASSETS");
  const vars = config.vars ?? {};
  expect(vars.NORTHSTAR_PUBLIC_ORIGIN === APPROVED.publicOrigin, `NORTHSTAR_PUBLIC_ORIGIN must be ${APPROVED.publicOrigin}`);
  for (const name of AI_VARS) expect(vars[name] === "", `${name} must be empty (no AI switch; $0 AI policy)`);
  return problems;
}

export function stageAProblems(config) {
  const problems = structureProblems(config, "A");
  const vars = config.vars ?? {};
  if (vars.NORTHSTAR_BFF_MODE !== "off") problems.push("NORTHSTAR_BFF_MODE must be \"off\" (Canvas stays off in Stage A)");
  for (const name of CANVAS_VARS) if (vars[name] !== "") problems.push(`${name} must be empty in Stage A`);
  return problems;
}

/** Stage D: the read-only Canvas connection, only with every institutional value present and well-formed (5.0.5.3). */
export function stageDProblems(config) {
  const problems = structureProblems(config, "D");
  const expect = (ok, message) => { if (!ok) problems.push(message); };
  const vars = config.vars ?? {};
  expect(vars.NORTHSTAR_BFF_MODE === "canvas", "NORTHSTAR_BFF_MODE must be \"canvas\" in Stage D");
  const origin = String(vars.NORTHSTAR_CANVAS_ORIGIN ?? "");
  expect(/^https:\/\/[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(origin), "NORTHSTAR_CANVAS_ORIGIN must be the school's Canvas address: https://, lower case, no path, port or trailing slash");
  expect(origin !== APPROVED.publicOrigin && !origin.endsWith(".workers.dev"), "NORTHSTAR_CANVAS_ORIGIN must be the school's Canvas, not a Worker");
  const auth = String(vars.NORTHSTAR_CANVAS_AUTH ?? "");
  expect(auth === "" || auth === "oauth" || auth === "personal-token", "NORTHSTAR_CANVAS_AUTH must be empty, \"oauth\" or \"personal-token\"");
  if (auth === "personal-token") {
    expect(String(vars.NORTHSTAR_CANVAS_CLIENT_ID ?? "") === "", "NORTHSTAR_CANVAS_CLIENT_ID must be empty with personal-token authentication (no developer key is used)");
  } else {
    expect(/^[0-9]{1,24}$/.test(String(vars.NORTHSTAR_CANVAS_CLIENT_ID ?? "")), "NORTHSTAR_CANVAS_CLIENT_ID must be the developer key's numeric Client ID (it is not the secret Key)");
  }
  expect(/^([1-9][0-9]?)?$/.test(String(vars.NORTHSTAR_CREDENTIAL_KEY_GENERATION ?? "")), "NORTHSTAR_CREDENTIAL_KEY_GENERATION must be empty or 1-99");
  const record = String(vars.NORTHSTAR_CANVAS_AUTHORIZATION_RECORD ?? "");
  expect(/^[A-Za-z0-9 ._:#/-]{3,120}$/.test(record) && record.includes("NSX-027"), "NORTHSTAR_CANVAS_AUTHORIZATION_RECORD must be the NSX-027 written-authorization reference (it must contain \"NSX-027\")");
  const resources = String(vars.NORTHSTAR_CANVAS_RESOURCES ?? "").split(",").map(item => item.trim()).filter(Boolean);
  for (const item of resources) expect(CANVAS_RESOURCES.includes(item), `NORTHSTAR_CANVAS_RESOURCES: "${item}" is not one of the read-only Canvas resources`);
  return problems;
}

/** "oauth" or "personal-token" for Stage D; "" otherwise. */
export function canvasAuthOf(config) {
  if (config.vars?.NORTHSTAR_BFF_MODE !== "canvas") return "";
  return config.vars?.NORTHSTAR_CANVAS_AUTH === "personal-token" ? "personal-token" : "oauth";
}

/** The personal-token key generation the deployment uses (default 1). */
export function credentialKeyGenerationOf(config) {
  return Number(config.vars?.NORTHSTAR_CREDENTIAL_KEY_GENERATION || "1");
}

/** The stage the configuration asks for, and what stops it. */
export function configurationProblems(config) {
  const mode = config.vars?.NORTHSTAR_BFF_MODE;
  if (mode === "canvas") return { stage: "D", problems: stageDProblems(config) };
  if (mode === "off") return { stage: "A", problems: stageAProblems(config) };
  return { stage: "?", problems: [`NORTHSTAR_BFF_MODE must be "off" (Stage A) or "canvas" (Stage D); found ${JSON.stringify(mode)}`] };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const config = parseJsonc(readFileSync(new URL("../wrangler.jsonc", import.meta.url), "utf8"));
  const { stage, problems } = configurationProblems(config);
  if (problems.length) {
    for (const problem of problems) console.log(`::error title=Deployment refused (configuration)::${problem}`);
    process.exitCode = 1;
  } else {
    const auth = canvasAuthOf(config);
    if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `stage=${stage}\ncanvas_auth=${auth}\ncredential_key=${auth === "personal-token" ? "NORTHSTAR_CREDENTIAL_KEY_G" + credentialKeyGenerationOf(config) : ""}\n`);
    const canvas = stage === "D" ? `Stage D: Canvas read-only at ${new URL(config.vars.NORTHSTAR_CANVAS_ORIGIN).host} (${config.vars.NORTHSTAR_CANVAS_AUTHORIZATION_RECORD}), ${auth === "personal-token" ? "personal access token (encrypted on the server)" : "developer key (OAuth)"}` : "Stage A: Canvas off";
    console.log(`Deployment target confirmed: Worker ${config.name}, D1 ${APPROVED.databaseName}, ${APPROVED.publicOrigin}; ${canvas}; no AI binding; no route or domain.`);
  }
}
