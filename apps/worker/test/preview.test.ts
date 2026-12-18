import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { APPROVED, parseJsonc } from "../scripts/deploy-guard.mjs";
import { PREVIEW, previewConfigOf, previewProblems } from "../scripts/preview-config.mjs";

// NORTHSTAR 5.0.5.7 (D-5057-02): the separate preview Worker. These tests only read files; nothing is deployed.
const production = parseJsonc(readFileSync(new URL("../wrangler.jsonc", import.meta.url), "utf8"));
const workflow = readFileSync(new URL("../../../.github/workflows/northstar-preview-deploy.yml", import.meta.url), "utf8");
const productionWorkflow = readFileSync(new URL("../../../.github/workflows/northstar-505-deploy.yml", import.meta.url), "utf8");
const PREVIEW_DB = "0a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d";

describe("preview configuration (scripts/preview-config.mjs)", () => {
  it("derives the preview from the committed configuration: only name, database, address and environment differ", () => {
    const config = previewConfigOf(production, PREVIEW_DB);
    expect(previewProblems(config)).toEqual([]);
    expect(config.name).toBe("northstar-preview");
    expect(config.d1_databases).toEqual([{ ...production.d1_databases[0], database_name: "northstar-preview", database_id: PREVIEW_DB }]);
    expect(config.vars.NORTHSTAR_ENVIRONMENT).toBe("preview");
    expect(config.vars.NORTHSTAR_PUBLIC_ORIGIN).toBe(PREVIEW.publicOrigin);
    for (const key of ["NORTHSTAR_BFF_MODE", "NORTHSTAR_CANVAS_ORIGIN", "NORTHSTAR_CANVAS_AUTH", "NORTHSTAR_CANVAS_AUTHORIZATION_RECORD", "NORTHSTAR_CANVAS_RESOURCES"]) expect(config.vars[key]).toBe(production.vars[key]);
    expect(config.main).toBe(production.main);
    expect(config.assets).toEqual(production.assets);
    // The committed production configuration is not modified.
    expect(production.name).toBe(APPROVED.name);
    expect(production.d1_databases[0].database_id).toBe(APPROVED.databaseId);
  });

  it("refuses the production Worker, database (by id or name) and address, and malformed ids", () => {
    const base = previewConfigOf(production, PREVIEW_DB);
    expect(previewProblems(previewConfigOf(production, APPROVED.databaseId)).join(" ")).toMatch(/never use the production database/);
    expect(previewProblems({ ...base, name: APPROVED.name }).join(" ")).toMatch(/never deploy the production Worker/);
    expect(previewProblems({ ...base, d1_databases: [{ ...base.d1_databases[0], database_name: APPROVED.databaseName }] }).length).toBeGreaterThan(0);
    expect(previewProblems({ ...base, vars: { ...base.vars, NORTHSTAR_PUBLIC_ORIGIN: APPROVED.publicOrigin } }).length).toBeGreaterThan(0);
    expect(previewProblems({ ...base, vars: { ...base.vars, NORTHSTAR_ENVIRONMENT: "production" } }).length).toBeGreaterThan(0);
    for (const id of ["", "not-an-id", "3BF7063F-3945-45C9-A9C9-D1E6C8C78968"]) expect(previewProblems(previewConfigOf(production, id)).length, id).toBeGreaterThan(0);
  });

  it("applies the production guard's own rules: no route, no extra binding, no AI switch, valid Canvas values", () => {
    const base = previewConfigOf(production, PREVIEW_DB);
    expect(previewProblems({ ...base, routes: ["example.com/*"] }).length).toBeGreaterThan(0);
    expect(previewProblems({ ...base, ai: { binding: "AI" } }).length).toBeGreaterThan(0);
    expect(previewProblems({ ...base, vars: { ...base.vars, NORTHSTAR_AI_MODEL: "x" } }).length).toBeGreaterThan(0);
    expect(previewProblems({ ...base, vars: { ...base.vars, NORTHSTAR_CANVAS_ORIGIN: "http://nnps.instructure.com" } }).length).toBeGreaterThan(0);
    expect(previewProblems({ ...base, vars: { ...base.vars, NORTHSTAR_CANVAS_RESOURCES: "courses,submit-assignment" } }).length).toBeGreaterThan(0);
  });
});

