import { afterAll, describe, expect, it } from "vitest";
import { webcrypto as crypto } from "node:crypto";
import { APP, browser, startWorker, type Started } from "./support";
import { hashPassphrase, matchesHash, normalizePassphrase } from "../scripts/hash-passphrase.mjs";

/**
 * 5.0.6.5 owner sign-in repair (docs/5.0.6/QUALITY-OF-LIFE-5.0.6.5.md §1). The deploy workflow hashes the GitHub
 * environment secret NORTHSTAR_OWNER_PASSPHRASE and installs the hash on the preview Worker. These tests run the real
 * Worker in the local Cloudflare runtime; no real passphrase is used anywhere.
 */
const API = "/api/northstar/v1";
const started: Started[] = [];
afterAll(async () => { await Promise.all(started.map(item => item.server.close())); });
async function worker(secrets: Record<string, string>) { const s = await startWorker({ secrets }); started.push(s); return s; }

/** A hash made from the exact text, as every version before 5.0.6.5 made it (no normalization). */
async function legacyHash(text: string) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(text), "PBKDF2", false, ["deriveBits"]);
  const bits = new Uint8Array(await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt, iterations: 100000 }, key, 256));
  return `pbkdf2-sha256$100000$${Buffer.from(salt).toString("base64url")}$${Buffer.from(bits).toString("base64url")}`;
}

describe("owner passphrase normalization (hash tool and Worker agree)", () => {
  it("the hash tool removes surrounding whitespace and applies Unicode NFC before hashing", async () => {
    expect(normalizePassphrase("  river lantern quartz 42\n")).toBe("river lantern quartz 42");
    expect(normalizePassphrase("cafe\u0301 orbit meadow")).toBe("caf\u00e9 orbit meadow");
    const hash = await hashPassphrase("river lantern quartz 42\n");
    expect(await matchesHash("river lantern quartz 42", hash)).toBe(true);
    expect(await matchesHash("river lantern quartz 4", hash)).toBe(false);
  });

  it("a secret pasted with a trailing newline signs in with the passphrase as typed; a wrong one is refused", async () => {
    const s = await worker({ NORTHSTAR_OWNER_PASSPHRASE_HASH: await hashPassphrase("river lantern quartz 42\n"), NORTHSTAR_OWNER_PASSPHRASE_SET_AT: "2026-12-18T09:15:00Z" });
    const session = await (await browser(s).request(API + "/owner/session", { headers: APP })).json() as Record<string, unknown>;
    expect(session).toMatchObject({ configured: true, authenticated: false, passphraseSetAt: "2026-12-18T09:15:00Z" });
    expect(JSON.stringify(session)).not.toMatch(/pbkdf2|river/);
    expect((await browser(s).login("river lantern quartz 42")).status).toBe(200);
    expect((await browser(s).login(" river lantern quartz 42 ")).status).toBe(200); // autofill or a stray space
    expect((await browser(s).login("cafe\u0301 orbit meadow")).status).toBe(401);
    const wrong = await browser(s).login("river lantern quartz 43");
    expect(wrong.status).toBe(401);
    expect(JSON.stringify(await wrong.json())).not.toMatch(/river|pbkdf2/);
  });

  it("a hash installed before 5.0.6.5 keeps working, including one made from text with surrounding spaces", async () => {
    const s = await worker({ NORTHSTAR_OWNER_PASSPHRASE_HASH: await legacyHash(" spaced owner phrase 7 "), NORTHSTAR_OWNER_PASSPHRASE_SET_AT: "not a date" });
    expect((await browser(s).login(" spaced owner phrase 7 ")).status).toBe(200);
    expect((await browser(s).login("spaced owner phrase 8")).status).toBe(401);
    expect(await (await browser(s).request(API + "/owner/session", { headers: APP })).json()).toMatchObject({ passphraseSetAt: null });
  });

  it("rotation: the Worker accepts only the passphrase whose hash it holds; the previous one is refused", async () => {
    const before = await worker({ NORTHSTAR_OWNER_PASSPHRASE_HASH: await hashPassphrase("first owner phrase 2026") });
    expect((await browser(before).login("first owner phrase 2026")).status).toBe(200);
    expect((await browser(before).login("second owner phrase 2026")).status).toBe(401); // changed in GitHub, not yet deployed
    const after = await worker({ NORTHSTAR_OWNER_PASSPHRASE_HASH: await hashPassphrase("second owner phrase 2026") });
    expect((await browser(after).login("second owner phrase 2026")).status).toBe(200);
    expect((await browser(after).login("first owner phrase 2026")).status).toBe(401);
  });
});
