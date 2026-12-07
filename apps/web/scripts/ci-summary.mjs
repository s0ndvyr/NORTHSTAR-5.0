#!/usr/bin/env node
// Owner-readable qualification summary for GitHub Actions (.github/workflows/northstar-web-qualification.yml).
// Reads the steps' results (STEPS_JSON = toJSON(steps)) and the copied step logs ($LOGS), writes the run page summary
// ($GITHUB_STEP_SUMMARY) and one annotation per result, so the result can be read on an iPad without opening a log.
// Reports only what the steps produced; it never changes a result. Exit code 0 always: the steps decide the job.
import { appendFileSync, existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

/** Step id -> [what it checks, what a failure means and what to do]. Order = run order. */
const STEPS = [
  ["install", "Dependencies install from the lockfile", "The lockfile and package.json disagree, or the npm registry was unreachable. Re-run once; if it fails again the lockfile needs fixing."],
  ["typecheck", "TypeScript typecheck", "The app's TypeScript has a type error. The log names the file and line."],
  ["architecture", "Architecture, persistence and scope guard", "A file breaks a project rule (for example a network request outside provider-transport.ts, or a forbidden feature). The log names the rule and the file."],
  ["version", "Application version consistency", "The application code changed but the version ledger was not updated (docs/VERSIONING-POLICY.md). A new version needs the owner's approval."],
  ["tooling", "Qualification tooling self-test", "The qualification scripts themselves are broken."],
  ["audit", "Production dependency audit", "A production dependency has a known high-severity vulnerability. The log names the package."],
  ["tests", "Domain tests (Vitest)", "A domain test failed. The log names the test and the expected and actual values."],
  ["build", "Production build", "The app does not build."],
  ["bundle", "Bundle size budget", "The built app is larger than its size budget."],
  ["chromium", "Browser installation", "Chromium could not be installed on the runner (usually temporary). Re-run the job."],
  ["journeys", "Browser journeys (default build)", "An end-to-end journey failed in Chromium. The uploaded traces show the failing screen."],
  ["worker-install", "Worker: dependencies install", "The Worker's lockfile could not be installed."],
  ["worker-typecheck", "Worker: TypeScript typecheck", "The Worker's TypeScript has a type error."],
  ["worker-audit", "Worker: production dependency audit", "A Worker production dependency has a known high-severity vulnerability."],
  ["migrations", "Worker: D1 migrations (empty local database)", "A database migration does not apply cleanly in order. Nothing was changed in the deployed database."],
  ["worker-build", "Worker: bundle and configuration check (dry run)", "The Worker does not bundle, or its configuration is invalid. Nothing was uploaded."],
  ["worker-tests", "Worker: tests in the local Cloudflare runtime", "A Worker test failed (authentication, rate limits, audit, Canvas gate, AI gate or Stage A configuration)."],
  ["worker-journeys", "Worker: browser journeys (app served by the local Worker)", "The app did not work when served by the Worker."],
  ["csp-build", "Build with the Content-Security-Policy", "The CSP build failed."],
  ["csp-journeys", "Browser journeys under the enforced CSP", "A journey failed or the policy blocked something."],
  ["o2-build", "O-2 verification build", "The O-2 build failed."],
  ["o2-journeys", "Browser journeys with the O-2 gate closed", "A journey failed in the build that may not upgrade saved data."],
];

const strip = text => text.replace(/\x1b\[[0-9;]*m/g, "");
const log = name => { const file = join(process.env.LOGS ?? "", name); return process.env.LOGS && existsSync(file) ? strip(readFileSync(file, "utf8")) : ""; };
const count = (text, pattern) => { const match = pattern.exec(text); return match ? Number(match[1]) : null; };
const vitest = text => { const passed = count(text, /Tests\s+(?:\d+ failed \| )?(\d+) passed/); const failed = count(text, /Tests\s+(\d+) failed/); return passed === null && failed === null ? "" : `${passed ?? 0} passed${failed ? `, ${failed} failed` : ""}`; };
const playwright = text => {
  const passed = count(text, /^\s*(\d+) passed/m), failed = count(text, /^\s*(\d+) failed/m), skipped = count(text, /^\s*(\d+) skipped/m), flaky = count(text, /^\s*(\d+) flaky/m);
  return passed === null && failed === null ? "" : [`${passed ?? 0} passed`, failed ? `${failed} failed` : "", skipped ? `${skipped} skipped` : "", flaky ? `${flaky} flaky` : ""].filter(Boolean).join(", ");
};
const DETAILS = {
  version: () => (/version\s+(\S+)\s+fingerprint\s+(\S{0,19})\S*\s+ledger:\s+([^\n]+)/.exec(log("version.log")) ?? []).slice(1).join(" · "),
  tests: () => vitest(log("tests.log")),
  bundle: () => (/JS[^\n]*KiB[^\n]*/.exec(log("bundle.log")) ?? [""])[0].trim().slice(0, 160),
  journeys: () => playwright(log("journeys.log")),
  migrations: () => (log("migrations.log").match(/\d{4}_[a-z0-9_]+\.sql/g) ?? []).filter((v, i, a) => a.indexOf(v) === i).join(", "),
  "worker-tests": () => vitest(log("worker-tests.log")),
  "worker-journeys": () => playwright(log("worker-journeys.log")),
  "csp-journeys": () => playwright(log("csp-journeys.log")),
  "o2-journeys": () => playwright(log("o2-journeys.log")),
};

let steps = {};
try { steps = JSON.parse(process.env.STEPS_JSON ?? "{}"); } catch { steps = {}; }
const commit = process.env.QUALIFIED_COMMIT ?? process.env.GITHUB_SHA ?? "unknown";
let version = "unknown";
try { version = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")).version; } catch { /* reported as unknown */ }

const rows = [], failures = [], missing = [];
for (const [id, label, meaning] of STEPS) {
  const outcome = steps[id]?.outcome;
  const status = outcome === "success" ? "PASSED" : outcome === "failure" ? "FAILED" : outcome === "cancelled" ? "CANCELLED" : "NOT RUN";
  const detail = outcome ? (DETAILS[id]?.() ?? "") : "";
  rows.push(`| ${status === "PASSED" ? "✅" : status === "FAILED" ? "❌" : "⚪"} ${status} | ${label} | ${detail.replace(/\|/g, "/")} |`);
  if (status === "FAILED") failures.push([label, meaning]);
  if (status === "NOT RUN" || status === "CANCELLED") missing.push(label);
}
const passed = failures.length === 0 && missing.length === 0;
const verdict = passed ? "QUALIFIED: every step passed" : failures.length ? `NOT QUALIFIED: ${failures.length} step(s) failed` : "NOT QUALIFIED: the run stopped before every step ran";

const summary = [
  `## NORTHSTAR qualification: ${passed ? "✅" : "❌"} ${verdict}`,
  "",
  `| | |`, `|---|---|`,
  `| Commit | \`${commit}\` |`,
  `| Application version | ${version} |`,
  `| Where | GitHub-hosted runner (${process.env.RUNNER_OS ?? "Linux"}), Node ${process.version} |`,
  `| Canvas in these tests | the SIMULATED provider (test data). No real Canvas request is made in qualification. |`,
  `| AI in these tests | a test-only fake model. No inference is made in qualification. |`,
  "",
  "| Result | Step | Detail |", "|---|---|---|", ...rows, "",
  ...(failures.length ? ["### What failed and what it means", "", ...failures.map(([label, meaning]) => `- **${label}**: ${meaning}`), ""] : []),
  ...(missing.length && !failures.length ? ["Steps that did not run were stopped by an earlier failure or a cancelled run (a newer push cancels an older run)."] : []),
  passed ? "A deployment may follow only from this result (the deploy workflow requires it)." : "**No deployment can follow this run.** The deploy workflow requires a passed qualification.",
].join("\n");

if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, summary + "\n");
else console.log(summary);
// Annotations: readable from the checks list on the commit, also through the API.
const esc = text => text.replace(/%/g, "%25").replace(/\r/g, "%0D").replace(/\n/g, "%0A");
if (passed) console.log(`::notice title=Qualification passed (${version})::${esc(rows.map(r => r.split("|").slice(2, 4).map(s => s.trim()).filter(Boolean).join(": ")).join("\n"))}`);
for (const [label, meaning] of failures) console.log(`::error title=Qualification step failed: ${esc(label)}::${esc(meaning)}`);
if (!passed && !failures.length) console.log(`::error title=Qualification incomplete::${esc("Did not run: " + missing.join(", "))}`);
