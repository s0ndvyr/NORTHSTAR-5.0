import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { APP, BFF_SECRET, browser, PASSPHRASE, startWorker, type Started } from "./support";
import { hashPassphrase } from "../scripts/hash-passphrase.mjs";

const API = "/api/northstar/v1";
const WEB_VERSION = (JSON.parse(readFileSync(new URL("../../web/package.json", import.meta.url), "utf8")) as { version: string }).version;

describe("the committed (deployable) configuration is exactly the owner-authorized Stage D, with AI off (5.0.5.4)", () => {
  // wrangler.jsonc is what `wrangler deploy` uploads. Stage A (5.0.5.1) kept Canvas and AI off. The owner authorized Stage D
  // on 2026-12-08 (docs/5.0.5.4/STAGE-D-5.0.5.4.md): the read-only Canvas connection with the personal token at the school's
  // host. This pins those exact values, so any other Canvas value or any AI switch (Stages B and C) still fails.
  const text = readFileSync(new URL("../wrangler.jsonc", import.meta.url), "utf8");
  const config = JSON.parse(text.replace(/^\s*\/\/.*$/gm, "").replace(/,(\s*[}\]])/g, "$1")) as { name: string; vars: Record<string, string>; ai?: unknown; workers_dev: boolean; routes?: unknown; route?: unknown; assets: { binding: string; run_worker_first: boolean }; d1_databases: { binding: string; database_name: string }[] };

  it("is the separate northstar-505 Worker on workers.dev only, with its own D1 database and the app assets", () => {
    expect(config.name).toBe("northstar-505");
    expect(config.workers_dev).toBe(true);
    expect(config.routes).toBeUndefined();
    expect(config.route).toBeUndefined();
    expect(config.assets).toMatchObject({ binding: "ASSETS", run_worker_first: true });
    expect(config.d1_databases).toEqual([expect.objectContaining({ binding: "DB", database_name: "northstar-505" })]);
  });

  it("has no AI binding, every AI switch empty, and exactly the authorized Stage D Canvas values", () => {
    expect(config.ai).toBeUndefined();
    expect(config.vars).toMatchObject({
      NORTHSTAR_BFF_MODE: "canvas", NORTHSTAR_CANVAS_AUTH: "personal-token", NORTHSTAR_CANVAS_ORIGIN: "https://nnps.instructure.com",
      NORTHSTAR_CANVAS_AUTHORIZATION_RECORD: "NSX-027 owner attestation 2026-12-08 school office permission",
    });
    for (const name of ["NORTHSTAR_CANVAS_CLIENT_ID", "NORTHSTAR_CANVAS_RESOURCES", "NORTHSTAR_CREDENTIAL_KEY_GENERATION",
      "NORTHSTAR_AI_ZERO_SPEND_VERIFICATION", "NORTHSTAR_AI_MODEL", "NORTHSTAR_AI_DAILY_NEURON_CAP", "NORTHSTAR_AI_MODEL_TESTS_AUTHORIZATION"]) expect(config.vars[name], name).toBe("");
  });

  it("names no secret value", () => {
    expect(text).not.toMatch(/pbkdf2-sha256\$|NORTHSTAR_(OWNER_PASSPHRASE_HASH|BFF_SECRET|CANVAS_CLIENT_SECRET)"\s*:/);
  });
});

