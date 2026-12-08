import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { APP, browser, startWorker, type Started } from "./support";
import { FIXTURE_PERSONAL_TOKEN } from "../../web/server/fixtures/fixture-canvas";
import { FIXTURE_TENANT_SCOPE } from "../../web/server/fixtures/canvas-fixture-data";

// NORTHSTAR 5.0.5.4: the personal Canvas token in the Worker (owner decision D-5054-01), against the SIMULATED tenant in
// the local runtime with a local D1 database. Synthetic token only; nothing here contacts Canvas or Cloudflare.
const API = "/api/northstar/v1";
const CREDENTIAL_KEY = Buffer.alloc(32, 7).toString("base64url");
const TOKEN_VARS = { NORTHSTAR_BFF_MODE: "simulated", NORTHSTAR_CANVAS_AUTH: "personal-token" };
const JSON_APP = { ...APP, "content-type": "application/json" };
const body = (token = FIXTURE_PERSONAL_TOKEN) => JSON.stringify({ institution: FIXTURE_TENANT_SCOPE, token });

describe("migration 0003 (canvas_credentials) is additive only", () => {
  const sql = readFileSync(new URL("../migrations/0003_canvas_credentials.sql", import.meta.url), "utf8");
  it("creates one table and changes nothing that exists", () => {
    const statements = sql.replace(/--[^\n]*/g, "").split(";").map(text => text.trim()).filter(Boolean);
    expect(statements).toHaveLength(1);
    expect(statements[0]).toMatch(/^CREATE TABLE canvas_credentials \(/);
    expect(sql.replace(/--[^\n]*/g, "")).not.toMatch(/\b(DROP|ALTER|DELETE|UPDATE|INSERT|REPLACE|PRAGMA)\b/i);
  });
});

describe("personal-token mode in the Worker (simulated tenant, local D1)", () => {
  let worker: Started;
  beforeAll(async () => { worker = await startWorker({ vars: TOKEN_VARS, secrets: { NORTHSTAR_CREDENTIAL_KEY_G1: CREDENTIAL_KEY } }); });
  afterAll(async () => { await worker.server.close(); });

  const save = (client: ReturnType<typeof browser>, token?: string, headers: Record<string, string> = JSON_APP) =>
    client.request(API + "/credential", { method: "POST", headers, body: body(token) });

  it("refuses without an owner session, before the BFF sees the request", async () => {
    const client = browser(worker);
    const response = await save(client);
    expect(response.status).toBe(401);
    expect(await response.json()).toMatchObject({ error: { class: "owner-auth-required" } });
  });

  it("saves the token encrypted in D1, reads Canvas with it server-side and never returns it", async () => {
    const client = browser(worker);
    expect((await client.login()).status).toBe(200);
    const response = await save(client);
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    const text = await response.text();
    expect(text).not.toContain(FIXTURE_PERSONAL_TOKEN);
    expect(JSON.parse(text)).toMatchObject({ state: "connected", authMode: "personal-token", credential: { state: "active" } });
    const db = await worker.db();
    const row = await db.prepare("SELECT account_id, record FROM canvas_credentials").first<{ account_id: string; record: string }>();
    expect(row?.account_id).toBe("owner");
    expect(row?.record).toMatch(/"envelope":"nscred1\./);
    expect(row?.record).not.toContain(FIXTURE_PERSONAL_TOKEN);
    const courses = await client.request(API + "/provider/read?resource=courses", { headers: APP });
    expect(courses.status).toBe(200);
    expect(await courses.text()).not.toContain(FIXTURE_PERSONAL_TOKEN);
    const audit = await (await client.request(API + "/owner/audit", { headers: APP })).text();
    expect(audit).toContain("canvas-credential");
    expect(audit).not.toContain(FIXTURE_PERSONAL_TOKEN);
    expect(audit.toLowerCase()).not.toContain("bearer");
  });

  it("another browser of the same owner uses the one stored credential (one per account, not per browser)", async () => {
    const other = await startWorker({ vars: TOKEN_VARS, secrets: { NORTHSTAR_CREDENTIAL_KEY_G1: CREDENTIAL_KEY } });
    try {
      const client = browser(other);
      await client.login();
      expect((await save(client)).status).toBe(200);
      const second = browser(other);
      await second.login();
      expect((await second.request(API + "/provider/read?resource=courses", { headers: APP })).status).toBe(200);
    } finally { await other.server.close(); }
  });

  it("saving or replacing a token needs a sign-in within the last 15 minutes; reading does not", async () => {
    const client = browser(worker);
    await client.login();
    const db = await worker.db();
    await db.prepare("UPDATE owner_sessions SET created_at = created_at - ?").bind(16 * 60_000).run();
    const refused = await save(client);
    expect(refused.status).toBe(401);
    expect(await refused.json()).toMatchObject({ error: { class: "reauthentication-required" } });
    expect((await client.request(API + "/provider/read?resource=courses", { headers: APP })).status).toBe(200);
    await client.login();
    expect((await save(client)).status).toBe(200);
  });

  it("a token save from another site is refused before any Canvas request", async () => {
    const client = browser(worker);
    await client.login();
    expect((await save(client, undefined, { "content-type": "application/json" })).status).toBe(403);
    expect((await save(client, undefined, { ...JSON_APP, origin: "https://evil.example" })).status).toBe(403);
  });

  it("disconnect deletes the D1 row and stops reads", async () => {
    const client = browser(worker);
    await client.login();
    await save(client);
    const response = await client.request(API + "/disconnect", { method: "POST", headers: APP });
    expect(await response.json()).toMatchObject({ revocation: "deleted", state: "disconnected" });
    const db = await worker.db();
    expect(await db.prepare("SELECT COUNT(*) AS n FROM canvas_credentials").first<{ n: number }>()).toEqual({ n: 0 });
    expect((await client.request(API + "/provider/read?resource=courses", { headers: APP })).status).toBe(401);
  });

  it("token saves are limited to 10 per hour, durably", async () => {
    const client = browser(worker);
    await client.login();
    const db = await worker.db();
    const window = Math.floor(Date.now() / 1000 / 3600) * 3600;
    await db.prepare("INSERT INTO rate_limits (bucket, window_start, count) VALUES ('canvas-credential:owner', ?, 10) ON CONFLICT (bucket, window_start) DO UPDATE SET count = 10").bind(window).run();
    const limited = await save(client);
    expect(limited.status).toBe(429);
    expect(limited.headers.get("retry-after")).toMatch(/^\d+$/);
    await db.prepare("DELETE FROM rate_limits WHERE bucket = 'canvas-credential:owner'").run();
  });
});

describe("personal-token mode fails closed without its encryption key", () => {
  it("without NORTHSTAR_CREDENTIAL_KEY_G1 the Canvas routes are unavailable and nothing is stored", async () => {
    const worker = await startWorker({ vars: TOKEN_VARS });
    try {
      const client = browser(worker);
      await client.login();
      const response = await client.request(API + "/credential", { method: "POST", headers: JSON_APP, body: body() });
      expect(response.status).toBe(503);
      expect(await response.json()).toMatchObject({ error: { class: "bridge-unavailable" } });
      const db = await worker.db();
      expect(await db.prepare("SELECT COUNT(*) AS n FROM canvas_credentials").first<{ n: number }>()).toEqual({ n: 0 });
    } finally { await worker.server.close(); }
  });

  it("a stored token sealed under another key is unreadable, never sent, and reported as such", async () => {
    const worker = await startWorker({ vars: TOKEN_VARS, secrets: { NORTHSTAR_CREDENTIAL_KEY_G1: CREDENTIAL_KEY } });
    try {
      const client = browser(worker);
      await client.login();
      expect((await client.request(API + "/credential", { method: "POST", headers: JSON_APP, body: body() })).status).toBe(200);
      const db = await worker.db();
      const row = (await db.prepare("SELECT record FROM canvas_credentials").first<{ record: string }>())!;
      const record = JSON.parse(row.record) as { envelope: string };
      const parts = record.envelope.split(".");
      parts[1] = "AAAAAAAA";
      await db.prepare("UPDATE canvas_credentials SET record = ?").bind(JSON.stringify({ ...record, envelope: parts.join(".") })).run();
      expect((await client.request(API + "/provider/read?resource=courses", { headers: APP })).status).toBe(401);
      const status = await (await client.request(API + "/connection", { headers: APP })).json();
      expect(status).toMatchObject({ state: "needs-reauthorization", credential: { state: "unreadable" } });
    } finally { await worker.server.close(); }
  });
});

describe("the AI path cannot reach the Canvas credential ($0 AI policy, 5.0.5.4)", () => {
  const source = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");
  it("the AI modules import nothing that holds, opens or stores the token or its key", () => {
    for (const path of ["../src/ai.ts", "../src/ai-routes.ts"]) {
      const text = source(path);
      for (const forbidden of ["credential-store", "d1-credential-store", "canvas_credentials", "NORTHSTAR_CREDENTIAL_KEY", "openCredential", "sealCredential", "./bff", "bff/handler"])
        expect(text, path + " must not reference " + forbidden).not.toContain(forbidden);
    }
  });
  it("only the BFF wiring reads the credential keys and the credential table", () => {
    const files = ["../src/index.ts", "../src/audit.ts", "../src/http.ts", "../src/rate-limit.ts", "../src/owner-auth.ts", "../src/d1-session-store.ts", "../src/model-qualification.ts"];
    for (const path of files) expect(source(path), path).not.toMatch(/NORTHSTAR_CREDENTIAL_KEY_G|canvas_credentials|openCredential/);
  });
});
