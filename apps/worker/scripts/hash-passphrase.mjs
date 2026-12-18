#!/usr/bin/env node
// Produces the value of the Worker secret NORTHSTAR_OWNER_PASSPHRASE_HASH. Used by the deploy workflow (passphrase from
// the GitHub environment secret NORTHSTAR_OWNER_PASSPHRASE, piped) and by the development backend (Codespaces secret
// NORTHSTAR_DEV_OWNER_PASSPHRASE, scripts/dev-vars.mjs), so no hidden terminal prompt is needed; `npm run owner:hash`
// still works on a computer. The passphrase is read from the terminal without echo (or from standard input when piped) and is never written
// anywhere; only the PBKDF2-SHA-256 hash is printed. Put the printed line into the Worker's secret store
// (`wrangler secret put NORTHSTAR_OWNER_PASSPHRASE_HASH`, only once deployment is authorized). Never into chat or Git.
import { webcrypto as crypto } from "node:crypto";
import { stdin, stdout, stderr } from "node:process";

const ITERATIONS = 100000; // the Workers runtime's PBKDF2 maximum
const MIN_LENGTH = 12;

const b64url = bytes => Buffer.from(bytes).toString("base64url");

/** 5.0.6.5: identical to the Worker's normalizePassphrase (src/owner-auth.ts): Unicode NFC, no surrounding whitespace. */
export const normalizePassphrase = passphrase => String(passphrase).normalize("NFC").trim();

export async function hashPassphrase(passphrase, salt = crypto.getRandomValues(new Uint8Array(16))) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(normalizePassphrase(passphrase)), "PBKDF2", false, ["deriveBits"]);
  const bits = new Uint8Array(await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt, iterations: ITERATIONS }, key, 256));
  return `pbkdf2-sha256$${ITERATIONS}$${b64url(salt)}$${b64url(bits)}`;
}

/** Whether `passphrase` is the one behind `stored` (a hash made above; "\\$" escapes as in --env-file are accepted). */
export async function matchesHash(passphrase, stored) {
  const value = String(stored ?? "").replaceAll("\\$", "$");
  const match = /^pbkdf2-sha256\$(\d+)\$([A-Za-z0-9_-]+)\$([A-Za-z0-9_-]+)$/.exec(value);
  if (!match || Number(match[1]) !== ITERATIONS) return false;
  return (await hashPassphrase(passphrase, new Uint8Array(Buffer.from(match[2], "base64url")))) === value;
}

function readHidden(prompt) {
  return new Promise((resolve, reject) => {
    stderr.write(prompt);
    let value = "";
    stdin.setRawMode(true);
    stdin.resume();
    stdin.setEncoding("utf8");
    const onData = chunk => {
      for (const char of chunk) {
        if (char === "\r" || char === "\n") { stdin.setRawMode(false); stdin.pause(); stdin.off("data", onData); stderr.write("\n"); resolve(value); return; }
        if (char === "\u0003") { stdin.setRawMode(false); reject(new Error("cancelled")); return; }
        if (char === "\u007f") value = value.slice(0, -1); else value += char;
      }
    };
    stdin.on("data", onData);
  });
}

async function readPiped() {
  let text = "";
  for await (const chunk of stdin) text += chunk;
  return text.replace(/\r?\n$/, "");
}

async function main() {
  let passphrase;
  if (stdin.isTTY) {
    passphrase = await readHidden("Owner passphrase: ");
    if (passphrase !== await readHidden("Repeat passphrase: ")) { stderr.write("The passphrases do not match.\n"); return 1; }
  } else {
    passphrase = await readPiped();
  }
  const normalized = normalizePassphrase(passphrase);
  if (normalized.length < MIN_LENGTH) { stderr.write(`Use at least ${MIN_LENGTH} characters (a few unrelated words work well).\n`); return 1; }
  // Reported without the value, so a deploy log can say why a pasted secret now works (5.0.6.5).
  if (normalized !== passphrase) stderr.write("Note: surrounding spaces or line breaks were removed before hashing; sign in without them.\n");
  stdout.write(await hashPassphrase(passphrase) + "\n");
  return 0;
}

if (import.meta.url === `file://${process.argv[1]}`) process.exitCode = await main();
