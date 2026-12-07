#!/usr/bin/env node
// Development-only secrets for the local Worker (scripts/dev-server.sh), kept in apps/worker/.wrangler/dev-server.env
// (ignored by Git) and passed with --env-file. Not .dev.vars: the Worker tests' harness reads .dev.vars, and a
// developer's local passphrase must never change what the tests see.
//   --ensure   create .dev.vars with a fresh random NORTHSTAR_BFF_SECRET if it does not exist (no owner passphrase)
//   --owner    set a DEVELOPMENT owner passphrase: read without echo, stored only as its PBKDF2 hash
// Use a passphrase that is NOT your production passphrase. Nothing here touches the deployed Worker.
import { randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const file = fileURLToPath(new URL("../.wrangler/dev-server.env", import.meta.url));
const read = () => (existsSync(file) ? readFileSync(file, "utf8") : "");
const set = (text, name, value) => {
  const line = `${name}=${value}`;
  const pattern = new RegExp(`^${name}=.*$`, "m");
  return pattern.test(text) ? text.replace(pattern, line) : (text && !text.endsWith("\n") ? text + "\n" : text) + line + "\n";
};

const mode = process.argv[2];
mkdirSync(fileURLToPath(new URL("../.wrangler", import.meta.url)), { recursive: true });
if (mode === "--ensure") {
  let text = read();
  if (!/^NORTHSTAR_BFF_SECRET=/m.test(text)) {
    text = set(text, "NORTHSTAR_BFF_SECRET", randomBytes(32).toString("base64url"));
    writeFileSync(file, text, { mode: 0o600 });
    console.error("[northstar-dev] created apps/worker/.wrangler/dev-server.env with a development server secret.");
  }
  if (!/^NORTHSTAR_OWNER_PASSPHRASE_HASH=/m.test(text)) console.error("[northstar-dev] no development owner passphrase yet: run `npm run dev:owner` in apps/worker to enable sign-in locally.");
} else if (mode === "--owner") {
  console.error("Choose a DEVELOPMENT passphrase (not your production one).");
  const result = spawnSync(process.execPath, [fileURLToPath(new URL("./hash-passphrase.mjs", import.meta.url))], { stdio: ["inherit", "pipe", "inherit"], encoding: "utf8" });
  if (result.status !== 0) process.exit(result.status ?? 1);
  // wrangler expands "$name" in --env-file files (4.171), even inside quotes; "\\$" is its escape, and the PBKDF2 hash
  // contains "$" (as in scripts/local-qualification-env.mjs).
  const hash = result.stdout.trim().replaceAll("$", "\\$");
  let text = read();
  if (!/^NORTHSTAR_BFF_SECRET=/m.test(text)) text = set(text, "NORTHSTAR_BFF_SECRET", randomBytes(32).toString("base64url"));
  writeFileSync(file, set(text, "NORTHSTAR_OWNER_PASSPHRASE_HASH", hash), { mode: 0o600 });
  console.error("[northstar-dev] development owner passphrase saved (hash only) in apps/worker/.wrangler/dev-server.env. Restart `npm run dev:server`.");
} else {
  console.error("usage: node scripts/dev-vars.mjs --ensure | --owner");
  process.exit(2);
}
