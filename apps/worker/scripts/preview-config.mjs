#!/usr/bin/env node
// NORTHSTAR 5.0.5.7 preview deployment (owner decision D-5057-02): builds and checks the configuration of the SEPARATE
// preview Worker northstar-preview from the committed production configuration (wrangler.jsonc), so the preview runs
// exactly the qualified code and Canvas settings, but never touches northstar-505 or its database.
//
//   node scripts/preview-config.mjs <preview D1 database id>   writes wrangler.preview.generated.jsonc (not committed)
//
// It refuses: the production Worker name, the production database (name or id), the production address, any route or
// custom domain, any extra binding, any AI switch, and the Canvas values the production guard would refuse. It reads
// and writes configuration only; it never contacts Cloudflare. Used by .github/workflows/northstar-preview-deploy.yml.
import { appendFileSync, readFileSync, writeFileSync } from "node:fs";
import { APPROVED, parseJsonc, stageDProblems, stageAProblems, canvasAuthOf, credentialKeyGenerationOf } from "./deploy-guard.mjs";

export const PREVIEW = Object.freeze({
  name: "northstar-preview",
  databaseName: "northstar-preview",
  publicOrigin: "https://northstar-preview.s0ndvyr.workers.dev",
  environment: "preview",
  file: "wrangler.preview.generated.jsonc",
});

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** The preview configuration derived from the production one: only name, database, address and environment differ. */
export function previewConfigOf(production, databaseId) {
  const config = structuredClone(production);
  delete config.$schema;
  config.name = PREVIEW.name;
  config.d1_databases = (production.d1_databases ?? []).map(db => ({ ...db, database_name: PREVIEW.databaseName, database_id: databaseId }));
  config.vars = { ...(production.vars ?? {}), NORTHSTAR_ENVIRONMENT: PREVIEW.environment, NORTHSTAR_PUBLIC_ORIGIN: PREVIEW.publicOrigin };
  return config;
}

/** Everything that stops a preview deployment. The Canvas and structure rules are the production guard's own. */
export function previewProblems(config) {
  const problems = [];
  const expect = (ok, message) => { if (!ok) problems.push(message); };
  expect(config.name === PREVIEW.name, `Worker name must be ${PREVIEW.name} (found ${JSON.stringify(config.name)})`);
  expect(config.name !== APPROVED.name, "the preview must never deploy the production Worker " + APPROVED.name);
  const dbs = config.d1_databases ?? [];
  expect(dbs.length === 1 && dbs[0].binding === "DB" && dbs[0].database_name === PREVIEW.databaseName, `exactly one D1 binding DB -> ${PREVIEW.databaseName} is allowed`);
  const id = String(dbs[0]?.database_id ?? "");
  expect(UUID.test(id), "the preview database id must be a D1 database id");
  expect(id !== APPROVED.databaseId && dbs[0]?.database_name !== APPROVED.databaseName, "the preview must never use the production database " + APPROVED.databaseName);
  expect(config.vars?.NORTHSTAR_ENVIRONMENT === PREVIEW.environment, `NORTHSTAR_ENVIRONMENT must be "${PREVIEW.environment}"`);
  expect(config.vars?.NORTHSTAR_PUBLIC_ORIGIN === PREVIEW.publicOrigin, `NORTHSTAR_PUBLIC_ORIGIN must be ${PREVIEW.publicOrigin}`);
  // The same structure, AI and Canvas rules as production, checked on the production-shaped equivalent.
  const asProduction = {
    ...config, name: APPROVED.name,
    d1_databases: dbs.map(db => ({ ...db, database_name: APPROVED.databaseName, database_id: APPROVED.databaseId })),
    vars: { ...config.vars, NORTHSTAR_ENVIRONMENT: "production", NORTHSTAR_PUBLIC_ORIGIN: APPROVED.publicOrigin },
  };
  const mode = config.vars?.NORTHSTAR_BFF_MODE;
  problems.push(...(mode === "canvas" ? stageDProblems(asProduction) : mode === "off" ? stageAProblems(asProduction) : ["NORTHSTAR_BFF_MODE must be \"off\" or \"canvas\""]));
  return problems;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const databaseId = String(process.argv[2] ?? "").trim();
  const production = parseJsonc(readFileSync(new URL("../wrangler.jsonc", import.meta.url), "utf8"));
  const config = previewConfigOf(production, databaseId);
  const problems = previewProblems(config);
  if (problems.length) {
    for (const problem of problems) console.log(`::error title=Preview deployment refused (configuration)::${problem}`);
    process.exitCode = 1;
  } else {
    writeFileSync(new URL("../" + PREVIEW.file, import.meta.url), JSON.stringify(config, null, 2) + "\n");
    const auth = canvasAuthOf(config);
    const stage = config.vars.NORTHSTAR_BFF_MODE === "canvas" ? "D" : "A";
    if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `stage=${stage}\ncanvas_auth=${auth}\ncredential_key=${auth === "personal-token" ? "NORTHSTAR_CREDENTIAL_KEY_G" + credentialKeyGenerationOf(config) : ""}\nconfig=${PREVIEW.file}\n`);
    console.log(`Preview target confirmed: Worker ${PREVIEW.name}, its own D1 database ${PREVIEW.databaseName}, ${PREVIEW.publicOrigin}; Stage ${stage}${auth ? " (" + auth + ")" : ""}; production (${APPROVED.name}) is not touched.`);
  }
}
