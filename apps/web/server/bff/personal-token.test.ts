import { describe, expect, it } from "vitest";
import { createHarness } from "../test-support";
import { BFF_HEADER, parseConnectionStatus } from "../../src/domain/bff-contract";
import { FIXTURE_PERSONAL_TOKEN } from "../fixtures/fixture-canvas";
import { FIXTURE_TENANT_ORIGIN, FIXTURE_TENANT_SCOPE } from "../fixtures/canvas-fixture-data";
import { createCanvasConfigFromEnv, credentialKeysFromEnv, parseAuthMode, BffConfigError } from "./config";
import { createMemoryCredentialStore, normalizeInstitutionOrigin, plausibleToken, type CredentialStore } from "./credential-store";
import { base64url, credentialKeyring, openCredential, sealCredential } from "./crypto";

// NORTHSTAR 5.0.5.4: personal Canvas access token mode (owner decision D-5054-01), against the SIMULATED Canvas tenant.
// The tokens here are synthetic; nothing in this file proves the behaviour of a real Canvas tenant.

const app = { [BFF_HEADER]: "1", "content-type": "application/json" };
const read = (resource: string) => "/api/northstar/v1/provider/read?resource=" + resource;
const secret = () => crypto.getRandomValues(new Uint8Array(32));

async function tokenHarness(options: { store?: CredentialStore; accountOf?: (request: Request) => string | null; configure?: Parameters<typeof createHarness>[0] extends infer O ? O extends { configure?: infer C } ? C : never : never } = {}) {
  const store = options.store ?? createMemoryCredentialStore();
  const harness = await createHarness({ authMode: "personal-token", credentialStore: store, accountOf: options.accountOf, configure: options.configure });
  const save = (body: unknown, headers: Record<string, string> = app) => harness.browserFetch("/api/northstar/v1/credential", { method: "POST", headers, body: typeof body === "string" ? body : JSON.stringify(body) });
  const connect = (token = FIXTURE_PERSONAL_TOKEN, institution = FIXTURE_TENANT_SCOPE) => save({ institution, token });
  /** Records every upstream request (method, URL, whether it carried a bearer header) and lets a test answer some. */
  const upstream: Array<{ method: string; url: string; bearer: string | null }> = [];
  let answer: ((url: URL) => Response | Promise<Response> | null) | null = null;
  const original = harness.config.upstreamFetch;
  harness.config.upstreamFetch = async (input, init) => {
    const url = new URL(String(input));
    upstream.push({ method: init?.method ?? "GET", url: url.href, bearer: new Headers(init?.headers).get("authorization") });
    return (await answer?.(url)) ?? original(input, init);
  };
  return { harness, store, save, connect, upstream, answerWith: (fn: typeof answer) => { answer = fn; } };
}

const everything = (harness: Awaited<ReturnType<typeof createHarness>>, store: CredentialStore, extra: unknown[] = []) =>
  JSON.stringify([harness.logs, extra]) + JSON.stringify(store);

