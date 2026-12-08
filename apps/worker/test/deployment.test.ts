import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { APPROVED, CANVAS_RESOURCES, configurationProblems, parseJsonc, stageAProblems, stageDProblems } from "../scripts/deploy-guard.mjs";

// The GitHub Actions deployment path (5.0.5 iPad-first workflow, docs/5.0.5/IPAD-FIRST-WORKFLOW-5.0.5.md). These tests
// read the committed files only; nothing here contacts Cloudflare or GitHub.
const read = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");
const deployWorkflow = read("../../../.github/workflows/northstar-505-deploy.yml");
const qualificationWorkflow = read("../../../.github/workflows/northstar-web-qualification.yml");
const config = parseJsonc(read("../wrangler.jsonc")) as Record<string, unknown>;

describe("pre-deployment guard (scripts/deploy-guard.mjs)", () => {
  it("accepts the committed Stage A configuration of northstar-505", () => {
    expect(stageAProblems(config)).toEqual([]);
    expect(config.name).toBe(APPROVED.name);
  });
  it("refuses another Worker, a route or domain, an extra binding, an AI binding and any Canvas or AI switch", () => {
    const variant = (change: (c: Record<string, any>) => void) => { const c = structuredClone(config) as Record<string, any>; change(c); return stageAProblems(c); };
    expect(variant(c => { c.name = "northstar-bridge"; })).not.toEqual([]);
    expect(variant(c => { c.routes = [{ pattern: "example.com/*" }]; })).not.toEqual([]);
    expect(variant(c => { c.ai = { binding: "AI" }; })).not.toEqual([]);
    expect(variant(c => { c.kv_namespaces = [{ binding: "KV", id: "x" }]; })).not.toEqual([]);
    expect(variant(c => { c.d1_databases[0].database_id = "00000000-0000-0000-0000-000000000000"; })).not.toEqual([]);
    expect(variant(c => { c.workers_dev = false; })).not.toEqual([]);
    expect(variant(c => { c.vars.NORTHSTAR_BFF_MODE = "canvas"; })).not.toEqual([]);
    expect(variant(c => { c.vars.NORTHSTAR_CANVAS_ORIGIN = "https://school.instructure.com"; })).not.toEqual([]);
    expect(variant(c => { c.vars.NORTHSTAR_AI_ZERO_SPEND_VERIFICATION = "Z-1..Z-6"; })).not.toEqual([]);
    expect(variant(c => { c.vars.NORTHSTAR_AI_MODEL = "@cf/some/model"; })).not.toEqual([]);
  });
  it("the committed configuration is Stage A: Canvas stays off until the owner records NSX-027", () => {
    expect(configurationProblems(config)).toEqual({ stage: "A", problems: [] });
  });
  it("reads JSON with comments without breaking URLs inside strings", () => {
    expect(parseJsonc('{ // note\n "a": "https://x.example/y", /* block */ "b": [1,], }')).toEqual({ a: "https://x.example/y", b: [1] });
  });
});

