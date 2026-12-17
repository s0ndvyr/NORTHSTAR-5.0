import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import { APPROVED, CANVAS_RESOURCES, canvasAuthOf, configurationProblems, credentialKeyGenerationOf, parseJsonc, stageAProblems, stageDProblems } from "../scripts/deploy-guard.mjs";
import { additiveProblems, parseApproval, pendingFrom, plan } from "../scripts/d1-migration-plan.mjs";

// The GitHub Actions deployment path (5.0.5 iPad-first workflow, docs/5.0.5/IPAD-FIRST-WORKFLOW-5.0.5.md). These tests
// read the committed files only; nothing here contacts Cloudflare or GitHub.
const read = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");
const deployWorkflow = read("../../../.github/workflows/northstar-505-deploy.yml");
const qualificationWorkflow = read("../../../.github/workflows/northstar-web-qualification.yml");
const committed = parseJsonc(read("../wrangler.jsonc")) as Record<string, any>;
// Stage A as deployed by 5.0.5.1-5.0.5.3: the committed configuration with every Canvas switch off. The Stage A rules
// keep being tested on it; the committed configuration itself is the owner-authorized Stage D (5.0.5.4).
const config = structuredClone(committed);
Object.assign(config.vars, { NORTHSTAR_BFF_MODE: "off", NORTHSTAR_CANVAS_ORIGIN: "", NORTHSTAR_CANVAS_CLIENT_ID: "", NORTHSTAR_CANVAS_RESOURCES: "",
  NORTHSTAR_CANVAS_AUTHORIZATION_RECORD: "", NORTHSTAR_CANVAS_AUTH: "", NORTHSTAR_CREDENTIAL_KEY_GENERATION: "" });

