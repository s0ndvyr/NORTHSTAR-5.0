#!/usr/bin/env node
// Owner acceptance report for a deployment run (.github/workflows/northstar-505-deploy.yml): written to the run page
// ($GITHUB_STEP_SUMMARY) and as annotations, so it can be read in GitHub on an iPad without opening any log.
// Each line has exactly one status, derived only from what this run did and observed:
//   IMPLEMENTED · TESTED · DEPLOYED · LIVE VERIFIED · OWNER ACTION REQUIRED · BLOCKED · NOT YET TESTED · FAILED
// Never prints a secret, a hash or the account identifier. Exit code 0 always: the steps decide the job.
import { appendFileSync, existsSync, readFileSync } from "node:fs";

const env = process.env;
let steps = {};
try { steps = JSON.parse(env.STEPS_JSON ?? "{}"); } catch { steps = {}; }
const outcome = id => steps[id]?.outcome ?? "skipped";
const readJson = file => { try { return file && existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : null; } catch { return null; } };
const readText = file => { try { return file && existsSync(file) ? readFileSync(file, "utf8") : ""; } catch { return ""; } };
const live = readJson(env.LIVE_JSON);
const workers = readText(env.WORKERS_COMPARE);
const url = env.NORTHSTAR_URL ?? "https://northstar-505.s0ndvyr.workers.dev";
const version = env.APP_VERSION || "unknown";
const result = id => live?.results?.find(r => r.id === id);
const allLive = (prefix) => { const rs = live?.results?.filter(r => r.id.startsWith(prefix)) ?? []; return rs.length > 0 && rs.every(r => r.ok); };

const rows = [];
const row = (item, status, evidence) => rows.push(`| ${item} | **${status}** | ${String(evidence ?? "").replace(/\|/g, "/").replace(/\n/g, " ")} |`);
const actions = [];

row("Latest commit", "—", `\`${env.GITHUB_SHA ?? "unknown"}\` on \`${env.GITHUB_REF_NAME ?? "?"}\``);
row("Application version", "—", version);
const q = env.QUALIFICATION_RESULT;
row("Qualification", q === "success" ? "TESTED" : "FAILED", q === "success" ? "every qualification step passed in this run (see the Qualification job's summary)" : `qualification result: ${q}; nothing was deployed`);

const tokenMissing = outcome("credentials") === "failure";
if (tokenMissing) {
  row("Deployment", "OWNER ACTION REQUIRED", "the environment secret CLOUDFLARE_API_TOKEN is not set for the northstar-505 environment");
  actions.push("Add the Cloudflare API token as the secret **CLOUDFLARE_API_TOKEN** of the GitHub environment **northstar-505** (docs/5.0.5/IPAD-FIRST-WORKFLOW-5.0.5.md, Part A), then re-run this workflow (Re-run all jobs).");
}
row("Build", outcome("build") === "success" ? "TESTED" : outcome("build") === "skipped" ? "NOT YET TESTED" : "FAILED", outcome("build") === "success" ? "production build and bundle budget passed on this runner" : `build: ${outcome("build")}`);
const stage = steps.guard?.outputs?.stage ?? "A";
row("Deployment target and configuration", outcome("guard") === "success" ? "TESTED" : outcome("guard") === "skipped" ? "NOT YET TESTED" : "BLOCKED", outcome("guard") === "success" ? "northstar-505, D1 northstar-505, workers.dev only, no AI binding, " + (stage === "D" ? "Stage D: Canvas read-only with the NSX-027 record" : "Stage A: Canvas off") : "the configuration check did not pass; see its error annotation");
const canvasSecret = outcome("canvas-secret");
const canvasAuth = steps.guard?.outputs?.canvas_auth ?? "";
const credentialKey = outcome("credential-key");
if (canvasAuth === "personal-token") row("Canvas token encryption key", credentialKey === "success" ? "DEPLOYED" : credentialKey === "skipped" ? "NOT YET TESTED" : "FAILED",
  credentialKey === "success" ? (env.CREDENTIAL_KEY_ACTION === "created" ? "created now (random, never displayed, stored only as a Worker secret)" : "already present, kept") : `step: ${credentialKey}`);
