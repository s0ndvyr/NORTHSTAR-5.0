// NORTHSTAR application version: rules, application-code fingerprint and version ledger.
// Policy: docs/VERSIONING-POLICY.md (owner requirement, Phase 5.0.3, 2026-12-02).
//
//   npm run version:status   show the version, the code fingerprint and whether the ledger agrees
//   npm run version:record   record the current code under the current version (refused once that version is frozen)
//   npm run version:freeze   freeze the current version (done when a build is qualified or handed to the owner)
//   npm run version:bump     start the next application update: 5.0.3 -> 5.0.3.1 (package.json, lockfile, ledger)
//
// The single source of the version is apps/web/package.json "version". vite.config.ts reads it (and validates it with
// parseAppVersion) into the build identity shown in the top bar, the browser title, Settings, the service-worker build ID
// and backups. scripts/app-version.test.mjs (run by `npm run test`, so by qualify.sh and CI) fails when:
//   - the version is malformed, or package-lock.json disagrees with package.json;
//   - the version is behind the newest phase document folder (docs/5.0.N), the 5.0.3 incident;
//   - the application code differs from what the ledger recorded for the current version.
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { readFileSync, readdirSync, statSync, writeFileSync, existsSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";

export const APP_DIR = fileURLToPath(new URL("..", import.meta.url));
export const REPO_DIR = join(APP_DIR, "..", "..");
export const LEDGER_PATH = join(APP_DIR, "release", "app-versions.json");

// ---------------------------------------------------------------------------------------------------------------------
// Version rules
// ---------------------------------------------------------------------------------------------------------------------
const PATTERN = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:\.([1-9]\d*))?$/;

/** "5.0.3" -> { major 5, minor 0, phase 3, patch 0 }; "5.0.3.2" -> patch 2; anything else -> null. */
export function parseAppVersion(value) {
  const match = typeof value === "string" ? PATTERN.exec(value) : null;
  if (!match) return null;
  return { major: Number(match[1]), minor: Number(match[2]), phase: Number(match[3]), patch: match[4] ? Number(match[4]) : 0 };
}
export function formatAppVersion(version) {
  const base = version.major + "." + version.minor + "." + version.phase;
  return version.patch > 0 ? base + "." + version.patch : base;
}
/** The phase a version belongs to: "5.0.3" for 5.0.3 and for 5.0.3.2. */
export function phaseOfVersion(value) {
  const parsed = parseAppVersion(value);
  return parsed ? parsed.major + "." + parsed.minor + "." + parsed.phase : null;
}
/** The next application update in the same phase: 5.0.3 -> 5.0.3.1 -> 5.0.3.2. */
export function nextPatchVersion(value) {
  const parsed = parseAppVersion(value);
  if (!parsed) throw new Error("Not a NORTHSTAR application version: " + value);
  return formatAppVersion({ ...parsed, patch: parsed.patch + 1 });
}
export function compareAppVersions(a, b) {
  const x = parseAppVersion(a), y = parseAppVersion(b);
  if (!x || !y) throw new Error("Not a NORTHSTAR application version: " + (!x ? a : b));
  return x.major - y.major || x.minor - y.minor || x.phase - y.phase || x.patch - y.patch;
}
/** Throws with a clear message unless the value is a valid application version (used by vite.config.ts). */
export function assertAppVersion(value, where = "apps/web/package.json") {
  if (!parseAppVersion(value)) throw new Error(`${where}: "${value}" is not a NORTHSTAR application version (5.0.3 or 5.0.3.1; see docs/VERSIONING-POLICY.md).`);
  return value;
}

// ---------------------------------------------------------------------------------------------------------------------
// Application-code fingerprint
// ---------------------------------------------------------------------------------------------------------------------
// What counts as application code: everything that changes the built or served application. Tests, journeys, tooling
// scripts, documents and the ledger itself do not. package.json and package-lock.json count without their own version
// fields (so a version bump alone does not change the fingerprint, and a dependency change does).
// Since 5.0.5 the application also has a server: the `northstar-505` Worker (apps/worker). Its served code, migrations
// and deployment configuration count too (paths "../worker/…", relative to apps/web); its tests and scripts do not, and
// worker-configuration.d.ts is generated. Added in 5.0.5.1, when the Worker changed for deployment while the web code
// did not: before that, a server change could not register as an application change.
const CODE_DIRS = ["src/", "server/", "public/", "../worker/src/", "../worker/migrations/"];
const CODE_FILES = new Set(["index.html", "vite.config.ts", "tsconfig.json", "tsconfig.server.json", "tsconfig.node.json", "package.json", "package-lock.json",
  "../worker/wrangler.jsonc", "../worker/package.json", "../worker/package-lock.json", "../worker/tsconfig.json"]);
