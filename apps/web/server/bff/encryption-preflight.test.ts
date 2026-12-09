import { describe, expect, it } from "vitest";
import { createHarness } from "../test-support";
import { BFF_HEADER, credentialErrorMessage, parseConnectionStatus } from "../../src/domain/bff-contract";
import { FIXTURE_PERSONAL_TOKEN } from "../fixtures/fixture-canvas";
import { FIXTURE_TENANT_SCOPE } from "../fixtures/canvas-fixture-data";
import { BffConfigError, CredentialKeyConfigError, credentialKeysFromEnv } from "./config";
import { createMemoryCredentialStore } from "./credential-store";
import { base64url, credentialKeyGenerationOf, credentialKeyring, credentialSelfTest, sealCredential, type CredentialKeyring } from "./crypto";

// NORTHSTAR 5.0.5.5: encryption preflight. Before the owner creates a real Canvas token, the Canvas page must show
// whether this server can actually encrypt and decrypt with its configured key. Simulated tenant; synthetic tokens only.

const app = { [BFF_HEADER]: "1", "content-type": "application/json" };
const secret = () => crypto.getRandomValues(new Uint8Array(32));
const key = () => base64url(secret());

/** A keyring whose current key can encrypt but not decrypt: the self-test must catch it. */
async function brokenRing(): Promise<CredentialKeyring> {
  const good = await credentialKeyring({ secret: secret(), generation: 1 });
  const encryptOnly = await crypto.subtle.importKey("raw", secret() as BufferSource, "AES-GCM", false, ["encrypt"]);
  return { current: { ...good.current, key: encryptOnly }, previous: null };
}

async function harnessWith(ring?: CredentialKeyring) {
  const store = createMemoryCredentialStore();
  const harness = await createHarness({ authMode: "personal-token", credentialStore: store, configure: config => { if (ring) config.credentialKeys = ring; } });
  const upstream: string[] = [];
  const original = harness.config.upstreamFetch;
  harness.config.upstreamFetch = async (input, init) => { upstream.push((init?.method ?? "GET") + " " + new URL(String(input)).pathname); return original(input, init); };
  const status = async () => parseConnectionStatus(await (await harness.browserFetch("/api/northstar/v1/connection", { headers: app })).json());
  const save = () => harness.browserFetch("/api/northstar/v1/credential", { method: "POST", headers: app, body: JSON.stringify({ institution: FIXTURE_TENANT_SCOPE, token: FIXTURE_PERSONAL_TOKEN }) });
  return { harness, store, upstream, status, save };
}

describe("encryption self-test (crypto)", () => {
  it("passes with a working key, fails with a key that cannot decrypt, and never returns the probe", async () => {
    expect(await credentialSelfTest(await credentialKeyring({ secret: secret(), generation: 1 }), "aad")).toBe(true);
    expect(await credentialSelfTest(await brokenRing(), "aad")).toBe(false);
  });

  it("reads which generation sealed an envelope without decrypting it", async () => {
    const g1 = secret(), g2 = secret();
    const ring1 = await credentialKeyring({ secret: g1, generation: 1 });
    const sealed = await sealCredential(ring1, "synthetic-token-value-0001", "aad");
    const rotated = await credentialKeyring({ secret: g2, generation: 2 }, { secret: g1, generation: 1 });
    expect(credentialKeyGenerationOf(ring1, sealed)).toBe(1);
    expect(credentialKeyGenerationOf(rotated, sealed)).toBe(1);
    expect(credentialKeyGenerationOf(rotated, await sealCredential(rotated, "synthetic-token-value-0001", "aad"))).toBe(2);
    expect(credentialKeyGenerationOf(await credentialKeyring({ secret: g2, generation: 2 }), sealed)).toBeNull();
    expect(credentialKeyGenerationOf(ring1, null)).toBeNull();
    expect(credentialKeyGenerationOf(ring1, "not-an-envelope")).toBeNull();
  });

  it("key configuration problems are a distinct error that names the secret, never its value", async () => {
    const short = base64url(crypto.getRandomValues(new Uint8Array(16)));
    for (const [env, pattern] of [
      [{}, /NORTHSTAR_CREDENTIAL_KEY_G1 is required/],
      [{ NORTHSTAR_CREDENTIAL_KEY_G1: "not base64url!" }, /NORTHSTAR_CREDENTIAL_KEY_G1 is not base64url/],
      [{ NORTHSTAR_CREDENTIAL_KEY_G1: short }, /at least 32 bytes/],
      [{ NORTHSTAR_CREDENTIAL_KEY_GENERATION: "0", NORTHSTAR_CREDENTIAL_KEY_G1: key() }, /1-99/],
    ] as Array<[Record<string, string>, RegExp]>) {
      const error = await credentialKeysFromEnv(env).catch(caught => caught);
      expect(error).toBeInstanceOf(CredentialKeyConfigError);
      expect(error).toBeInstanceOf(BffConfigError);
      expect(String(error.message)).toMatch(pattern);
      if (env.NORTHSTAR_CREDENTIAL_KEY_G1) expect(String(error.message)).not.toContain(env.NORTHSTAR_CREDENTIAL_KEY_G1);
    }
  });
});

