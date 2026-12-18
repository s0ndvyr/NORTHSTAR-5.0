#!/usr/bin/env node
// Live checks of a DEPLOYED northstar-505 Worker (Stage A): A-1 health, A-2 app shell, assets and security headers,
// A-3 single-page deep links, A-4 the API's access rules, A-5 owner sign-in, A-6 the D1 binding.
//
//   node scripts/live-check.mjs [base URL] [expected version] [--json results.json] [--wait 120] [--worker northstar-preview]
//                               [--shell ../web/dist/index.html]
//
// --shell names the index.html of the build that was just deployed. Cloudflare rolls a new version out across its edge
// over a few seconds, and the Worker's health can report the new version while the same location still serves the
// previous app page (GitHub run 50135087528: the page named the previous build's script, which the new version no longer
// has). With --shell the checks wait, within --wait, until the served page is this build's, and A-2j records it.
//
// It only reads, except for one signed-out POST /credential with empty values (refused before routing) and one POST /owner/login with a deliberately wrong passphrase when sign-in is configured
// (it counts once against the sign-in limit of 5 failures per 15 minutes and is recorded in the audit log as a
// failure). It never sends a real passphrase, never signs in, never calls Canvas or AI, and never writes academic data.
// Run by the deploy workflow (.github/workflows/northstar-505-deploy.yml) after every deployment, and usable anywhere.
import { readFileSync, writeFileSync } from "node:fs";
import { randomBytes } from "node:crypto";

const args = process.argv.slice(2);
const option = name => { const at = args.indexOf(name); if (at === -1) return undefined; const value = args[at + 1]; args.splice(at, 2); return value; };
const jsonFile = option("--json");
const waitSeconds = Number(option("--wait") ?? "0");
const shellFile = option("--shell");
// 5.0.6.5: the install time the workflow just wrote beside the passphrase hash; the Worker must report exactly it.
const passphraseSetAt = option("--passphrase-set-at") || null;
const SCRIPT_TAG = /<script[^>]+src="(\/[^"]+\.js)"/;
const deployedScript = shellFile ? SCRIPT_TAG.exec(readFileSync(shellFile, "utf8"))?.[1] ?? null : null;
if (shellFile && !deployedScript) throw new Error("no script tag in " + shellFile);
// 5.0.5.7: the preview Worker reports its own name (src/env.ts workerNameOf); only the two known names are accepted.
const workerName = option("--worker") ?? "northstar-505";
if (!["northstar-505", "northstar-preview"].includes(workerName)) throw new Error("unknown deployment target " + workerName);
const base = (args[0] ?? "https://northstar-505.s0ndvyr.workers.dev").replace(/\/$/, "");
const expected = args[1];
const API = base + "/api/northstar/v1";
const app = { "x-northstar-bff": "1", origin: base, "sec-fetch-site": "same-origin" };
const results = [];
const check = (id, name, ok, detail = "") => {
  results.push({ id, name, ok: Boolean(ok), detail: String(detail ?? "").slice(0, 300) });
  console.log(`${ok ? "PASS" : "FAIL"} ${id} ${name}${detail ? " — " + String(detail).slice(0, 300) : ""}`);
};
const get = (url, headers = {}, init = {}) => fetch(url, { headers, redirect: "manual", cache: "no-store", ...init });
const jsonOf = async response => { try { return await response.json(); } catch { return null; } };

// A first deployment can take a little while to appear on workers.dev: wait for the Worker's own health answer.
let health, h, attempt = 0;
const deadline = Date.now() + waitSeconds * 1000;
for (;;) {
  attempt++;
  try { health = await get(API + "/health"); h = await jsonOf(health); } catch (error) { health = null; h = { error: String(error) }; }
  if ((health?.status === 200 && h?.worker === workerName && (!expected || h?.version === expected)) || Date.now() >= deadline) break;
  await new Promise(resolve => setTimeout(resolve, 5000));
}
check("A-1", "health: the Worker answers with its name" + (expected ? " and version " + expected : ""), health?.status === 200 && h?.worker === workerName && h?.ok === true && (!expected || h?.version === expected), JSON.stringify(h) + (attempt > 1 ? ` (after ${attempt} attempts)` : ""));

