#!/usr/bin/env node
// Development-only secrets for the local Worker (scripts/dev-server.sh), kept in apps/worker/.wrangler/dev-server.env
// (ignored by Git) and passed with --env-file. Not .dev.vars: the Worker tests' harness reads .dev.vars, and a
// developer's local passphrase must never change what the tests see.
//   --ensure   create the file with a fresh random NORTHSTAR_BFF_SECRET if it does not exist. If the environment variable
//              NORTHSTAR_DEV_OWNER_PASSPHRASE is set (on GitHub: a Codespaces secret, set in the browser), store its
//              PBKDF2 hash as the development owner passphrase (again only when it changed). No terminal prompt.
//   --owner    set a DEVELOPMENT owner passphrase interactively: read without echo, stored only as its PBKDF2 hash
// Use a passphrase that is NOT your production passphrase. Nothing here touches the deployed Worker.
import { randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { hashPassphrase, matchesHash } from "./hash-passphrase.mjs";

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
  // 5.0.5.4 Stage D: the committed configuration uses the personal token, so the simulated development server needs a
  // credential key too. A random DEVELOPMENT key, created once; never the deployed one (that exists only in Cloudflare).
  if (!/^NORTHSTAR_CREDENTIAL_KEY_G1=/m.test(text)) {
    text = set(text, "NORTHSTAR_CREDENTIAL_KEY_G1", randomBytes(32).toString("base64url"));
    writeFileSync(file, text, { mode: 0o600 });
  }
  const fromSecret = process.env.NORTHSTAR_DEV_OWNER_PASSPHRASE;
  const stored = /^NORTHSTAR_OWNER_PASSPHRASE_HASH=(.*)$/m.exec(text)?.[1];
  if (fromSecret && fromSecret.length < 12) {
    console.error("[northstar-dev] NORTHSTAR_DEV_OWNER_PASSPHRASE is shorter than 12 characters, so it was not used. Change the Codespaces secret.");
  } else if (fromSecret && !(await matchesHash(fromSecret, stored))) {
    // "\\$": wrangler expands "$name" in --env-file files (see --owner below).
    text = set(text, "NORTHSTAR_OWNER_PASSPHRASE_HASH", (await hashPassphrase(fromSecret)).replaceAll("$", "\\$"));
    writeFileSync(file, text, { mode: 0o600 });
    console.error("[northstar-dev] development owner passphrase taken from NORTHSTAR_DEV_OWNER_PASSPHRASE (stored as its hash only).");
  } else if (!stored) {
    console.error("[northstar-dev] no development owner passphrase yet. In GitHub: Settings > Codespaces > Secrets > NORTHSTAR_DEV_OWNER_PASSPHRASE (a DEVELOPMENT passphrase, 12+ characters), then restart the codespace. On a computer: `npm run dev:owner` in apps/worker.");
  }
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