if (canvasSecret === "failure") actions.push("Stage D needs the Canvas developer key's secret: add it as the secret **NORTHSTAR_CANVAS_CLIENT_SECRET** of the GitHub environment **northstar-505** (docs/5.0.5/CANVAS-CONNECTION-OWNER-GUIDE-5.0.5.3.md), then re-run this workflow.");
const d1 = outcome("d1");
const d1Apply = outcome("d1-apply");
row("Database (D1 northstar-505) migrations", d1 === "success" && d1Apply !== "failure" ? (d1Apply === "success" ? "DEPLOYED" : "TESTED") : d1 === "skipped" ? "NOT YET TESTED" : "BLOCKED",
  d1Apply === "success" ? `owner-approved additive migration(s) applied: ${env.D1_MIGRATIONS_APPLIED || "see the step log"}; nothing remains pending`
  : d1Apply === "failure" ? "the approved migration did not complete; nothing was deployed (see the step log)"
  : d1 === "success" ? "read-only check: no unapplied migration on the deployed database" : d1 === "skipped" ? "not reached" : "unapplied migrations, or the database could not be read; nothing was deployed (see the step's error annotation for what to approve)");
if (d1 === "failure") actions.push("The deployed database needs a migration (or could not be read). The error annotation of the database step names the migration and the exact approval value; additive migrations only. Tell Claude if anything is unclear.");
const dep = outcome("deploy");
row("Deployment", dep === "success" ? "DEPLOYED" : dep === "skipped" ? (tokenMissing ? "BLOCKED" : "NOT YET TESTED") : "FAILED", dep === "success" ? `uploaded and deployed by wrangler from this commit to ${url}` : dep === "skipped" ? "not attempted" : "wrangler deploy failed; see the Deploy step's log");
row("Server secret NORTHSTAR_BFF_SECRET", outcome("bff-secret") === "success" ? "DEPLOYED" : outcome("bff-secret") === "skipped" ? "NOT YET TESTED" : "FAILED", outcome("bff-secret") === "success" ? (env.BFF_SECRET_ACTION === "created" ? "created now (random, never displayed)" : "already present, kept") : `step: ${outcome("bff-secret")}`);
const signIn = live?.ownerSignInConfigured;
if (outcome("owner-secret") === "failure") {
  row("Owner sign-in secret", "FAILED", "the passphrase in NORTHSTAR_OWNER_PASSPHRASE could not be set (it must be at least 12 characters); the Worker kept its previous setting");
  actions.push("Check the environment secret NORTHSTAR_OWNER_PASSPHRASE (at least 12 characters), then re-run this workflow.");
} else if (env.OWNER_SECRET_ACTION === "set") row("Owner sign-in secret", "DEPLOYED", "NORTHSTAR_OWNER_PASSPHRASE_HASH set from the environment secret (PBKDF2-SHA-256 hash only; never displayed)");