// With --shell: wait (within the same deadline) until this location serves the page of the build that was deployed.
let root, html, shellAttempts = 0;
for (;;) {
  shellAttempts++;
  root = await get(base + "/");
  html = await root.text();
  if (!deployedScript || html.includes('src="' + deployedScript + '"') || Date.now() >= deadline) break;
  await new Promise(resolve => setTimeout(resolve, 5000));
}
const H = Object.fromEntries(root.headers);
check("A-2a", "app shell: 200 and the NORTHSTAR page", root.status === 200 && /<title>NORTHSTAR/.test(html), root.status);
check("A-2b", "header x-frame-options DENY", H["x-frame-options"] === "DENY");
check("A-2c", "header strict-transport-security", /max-age=\d+/.test(H["strict-transport-security"] ?? ""), H["strict-transport-security"]);
check("A-2d", "header referrer-policy no-referrer", H["referrer-policy"] === "no-referrer");
check("A-2e", "header x-content-type-options nosniff", H["x-content-type-options"] === "nosniff");
check("A-2f", "CSP frame-ancestors 'none'", (H["content-security-policy"] ?? "").includes("frame-ancestors 'none'"));
check("A-2g", "no CORS header on the app", !Object.keys(H).some(k => k.startsWith("access-control")));
const script = SCRIPT_TAG.exec(html)?.[1];
if (deployedScript) check("A-2j", "the app page is the build that was deployed", script === deployedScript, (script ?? "no script") + " (deployed " + deployedScript + ")" + (shellAttempts > 1 ? ` after ${shellAttempts} attempts` : ""));
if (script) {
  // The page and its script can briefly come from different edge versions during a rollout: retry within the deadline.
  let asset;
  for (;;) {
    asset = await get(base + script);
    await asset.arrayBuffer();
    if (/javascript/.test(asset.headers.get("content-type") ?? "") || Date.now() >= deadline) break;
    await new Promise(resolve => setTimeout(resolve, 5000));
  }
  check("A-2h", "static asset delivered (the app's JavaScript)", asset.status === 200 && /javascript/.test(asset.headers.get("content-type") ?? ""), script + " " + asset.status + " " + asset.headers.get("content-type"));
} else check("A-2h", "static asset delivered (the app's JavaScript)", false, "no script tag found in the app shell");
const manifest = await get(base + "/manifest.webmanifest");
const m = await jsonOf(manifest);
check("A-2i", "PWA manifest served", manifest.status === 200 && typeof m?.name === "string", manifest.status + " " + (m?.name ?? ""));
const deep = await get(base + "/assignments");
check("A-3", "deep link served by the single-page app", deep.status === 200 && /<title>NORTHSTAR/.test(await deep.text()), deep.status);

let session = await get(API + "/owner/session", app);
let s = await jsonOf(session);
// A secret change also rolls out over a few seconds: wait (within the deadline) for the marker this deployment wrote.
while (passphraseSetAt && s?.passphraseSetAt !== passphraseSetAt && Date.now() < deadline) {
  await new Promise(resolve => setTimeout(resolve, 5000));
  session = await get(API + "/owner/session", app);
  s = await jsonOf(session);
}
if (passphraseSetAt) check("A-4h", "the passphrase installed by this deployment is the one the Worker uses", s?.passphraseSetAt === passphraseSetAt, (s?.passphraseSetAt ?? "none") + " (installed " + passphraseSetAt + ")");
check("A-4a", "owner session readable, signed out", session.status === 200 && s?.authenticated === false, JSON.stringify(s));
for (const path of ["/ai/status", "/connection", "/owner/audit", "/provider/read?resource=courses"]) {
  const r = await get(API + path, app);
  const body = await jsonOf(r);
  check("A-4b", `signed out ${path}: 401 owner-auth-required`, r.status === 401 && body?.error?.class === "owner-auth-required", r.status);
}
const start = await get(API + "/oauth/start");
check("A-4c", "Canvas authorization start without owner: back to sign-in, never to Canvas", start.status === 302 && (start.headers.get("location") ?? "").startsWith("/integrations/canvas"), start.headers.get("location"));
// 5.0.5.4: saving a Canvas token signed out is refused before routing (any stage); no token is sent, nothing is stored.
const save = await get(API + "/credential", { ...app, "content-type": "application/json" }, { method: "POST", body: JSON.stringify({ institution: "", token: "" }) });
check("A-4g", "Canvas token save signed out: 401 owner-auth-required", save.status === 401 && (await jsonOf(save))?.error?.class === "owner-auth-required", save.status);
const cross = await get(API + "/owner/session", { "x-northstar-bff": "1", origin: "https://cross-site.invalid", "sec-fetch-site": "cross-site" });
check("A-4d", "cross-site request refused (403), no CORS", cross.status === 403 && !cross.headers.get("access-control-allow-origin"), cross.status);
const noHeader = await get(API + "/owner/session", { origin: base, "sec-fetch-site": "same-origin" });
check("A-4e", "request without the app header refused (403)", noHeader.status === 403, noHeader.status);
const unknown = await get(API + "/nothing-here", app);
// Signed out, every API path except /health and sign-in answers 401 before routing, so an unknown path is a JSON 401
// (never the app's HTML, never a stack trace).
check("A-4f", "unknown API path: JSON error, not the app page", [401, 404].includes(unknown.status) && /json/.test(unknown.headers.get("content-type") ?? ""), unknown.status);

// D1: a well-formed but unknown session token makes the Worker look it up in D1. A missing or broken binding answers
// 500; a working one answers "not signed in".
const probe = await get(API + "/owner/session", { ...app, cookie: "northstar_owner=" + randomBytes(32).toString("base64url") });
const p = await jsonOf(probe);
check("A-6", "D1 binding answers (unknown session looked up, not signed in)", probe.status === 200 && p?.authenticated === false, probe.status);

const login = await get(API + "/owner/login", { ...app, "content-type": "application/json" }, { method: "POST", body: JSON.stringify({ passphrase: "deliberately wrong live-check value" }) });
const lb = await jsonOf(login);
if (s?.configured) check("A-5", "owner sign-in configured; a wrong passphrase is refused (401)", login.status === 401 && lb?.error?.class === "unauthorized", login.status);
else check("A-5", "owner sign-in NOT configured yet: login refused (503), every route stays closed", login.status === 503, lb?.error?.message);

const passed = results.filter(r => r.ok).length;
console.log(`\n${passed}/${results.length} passed`);
if (jsonFile) writeFileSync(jsonFile, JSON.stringify({ base, expected: expected ?? null, health: h ?? null, ownerSignInConfigured: s?.configured ?? null, passed, total: results.length, results }, null, 2));
process.exitCode = passed === results.length ? 0 : 1;