export function isApplicationCodePath(path) {
  if (/\.test\.(ts|tsx|mjs|js)$/.test(path) || path === "server/test-support.ts" || path === "../worker/src/worker-configuration.d.ts") return false;
  return CODE_FILES.has(path) || CODE_DIRS.some(dir => path.startsWith(dir));
}
function normalize(path, text) {
  const unix = text.replace(/\r\n/g, "\n");
  const name = path.replace(/^\.\.\/worker\//, "");
  if (name === "package.json") { const json = JSON.parse(unix); delete json.version; return JSON.stringify(json); }
  if (name === "package-lock.json") {
    const json = JSON.parse(unix);
    delete json.version;
    if (json.packages && json.packages[""]) delete json.packages[""].version;
    return JSON.stringify(json);
  }
  return unix;
}
/** Fingerprint of a map { path relative to apps/web -> file text }. Only application-code paths count. */
export function fingerprintFiles(files) {
  const hash = createHash("sha256");
  for (const path of Object.keys(files).filter(isApplicationCodePath).sort()) {
    hash.update(path + "\0" + createHash("sha256").update(normalize(path, files[path])).digest("hex") + "\n");
  }
  return "sha256:" + hash.digest("hex");
}
function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) { if (name !== "node_modules") walk(path, out); } else out.push(path);
  }
  return out;
}
/** Application-code files of the working tree (Git-tracked or not; ignored build output is never under these paths). */
export function workingTreeFiles() {
  const files = {};
  for (const dir of CODE_DIRS) if (existsSync(join(APP_DIR, dir))) for (const path of walk(join(APP_DIR, dir))) {
    const rel = relative(APP_DIR, path).split(sep).join("/");
    if (isApplicationCodePath(rel)) files[rel] = readFileSync(path, "utf8");
  }
  for (const name of CODE_FILES) if (existsSync(join(APP_DIR, name))) files[name] = readFileSync(join(APP_DIR, name), "utf8");
  return files;
}
/** Application-code files of a commit (for recording a past version's fingerprint). */
export function commitFiles(commit) {
  const run = args => execFileSync("git", ["-C", REPO_DIR, ...args], { encoding: "utf8", maxBuffer: 256 * 1024 * 1024 });
  const files = {};
  for (const path of run(["ls-tree", "-r", "--name-only", commit, "--", "apps/web", "apps/worker"]).split("\n").filter(Boolean)) {
    const rel = path.startsWith("apps/worker/") ? "../worker/" + path.slice("apps/worker/".length) : path.slice("apps/web/".length);
    if (isApplicationCodePath(rel)) files[rel] = run(["show", commit + ":" + path]);
  }
  return files;
}

// ---------------------------------------------------------------------------------------------------------------------
// Package version and ledger
// ---------------------------------------------------------------------------------------------------------------------
export function readPackageVersions() {
  const pkg = JSON.parse(readFileSync(join(APP_DIR, "package.json"), "utf8"));
  const lock = JSON.parse(readFileSync(join(APP_DIR, "package-lock.json"), "utf8"));
  const versions = { packageJson: pkg.version, lockRoot: lock.version, lockPackage: lock.packages?.[""]?.version };
  const workerDir = join(APP_DIR, "..", "worker");
  if (existsSync(join(workerDir, "package.json"))) {
    const workerLock = existsSync(join(workerDir, "package-lock.json")) ? JSON.parse(readFileSync(join(workerDir, "package-lock.json"), "utf8")) : {};
    versions.worker = [JSON.parse(readFileSync(join(workerDir, "package.json"), "utf8")).version, workerLock.version, workerLock.packages?.[""]?.version];
  }
  return versions;
}
export function readLedger() { return JSON.parse(readFileSync(LEDGER_PATH, "utf8")); }
function writeLedger(ledger) { writeFileSync(LEDGER_PATH, JSON.stringify(ledger, null, 2) + "\n"); }
/** The newest phase document folder, e.g. "5.0.3" when docs/5.0.3 exists (a phase starts by creating it). */
export function newestPhaseFolder() {
  const phases = readdirSync(join(REPO_DIR, "docs")).filter(name => /^\d+\.\d+\.\d+$/.test(name) && parseAppVersion(name));
  return phases.sort(compareAppVersions).at(-1) ?? null;
}