describe("encryption preflight in the connection status (personal-token mode)", () => {
  it("reports ready, the key generation and no rotation, before any token exists and without contacting Canvas", async () => {
    const { status, upstream, harness } = await harnessWith();
    const value = await status();
    expect(value?.encryption).toEqual({ ready: true, keyGeneration: 1, previousKey: false });
    expect(value?.credential).toBeNull();
    expect(upstream).toEqual([]);
    expect(JSON.stringify(harness.logs)).not.toMatch(/encryption-not-ready/);
  });

  it("after a save, reports which key generation the stored token depends on; the status carries no key or token", async () => {
    const { status, save, store } = await harnessWith();
    expect((await save()).status).toBe(200);
    const value = await status();
    expect(value?.credential?.keyGeneration).toBe(1);
    expect(JSON.stringify(value)).not.toContain(FIXTURE_PERSONAL_TOKEN);
    expect(JSON.stringify(value)).not.toContain((await store.get("local-owner"))!.envelope!);
  });

  it("during a rotation shows the previous generation is configured and that the token still depends on it, until the next read re-encrypts it", async () => {
    const g1 = secret(), g2 = secret();
    const ring1 = await credentialKeyring({ secret: g1, generation: 1 });
    const first = await harnessWith(ring1);
    expect((await first.save()).status).toBe(200);
    // The same stored record, now served by a server with generation 2 current and generation 1 kept as previous.
    const rotated = await credentialKeyring({ secret: g2, generation: 2 }, { secret: g1, generation: 1 });
    const harness = await createHarness({ authMode: "personal-token", credentialStore: first.store, configure: config => { config.credentialKeys = rotated; } });
    const statusOf = async () => parseConnectionStatus(await (await harness.browserFetch("/api/northstar/v1/connection", { headers: app })).json());
    expect((await statusOf())?.encryption).toEqual({ ready: true, keyGeneration: 2, previousKey: true });
    expect((await statusOf())?.credential?.keyGeneration).toBe(1);
    expect((await harness.browserFetch("/api/northstar/v1/provider/read?resource=profile", { headers: app })).status).toBe(200);
    expect((await statusOf())?.credential?.keyGeneration).toBe(2);
    expect(harness.logs.some(event => event.errorClass === "re-encrypted")).toBe(true);
  });

  it("a key that cannot decrypt is reported not ready, and a token save is refused before Canvas is contacted or anything is stored", async () => {
    const { status, save, upstream, store, harness } = await harnessWith(await brokenRing());
    expect((await status())?.encryption).toEqual({ ready: false, keyGeneration: 1, previousKey: false });
    const response = await save();
    expect(response.status).toBe(503);
    expect((await response.json()).error.class).toBe("encryption-unavailable");
    expect(upstream).toEqual([]);
    expect(await store.get("local-owner")).toBeNull();
    expect(harness.logs.some(event => event.errorClass === "encryption-not-ready")).toBe(true);
    expect(JSON.stringify(harness.logs)).not.toContain(FIXTURE_PERSONAL_TOKEN);
  });

  it("the owner-facing message for a refused save says nothing was sent and not to create a token yet", () => {
    expect(credentialErrorMessage("encryption-unavailable", null)).toMatch(/Encryption is not ready.*not sent anywhere.*Do not create a new Canvas token/);
  });
});

describe("the status parser accepts the preflight fields and refuses malformed ones", () => {
  const base = { bridge: "northstar-bff", contractVersion: 1, mode: "canvas", gate: { open: true, reason: "r", authorizationRecord: "NSX-027 x" }, state: "disconnected", tenantScope: "school.instructure.com", tenantOrigin: "https://school.instructure.com", user: null, grantedResources: [], connectedAt: null, authMode: "personal-token", credential: null };
  it("accepts", () => {
    expect(parseConnectionStatus({ ...base, encryption: { ready: true, keyGeneration: 1, previousKey: false } })).not.toBeNull();
    expect(parseConnectionStatus({ ...base, encryption: { ready: false, keyGeneration: null, previousKey: false } })).not.toBeNull();
    expect(parseConnectionStatus(base)).not.toBeNull();
  });
  it("refuses", () => {
    expect(parseConnectionStatus({ ...base, encryption: { ready: "yes", keyGeneration: 1, previousKey: false } })).toBeNull();
    expect(parseConnectionStatus({ ...base, encryption: { ready: true, keyGeneration: 0, previousKey: false } })).toBeNull();
    expect(parseConnectionStatus({ ...base, encryption: { ready: true, keyGeneration: 1 } })).toBeNull();
    expect(parseConnectionStatus({ ...base, credential: { state: "active", savedAt: "a", validatedAt: "b", stateChangedAt: "c", keyGeneration: "1" } })).toBeNull();
  });
});
