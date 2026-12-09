// Version consistency safeguards (docs/VERSIONING-POLICY.md; owner requirement after the 5.0.3 version mismatch).
// Runs in `npm run test`, so in qualify.sh and CI. Each rule also has a negative control on in-memory data.
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import {
  APP_DIR, assertAppVersion, compareAppVersions, fingerprintFiles, isApplicationCodePath, newestPhaseFolder, nextPatchVersion,
  parseAppVersion, phaseOfVersion, readLedger, readPackageVersions, versionProblems, workingTreeFiles,
} from "./app-version.mjs";

describe("version format: 5.0.3 for a phase's first build, then 5.0.3.1, 5.0.3.2, …", () => {
  it("accepts phase and patch versions and rejects everything else", () => {
    expect(parseAppVersion("5.0.3")).toEqual({ major: 5, minor: 0, phase: 3, patch: 0 });
    expect(parseAppVersion("5.0.3.2")).toEqual({ major: 5, minor: 0, phase: 3, patch: 2 });
    for (const bad of ["5.0", "5.0.3.0", "5.0.03", "v5.0.3", "5.0.3-beta", "5.0.3.1.1", "", null]) expect(parseAppVersion(bad), String(bad)).toBeNull();
    expect(() => assertAppVersion("5.0.3.0")).toThrow(/not a NORTHSTAR application version/);
  });
  it("numbers updates in order and orders versions numerically", () => {
    expect(nextPatchVersion("5.0.3")).toBe("5.0.3.1");
    expect(nextPatchVersion("5.0.3.1")).toBe("5.0.3.2");
    expect(nextPatchVersion("5.0.2.9")).toBe("5.0.2.10");
    expect(phaseOfVersion("5.0.3.2")).toBe("5.0.3");
    expect(compareAppVersions("5.0.3.10", "5.0.3.9")).toBeGreaterThan(0);
    expect(compareAppVersions("5.0.4", "5.0.3.12")).toBeGreaterThan(0);
    expect(compareAppVersions("5.0.3", "5.0.3.1")).toBeLessThan(0);
  });
});