describe("development tooling never targets the deployed Worker or its database (5.0.5.2)", () => {
  // The development backend (scripts/dev-server.sh) and local qualification run the Worker in the LOCAL runtime only.
  const pkg = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")) as { scripts: Record<string, string> };
  const scripts = ["dev-server.sh", "local-qualification-server.sh"].map(name => readFileSync(new URL("../scripts/" + name, import.meta.url), "utf8"));
  it("no package script or development script uses --remote, and every wrangler dev and migration call is --local", () => {
    for (const text of [...Object.values(pkg.scripts), ...scripts]) expect(text).not.toMatch(/--remote\b/);
    for (const text of scripts) {
      const calls = text.match(/wrangler (?:dev|d1 migrations apply)[^\n]*/g) ?? [];
      expect(calls.length).toBeGreaterThan(0);
      for (const call of calls) expect(call).toMatch(/--local\b/);
    }
  });
  it("development secrets never go to .dev.vars, which this test harness reads", () => {
    expect(scripts[0]).toMatch(/wrangler dev [^\n]*--env-file \.wrangler\/dev-server\.env/);
    expect(readFileSync(new URL("../scripts/dev-vars.mjs", import.meta.url), "utf8")).not.toMatch(/new URL\("\.\.\/\.dev\.vars"/);
  });
});

describe("northstar-505 Worker: app, health and security headers (AC-02)", () => {
  let worker: Started;
  beforeAll(async () => { worker = await startWorker(); });
  afterAll(async () => { await worker.server.close(); });

  it("serves the application's index with security headers", async () => {
    const response = await worker.server.fetch("/");
    expect(response.status).toBe(200);
    expect(await response.text()).toMatch(/<div id="root"><\/div>|id="root"/);
    expect(response.headers.get("x-content-type-options")).toBe("nosniff");
    expect(response.headers.get("x-frame-options")).toBe("DENY");
    expect(response.headers.get("referrer-policy")).toBe("no-referrer");
    expect(response.headers.get("content-security-policy")).toContain("frame-ancestors 'none'");
    expect(response.headers.get("strict-transport-security")).toBeNull(); // http locally; set only on https
  });

  it("serves application routes as the single-page app", async () => {
    const response = await worker.server.fetch("/integrations/canvas?canvas=connected");
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toContain("text/html");
  });

  it("health is public, carries no data and reports the application version", async () => {
    const response = await worker.server.fetch(API + "/health");
    expect(await response.json()).toEqual({ worker: "northstar-505", version: WEB_VERSION, ok: true });
    // One version source (docs/VERSIONING-POLICY.md): the Worker's own package must carry the application version it
    // reports. A literal here went stale at the 5.0.5.2 bump (qualification of ab16147 failed on it).
    expect((JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")) as { version: string }).version).toBe(WEB_VERSION);
  });

  it("unknown API paths are 404, including unknown AI paths", async () => {
    expect((await worker.server.fetch("/api/other")).status).toBe(404);
    const b = browser(worker);
    await b.login();
    expect((await b.request(API + "/ai/chat", { method: "POST", headers: APP })).status).toBe(404);
  });
});

describe("owner authentication (AC-03)", () => {
  let worker: Started;
  beforeAll(async () => { worker = await startWorker(); });
  afterAll(async () => { await worker.server.close(); });

  it("every Canvas route refuses without an owner session; navigations are redirected to sign-in", async () => {
    const b = browser(worker);
    for (const path of ["/connection", "/provider/read?resource=courses"]) {
      const response = await b.request(API + path, { headers: APP });
      expect(response.status).toBe(401);
      expect(((await response.json()) as { error: { class: string } }).error.class).toBe("owner-auth-required");
    }
    expect((await b.request(API + "/disconnect", { method: "POST", headers: APP })).status).toBe(401);
    const start = await b.request(API + "/oauth/start");
    expect(start.status).toBe(302);
    expect(start.headers.get("location")).toBe("/integrations/canvas?canvas=owner-sign-in");
    expect((await b.request(API + "/oauth/callback?code=x&state=y")).headers.get("location")).toBe("/integrations/canvas?canvas=owner-sign-in");
  });

  it("login requires the app header and same-origin signals", async () => {
    const b = browser(worker);
    expect((await b.login(PASSPHRASE, {})).status).toBe(403);
    expect((await b.login(PASSPHRASE, { ...APP, origin: "https://evil.example" })).status).toBe(403);
    expect((await b.login(PASSPHRASE, { ...APP, "sec-fetch-site": "cross-site" })).status).toBe(403);
    expect(b.cookie("northstar_owner")).toBeNull();
  });

  it("a wrong passphrase is refused; the right one sets an HttpOnly, SameSite=Lax, path-wide cookie", async () => {
    const b = browser(worker);
    expect((await b.login("not the passphrase")).status).toBe(401);
    const response = await b.login();
    expect(response.status).toBe(200);
    expect(response.headers.get("set-cookie")).toMatch(/^northstar_owner=[A-Za-z0-9_-]{43}; Path=\/; HttpOnly; SameSite=Lax; Max-Age=2592000$/);
    const session = await b.request(API + "/owner/session", { headers: APP });
    expect(await session.json()).toMatchObject({ configured: true, authenticated: true });
  });

  it("D1 holds only the hash of the owner token", async () => {
    const b = browser(worker);
    await b.login();
    const token = b.cookie("northstar_owner")!;
    const rows = (await (await worker.db()).prepare("SELECT token_hash FROM owner_sessions").all<{ token_hash: string }>()).results;
    expect(rows.length).toBeGreaterThan(0);
    expect(rows.map(row => row.token_hash)).not.toContain(token);
    expect(JSON.stringify(rows)).not.toContain(token);
  });

  it("a forged or expired cookie is not honoured", async () => {
    const forged = await worker.server.fetch(API + "/connection", { headers: { ...APP, cookie: "northstar_owner=" + "A".repeat(43) } });
    expect(forged.status).toBe(401);
    const b = browser(worker);
    await b.login();
    await (await worker.db()).prepare("UPDATE owner_sessions SET expires_at = 1").run();
    expect((await b.request(API + "/connection", { headers: APP })).status).toBe(401);
  });

  it("logout revokes the session server-side", async () => {
    const b = browser(worker);
    await b.login();
    const token = b.cookie("northstar_owner")!;
    const out = await b.request(API + "/owner/logout", { method: "POST", headers: APP });
    expect(out.headers.get("set-cookie")).toMatch(/Max-Age=0/);
    // Replaying the old cookie after logout fails.
    const replay = await worker.server.fetch(API + "/connection", { headers: { ...APP, cookie: "northstar_owner=" + token } });
    expect(replay.status).toBe(401);
  });

  it("rejects oversized and malformed login bodies", async () => {
    const b = browser(worker);
    const big = await b.request(API + "/owner/login", { method: "POST", headers: { ...APP, "content-type": "application/json" }, body: JSON.stringify({ passphrase: "x".repeat(4000) }) });
    expect(big.status).toBe(413);
    const form = await b.request(API + "/owner/login", { method: "POST", headers: { ...APP, "content-type": "text/plain" }, body: "passphrase=x" });
    expect(form.status).toBe(415);
    const empty = await b.request(API + "/owner/login", { method: "POST", headers: { ...APP, "content-type": "application/json" }, body: "{}" });
    expect(empty.status).toBe(400);
  });
});

describe("login rate limiting under concurrency (security review SR-01)", () => {
  let worker: Started;
  beforeAll(async () => { worker = await startWorker(); });
  afterAll(async () => { await worker.server.close(); });

  it("concurrent guesses cannot pass the limit together: exactly 5 are checked, the rest refused", async () => {
    const statuses = await Promise.all(Array.from({ length: 12 }, (_, index) => browser(worker).login("guess " + index).then(response => response.status)));
    expect(statuses.filter(status => status === 401)).toHaveLength(5);
    expect(statuses.filter(status => status === 429)).toHaveLength(7);
    const db = await worker.db();
    const failures = (await db.prepare("SELECT COUNT(*) AS n FROM audit_events WHERE event = 'owner-login' AND outcome = 'failure'").first<{ n: number }>())?.n;
    expect(failures).toBe(5);
  });
});

describe("login rate limiting counts failures, not successful sign-ins (SR-01)", () => {
  let worker: Started;
  beforeAll(async () => { worker = await startWorker(); });
  afterAll(async () => { await worker.server.close(); });

  it("a successful sign-in gives its attempt back; the fifth failure still locks", async () => {
    const b = browser(worker);
    for (let attempt = 0; attempt < 4; attempt++) expect((await b.login("wrong " + attempt)).status).toBe(401);
    expect((await b.login()).status).toBe(200);
    expect((await b.login()).status).toBe(200);
    expect((await b.login("wrong again")).status).toBe(401);
    expect((await b.login()).status).toBe(429);
  });
});

describe("login rate limiting and audit (AC-03, AC-04)", () => {
  let worker: Started;
  beforeAll(async () => { worker = await startWorker(); });
  afterAll(async () => { await worker.server.close(); });

  it("after 5 failures the client is locked out for the window, even with the right passphrase", async () => {
    const b = browser(worker);
    for (let attempt = 0; attempt < 5; attempt++) expect((await b.login("wrong " + attempt)).status).toBe(401);
    const locked = await b.login();
    expect(locked.status).toBe(429);
    expect(Number(locked.headers.get("retry-after"))).toBeGreaterThan(0);
    expect(b.cookie("northstar_owner")).toBeNull();
  });

  it("records failures, the lockout and no secret in the audit log", async () => {
    const db = await worker.db();
    const rows = (await db.prepare("SELECT event, outcome, client, detail FROM audit_events ORDER BY id").all<Record<string, string | null>>()).results;
    expect(rows.filter(row => row.event === "owner-login" && row.outcome === "failure")).toHaveLength(5);
    expect(rows.some(row => row.event === "owner-login" && row.outcome === "rate-limited")).toBe(true);
    const text = JSON.stringify(rows);
    expect(text).not.toContain(PASSPHRASE);
    expect(text).not.toContain("wrong 0");
    expect(text).not.toContain(BFF_SECRET);
    // The client is an HMAC tag, not an address.
    expect(rows[0].client).toMatch(/^[A-Za-z0-9_-]{16}$/);
  });

  it("the audit log is readable by the owner only", async () => {
    const anonymous = browser(worker);
    expect((await anonymous.request(API + "/owner/audit", { headers: APP })).status).toBe(401);
    // A different client (another address) is not locked out by the first client's failures.
    const owner = browser(worker);
    const login = await owner.request(API + "/owner/login", { method: "POST", headers: { ...APP, "content-type": "application/json", "cf-connecting-ip": "203.0.113.7" }, body: JSON.stringify({ passphrase: PASSPHRASE }) });
    expect(login.status).toBe(200);
    const audit = await owner.request(API + "/owner/audit", { headers: APP });
    const events = ((await audit.json()) as { events: { event: string; outcome: string }[] }).events;
    expect(events[0]).toMatchObject({ event: "owner-login", outcome: "success" });
  });
});

describe("fail closed when owner sign-in is not configured", () => {
  let worker: Started;
  beforeAll(async () => { worker = await startWorker({ secrets: { NORTHSTAR_OWNER_PASSPHRASE_HASH: "" } }); });
  afterAll(async () => { await worker.server.close(); });

  it("login answers not configured and every API route stays closed", async () => {
    const b = browser(worker);
    expect((await b.login()).status).toBe(503);
    expect(await (await b.request(API + "/owner/session", { headers: APP })).json()).toMatchObject({ configured: false, authenticated: false });
    expect((await b.request(API + "/connection", { headers: APP })).status).toBe(401);
  });

  it("a malformed hash is treated as not configured", async () => {
    const other = await startWorker({ secrets: { NORTHSTAR_OWNER_PASSPHRASE_HASH: "plain-text-passphrase" } });
    try {
      expect((await browser(other).login("plain-text-passphrase")).status).toBe(503);
    } finally {
      await other.server.close();
    }
  });
});

describe("Canvas BFF in the Worker (AC-05)", () => {
  it("mode off (the default): Canvas routes answer unavailable, truthfully", async () => {
    const worker = await startWorker();
    try {
      const b = browser(worker);
      await b.login();
      const response = await b.request(API + "/connection", { headers: APP });
      expect(response.status).toBe(503);
      expect(await response.json()).toMatchObject({ error: { class: "bridge-unavailable", message: "Canvas is not configured on this NORTHSTAR server." } });
      expect((await b.request(API + "/oauth/start")).headers.get("location")).toBe("/integrations/canvas?canvas=unavailable");
    } finally {
      await worker.server.close();
    }
  });

  it("mode canvas without the NSX-027 authorization record: the gate is closed and no authorization begins", async () => {
    const worker = await startWorker({
      vars: { NORTHSTAR_BFF_MODE: "canvas", NORTHSTAR_CANVAS_ORIGIN: "https://canvas.example.edu", NORTHSTAR_CANVAS_CLIENT_ID: "10000000000001" },
      secrets: { NORTHSTAR_CANVAS_CLIENT_SECRET: "test-client-secret" },
    });
    try {
      const b = browser(worker);
      await b.login();
      const status = (await (await b.request(API + "/connection", { headers: APP })).json()) as { mode: string; gate: { open: boolean }; state: string };
      expect(status).toMatchObject({ mode: "canvas", gate: { open: false }, state: "disconnected" });
      expect((await b.request(API + "/oauth/start")).headers.get("location")).toBe("/integrations/canvas?canvas=gate-closed");
      const read = await b.request(API + "/provider/read?resource=courses", { headers: APP });
      expect(read.status).toBe(403);
      expect(((await read.json()) as { error: { class: string } }).error.class).toBe("gate-closed");
      const text = JSON.stringify(status);
      expect(text).not.toContain("test-client-secret");
    } finally {
      await worker.server.close();
    }
  });

  it("mode simulated is refused on a non-local public origin (a deployed Worker can never present simulated data)", async () => {
    const worker = await startWorker({ vars: { NORTHSTAR_BFF_MODE: "simulated", NORTHSTAR_PUBLIC_ORIGIN: "https://northstar.example" } });
    try {
      const b = browser(worker);
      await b.request(API + "/owner/login", { method: "POST", headers: { ...APP, "content-type": "application/json", origin: "https://northstar.example" }, body: JSON.stringify({ passphrase: PASSPHRASE }) });
      const response = await b.request(API + "/connection", { headers: APP });
      expect(response.status).toBe(503);
      expect(await response.json()).toMatchObject({ error: { class: "bridge-unavailable", message: "The simulated provider is available only for local qualification." } });
    } finally {
      await worker.server.close();
    }
  });

  describe("mode simulated, local qualification: authorization, durable sealed sessions, reads", () => {
    let worker: Started;
    beforeAll(async () => { worker = await startWorker({ vars: { NORTHSTAR_BFF_MODE: "simulated" } }); });
    afterAll(async () => { await worker.server.close(); });

    async function connected() {
      const b = browser(worker);
      await b.login();
      const start = await b.request(API + "/oauth/start", { headers: { "sec-fetch-site": "none" } });
      expect(start.status).toBe(302);
      const callback = await b.request(start.headers.get("location")!);
      expect(callback.headers.get("location")).toBe("/integrations/canvas?canvas=connected");
      return b;
    }

    it("authorizes through the simulated tenant and reads an allowlisted resource", async () => {
      const b = await connected();
      const status = (await (await b.request(API + "/connection", { headers: APP })).json()) as { mode: string; state: string };
      expect(status).toMatchObject({ mode: "simulated", state: "connected" });
      const page = await b.request(API + "/provider/read?resource=courses", { headers: APP });
      expect(page.status).toBe(200);
      const body = (await page.json()) as { resource: string; items: unknown[] };
      expect(body.resource).toBe("courses");
      expect(body.items.length).toBeGreaterThan(0);
    });

    it("the session row is keyed by a hash and holds only sealed tokens", async () => {
      const b = await connected();
      const cookie = b.cookie("northstar_bff_session")!;
      const rows = (await (await worker.db()).prepare("SELECT id_hash, record FROM bff_sessions").all<{ id_hash: string; record: string }>()).results;
      const text = JSON.stringify(rows);
      expect(rows.length).toBeGreaterThan(0);
      expect(text).not.toContain(cookie);
      expect(text).not.toMatch(/sim-access|sim-refresh|simulated-secret|access_token|refresh_token/);
      expect(rows.every(row => typeof (JSON.parse(row.record) as { sealedTokens: unknown }).sealedTokens === "string" || (JSON.parse(row.record) as { sealedTokens: unknown }).sealedTokens === null)).toBe(true);
    });

    it("the allowlist is enforced unchanged: unknown resources, write methods and extra parameters are refused", async () => {
      const b = await connected();
      expect((await b.request(API + "/provider/read?resource=announcements", { headers: APP })).status).toBe(400);
      expect((await b.request(API + "/provider/read?resource=discussion_topics", { headers: APP })).status).toBe(400);
      expect((await b.request(API + "/provider/read?resource=courses&per_page=1000", { headers: APP })).status).toBe(400);
      expect((await b.request(API + "/provider/read?resource=courses", { method: "POST", headers: APP })).status).toBe(405);
      expect((await b.request(API + "/provider/read?resource=courses", { method: "PUT", headers: APP })).status).toBe(405);
      expect((await b.request(API + "/provider/read?resource=courses", { method: "DELETE", headers: APP })).status).toBe(405);
    });

    it("the Canvas session cookie alone is not enough: owner logout closes Canvas access", async () => {
      const b = await connected();
      await b.request(API + "/owner/logout", { method: "POST", headers: APP });
      expect((await b.request(API + "/provider/read?resource=courses", { headers: APP })).status).toBe(401);
    });

    it("disconnect deletes the durable session row and is audited", async () => {
      const b = await connected();
      const db = await worker.db();
      const before = (await db.prepare("SELECT COUNT(*) AS n FROM bff_sessions").first<{ n: number }>())!.n;
      expect((await b.request(API + "/disconnect", { method: "POST", headers: APP })).status).toBe(200);
      const after = (await db.prepare("SELECT COUNT(*) AS n FROM bff_sessions").first<{ n: number }>())!.n;
      expect(after).toBe(before - 1);
      const events = (await db.prepare("SELECT event FROM audit_events").all<{ event: string }>()).results.map(row => row.event);
      expect(events).toEqual(expect.arrayContaining(["canvas-oauth-start", "canvas-oauth-callback", "canvas-disconnect"]));
    });
  });
});

describe("API rate limit per owner session (AC-03)", () => {
  let worker: Started;
  beforeAll(async () => { worker = await startWorker(); });
  afterAll(async () => { await worker.server.close(); });

  it("allows 600 requests per 10-minute window and then answers 429 with Retry-After", async () => {
    const b = browser(worker);
    await b.login();
    const db = await worker.db();
    // The first request creates the window's counter through the Worker's own SQL; the counter is then set to the limit
    // directly rather than by sending 600 requests.
    const bucket = (await db.prepare("SELECT bucket FROM rate_limits WHERE bucket LIKE 'api:%'").first<{ bucket: string }>());
    expect(bucket).toBeNull();
    expect((await b.request(API + "/connection", { headers: APP })).status).toBe(503);
    const row = (await db.prepare("SELECT bucket, window_start, count FROM rate_limits WHERE bucket LIKE 'api:%'").first<{ bucket: string; window_start: number; count: number }>())!;
    expect(row.count).toBe(1);
    await db.prepare("UPDATE rate_limits SET count = 600 WHERE bucket = ? AND window_start = ?").bind(row.bucket, row.window_start).run();
    const limited = await b.request(API + "/connection", { headers: APP });
    expect(limited.status).toBe(429);
    expect(Number(limited.headers.get("retry-after"))).toBeGreaterThan(0);
  });
});

describe("owner passphrase tool", () => {
  it("produces a PBKDF2-SHA-256 hash in the format the Worker accepts, with a random salt", async () => {
    const first = await hashPassphrase("a long owner passphrase");
    const second = await hashPassphrase("a long owner passphrase");
    expect(first).toMatch(/^pbkdf2-sha256\$100000\$[A-Za-z0-9_-]{22}\$[A-Za-z0-9_-]{43}$/);
    expect(first).not.toBe(second);
    expect(first).not.toContain("a long owner passphrase");
  });
});