describe("credential encryption (AES-256-GCM envelopes)", () => {
  it("round-trips, uses a fresh nonce per seal and never contains the plaintext", async () => {
    const ring = await credentialKeyring({ secret: secret(), generation: 1 });
    const a = await sealCredential(ring, "synthetic-token-value-0001", "canvas-personal-token|owner|https://school.example");
    const b = await sealCredential(ring, "synthetic-token-value-0001", "canvas-personal-token|owner|https://school.example");
    expect(a).not.toBe(b);
    expect(a.split(".")[2]).not.toBe(b.split(".")[2]);
    expect(a).toMatch(/^nscred1\.[A-Za-z0-9_-]{8}\.[A-Za-z0-9_-]{16}\.[A-Za-z0-9_-]+$/);
    expect(a).not.toContain("synthetic");
    expect(await openCredential(ring, a, "canvas-personal-token|owner|https://school.example")).toEqual({ ok: true, plaintext: "synthetic-token-value-0001", keyId: ring.current.id, needsRotation: false });
  });

  it("fails authentication when the ciphertext, tag, nonce, key id or associated data are altered", async () => {
    const ring = await credentialKeyring({ secret: secret(), generation: 1 });
    const aad = "canvas-personal-token|owner|https://school.example";
    const sealed = await sealCredential(ring, "synthetic-token-value-0002", aad);
    const [v, id, nonce, body] = sealed.split(".");
    const flip = (text: string, at: number) => text.slice(0, at) + (text[at] === "A" ? "B" : "A") + text.slice(at + 1);
    expect((await openCredential(ring, [v, id, nonce, flip(body, 3)].join("."), aad)).ok).toBe(false);
    expect((await openCredential(ring, [v, id, nonce, flip(body, body.length - 2)].join("."), aad))).toEqual({ ok: false, reason: "authentication-failed" });
    expect((await openCredential(ring, [v, id, flip(nonce, 1), body].join("."), aad))).toEqual({ ok: false, reason: "authentication-failed" });
    expect((await openCredential(ring, [v, flip(id, 0), nonce, body].join("."), aad))).toEqual({ ok: false, reason: "unknown-key" });
    expect((await openCredential(ring, sealed, "canvas-personal-token|other|https://school.example"))).toEqual({ ok: false, reason: "authentication-failed" });
    expect((await openCredential(ring, sealed, "canvas-personal-token|owner|https://evil.example"))).toEqual({ ok: false, reason: "authentication-failed" });
    for (const malformed of ["", "nscred1", "nscred2." + [id, nonce, body].join("."), [v, id, nonce].join("."), [v, id, "!!", body].join("."), [v, id, base64url(new Uint8Array(8)), body].join(".")])
      expect((await openCredential(ring, malformed, aad))).toEqual({ ok: false, reason: "malformed" });
  });

  it("a different key cannot open an envelope; rotation opens the previous generation and asks for re-encryption", async () => {
    const g1 = secret(), g2 = secret();
    const ring1 = await credentialKeyring({ secret: g1, generation: 1 });
    const sealed = await sealCredential(ring1, "synthetic-token-value-0003", "aad");
    expect(await openCredential(await credentialKeyring({ secret: secret(), generation: 1 }), sealed, "aad")).toEqual({ ok: false, reason: "unknown-key" });
    const rotated = await credentialKeyring({ secret: g2, generation: 2 }, { secret: g1, generation: 1 });
    expect(await openCredential(rotated, sealed, "aad")).toEqual({ ok: true, plaintext: "synthetic-token-value-0003", keyId: ring1.current.id, needsRotation: true });
    expect(await openCredential(await credentialKeyring({ secret: g2, generation: 2 }), sealed, "aad")).toEqual({ ok: false, reason: "unknown-key" });
    // "Rotating" to a new generation that reuses the old secret is not a rotation: refused.
    await expect(credentialKeyring({ secret: g1, generation: 2 }, { secret: g1, generation: 1 })).rejects.toThrow(/same key/);
    await expect(credentialKeyring({ secret: new Uint8Array(16), generation: 1 })).rejects.toThrow(/32 bytes/);
  });
});