describe("Stage D guard: the read-only Canvas connection (5.0.5.3)", () => {
  const stageD = (change: (vars: Record<string, string>) => void = () => {}) => {
    const c = structuredClone(config) as Record<string, any>;
    Object.assign(c.vars, { NORTHSTAR_BFF_MODE: "canvas", NORTHSTAR_CANVAS_ORIGIN: "https://school.instructure.com", NORTHSTAR_CANVAS_CLIENT_ID: "170000000000123",
      NORTHSTAR_CANVAS_RESOURCES: "", NORTHSTAR_CANVAS_AUTHORIZATION_RECORD: "NSX-027 2026-12-15 registrar email" });
    change(c.vars);
    return c;
  };
  it("accepts a complete Stage D configuration, and only through the canvas mode", () => {
    expect(configurationProblems(stageD())).toEqual({ stage: "D", problems: [] });
    expect(stageDProblems(stageD(v => { v.NORTHSTAR_CANVAS_RESOURCES = "courses, assignments,submissions"; }))).toEqual([]);
    expect(stageAProblems(stageD())).not.toEqual([]);
    expect(configurationProblems(stageD(v => { v.NORTHSTAR_BFF_MODE = "simulated"; })).problems).not.toEqual([]);
  });
  it("refuses Stage D without every institutional value well-formed", () => {
    const refused = (change: (vars: Record<string, string>) => void) => expect(stageDProblems(stageD(change))).not.toEqual([]);
    refused(v => { v.NORTHSTAR_CANVAS_AUTHORIZATION_RECORD = ""; });
    refused(v => { v.NORTHSTAR_CANVAS_AUTHORIZATION_RECORD = "approved by me"; });
    refused(v => { v.NORTHSTAR_CANVAS_ORIGIN = "http://school.instructure.com"; });
    refused(v => { v.NORTHSTAR_CANVAS_ORIGIN = "https://school.instructure.com/"; });
    refused(v => { v.NORTHSTAR_CANVAS_ORIGIN = "https://school.instructure.com/login"; });
    refused(v => { v.NORTHSTAR_CANVAS_ORIGIN = "https://School.Instructure.com"; });
    refused(v => { v.NORTHSTAR_CANVAS_ORIGIN = "https://northstar-505.s0ndvyr.workers.dev"; });
    refused(v => { v.NORTHSTAR_CANVAS_CLIENT_ID = ""; });
    refused(v => { v.NORTHSTAR_CANVAS_CLIENT_ID = "the-secret-key-by-mistake"; });
    refused(v => { v.NORTHSTAR_CANVAS_RESOURCES = "courses,quizzes"; });
    refused(v => { v.NORTHSTAR_CANVAS_RESOURCES = "discussion_topics"; });
    refused(v => { v.NORTHSTAR_AI_MODEL = "@cf/some/model"; });
    refused(v => { v.NORTHSTAR_PUBLIC_ORIGIN = "https://other.example"; });
  });
  it("Stage D keeps the target, database and no-route rules of Stage A", () => {
    const c = stageD(); c.routes = [{ pattern: "example.com/*" }];
    expect(stageDProblems(c)).not.toEqual([]);
    const d = stageD(); d.name = "northstar-bridge";
    expect(stageDProblems(d)).not.toEqual([]);
  });
  it("the guard's resource list is exactly the app's read-only resource list", () => {
    const source = read("../../web/src/domain/canvas-resources.ts");
    const list = source.slice(source.indexOf("export const PROVIDER_RESOURCES"));
    const body = list.slice(list.indexOf("= [") + 3);
    const names = [...body.slice(0, body.indexOf("]")).matchAll(/"([a-z-]+)"/g)].map(match => match[1]);
    expect(names).toHaveLength(12);
    expect([...CANVAS_RESOURCES]).toEqual(names);
  });
});

