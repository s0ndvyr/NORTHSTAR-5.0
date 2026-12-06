import { describe, expect, it } from "vitest";
import { BFF_HEADER } from "../../src/domain/bff-contract";
import { createBrowser, createHarness } from "../test-support";
import { createBffHandler } from "./handler";
import { createMemorySessionStore, type BffSessionRecord, type BffSessionStore } from "./session-store";

const read = (resource: string) => "/api/northstar/v1/provider/read?resource=" + resource;
const headers = { [BFF_HEADER]: "1" };

/** A store that exposes what it holds, as a durable store's rows would be visible to an operator. */
function inspectableStore(): BffSessionStore & { rows(): BffSessionRecord[] } {
  const rows = new Map<string, BffSessionRecord>();
  return {
    async get(id) { const row = rows.get(id); return row ? structuredClone(row) : null; },
    async put(record) { rows.set(record.id, structuredClone(record)); },
    async delete(id) { rows.delete(id); },
    async count() { return rows.size; },
    rows: () => [...rows.values()],
  };
}

describe("BFF session store (5.0.5, Addendum §4 durable sessions)", () => {
  it("a connected session survives a restart of the handler when the store is durable", async () => {
    const store = createMemorySessionStore();
    const harness = await createHarness({ sessionStore: store });
    await harness.connect();
    expect((await harness.browserFetch(read("courses"), { headers })).status).toBe(200);
    const cookie = harness.cookie()!;
    // A new handler instance (a new process or Worker isolate) with the same configuration and keys and the same store.
    const restarted = createBffHandler(harness.config, { sessionStore: store });
    const response = await restarted(new Request("http://127.0.0.1:4173" + read("courses"), { headers: { ...headers, cookie: "northstar_bff_session=" + cookie, "sec-fetch-site": "same-origin" } }));
    expect(response.status).toBe(200);
    expect(await store.count()).toBe(1);
  });

  it("without a durable store a restart loses the session (the development behaviour, stated truthfully)", async () => {
    const harness = await createHarness();
    await harness.connect();
    const restarted = createBffHandler(harness.config);
    const response = await restarted(new Request("http://127.0.0.1:4173" + read("courses"), { headers: { ...headers, cookie: "northstar_bff_session=" + harness.cookie(), "sec-fetch-site": "same-origin" } }));
    expect(response.status).toBe(401);
  });

  it("the store holds only sealed tokens: no access token, refresh token or client secret in any stored row", async () => {
    const store = inspectableStore();
    const harness = await createHarness({ sessionStore: store });
    await harness.connect();
    await harness.browserFetch(read("courses"), { headers });
    const stored = JSON.stringify(store.rows());
    expect(store.rows()).toHaveLength(1);
    expect(store.rows()[0].sealedTokens).toMatch(/^[A-Za-z0-9_-]{40,}$/);
    expect(stored).not.toMatch(/sim-access|sim-refresh|simulated-secret|access_token|refresh_token/);
  });

  it("authorization rotates the session: the pre-authorization row is deleted, one row remains", async () => {
    const store = inspectableStore();
    const harness = await createHarness({ sessionStore: store });
    const start = await harness.browserFetch("/api/northstar/v1/oauth/start", { headers: { "sec-fetch-site": "none" } });
    const before = harness.cookie();
    expect(store.rows().map(row => row.id)).toEqual([before]);
    expect(store.rows()[0].oauthState).not.toBeNull();
    await harness.browserFetch(start.headers.get("location")!);
    expect(store.rows()).toHaveLength(1);
    expect(store.rows()[0].id).not.toBe(before);
    expect(store.rows()[0].oauthState).toBeNull();
  });

  it("an expired session is removed from the store and is not honoured", async () => {
    let now = new Date("2026-12-06T12:00:00Z");
    const store = inspectableStore();
    const harness = await createHarness({ sessionStore: store, now: () => now });
    await harness.connect();
    now = new Date(now.getTime() + harness.config.sessionMaxAgeSeconds * 1000 + 1000);
    expect((await harness.browserFetch(read("courses"), { headers })).status).toBe(401);
    expect(store.rows()).toHaveLength(0);
  });

  it("disconnect deletes the row; another browser's session is unaffected", async () => {
    const store = inspectableStore();
    const harness = await createHarness({ sessionStore: store });
    await harness.connect();
    const other = createBrowser(harness.handler);
    await other.connect();
    expect(store.rows()).toHaveLength(2);
    await harness.browserFetch("/api/northstar/v1/disconnect", { method: "POST", headers });
    expect(store.rows()).toHaveLength(1);
    expect((await other.browserFetch(read("courses"), { headers })).status).toBe(200);
  });

  it("reads of one session stay sequential and all succeed against the store", async () => {
    const store = inspectableStore();
    const harness = await createHarness({ sessionStore: store });
    await harness.connect();
    const results = await Promise.all(["courses", "profile", "courses"].map(resource => harness.browserFetch(read(resource), { headers })));
    expect(results.map(result => result.status)).toEqual([200, 200, 200]);
  });
});