describe("personal-token configuration", () => {
  const base = { NORTHSTAR_CANVAS_ORIGIN: "https://school.instructure.com", NORTHSTAR_PUBLIC_ORIGIN: "https://northstar.example", NORTHSTAR_BFF_SECRET: base64url(secret()) };

  it("needs no OAuth client but refuses to start without the credential key", async () => {
    await expect(createCanvasConfigFromEnv({ ...base, NORTHSTAR_CANVAS_AUTH: "personal-token" })).rejects.toThrow(/NORTHSTAR_CREDENTIAL_KEY_G1 is required/);
    const config = await createCanvasConfigFromEnv({ ...base, NORTHSTAR_CANVAS_AUTH: "personal-token", NORTHSTAR_CREDENTIAL_KEY_G1: base64url(secret()) });
    expect(config.authMode).toBe("personal-token");
    expect(config.clientId).toBe("");
    expect(config.clientSecret).toBe("");
    expect(config.credentialKeys?.current.generation).toBe(1);
    await expect(createCanvasConfigFromEnv({ ...base })).rejects.toThrow(/NORTHSTAR_CANVAS_CLIENT_ID/);
  });

  it("accepts only a plain https host as the institution in token mode, and only known modes", async () => {
    const keyed = { ...base, NORTHSTAR_CANVAS_AUTH: "personal-token", NORTHSTAR_CREDENTIAL_KEY_G1: base64url(secret()) };
    await expect(createCanvasConfigFromEnv({ ...keyed, NORTHSTAR_CANVAS_ORIGIN: "https://school.instructure.com:8443" })).rejects.toThrow(BffConfigError);
    await expect(createCanvasConfigFromEnv({ ...keyed, NORTHSTAR_CANVAS_ORIGIN: "http://school.instructure.com" })).rejects.toThrow(BffConfigError);
    expect(() => parseAuthMode("password")).toThrow(BffConfigError);
    expect(parseAuthMode(undefined)).toBe("oauth");
  });

  it("selects the key generation, keeps the previous one for rotation and rejects bad values", async () => {
    const g1 = base64url(secret()), g2 = base64url(secret());
    const ring = await credentialKeysFromEnv({ NORTHSTAR_CREDENTIAL_KEY_GENERATION: "2", NORTHSTAR_CREDENTIAL_KEY_G1: g1, NORTHSTAR_CREDENTIAL_KEY_G2: g2 });
    expect(ring.current.generation).toBe(2);
    expect(ring.previous?.generation).toBe(1);
    expect((await credentialKeysFromEnv({ NORTHSTAR_CREDENTIAL_KEY_GENERATION: "2", NORTHSTAR_CREDENTIAL_KEY_G2: g2 })).previous).toBeNull();
    await expect(credentialKeysFromEnv({ NORTHSTAR_CREDENTIAL_KEY_GENERATION: "0", NORTHSTAR_CREDENTIAL_KEY_G1: g1 })).rejects.toThrow(/1-99/);
    await expect(credentialKeysFromEnv({ NORTHSTAR_CREDENTIAL_KEY_GENERATION: "2", NORTHSTAR_CREDENTIAL_KEY_G1: g1 })).rejects.toThrow(/G2 is required/);
    await expect(credentialKeysFromEnv({ NORTHSTAR_CREDENTIAL_KEY_G1: "not base64 !" })).rejects.toThrow(BffConfigError);
    await expect(credentialKeysFromEnv({ NORTHSTAR_CREDENTIAL_KEY_GENERATION: "2", NORTHSTAR_CREDENTIAL_KEY_G1: g1, NORTHSTAR_CREDENTIAL_KEY_G2: g1 })).rejects.toThrow(/same key/);
  });
});

describe("institution address and token input hygiene", () => {
  it("normalizes school addresses to an https origin and refuses everything else", () => {
    expect(normalizeInstitutionOrigin("school.instructure.com")).toBe("https://school.instructure.com");
    expect(normalizeInstitutionOrigin(" https://School.Instructure.com/courses?x=1 ")).toBe("https://school.instructure.com");
    for (const bad of ["http://school.instructure.com", "https://user:pw@school.instructure.com", "https://school.instructure.com:444", "https://10.0.0.1", "https://[::1]", "localhost", "javascript:alert(1)", "file:///etc/passwd", "school instructure.com", "", 42, null, "a".repeat(300) + ".com"])
      expect(normalizeInstitutionOrigin(bad)).toBeNull();
  });

  it("accepts token-shaped strings only", () => {
    expect(plausibleToken(FIXTURE_PERSONAL_TOKEN)).toBe(true);
    expect(plausibleToken("1234~" + "a".repeat(60))).toBe(true);
    for (const bad of ["short", "has space " + "a".repeat(30), "a".repeat(257), "line\nbreak" + "a".repeat(30), "Bearer abc" + "a".repeat(30), 12345678901234567890, null])
      expect(plausibleToken(bad)).toBe(false);
  });
});