/** Every problem with the current version, or [] (used by the tests and by `version:status`). */
export function versionProblems({ versions = readPackageVersions(), ledger = readLedger(), fingerprint = fingerprintFiles(workingTreeFiles()), phaseFolder = newestPhaseFolder() } = {}) {
  const problems = [];
  const current = versions.packageJson;
  if (!parseAppVersion(current)) return [`package.json version "${current}" is not a NORTHSTAR application version (5.0.3 or 5.0.3.1).`];
  if (versions.lockRoot !== current || versions.lockPackage !== current) problems.push(`package-lock.json says ${versions.lockRoot}/${versions.lockPackage} but package.json says ${current}: run npm install (or npm run version:bump) so they agree.`);
  if (versions.worker && versions.worker.some(version => version !== current)) problems.push(`The Worker (apps/worker package.json and package-lock.json) says ${versions.worker.join("/")} but the application is ${current}: npm run version:bump sets both; they must agree.`);
  if (phaseFolder && compareAppVersions(phaseOfVersion(current), phaseFolder) < 0) problems.push(`The newest phase is ${phaseFolder} (docs/${phaseFolder}) but the application still says ${current}. The first build of a phase is the phase number: set it to ${phaseFolder}.`);
  const entries = ledger.versions ?? [];
  const seen = new Set();
  for (let i = 0; i < entries.length; i += 1) {
    const entry = entries[i];
    if (!parseAppVersion(entry.version)) problems.push(`Ledger entry "${entry.version}" is not a valid version.`);
    if (seen.has(entry.version)) problems.push(`Ledger lists ${entry.version} twice: a version is never reused.`);
    seen.add(entry.version);
    if (i > 0 && parseAppVersion(entry.version) && parseAppVersion(entries[i - 1].version) && compareAppVersions(entry.version, entries[i - 1].version) <= 0) problems.push(`Ledger versions must increase: ${entry.version} follows ${entries[i - 1].version}.`);
    const same = entries.findIndex(other => other !== entry && other.fingerprint === entry.fingerprint);
    if (same !== -1 && same < i) problems.push(`${entry.version} has the same application code as ${entries[same].version}: do not increment the version without an application change.`);
  }
  const entry = entries.find(item => item.version === current);
  const latest = entries.at(-1);
  if (!entry) problems.push(`Version ${current} is not in the ledger (apps/web/release/app-versions.json): run npm run version:record.`);
  else {
    if (latest && latest.version !== current) problems.push(`The ledger's newest version is ${latest.version} but the application says ${current}: an older version must never come back.`);
    if (entry.fingerprint !== fingerprint) problems.push(entry.frozen
      ? `The application code changed after ${current} was frozen (delivered or qualified). Give the change the next version: npm run version:bump (${nextPatchVersion(current)}), then npm run version:record.`
      : `The application code changed since ${current} was recorded: run npm run version:record.`);
  }
  return problems;
}

// ---------------------------------------------------------------------------------------------------------------------
// Command line
// ---------------------------------------------------------------------------------------------------------------------
function setPackageVersion(next) {
  for (const name of ["package.json", "package-lock.json", "../worker/package.json", "../worker/package-lock.json"]) {
    const path = join(APP_DIR, name);
    if (!existsSync(path)) continue;
    const json = JSON.parse(readFileSync(path, "utf8"));
    json.version = next;
    if (name.endsWith("package-lock.json") && json.packages?.[""]) json.packages[""].version = next; // both lockfiles (fixed in 5.0.5.2)
    writeFileSync(path, JSON.stringify(json, null, 2) + "\n");
  }
}
function main(command, args) {
  const today = new Date().toISOString().slice(0, 10);
  const { packageJson: current } = readPackageVersions();
  const ledger = readLedger();
  const fingerprint = fingerprintFiles(workingTreeFiles());
  const entry = ledger.versions.find(item => item.version === current);
  if (command === "status") {
    console.log(`version ${current}  fingerprint ${fingerprint}  ledger: ${entry ? (entry.frozen ? "frozen" : "recorded") + (entry.fingerprint === fingerprint ? ", matches" : ", DIFFERENT CODE") : "not recorded"}`);
    const problems = versionProblems();
    for (const problem of problems) console.log("problem: " + problem);
    return problems.length ? 1 : 0;
  }
  if (command === "record") {
    if (entry?.frozen && entry.fingerprint !== fingerprint) { console.error(`${current} is frozen and the code changed. Run npm run version:bump first.`); return 1; }
    if (entry) { entry.fingerprint = fingerprint; entry.recorded = today; }
    else ledger.versions.push({ version: current, fingerprint, frozen: false, recorded: today, note: args.join(" ") || "" });
    writeLedger(ledger);
    console.log(`recorded ${current} ${fingerprint}`);
    return 0;
  }
  if (command === "freeze") {
    if (!entry || entry.fingerprint !== fingerprint) { console.error(`Record ${current} first (npm run version:record).`); return 1; }
    entry.frozen = true; entry.frozenOn = today; if (args.length) entry.note = args.join(" ");
    writeLedger(ledger);
    console.log(`froze ${current}`);
    return 0;
  }
  if (command === "bump") {
    if (entry && !entry.frozen) { console.error(`${current} is not frozen yet (not delivered): keep working under ${current}.`); return 1; }
    const next = nextPatchVersion(current);
    setPackageVersion(next);
    console.log(`application version ${current} -> ${next}; run npm run version:record after the change`);
    return 0;
  }
  console.error("usage: node scripts/app-version.mjs status|record|freeze|bump [note]");
  return 2;
}
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) process.exit(main(process.argv[2], process.argv.slice(3)));
