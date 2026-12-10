#!/usr/bin/env node
// Read-only snapshot of the account's Workers (name and last-modified time), taken before and after a deployment so the
// deploy workflow can show that no Worker other than northstar-505 changed.
//   node scripts/cf-workers-snapshot.mjs <out.json>                 take a snapshot
//   node scripts/cf-workers-snapshot.mjs --compare <before> <after>  print the comparison; exit 1 if another Worker changed
// Uses CLOUDFLARE_API_TOKEN (and CLOUDFLARE_ACCOUNT_ID when set) from the environment. Prints Worker names and times
// only: never the token, never the account identifier.
import { readFileSync, writeFileSync } from "node:fs";

// 5.0.5.7: the preview workflow deploys northstar-preview and compares against that name. Only these two are accepted.
const TARGETS = ["northstar-505", "northstar-preview"];
const TARGET = process.env.NORTHSTAR_DEPLOY_TARGET ?? "northstar-505";
if (!TARGETS.includes(TARGET)) throw new Error("unknown deployment target " + TARGET);

async function api(path) {
  const response = await fetch("https://api.cloudflare.com/client/v4" + path, { headers: { authorization: "Bearer " + process.env.CLOUDFLARE_API_TOKEN } });
  const body = await response.json().catch(() => null);
  if (!response.ok || !body?.success) throw new Error(`Cloudflare API ${response.status} for ${path.replace(/accounts\/[^/]+/, "accounts/<account>")}`);
  return body.result;
}

async function snapshot(file) {
  let account = process.env.CLOUDFLARE_ACCOUNT_ID;
  if (!account) {
    const accounts = await api("/accounts");
    if (accounts.length !== 1) throw new Error(`the token reaches ${accounts.length} accounts; set CLOUDFLARE_ACCOUNT_ID`);
    account = accounts[0].id;
  }
  const scripts = await api(`/accounts/${account}/workers/scripts`);
  const workers = scripts.map(s => ({ name: s.id, modified_on: s.modified_on })).sort((a, b) => a.name.localeCompare(b.name));
  writeFileSync(file, JSON.stringify(workers, null, 2));
  console.log(`${workers.length} Workers recorded: ${workers.map(w => w.name).join(", ")}`);
}

function compare(beforeFile, afterFile) {
  const before = JSON.parse(readFileSync(beforeFile, "utf8")), after = JSON.parse(readFileSync(afterFile, "utf8"));
  const map = list => new Map(list.map(w => [w.name, w.modified_on]));
  const b = map(before), a = map(after);
  const others = [...new Set([...b.keys(), ...a.keys()])].filter(name => name !== TARGET).sort();
  const changed = others.filter(name => b.get(name) !== a.get(name));
  for (const name of others) console.log(`${changed.includes(name) ? "CHANGED " : "unchanged"} ${name}`);
  console.log(`${TARGET}: ${b.get(TARGET) ?? "(no versions before)"} -> ${a.get(TARGET) ?? "(absent)"}`);
  if (changed.length) { console.log(`::error title=Another Worker changed during the deployment::${changed.join(", ")}`); process.exitCode = 1; }
}

if (process.argv[2] === "--compare") compare(process.argv[3], process.argv[4]);
else await snapshot(process.argv[2] ?? "workers.json");