if (live) {
  row("Live health check", result("A-1")?.ok ? "LIVE VERIFIED" : "FAILED", result("A-1")?.detail);
  row("App, static assets, PWA manifest, deep links", allLive("A-2") && result("A-3")?.ok ? "LIVE VERIFIED" : "FAILED", live.results.filter(r => /^A-2[ahi]|^A-3/.test(r.id)).map(r => `${r.ok ? "✓" : "✗"} ${r.name}`).join("; "));
  row("Security headers, no CORS", ["A-2b", "A-2c", "A-2d", "A-2e", "A-2f", "A-2g", "A-4d"].every(id => result(id)?.ok) ? "LIVE VERIFIED" : "FAILED", "frame, HSTS, referrer, nosniff, CSP frame-ancestors; cross-site request refused without CORS");
  row("API access rules and error handling", allLive("A-4") ? "LIVE VERIFIED" : "FAILED", "signed-out routes answer 401; missing app header 403; unknown path answers a JSON error; Canvas start without owner goes back to sign-in");
  row("Database binding (D1)", result("A-6")?.ok ? "LIVE VERIFIED" : "FAILED", result("A-6")?.name);
  if (signIn === true) row("Owner authentication", result("A-5")?.ok ? "LIVE VERIFIED" : "FAILED", "sign-in is configured; a wrong passphrase is refused (401). Signing in with the real passphrase is the owner's own test on the iPad");
  else {
    row("Owner authentication", "OWNER ACTION REQUIRED", "the server answers, but owner sign-in is not configured yet (login answers 503; every protected route stays closed)");
    actions.push("Set your owner passphrase: add the environment secret **NORTHSTAR_OWNER_PASSPHRASE** (12+ characters) to the GitHub environment northstar-505 and re-run this workflow. Then delete that GitHub secret if you prefer; the Worker keeps only its hash.");
  }
} else {
  row("Live checks", dep === "success" ? "FAILED" : "NOT YET TESTED", dep === "success" ? "the live checks did not produce results" : "nothing was deployed in this run");
}
if (workers) row("Other Cloudflare Workers", /CHANGED /.test(workers) ? "FAILED" : "LIVE VERIFIED", /CHANGED /.test(workers) ? workers.split("\n").filter(l => l.startsWith("CHANGED")).join(", ") : "unchanged before and after this deployment: " + workers.split("\n").filter(l => l.startsWith("unchanged")).map(l => l.slice(10)).join(", "));
if (stage === "D" && canvasAuth === "personal-token") row("Canvas", dep === "success" ? "OWNER ACTION REQUIRED" : "NOT YET TESTED", dep === "success" ? "Stage D deployed with personal-token authentication. Nothing is connected until you sign in, open the Canvas page and enter your token there (never in GitHub or a chat), and it is NOT verified until a real sync succeeds (docs/5.0.5.4/OWNER-CONNECTION-GUIDE-5.0.5.4.md). This run never contacts Canvas" : "not deployed in this run");
else if (stage === "D") row("Canvas", dep === "success" ? "OWNER ACTION REQUIRED" : canvasSecret === "failure" ? "OWNER ACTION REQUIRED" : "NOT YET TESTED", dep === "success" ? "Stage D deployed: the read-only connection is configured. It is NOT verified until you sign in, choose Connect Canvas on the Canvas page and a real sync succeeds (CANVAS-CONNECTION-OWNER-GUIDE-5.0.5.3.md, Part E). This run never contacts Canvas" : "not deployed in this run");
else row("Canvas", "BLOCKED", "IMPLEMENTED and TESTED with the simulated provider only; not connected. Needs the NSX-027 written authorization and a school-issued developer key. Stage A keeps it off");
row("AI", "OWNER ACTION REQUIRED", "IMPLEMENTED and TESTED with a fake model only; unavailable (no binding, no zero-spend verification, no qualified model). Needs the zero-spend checklist Z-1 to Z-6");
row("iPad Safari and installed PWA", "NOT YET TESTED", "only the owner can test a physical iPad; see the iPad testing steps in docs/5.0.5/IPAD-FIRST-WORKFLOW-5.0.5.md");

const deployed = dep === "success";
const liveOk = live && live.passed === live.total;
const title = deployed ? (liveOk ? `✅ NORTHSTAR ${version} is live at ${url}` : `⚠️ Deployed, but ${live ? live.total - live.passed : "all"} live check(s) failed`) : tokenMissing ? "⏸️ Waiting for the owner: Cloudflare token not set" : "❌ Not deployed";
const summary = [
  `## ${title}`, "",
  `Open on the iPad: **${url}**`, "",
  "| Item | Status | Evidence |", "|---|---|---|", ...rows, "",
  ...(actions.length ? ["### Owner action required", "", ...actions.map(a => `- ${a}`), ""] : []),
  "### Known limitations", "",
  "- Canvas is not connected and AI is unavailable (above). The app's own data works on the device without them.",
  "- Changing the owner passphrase does not end sessions already signed in (30 days). Sign out on each device after a change.",
  "- The live checks prove the server; they cannot prove how the app behaves on your iPad.",
].join("\n");
if (env.GITHUB_STEP_SUMMARY) appendFileSync(env.GITHUB_STEP_SUMMARY, summary + "\n"); else console.log(summary);
const esc = text => text.replace(/%/g, "%25").replace(/\r/g, "%0D").replace(/\n/g, "%0A");
console.log(`::${deployed && liveOk ? "notice" : "warning"} title=${esc(title.replace(/^[^A-Za-z]+/, ""))}::${esc(rows.map(r => r.split("|").slice(1, 4).map(s => s.trim()).join(" — ")).join("\n"))}`);