describe("connecting with a personal token (simulated Canvas)", () => {
  it("validates with users/self/profile, stores only an envelope and answers without the token", async () => {
    const { harness, store, connect, upstream } = await tokenHarness();
    const before = parseConnectionStatus(await (await harness.browserFetch("/api/northstar/v1/connection", { headers: app })).json());
    expect(before).toMatchObject({ authMode: "personal-token", state: "disconnected", credential: null });
    const response = await connect();
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(response.headers.get("set-cookie")).toBeNull();
    const text = await response.text();
    expect(text).not.toContain(FIXTURE_PERSONAL_TOKEN);
    const status = parseConnectionStatus(JSON.parse(text));
    expect(status).toMatchObject({ state: "connected", authMode: "personal-token", user: { externalId: expect.any(String) }, credential: { state: "active" }, tenantOrigin: FIXTURE_TENANT_ORIGIN });
    expect(upstream).toEqual([{ method: "GET", url: FIXTURE_TENANT_ORIGIN + "/api/v1/users/self/profile", bearer: "Bearer " + FIXTURE_PERSONAL_TOKEN }]);
    const record = await store.get("local-owner");
    expect(record?.envelope).toMatch(/^nscred1\./);
    expect(JSON.stringify(record)).not.toContain(FIXTURE_PERSONAL_TOKEN);
    expect(harness.logs.at(-1)).toMatchObject({ route: "credential", status: 200, errorClass: "connected" });
    expect(JSON.stringify(harness.logs)).not.toContain(FIXTURE_PERSONAL_TOKEN);
  });

  it("reads Canvas server-side with the stored token, and only to the configured host", async () => {
    const { harness, connect, upstream } = await tokenHarness();
    await connect();
    const courses = await harness.browserFetch(read("courses"), { headers: app });
    expect(courses.status).toBe(200);
    const body = await courses.text();
    expect(body).not.toContain(FIXTURE_PERSONAL_TOKEN);
    expect(JSON.parse(body).items.length).toBeGreaterThan(0);
    expect(upstream.every(entry => new URL(entry.url).origin === FIXTURE_TENANT_ORIGIN)).toBe(true);
    expect(upstream.at(-1)?.bearer).toBe("Bearer " + FIXTURE_PERSONAL_TOKEN);
  });

  it("replacing the token re-validates and re-encrypts; the old envelope is gone", async () => {
    const { harness, store, connect } = await tokenHarness();
    await connect();
    const first = (await store.get("local-owner"))!.envelope;
    const second = harness.config.fixture!.issuePersonalToken();
    expect((await connect(second)).status).toBe(200);
    const record = (await store.get("local-owner"))!;
    expect(record.envelope).not.toBe(first);
    const opened = await openCredential(harness.config.credentialKeys!, record.envelope!, "canvas-personal-token|local-owner|" + FIXTURE_TENANT_ORIGIN);
    expect(opened).toMatchObject({ ok: true, plaintext: second });
    expect(harness.logs.at(-1)).toMatchObject({ errorClass: "replaced" });
  });

  it("a token Canvas does not accept is not saved, and repeated failures are rate-limited", async () => {
    const { harness, store, connect } = await tokenHarness();
    const wrong = "SIMULATED~not-issued-token-0000000";
    for (let i = 0; i < 5; i += 1) {
      const response = await connect(wrong);
      expect(response.status).toBe(401);
      expect(await response.json()).toMatchObject({ error: { class: "token-rejected" } });
    }
    expect(await store.get("local-owner")).toBeNull();
    const limited = await connect();
    expect(limited.status).toBe(429);
    expect(await limited.json()).toMatchObject({ error: { class: "rate-limited", retryAfterMs: 15 * 60_000 } });
    expect(await store.get("local-owner")).toBeNull();
    expect(JSON.stringify(harness.logs)).not.toContain(wrong);
  });

  it("refuses requests that are not from the app itself, and malformed bodies, before contacting Canvas", async () => {
    const { save, upstream } = await tokenHarness();
    const good = { institution: FIXTURE_TENANT_SCOPE, token: FIXTURE_PERSONAL_TOKEN };
    expect((await save(good, { "content-type": "application/json" })).status).toBe(403); // no app header (CSRF)
    expect((await save(good, { ...app, origin: "https://evil.example" })).status).toBe(403);
    expect((await save(good, { ...app, "sec-fetch-site": "cross-site" })).status).toBe(403);
    expect((await save(good, { [BFF_HEADER]: "1", "content-type": "text/plain" })).status).toBe(415);
    expect((await save("{not json", app)).status).toBe(400);
    expect((await save(JSON.stringify({ ...good, padding: "x".repeat(5000) }), app)).status).toBe(413);
    expect((await save({ institution: FIXTURE_TENANT_SCOPE, token: "has spaces in it, not a token" })).status).toBe(400);
    expect((await save({ institution: FIXTURE_TENANT_SCOPE })).status).toBe(400);
    expect(upstream).toEqual([]);
  });

  it("never sends the token to another host (SSRF): the institution must be the configured one", async () => {
    const { harness, save, upstream, store } = await tokenHarness();
    for (const institution of ["evil.example", "https://evil.example", "https://" + FIXTURE_TENANT_SCOPE + ".evil.example", "http://" + FIXTURE_TENANT_SCOPE, "https://" + FIXTURE_TENANT_SCOPE + ":8443", "https://user@" + FIXTURE_TENANT_SCOPE, "https://169.254.169.254"]) {
      const response = await save({ institution, token: FIXTURE_PERSONAL_TOKEN });
      expect(response.status).toBe(400);
      expect((await response.json() as { error: { class: string } }).error.class).toMatch(/^institution-(invalid|not-allowed)$/);
    }
    expect(upstream).toEqual([]);
    expect(await store.get("local-owner")).toBeNull();
    expect(harness.logs.filter(event => event.errorClass === "institution-refused").length).toBeGreaterThan(0);
  });

  it("does not follow a redirect from the profile endpoint, and never takes an identity from a hostile profile answer", async () => {
    const { connect, upstream, answerWith, store } = await tokenHarness();
    const profileOnly = (make: () => Response) => answerWith(url => url.pathname === "/api/v1/users/self/profile" ? make() : null);
    // Refused: nothing is saved and nothing but the profile was asked.
    for (const [make, errorClass] of [
      [() => new Response(null, { status: 302, headers: { location: "https://evil.example/steal" } }), "canvas-unavailable"],
      [() => new Response("{}", { status: 500, headers: { "content-type": "application/json" } }), "canvas-unavailable"],
    ] as Array<[() => Response, string]>) {
      profileOnly(make);
      const response = await connect();
      expect((await response.json() as { error: { class: string } }).error.class).toBe(errorClass);
    }
    expect(upstream.every(entry => entry.url === FIXTURE_TENANT_ORIGIN + "/api/v1/users/self/profile")).toBe(true);
    expect(await store.get("local-owner")).toBeNull();
    // 5.0.5.6: a 200 profile without a valid Canvas user id is not an identity. The token is then authenticated on the
    // allowlisted courses read; it is saved without any identity (none is invented from the hostile answer).
    for (const make of [
      () => new Response("<html>login</html>", { status: 200, headers: { "content-type": "text/html" } }),
      () => new Response(JSON.stringify({ id: 1, name: "x".repeat(70_000) }), { status: 200, headers: { "content-type": "application/json" } }),
      () => new Response(JSON.stringify({ name: "No id" }), { status: 200, headers: { "content-type": "application/json" } }),
      () => new Response(JSON.stringify({ id: -4 }), { status: 200, headers: { "content-type": "application/json" } }),
      () => new Response(JSON.stringify({ id: "1 OR 1=1" }), { status: 200, headers: { "content-type": "application/json" } }),
    ]) {
      profileOnly(make);
      const status = await (await connect()).json() as { state: string; user: unknown; credential: { profile: string } };
      expect(status).toMatchObject({ state: "connected", user: null, credential: { profile: "unavailable" } });
      expect((await store.get("local-owner"))!.user).toBeNull();
    }
    profileOnly(() => new Response(JSON.stringify({ id: "77", name: "<img src=x onerror=alert(1)>\u0000Student" }), { status: 200, headers: { "content-type": "application/json" } }));
    const status = await (await connect()).json() as { user: { externalId: string; name: string }; credential: { profile: string } };
    expect(status.user.name).not.toMatch(/[<>\u0000]/);
    expect(status).toMatchObject({ user: { externalId: "77" }, credential: { profile: "available" } });
  });

  it("a network failure or timeout saves nothing", async () => {
    const { connect, answerWith, store } = await tokenHarness();
    answerWith(() => { throw new TypeError("network down"); });
    expect((await connect()).status).toBe(504);
    answerWith(() => { throw new DOMException("aborted", "AbortError"); });
    const timeout = await connect();
    expect(timeout.status).toBe(504);
    expect(await timeout.json()).toMatchObject({ error: { class: "canvas-unavailable" } });
    expect(await store.get("local-owner")).toBeNull();
  });

  it("refuses everything while the authorization gate is closed", async () => {
    const { save, upstream, harness } = await tokenHarness({ configure: config => { config.mode = "canvas"; config.authorizationRecord = null; } });
    const response = await save({ institution: FIXTURE_TENANT_SCOPE, token: FIXTURE_PERSONAL_TOKEN });
    expect(response.status).toBe(403);
    expect(await response.json()).toMatchObject({ error: { class: "gate-closed" } });
    expect((await harness.browserFetch(read("courses"), { headers: app })).status).toBe(403);
    expect(upstream).toEqual([]);
  });

  it("without a signed-in NORTHSTAR account nothing is saved or read", async () => {
    const { save, harness, upstream } = await tokenHarness({ accountOf: () => null });
    expect((await save({ institution: FIXTURE_TENANT_SCOPE, token: FIXTURE_PERSONAL_TOKEN })).status).toBe(401);
    expect((await harness.browserFetch(read("courses"), { headers: app })).status).toBe(401);
    const status = await (await harness.browserFetch("/api/northstar/v1/connection", { headers: app })).json();
    expect(status).toMatchObject({ state: "disconnected", credential: null });
    expect(upstream).toEqual([]);
  });

  it("there is no OAuth flow and no GET on /credential in token mode", async () => {
    const { harness } = await tokenHarness();
    const start = await harness.browserFetch("/api/northstar/v1/oauth/start", { headers: { "sec-fetch-site": "none" } });
    expect(start.status).toBe(302);
    expect(start.headers.get("location")).toBe("/integrations/canvas?canvas=use-token");
    expect((await harness.browserFetch("/api/northstar/v1/credential", { headers: app })).status).toBe(405);
    expect((await harness.browserFetch("/api/northstar/v1/credential", { method: "DELETE", headers: app })).status).toBe(405);
  });
});