describe("deployment workflow (.github/workflows/northstar-505-deploy.yml)", () => {
  const deployJob = deployWorkflow.slice(deployWorkflow.indexOf("\n  deploy:"));
  it("deploys only after qualification and the owner-approval check, in the protected environment northstar-505", () => {
    expect(deployWorkflow).toMatch(/qualification:\n\s+name: Qualification\n\s+uses: \.\/\.github\/workflows\/northstar-web-qualification\.yml/);
    expect(deployJob).toMatch(/needs: \[qualification, approval-gate\]/);
    expect(deployJob).toMatch(/environment:\n\s+name: northstar-505\n\s+url: https:\/\/northstar-505\.s0ndvyr\.workers\.dev/);
    expect(deployWorkflow).toMatch(/protection_rules/);
    expect(deployWorkflow).toMatch(/required_reviewers/);
    expect(deployJob).toMatch(/if: github\.ref == 'refs\/heads\/claude\/northstar-5-0-1-impl-re525z'/);
    expect(deployJob).toMatch(/cancel-in-progress: false/);
  });
  it("runs only the approved Cloudflare operations: the database is read, never migrated, queried or deleted", () => {
    const wrangler = deployWorkflow.match(/wrangler [^\n|"]+/g) ?? [];
    const allowed = [/^wrangler d1 migrations list DB --remote( 2>&1)?\s*$/, /^wrangler deploy --message $/, /^wrangler secret list --format json\s*$/,
      /^wrangler secret put NORTHSTAR_BFF_SECRET\s*$/, /^wrangler secret put NORTHSTAR_OWNER_PASSPHRASE_HASH\s*$/, /^wrangler secret put NORTHSTAR_CANVAS_CLIENT_SECRET\s*$/];
    expect(wrangler.length).toBeGreaterThanOrEqual(5);
    for (const call of wrangler) expect(allowed.some(pattern => pattern.test(call)), call).toBe(true);
    expect(deployWorkflow).not.toMatch(/d1 execute|migrations apply[^\n]*--remote|wrangler delete|secret delete|--name\b/);
    expect(deployWorkflow).not.toMatch(/NORTHSTAR_AI_/);
  });
  it("the Canvas developer key secret is used only at Stage D, before the deployment, through standard input", () => {
    const step = deployWorkflow.slice(deployWorkflow.indexOf("- name: Canvas developer key secret"), deployWorkflow.indexOf("- name: Deploy the Worker"));
    expect(step).toMatch(/if: steps\.guard\.outputs\.stage == 'D'/);
    expect(step).toMatch(/CANVAS_KEY_SECRET: \$\{\{ secrets\.NORTHSTAR_CANVAS_CLIENT_SECRET \}\}/);
    expect(step).toMatch(/printf '%s' "\$CANVAS_KEY_SECRET" \| npx wrangler secret put NORTHSTAR_CANVAS_CLIENT_SECRET/);
    expect(step).not.toMatch(/echo[^\n]*\$CANVAS_KEY_SECRET/);
    // Outside that step the secret is never referenced.
    expect(deployWorkflow.replace(step, "")).not.toMatch(/NORTHSTAR_CANVAS_CLIENT_SECRET \}\}|CANVAS_KEY_SECRET/);
    expect(deployWorkflow.indexOf("- name: Canvas developer key secret")).toBeLessThan(deployWorkflow.indexOf("- name: Deploy the Worker"));
  });
  it("never prints a credential: secrets go to wrangler through standard input, and the guard and report scripts print no secret", () => {
    expect(deployWorkflow).not.toMatch(/echo[^\n]*\$\{?(CLOUDFLARE_API_TOKEN|NORTHSTAR_OWNER_PASSPHRASE)\b/);
    expect(deployWorkflow).toMatch(/::add-mask::\$hash/);
    expect(deployWorkflow).toMatch(/::add-mask::\$secret/);
    expect(deployWorkflow).toMatch(/permissions:\n\s+contents: read/);
  });
  it("the qualification workflow has no access to any secret and deploys nothing", () => {
    expect(qualificationWorkflow).not.toMatch(/secrets\./);
    expect(qualificationWorkflow).not.toMatch(/--remote\b/);
    expect(qualificationWorkflow).not.toMatch(/wrangler deploy(?! --dry-run)|npx wrangler deploy\b(?!.*dry)/);
    expect(qualificationWorkflow).toMatch(/workflow_call:/);
  });
});

describe("build identity: qualification and deployment use exactly one commit", () => {
  it("both workflows check out the run's commit (never a branch name, which a re-run resolves to a newer head) and verify it", () => {
    // Regression: a re-run of run 47880006408 qualified 468e096 but checked out the branch head 94fa688 (ref: github.ref);
    // the preview-identity journey caught it.
    expect(qualificationWorkflow).toMatch(/NORTHSTAR_EXPECT_COMMIT: \$\{\{ github\.event_name == 'pull_request' && github\.event\.pull_request\.head\.sha \|\| github\.sha \}\}/);
    expect(qualificationWorkflow).toMatch(/uses: actions\/checkout@v4\n\s+with:\n\s+ref: \$\{\{ env\.NORTHSTAR_EXPECT_COMMIT \}\}/);
    expect(qualificationWorkflow).toMatch(/"\$\(git rev-parse HEAD\)"[\s\S]*?!= "\$NORTHSTAR_EXPECT_COMMIT"/);
    expect(deployWorkflow).toMatch(/uses: actions\/checkout@v4\n\s+with:\n\s+ref: \$\{\{ github\.sha \}\}/);
    expect(deployWorkflow).toMatch(/\[ "\$actual" = "\$GITHUB_SHA" \]/);
    for (const workflow of [qualificationWorkflow, deployWorkflow]) expect(workflow).not.toMatch(/ref: \$\{\{[^}]*github\.ref\b/);
  });
  it("every qualification check runs even after an earlier failure, unless its own prerequisite failed (as qualify.sh)", () => {
    const ids = ["typecheck", "architecture", "version", "tooling", "audit", "tests", "build", "bundle", "journeys", "worker-install", "worker-typecheck",
      "worker-audit", "migrations", "worker-build", "worker-tests", "worker-journeys", "csp-build", "csp-journeys", "o2-build", "o2-journeys"];
    for (const id of ids) expect(qualificationWorkflow, id).toMatch(new RegExp(`id: ${id}\\n\\s+if: \\$\\{\\{ !cancelled\\(\\) && `));
    // The Worker checks never depend on the browser journeys passing.
    const workerConditions = qualificationWorkflow.match(/id: (?:worker-[a-z]+|migrations)\n\s+if: [^\n]+/g) ?? [];
    expect(workerConditions).toHaveLength(7);
    for (const condition of workerConditions) expect(condition).not.toMatch(/steps\.journeys/);
  });
});

describe("live checks (scripts/live-check.mjs)", () => {
  const text = read("../scripts/live-check.mjs");
  it("never signs in: the only passphrase it sends is a fixed, deliberately wrong one", () => {
    const passphrases = text.match(/passphrase: [^}]+/g) ?? [];
    expect(passphrases).toEqual(['passphrase: "deliberately wrong live-check value" ']);
    expect(text).not.toMatch(/process\.env/);
  });
});