describe("the repository's version is consistent", () => {
  it("package.json, package-lock.json, the newest phase and the ledger agree, and the code is what the ledger recorded", () => {
    expect(versionProblems()).toEqual([]);
  });
  it("the current version is the Phase 5.0.3 build (not the stale 5.0.2 label)", () => {
    const { packageJson } = readPackageVersions();
    expect(phaseOfVersion(packageJson)).toBe(newestPhaseFolder());
    expect(compareAppVersions(packageJson, "5.0.3")).toBeGreaterThanOrEqual(0);
  });
  it("the build reads its version from package.json only (no second hard-coded version in the application)", () => {
    const vite = readFileSync(new URL("../vite.config.ts", import.meta.url), "utf8");
    expect(vite).toMatch(/assertAppVersion\(JSON\.parse\(readFileSync\(new URL\("\.\/package\.json"/);
    const files = workingTreeFiles();
    const literal = /["'`]5\.\d+\.\d+(?:\.\d+)?["'`]/;
    const offenders = Object.entries(files).filter(([path, text]) => /^(src|server|public)\//.test(path) && literal.test(text)).map(([path]) => path);
    expect(offenders).toEqual([]);
  });
});

describe("negative controls (in-memory)", () => {
  const ok = { versions: { packageJson: "5.0.3", lockRoot: "5.0.3", lockPackage: "5.0.3" }, phaseFolder: "5.0.3", fingerprint: "sha256:b",
    ledger: { versions: [{ version: "5.0.2", fingerprint: "sha256:a", frozen: true }, { version: "5.0.3", fingerprint: "sha256:b", frozen: true }] } };
  const problems = change => versionProblems({ ...ok, ...change });

  it("a consistent state has no problems", () => expect(problems({})).toEqual([]));
  it("the 5.0.3 incident: the version still says 5.0.2 while the newest phase is 5.0.3", () => {
    expect(problems({ versions: { packageJson: "5.0.2", lockRoot: "5.0.2", lockPackage: "5.0.2" }, fingerprint: "sha256:a" }).join(" ")).toMatch(/newest phase is 5\.0\.3/);
  });
  it("the lockfile disagrees with package.json", () => expect(problems({ versions: { packageJson: "5.0.3", lockRoot: "5.0.2", lockPackage: "5.0.3" } }).join(" ")).toMatch(/package-lock\.json/));
  it("code changed after the version was frozen: the next version is required", () => {
    expect(problems({ fingerprint: "sha256:c" }).join(" ")).toMatch(/changed after 5\.0\.3 was frozen.*5\.0\.3\.1/);
  });
  it("code changed under a version still in development: it must be recorded", () => {
    expect(problems({ fingerprint: "sha256:c", ledger: { versions: [ok.ledger.versions[0], { version: "5.0.3", fingerprint: "sha256:b", frozen: false }] } }).join(" ")).toMatch(/version:record/);
  });
  it("an unrecorded version, a reused version, an older version coming back, and a bump without a code change", () => {
    expect(problems({ versions: { packageJson: "5.0.3.1", lockRoot: "5.0.3.1", lockPackage: "5.0.3.1" } }).join(" ")).toMatch(/not in the ledger/);
    expect(problems({ ledger: { versions: [...ok.ledger.versions, { version: "5.0.3", fingerprint: "sha256:z", frozen: true }] } }).join(" ")).toMatch(/twice/);
    expect(problems({ ledger: { versions: [...ok.ledger.versions, { version: "5.0.3.1", fingerprint: "sha256:d", frozen: true }] } }).join(" ")).toMatch(/older version must never come back/);
    expect(problems({ ledger: { versions: [...ok.ledger.versions, { version: "5.0.3.1", fingerprint: "sha256:b", frozen: false }] }, versions: { packageJson: "5.0.3.1", lockRoot: "5.0.3.1", lockPackage: "5.0.3.1" } }).join(" ")).toMatch(/same application code/);
  });
  it("the Worker's package version must equal the application version (5.0.5.1: no mixed-version metadata)", () => {
    expect(problems({ versions: { ...ok.versions, worker: ["5.0.3", "5.0.3", "5.0.3"] } })).toEqual([]);
    expect(problems({ versions: { ...ok.versions, worker: ["5.0.2", "5.0.3", "5.0.3"] } }).join(" ")).toMatch(/The Worker .* says 5\.0\.2/);
  });
  it("a malformed version is refused", () => expect(problems({ versions: { packageJson: "5.0.3.0", lockRoot: "5.0.3.0", lockPackage: "5.0.3.0" } }).join(" ")).toMatch(/not a NORTHSTAR application version/));
});

describe("application-code fingerprint", () => {
  const base = { "src/App.tsx": "app", "src/x.test.ts": "test", "package.json": JSON.stringify({ name: "w", version: "5.0.3", dependencies: { a: "1" } }), "e2e/j.pw.mjs": "journey", "scripts/s.mjs": "tool" };
  it("changes with application code, CSS and dependencies", () => {
    const before = fingerprintFiles(base);
    expect(fingerprintFiles({ ...base, "src/App.tsx": "app2" })).not.toBe(before);
    expect(fingerprintFiles({ ...base, "src/workspaces-503.css": ".a{}" })).not.toBe(before);
    expect(fingerprintFiles({ ...base, "package.json": JSON.stringify({ name: "w", version: "5.0.3", dependencies: { a: "2" } }) })).not.toBe(before);
  });
  it("does not change with tests, journeys, tooling, documents, line endings or the version number itself", () => {
    const before = fingerprintFiles(base);
    expect(fingerprintFiles({ ...base, "src/x.test.ts": "changed", "e2e/j.pw.mjs": "changed", "scripts/s.mjs": "changed", "README.md": "doc" })).toBe(before);
    expect(fingerprintFiles({ ...base, "src/App.tsx": "app".replace(/\n/g, "\r\n") })).toBe(before);
    expect(fingerprintFiles({ ...base, "package.json": JSON.stringify({ name: "w", version: "5.0.3.1", dependencies: { a: "1" } }) })).toBe(before);
    expect(isApplicationCodePath("server/test-support.ts")).toBe(false);
    expect(isApplicationCodePath("server/bff/handler.ts")).toBe(true);
    expect(isApplicationCodePath("public/sw.js")).toBe(true);
  });
  it("the server (the northstar-505 Worker) counts: its code, migrations and deployment configuration, not its tests or generated types", () => {
    const before = fingerprintFiles(base);
    expect(fingerprintFiles({ ...base, "../worker/src/index.ts": "worker" })).not.toBe(before);
    expect(fingerprintFiles({ ...base, "../worker/wrangler.jsonc": "{}" })).not.toBe(before);
    expect(fingerprintFiles({ ...base, "../worker/migrations/0003.sql": "--" })).not.toBe(before);
    expect(fingerprintFiles({ ...base, "../worker/test/x.test.ts": "t", "../worker/scripts/s.mjs": "s", "../worker/src/worker-configuration.d.ts": "generated" })).toBe(before);
    const workerPkg = version => ({ ...base, "../worker/package.json": JSON.stringify({ name: "@northstar/worker", version, dependencies: { b: "1" } }) });
    expect(fingerprintFiles(workerPkg("5.0.5"))).toBe(fingerprintFiles(workerPkg("5.0.5.1")));
  });
  it("the ledger records 5.0.2 and 5.0.3 as different application code", () => {
    const ledger = readLedger();
    const [v502, v503] = ["5.0.2", "5.0.3"].map(version => ledger.versions.find(entry => entry.version === version));
    expect(v502?.frozen).toBe(true);
    expect(v503).toBeDefined();
    expect(v502.fingerprint).not.toBe(v503.fingerprint);
    expect(APP_DIR).toMatch(/apps[\\/]web[\\/]?$/);
  });
});