describe("pre-deployment guard (scripts/deploy-guard.mjs)", () => {
  it("accepts the Stage A configuration of northstar-505", () => {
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
  it("the committed configuration is the owner-authorized Stage D with the personal token, and the guard accepts it", () => {
    expect(configurationProblems(committed)).toEqual({ stage: "D", problems: [] });
    expect(canvasAuthOf(committed)).toBe("personal-token");
    expect(credentialKeyGenerationOf(committed)).toBe(1);
  });
  it("Stage A (Canvas off) stays a valid configuration to return to (rollback)", () => {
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
  it("runs only the approved Cloudflare operations: the database is never queried, written directly or deleted", () => {
    const wrangler = deployWorkflow.match(/wrangler [^\n|"]+/g) ?? [];
    const allowed = [/^wrangler d1 migrations list DB --remote( 2>&1)?\s*$/, /^wrangler d1 migrations apply DB --remote( 2>&1)?\s*$/, /^wrangler deploy --message $/, /^wrangler secret list --format json\s*$/,
      /^wrangler secret put NORTHSTAR_BFF_SECRET\s*$/, /^wrangler secret put NORTHSTAR_OWNER_PASSPHRASE_HASH\s*$/, /^wrangler secret put NORTHSTAR_CANVAS_CLIENT_SECRET\s*$/, /^wrangler secret put $/];
    expect(wrangler.length).toBeGreaterThanOrEqual(5);
    for (const call of wrangler) expect(allowed.some(pattern => pattern.test(call)), call).toBe(true);
    expect(deployWorkflow).not.toMatch(/d1 execute|wrangler delete|secret delete|--name\b|d1 time-travel|d1 delete/);
    expect(deployWorkflow).not.toMatch(/NORTHSTAR_AI_/);
    // The one variable secret name is the guard's credential key, validated against its fixed pattern before use.
    expect(deployWorkflow).toMatch(/\[\[ "\$KEY_NAME" =~ \^NORTHSTAR_CREDENTIAL_KEY_G\[1-9\]\[0-9\]\?\$ \]\]/);
    expect((deployWorkflow.match(/wrangler secret put "\$KEY_NAME"/g) ?? []).length).toBe(1);
  });
  it("5.0.5.4: a remote migration runs only in its own step, after the owner-approval plan said yes, and before the deployment", () => {
    // Policy change (5.0.5.4, docs/5.0.5.4/DEPLOYMENT-5.0.5.4.md): previously any pending migration stopped the
    // deployment. It still does, unless the owner named exactly the pending migrations AND each is additive.
    const applies = deployWorkflow.match(/migrations apply[^\n]*/g) ?? [];
    expect(applies).toEqual(["migrations apply DB --remote 2>&1 | tee \"$REPORT/d1-apply.log\""]);
    const step = deployWorkflow.slice(deployWorkflow.indexOf("- name: Apply the owner-approved additive database migrations"), deployWorkflow.indexOf("- name: Canvas developer key secret"));
    expect(step).toMatch(/if: steps\.d1\.outputs\.apply == 'yes'/);
    expect(step).toContain("migrations apply DB --remote");
    expect(step).toMatch(/grep -q "No migrations to apply"/);
    const check = deployWorkflow.slice(deployWorkflow.indexOf("- name: Check the deployed database"), deployWorkflow.indexOf("- name: Apply the owner-approved"));
    expect(check).toMatch(/NORTHSTAR_D1_MIGRATION_APPROVAL: \$\{\{ vars\.NORTHSTAR_D1_MIGRATION_APPROVAL \}\}/);
    expect(check).toMatch(/node scripts\/d1-migration-plan\.mjs "\$REPORT\/d1\.log"/);
    expect(deployWorkflow.indexOf("- name: Apply the owner-approved")).toBeLessThan(deployWorkflow.indexOf("- name: Deploy the Worker"));
    // The approval is a variable the owner sets in GitHub; nothing in the repository or workflow sets it.
    expect(deployWorkflow).not.toMatch(/NORTHSTAR_D1_MIGRATION_APPROVAL=|NORTHSTAR_D1_MIGRATION_APPROVAL: [^$]/);
    expect(deployWorkflow).not.toMatch(/secrets\.NORTHSTAR_D1/);
  });
  it("5.0.5.4: the token encryption key is created only at Stage D with the personal token, before the deployment, never displayed", () => {
    const step = deployWorkflow.slice(deployWorkflow.indexOf("- name: Canvas token encryption key"), deployWorkflow.indexOf("- name: Deploy the Worker"));
    expect(step).toMatch(/if: steps\.guard\.outputs\.stage == 'D' && steps\.guard\.outputs\.canvas_auth == 'personal-token'/);
    expect(step).toMatch(/::add-mask::\$key/);
    expect(step).toMatch(/printf '%s' "\$key" \| npx wrangler secret put "\$KEY_NAME"/);
    expect(step).toMatch(/already set; kept/);
    expect(step).not.toMatch(/echo[^\n]*"\$key"|echo \$key/);
    expect(step.match(/secrets\.[A-Z_]+/g)).toEqual(["secrets.CLOUDFLARE_API_TOKEN", "secrets.CLOUDFLARE_ACCOUNT_ID"]);
    const developerKey = deployWorkflow.slice(deployWorkflow.indexOf("- name: Canvas developer key secret"), deployWorkflow.indexOf("- name: Canvas token encryption key"));
    expect(developerKey).toMatch(/steps\.guard\.outputs\.canvas_auth == 'oauth'/);
    // No Canvas personal token ever passes through GitHub.
    expect(deployWorkflow).not.toMatch(/CANVAS_(PERSONAL_)?TOKEN|ACCESS_TOKEN/);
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
  it("waits for the deployed build's own app page before checking it (GitHub run 50135087528)", () => {
    expect(text).toMatch(/option\("--shell"\)/);
    expect(text).toContain('check("A-2j", "the app page is the build that was deployed"');
    const preview = read("../../../.github/workflows/northstar-preview-deploy.yml");
    expect(preview).toMatch(/live-check\.mjs .*--worker northstar-preview --shell \.\.\/web\/dist\/index\.html/);
  });
  it("its only Canvas token request is a signed-out save with empty values (5.0.5.4)", () => {
    expect(text.match(/token: [^}]+/g) ?? []).toEqual(['token: "" ']);
    expect(text).not.toMatch(/~[A-Za-z0-9]{8,}/);
  });
});

describe("5.0.5.4 Stage D with the personal token (deploy guard)", () => {
  const tokenStage = (change: (vars: Record<string, string>) => void = () => {}) => {
    const c = structuredClone(config) as Record<string, any>;
    Object.assign(c.vars, { NORTHSTAR_BFF_MODE: "canvas", NORTHSTAR_CANVAS_ORIGIN: "https://school.instructure.com", NORTHSTAR_CANVAS_CLIENT_ID: "",
      NORTHSTAR_CANVAS_RESOURCES: "", NORTHSTAR_CANVAS_AUTHORIZATION_RECORD: "NSX-027 2026-12-08 owner attestation", NORTHSTAR_CANVAS_AUTH: "personal-token", NORTHSTAR_CREDENTIAL_KEY_GENERATION: "" });
    change(c.vars);
    return c;
  };
  it("accepts the personal-token Stage D only with no developer key and the same institutional values", () => {
    expect(configurationProblems(tokenStage())).toEqual({ stage: "D", problems: [] });
    expect(canvasAuthOf(tokenStage())).toBe("personal-token");
    expect(credentialKeyGenerationOf(tokenStage())).toBe(1);
    expect(credentialKeyGenerationOf(tokenStage(v => { v.NORTHSTAR_CREDENTIAL_KEY_GENERATION = "2"; }))).toBe(2);
    expect(stageDProblems(tokenStage(v => { v.NORTHSTAR_CANVAS_CLIENT_ID = "170000000000123"; }))).not.toEqual([]);
    expect(stageDProblems(tokenStage(v => { v.NORTHSTAR_CANVAS_AUTHORIZATION_RECORD = ""; }))).not.toEqual([]);
    expect(stageDProblems(tokenStage(v => { v.NORTHSTAR_CANVAS_ORIGIN = "http://school.instructure.com"; }))).not.toEqual([]);
    expect(stageDProblems(tokenStage(v => { v.NORTHSTAR_CANVAS_AUTH = "password"; }))).not.toEqual([]);
    expect(stageDProblems(tokenStage(v => { v.NORTHSTAR_CREDENTIAL_KEY_GENERATION = "0"; }))).not.toEqual([]);
    expect(stageDProblems(tokenStage(v => { v.NORTHSTAR_CANVAS_RESOURCES = "discussion_topics"; }))).not.toEqual([]);
  });
  it("Stage A keeps both new switches empty", () => {
    expect(configurationProblems(config)).toEqual({ stage: "A", problems: [] });
    expect(canvasAuthOf(config)).toBe("");
    const c = structuredClone(config) as Record<string, any>; c.vars.NORTHSTAR_CANVAS_AUTH = "personal-token";
    expect(stageAProblems(c)).not.toEqual([]);
  });
});

describe("5.0.5.4 deployed-database migration plan (scripts/d1-migration-plan.mjs)", () => {
  const migration3 = read("../migrations/0003_canvas_credentials.sql");
  const files: Record<string, string> = { "0003_canvas_credentials": migration3, "0009_bad": "ALTER TABLE owner_sessions ADD COLUMN x TEXT;", "0010_drop": "DROP TABLE audit_events;" };
  const readMigration = (name: string) => files[name] ?? null;
  const pendingLog = (...names: string[]) => "Migrations to be applied:\n│ Name │\n" + names.map(name => "│ " + name + ".sql │").join("\n");
  it("parses wrangler's list output and fails closed when it does not understand it", () => {
    expect(pendingFrom("✅ No migrations to apply!")).toEqual([]);
    expect(pendingFrom(pendingLog("0003_canvas_credentials"))).toEqual(["0003_canvas_credentials"]);
    expect(pendingFrom("Authentication error [code: 10000]")).toBeNull();
    expect(plan({ log: "", approval: "", readMigration }).ok).toBe(false);
  });
  it("nothing pending: continue without applying", () => {
    expect(plan({ log: "No migrations to apply", approval: "", readMigration })).toMatchObject({ ok: true, apply: false });
  });
  it("a pending additive migration stops the deployment until the owner names exactly it", () => {
    const stopped = plan({ log: pendingLog("0003_canvas_credentials"), approval: "", readMigration });
    expect(stopped).toMatchObject({ ok: false, apply: false });
    expect(stopped.message).toContain("NORTHSTAR_D1_MIGRATION_APPROVAL");
    expect(stopped.message).toContain('"0003_canvas_credentials"');
    expect(plan({ log: pendingLog("0003_canvas_credentials"), approval: "0002_ai_usage", readMigration })).toMatchObject({ ok: false, apply: false });
    expect(plan({ log: pendingLog("0003_canvas_credentials"), approval: "0003_canvas_credentials,0004_next", readMigration })).toMatchObject({ ok: false, apply: false });
    expect(plan({ log: pendingLog("0003_canvas_credentials"), approval: " 0003_canvas_credentials.sql ", readMigration })).toMatchObject({ ok: true, apply: true });
    expect(parseApproval("b, a,a")).toEqual(["a", "b"]);
  });
  it("never applies a migration that is not additive or not in this commit, even when approved", () => {
    expect(plan({ log: pendingLog("0009_bad"), approval: "0009_bad", readMigration })).toMatchObject({ ok: false, apply: false });
    expect(plan({ log: pendingLog("0010_drop"), approval: "0010_drop", readMigration })).toMatchObject({ ok: false, apply: false });
    expect(plan({ log: pendingLog("0011_missing"), approval: "0011_missing", readMigration })).toMatchObject({ ok: false, apply: false });
    expect(plan({ log: pendingLog("0003_canvas_credentials", "0010_drop"), approval: "0003_canvas_credentials,0010_drop", readMigration })).toMatchObject({ ok: false, apply: false });
  });
  it("classifies SQL: CREATE TABLE / CREATE INDEX only", () => {
    expect(additiveProblems(migration3)).toEqual([]);
    expect(additiveProblems("CREATE INDEX IF NOT EXISTS a_b ON a (b);")).toEqual([]);
    for (const bad of ["", "-- only a comment", "UPDATE x SET y = 1;", "CREATE TABLE t (a TEXT); DELETE FROM owner_sessions;", "CREATE TRIGGER t AFTER INSERT ON a BEGIN SELECT 1; END;", "CREATE VIEW v AS SELECT 1;", "PRAGMA foreign_keys=off;", "/* x */ DROP TABLE a;"])
      expect(additiveProblems(bad), bad).not.toEqual([]);
  });
  it("every committed migration after 0002 is additive", () => {
    const dir = new URL("../migrations/", import.meta.url);
    const names = readdirSync(dir).filter(name => /^\d{4}_.*\.sql$/.test(name) && name > "0003");
    expect(names).toContain("0003_canvas_credentials.sql");
    for (const name of names) expect(additiveProblems(readFileSync(new URL(name, dir), "utf8")), name).toEqual([]);
  });
});
