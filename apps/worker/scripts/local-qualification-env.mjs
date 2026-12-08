// Test-only secrets for the local qualification server. The passphrase is a fixed, published test value used only
// against the local runtime; it is not, and must never be, the owner's passphrase.
import { randomBytes } from "node:crypto";
import { hashPassphrase } from "./hash-passphrase.mjs";

export const LOCAL_QUALIFICATION_PASSPHRASE = "northstar local qualification only";
// Wrangler expands "$name" in env files even inside quotes; "\$" is its escape, and the PBKDF2 hash contains "$".
const escaped = (await hashPassphrase(LOCAL_QUALIFICATION_PASSPHRASE)).replaceAll("$", "\\$");
// NORTHSTAR_CREDENTIAL_KEY_G1: a random key for this local run only (personal-token mode, 5.0.5.4); never a deployed key.
process.stdout.write(`NORTHSTAR_OWNER_PASSPHRASE_HASH=${escaped}\nNORTHSTAR_BFF_SECRET=${randomBytes(32).toString("base64url")}\nNORTHSTAR_CREDENTIAL_KEY_G1=${randomBytes(32).toString("base64url")}\n`);