describe("preview workflow (.github/workflows/northstar-preview-deploy.yml)", () => {
  const deployJob = workflow.slice(workflow.indexOf("\n  deploy:"));
  it("deploys only after qualification and the owner's approval in the northstar-preview environment, from development branches", () => {
    expect(workflow).toMatch(/qualification:\n\s+name: Qualification\n\s+uses: \.\/\.github\/workflows\/northstar-web-qualification\.yml/);
    expect(deployJob).toMatch(/needs: \[qualification, approval-gate\]/);
    expect(deployJob).toMatch(/environment:\n\s+name: northstar-preview\n\s+url: https:\/\/northstar-preview\.s0ndvyr\.workers\.dev/);
    expect(deployJob).toMatch(/if: startsWith\(github\.ref, 'refs\/heads\/development\/'\)/);
    expect(workflow).toMatch(/required_reviewers/);
    expect(workflow).not.toMatch(/claude\/northstar-5-0-1-impl-re525z/);
  });

  it("5.0.6.5: an empty secret listing never replaces the session secret or the credential key of an existing preview database", () => {
    const step = workflow.slice(workflow.indexOf("name: Preview secrets"), workflow.indexOf("name: Owner sign-in"));
    expect(step).toMatch(/for attempt in 1 2 3 4/);
    expect(step).toMatch(/if \[ -z "\$names" \] && \[ "\$\{PREVIEW_DB_ACTION:-\}" != "created" \]; then/);
    expect(step.indexOf("exit 1")).toBeLessThan(step.indexOf('wanted="NORTHSTAR_BFF_SECRET"'));
    const owner = workflow.slice(workflow.indexOf("name: Owner sign-in"), workflow.indexOf("name: Live checks"));
    expect(owner).toMatch(/secret put NORTHSTAR_OWNER_PASSPHRASE_SET_AT/);
    expect(owner).not.toMatch(/echo "\$NORTHSTAR_OWNER_PASSPHRASE|echo "\$hash/); // neither the passphrase nor its hash is printed
  });

  it("never names the production Worker, database or address in a command, and every wrangler call uses the checked preview configuration", () => {
    const commands = workflow.split("\n").filter(line => !/^\s*#/.test(line) && !/^\s*echo /.test(line) && !/name:/.test(line));
    for (const line of commands) {
      expect(line, line).not.toContain(APPROVED.databaseId);
      expect(line, line).not.toMatch(/northstar-505\.s0ndvyr|-c wrangler\.jsonc|--name northstar-505/);
    }
    const wrangler = workflow.match(/wrangler [^\n|]+/g) ?? [];
    const allowed = [/^wrangler d1 list --json/, /^wrangler d1 create northstar-preview/, /^wrangler d1 migrations (apply|list) DB --remote -c "\$CONFIG"/,
      /^wrangler deploy -c "\$CONFIG" --message /, /^wrangler secret list -c "\$CONFIG" --format json/, /^wrangler secret put "\$name" -c "\$CONFIG"/, /^wrangler secret put NORTHSTAR_OWNER_PASSPHRASE_SET_AT -c "\$CONFIG"\s*$/, /^wrangler secret put NORTHSTAR_OWNER_PASSPHRASE_HASH -c "\$CONFIG"/];
    expect(wrangler.length).toBeGreaterThanOrEqual(7);
    for (const call of wrangler) expect(allowed.some(pattern => pattern.test(call)), call).toBe(true);
    expect(workflow).not.toMatch(/d1 execute|wrangler delete|secret delete|d1 delete|d1 time-travel/);
    expect(deployJob.indexOf("scripts/preview-config.mjs")).toBeLessThan(deployJob.indexOf("migrations apply"));
    expect(deployJob.indexOf("migrations apply")).toBeLessThan(deployJob.indexOf("wrangler deploy"));
  });

  it("checks the live preview under its own name and shows that no other Worker (production included) changed", () => {
    expect(deployJob).toMatch(/NORTHSTAR_DEPLOY_TARGET: northstar-preview/);
    expect(deployJob).toContain("--worker northstar-preview");
    expect(deployJob).toContain("cf-workers-snapshot.mjs --compare");
  });

  it("the production workflow is unchanged in target: it never deploys the preview and the preview never deploys it", () => {
    expect(productionWorkflow).not.toMatch(/northstar-preview/);
    expect(productionWorkflow).toMatch(/name: northstar-505\n\s+url: https:\/\/northstar-505\.s0ndvyr\.workers\.dev/);
  });
});
