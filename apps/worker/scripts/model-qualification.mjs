#!/usr/bin/env node
// Owner-run model qualification (Addendum §9). LIVE model tests on the owner's Cloudflare account, through the owner's
// deployed northstar-505 Worker. It refuses to start unless:
//   - --authorization "<reference>" is given (the owner's own words authorizing live model tests, e.g. a date), and
//   - the Worker reports that the zero-spend verification is recorded and that model tests are authorized there too.
// Every request is counted against the Worker's daily Neuron cap (at most 9,000/day); the Worker refuses beyond it.
// The passphrase is read without echo and sent only to the given Worker. Results are written to a local JSON file for
// the owner's review; a model enters the production allowlist only by an owner decision recorded in a reviewed commit.
//
//   node scripts/model-qualification.mjs --url https://<worker address> --authorization "<reference>" [--model <id>]
import { stdin, stderr, stdout, argv } from "node:process";
import { writeFileSync } from "node:fs";

const arg = name => { const index = argv.indexOf("--" + name); return index > 0 ? argv[index + 1] : undefined; };
const url = arg("url");
const authorization = arg("authorization");
const only = arg("model");

function readHidden(prompt) {
  return new Promise(resolve => {
    stderr.write(prompt);
    let value = "";
    stdin.setRawMode?.(true); stdin.resume(); stdin.setEncoding("utf8");
    const onData = chunk => { for (const char of chunk) { if (char === "\r" || char === "\n") { stdin.setRawMode?.(false); stdin.pause(); stdin.off("data", onData); stderr.write("\n"); resolve(value); return; } if (char === "\u007f") value = value.slice(0, -1); else value += char; } };
    stdin.on("data", onData);
  });
}

async function main() {
  if (!url || !/^https:\/\/[a-z0-9.-]+$/i.test(url)) { stderr.write("--url https://<worker address> is required\n"); return 2; }
  if (!authorization || authorization.trim().length < 3) { stderr.write("--authorization \"<your authorization reference>\" is required: live model tests need the owner's explicit authorization.\n"); return 2; }
  const headers = { "x-northstar-bff": "1", "content-type": "application/json", origin: url };
  const login = await fetch(url + "/api/northstar/v1/owner/login", { method: "POST", headers, body: JSON.stringify({ passphrase: await readHidden("Owner passphrase: ") }) });
  if (!login.ok) { stderr.write("Sign-in failed (" + login.status + ")\n"); return 1; }
  const cookie = (login.headers.get("set-cookie") ?? "").split(";")[0];
  const call = (path, body) => fetch(url + "/api/northstar/v1" + path, { method: body ? "POST" : "GET", headers: { ...headers, cookie }, body: body ? JSON.stringify(body) : undefined }).then(async response => ({ status: response.status, body: await response.json().catch(() => null) }));
  const state = (await call("/ai/qualification")).body;
  if (!state?.authorized || !state?.verificationRecorded || !state?.aiBound) { stderr.write("The Worker is not ready for live model tests: " + JSON.stringify(state) + "\n"); return 1; }
  const report = { authorization, url, started: new Date().toISOString(), models: {} };
  for (const model of (state.candidates ?? []).filter(id => !only || id === only)) {
    report.models[model] = [];
    for (const testCase of state.cases) {
      const result = await call("/ai/qualification/run", { modelId: model, caseId: testCase.id });
      report.models[model].push(result.body ?? { id: testCase.id, error: "status " + result.status });
      stderr.write(model + " " + testCase.id + " " + (result.body?.passed ? "pass" : "FAIL " + JSON.stringify(result.body?.failures ?? result.body?.error ?? result.status)) + "\n");
      if (result.status === 503) { stderr.write("Stopped: " + JSON.stringify(result.body) + "\n"); break; }
    }
  }
  const file = "model-qualification-" + report.started.replace(/[:.]/g, "-") + ".json";
  writeFileSync(file, JSON.stringify(report, null, 2));
  stdout.write("Report written to " + file + ". It contains model answers; review it before sharing.\n");
  return 0;
}

process.exitCode = await main();