describe("credential lifecycle after connecting", () => {
  it("a token revoked in Canvas is detected on the next read: ciphertext erased, state invalid, no retry", async () => {
    const { harness, store, connect, upstream } = await tokenHarness();
    await connect();
    harness.config.fixture!.revokePersonalToken(FIXTURE_PERSONAL_TOKEN);
    const before = upstream.length;
    const response = await harness.browserFetch(read("courses"), { headers: app });
    expect(response.status).toBe(401);
    expect(upstream.length - before).toBe(1);
    const record = (await store.get("local-owner"))!;
    expect(record).toMatchObject({ state: "invalid", envelope: null });
    const status = parseConnectionStatus(await (await harness.browserFetch("/api/northstar/v1/connection", { headers: app })).json());
    expect(status).toMatchObject({ state: "needs-reauthorization", credential: { state: "invalid" }, user: null, grantedResources: [] });
    expect(harness.logs.some(event => event.errorClass === "revoked-detected")).toBe(true);
    // Nothing more is sent to Canvas until a new token is saved.
    expect((await harness.browserFetch(read("courses"), { headers: app })).status).toBe(401);
    expect(upstream.length - before).toBe(1);
  });

  it("an altered envelope fails closed (unreadable, never sent) and is reported", async () => {
    const { harness, store, connect, upstream } = await tokenHarness();
    await connect();
    const record = (await store.get("local-owner"))!;
    const parts = record.envelope!.split(".");
    parts[3] = (parts[3][0] === "A" ? "B" : "A") + parts[3].slice(1);
    await store.put({ ...record, envelope: parts.join(".") });
    const before = upstream.length;
    expect((await harness.browserFetch(read("courses"), { headers: app })).status).toBe(401);
    expect(upstream.length).toBe(before);
    expect((await store.get("local-owner"))!.state).toBe("unreadable");
    expect(harness.logs.some(event => event.errorClass === "decrypt-failed:authentication-failed")).toBe(true);
    const status = await (await harness.browserFetch("/api/northstar/v1/connection", { headers: app })).json();
    expect(status).toMatchObject({ state: "needs-reauthorization", credential: { state: "unreadable" } });
  });

  it("an envelope copied to another account does not decrypt there (account binding)", async () => {
    const store = createMemoryCredentialStore();
    const { harness, upstream } = await tokenHarness({ store, accountOf: request => request.headers.get("x-test-account") });
    expect((await harness.browserFetch("/api/northstar/v1/credential", { method: "POST", headers: { ...app, "x-test-account": "alice" }, body: JSON.stringify({ institution: FIXTURE_TENANT_SCOPE, token: FIXTURE_PERSONAL_TOKEN }) })).status).toBe(200);
    // Bob has no credential: Alice's is never used for him.
    expect((await harness.browserFetch(read("courses"), { headers: { ...app, "x-test-account": "bob" } })).status).toBe(401);
    const alice = (await store.get("alice"))!;
    await store.put({ ...alice, accountId: "bob" });
    const before = upstream.length;
    expect((await harness.browserFetch(read("courses"), { headers: { ...app, "x-test-account": "bob" } })).status).toBe(401);
    expect(upstream.length).toBe(before);
    expect((await store.get("bob"))!.state).toBe("unreadable");
    expect((await harness.browserFetch(read("courses"), { headers: { ...app, "x-test-account": "alice" } })).status).toBe(200);
  });

  it("a credential saved for one Canvas host is never sent to a newly configured host", async () => {
    const store = createMemoryCredentialStore();
    const { connect } = await tokenHarness({ store });
    await connect();
    const moved = await tokenHarness({ store, configure: config => { config.tenantOrigin = "https://other.instructure.com"; config.tenantScope = "other.instructure.com"; } });
    // The host check comes before decryption: the token is not even opened for the new host.
    const response = await moved.harness.browserFetch(read("courses"), { headers: app });
    expect(response.status).toBe(401);
    expect(moved.upstream).toEqual([]);
    const status = await (await moved.harness.browserFetch("/api/northstar/v1/connection", { headers: app })).json();
    expect(status).toMatchObject({ state: "needs-reauthorization" });
  });

  it("key rotation: the previous generation still opens and the record is re-encrypted with the current key", async () => {
    const store = createMemoryCredentialStore();
    const g1 = secret(), g2 = secret();
    const first = await tokenHarness({ store });
    first.harness.config.credentialKeys = await credentialKeyring({ secret: g1, generation: 1 });
    await first.connect();
    const sealedWithG1 = (await store.get("local-owner"))!.envelope!;
    const second = await tokenHarness({ store });
    second.harness.config.credentialKeys = await credentialKeyring({ secret: g2, generation: 2 }, { secret: g1, generation: 1 });
    expect((await second.harness.browserFetch(read("courses"), { headers: app })).status).toBe(200);
    const after = (await store.get("local-owner"))!.envelope!;
    expect(after.split(".")[1]).toBe(second.harness.config.credentialKeys.current.id);
    expect(after.split(".")[1]).not.toBe(sealedWithG1.split(".")[1]);
    expect(second.harness.logs.some(event => event.errorClass === "re-encrypted")).toBe(true);
    // Once G1 is withdrawn, the re-encrypted record still opens.
    const third = await tokenHarness({ store });
    third.harness.config.credentialKeys = await credentialKeyring({ secret: g2, generation: 2 });
    expect((await third.harness.browserFetch(read("courses"), { headers: app })).status).toBe(200);
    // A record never re-encrypted is unreadable once its key is gone (fails closed).
    await store.put({ ...(await store.get("local-owner"))!, envelope: sealedWithG1, state: "active" });
    expect((await third.harness.browserFetch(read("courses"), { headers: app })).status).toBe(401);
    expect((await store.get("local-owner"))!.state).toBe("unreadable");
  });

  it("disconnect deletes the record, explains how to delete the token in Canvas, and stops all reads", async () => {
    const { harness, store, connect, upstream } = await tokenHarness();
    await connect();
    const response = await harness.browserFetch("/api/northstar/v1/disconnect", { method: "POST", headers: app });
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ state: "disconnected", revocation: "deleted", credential: null });
    expect(await store.get("local-owner")).toBeNull();
    const before = upstream.length;
    expect((await harness.browserFetch(read("courses"), { headers: app })).status).toBe(401);
    expect(upstream.length).toBe(before);
    expect(harness.logs.some(event => event.route === "credential" && event.errorClass === "deleted")).toBe(true);
    const again = await harness.browserFetch("/api/northstar/v1/disconnect", { method: "POST", headers: app });
    expect(await again.json()).toMatchObject({ revocation: "none" });
  });

  it("no response, status, log or stored record ever contains the token (leak sweep across the whole lifecycle)", async () => {
    const { harness, store, connect } = await tokenHarness();
    const responses: string[] = [];
    responses.push(await (await connect()).text());
    for (const resource of ["profile", "courses", "enrollments"]) responses.push(await (await harness.browserFetch(read(resource), { headers: app })).text());
    responses.push(await (await harness.browserFetch("/api/northstar/v1/connection", { headers: app })).text());
    harness.config.fixture!.revokePersonalToken(FIXTURE_PERSONAL_TOKEN);
    responses.push(await (await harness.browserFetch(read("courses"), { headers: app })).text());
    responses.push(await (await harness.browserFetch("/api/northstar/v1/disconnect", { method: "POST", headers: app })).text());
    const haystack = everything(harness, store, responses);
    expect(haystack).not.toContain(FIXTURE_PERSONAL_TOKEN);
    expect(haystack).not.toContain("SIMULATED~");
    expect(haystack.toLowerCase()).not.toContain("bearer ");
  });

  it("the status parser refuses a status that carries a token-like field", () => {
    const status = { bridge: "northstar-bff", contractVersion: 1, mode: "simulated", gate: { open: true, reason: "", authorizationRecord: null }, state: "connected", tenantScope: "x", tenantOrigin: "https://x", user: null, grantedResources: [], connectedAt: null, authMode: "personal-token", credential: null };
    expect(parseConnectionStatus(status)).not.toBeNull();
    for (const key of ["token", "access_token", "envelope", "refresh_token"]) expect(parseConnectionStatus({ ...status, credential: { state: "active", savedAt: "", validatedAt: "", stateChangedAt: "", [key]: "x" } })).toBeNull();
  });

  it("the OAuth handler ignores personal-token routes (mode separation)", async () => {
    const harness = await createHarness();
    const response = await harness.browserFetch("/api/northstar/v1/credential", { method: "POST", headers: app, body: JSON.stringify({ institution: FIXTURE_TENANT_SCOPE, token: FIXTURE_PERSONAL_TOKEN }) });
    expect(response.status).toBe(404);
  });
});

