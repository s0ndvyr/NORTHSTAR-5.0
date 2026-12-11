import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { APP, BFF_SECRET, browser, startWorker, type Started } from "./support";
import { FIXTURE_PERSONAL_TOKEN } from "../../web/server/fixtures/fixture-canvas";
import { FIXTURE_TENANT_SCOPE } from "../../web/server/fixtures/canvas-fixture-data";
import { containsSecretShape } from "../../web/src/domain/diagnostic-sanitize";
import workerPackage from "../package.json";

// NORTHSTAR 5.0.5.7: the owner-only server diagnostics snapshot and the audit of Canvas trace stages, in the LOCAL runtime
// against the SIMULATED tenant (synthetic token; nothing contacts Canvas or Cloudflare).
const API = "/api/northstar/v1";
const CREDENTIAL_KEY = Buffer.alloc(32, 7).toString("base64url");
const JSON_APP = { ...APP, "content-type": "application/json" };

describe("GET /owner/diagnostics (5.0.5.7)", () => {
  let worker: Started;
  beforeAll(async () => { worker = await startWorker({ vars: { NORTHSTAR_BFF_MODE: "simulated", NORTHSTAR_CANVAS_AUTH: "personal-token", NORTHSTAR_ENVIRONMENT: "local" }, secrets: { NORTHSTAR_CREDENTIAL_KEY_G1: CREDENTIAL_KEY } }); });
  afterAll(async () => { await worker.server.close(); });

  it("is refused without an owner session, and without the app header (no public diagnostics)", async () => {
    const client = browser(worker);
    const anonymous = await client.request(API + "/owner/diagnostics", { headers: APP });
    expect(anonymous.status).toBe(401);
    expect(await anonymous.text()).not.toContain("migrations");
    expect((await client.login()).status).toBe(200);
    expect((await client.request(API + "/owner/diagnostics")).status).toBe(403);
    expect((await client.request(API + "/owner/diagnostics", { headers: { ...APP, origin: "https://evil.example" } })).status).toBe(403);
    expect((await client.request(API + "/owner/diagnostics", { method: "POST", headers: APP })).status).toBe(404);
  });

  it("reports the Worker, database, migrations, encryption and Canvas state from real observations, without secrets", async () => {
    const client = browser(worker);
    await client.login();
    await client.request(API + "/credential", { method: "POST", headers: { ...JSON_APP, "user-agent": "Mozilla/5.0 (iPad) Test", "x-northstar-trace": "diagtrace0000001" }, body: JSON.stringify({ institution: FIXTURE_TENANT_SCOPE, token: FIXTURE_PERSONAL_TOKEN }) });
    const response = await client.request(API + "/owner/diagnostics", { headers: { ...APP, "x-northstar-trace": "diagtrace0000002" } });
    expect(response.status).toBe(200);
    expect(response.headers.get("x-northstar-trace")).toBe("diagtrace0000002");
    expect(response.headers.get("cache-control")).toBe("no-store");
    const text = await response.text();
    const body = JSON.parse(text);
    expect(body).toMatchObject({ worker: "northstar-505", version: workerPackage.version, environment: "local",
      database: { reachable: true, migrations: expect.arrayContaining([expect.objectContaining({ name: "0003_canvas_credentials.sql" })]) },
      canvas: { available: true, authMode: "personal-token", credentialState: "active", encryption: { ready: true, keyGeneration: 1 } },
      signIn: { authenticated: true, reauthenticatedRecently: true }, ownerSignIn: { configured: true }, signingKey: { configured: true } });
    expect(body.database.roundTripMs).toBeGreaterThanOrEqual(0);
    // The validation stages were recorded with their trace and safe metadata.
    const stage = body.events.find((event: { event: string }) => event.event === "canvas-request");
    expect(stage).toMatchObject({ outcome: "ok" });
    expect(stage.detail).toMatch(/trace:diagtrace0000001 stage:validate resource:profile status:200 ct:json/);
    expect(stage.detail).toMatch(/ua:browser/);
    for (const secret of [FIXTURE_PERSONAL_TOKEN, CREDENTIAL_KEY, BFF_SECRET, "nscred1.", "correct horse"]) expect(text).not.toContain(secret);
    expect(text.toLowerCase()).not.toContain("bearer");
    expect(containsSecretShape(text)).toBe(false);
  });

  it("health and session report the preview Worker under its own name (never northstar-505)", async () => {
    const preview = await startWorker({ vars: { NORTHSTAR_ENVIRONMENT: "preview" } });
    try {
      expect(await (await preview.server.fetch(API + "/health")).json()).toMatchObject({ worker: "northstar-preview" });
    } finally { await preview.server.close(); }
  });
});
