import { describe, expect, it } from "vitest";
import { createHarness } from "../test-support";
import { BFF_HEADER, credentialErrorMessage, parseConnectionStatus } from "../../src/domain/bff-contract";
import { FIXTURE_PERSONAL_TOKEN } from "../fixtures/fixture-canvas";
import { FIXTURE_TENANT_ORIGIN, FIXTURE_TENANT_SCOPE } from "../fixtures/canvas-fixture-data";
import { createMemoryCredentialStore } from "./credential-store";
import { CANVAS_ENDPOINTS } from "./canvas-allowlist";

// NORTHSTAR 5.0.5.6: personal-token validation no longer requires users/self/profile. Against the SIMULATED tenant and
// synthetic answers only: the owner's real token is never used, and none of this proves a real Canvas tenant's answers.
//
// Canvas semantics relied on (Canvas REST API documentation, "Authentication" and "Throttling"): an access token Canvas
// does not accept gets 401; an accepted token that may not read a resource gets 403 ("user not authorized to perform that
// action"); throttling gets 403 "Rate Limit Exceeded" (or 429).

const app = { [BFF_HEADER]: "1", "content-type": "application/json" };
const read = (resource: string) => "/api/northstar/v1/provider/read?resource=" + resource;
const PROFILE = "/api/v1/users/self/profile";
const COURSES = "/api/v1/courses";
const ENROLLMENTS = "/api/v1/users/self/enrollments";
const forbidden = () => new Response(JSON.stringify({ status: "unauthorized", errors: [{ message: "user not authorized to perform that action" }] }), { status: 403, headers: { "content-type": "application/json" } });
const unauthorized = () => new Response(JSON.stringify({ errors: [{ message: "Invalid access token." }] }), { status: 401, headers: { "content-type": "application/json", "www-authenticate": "Bearer realm=\"canvas-lms\"" } });
const throttled = () => new Response("403 Forbidden (Rate Limit Exceeded)", { status: 403, headers: { "content-type": "text/plain", "x-rate-limit-remaining": "0" } });
const jsonOf = (body: unknown) => new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } });
// The twelve allowlisted paths, as patterns (one path segment per parameter).
const ALLOWED = Object.values(CANVAS_ENDPOINTS).map(endpoint => new RegExp("^" + FIXTURE_TENANT_ORIGIN.replace(/\./g, "\\.") + endpoint.path.replace(/:[a-z]+/g, "[^/?#]+") + "(\\?|$)"));

async function setup(answers: Record<string, () => Response> = {}) {
  const store = createMemoryCredentialStore();
  const harness = await createHarness({ authMode: "personal-token", credentialStore: store });
  const upstream: Array<{ method: string; url: string }> = [];
  const original = harness.config.upstreamFetch;
  let table = answers;
  harness.config.upstreamFetch = async (input, init) => {
    const url = new URL(String(input));
    upstream.push({ method: init?.method ?? "GET", url: url.href });
    const make = table[url.pathname];
    return make ? make() : original(input, init);
  };
  const connect = () => harness.browserFetch("/api/northstar/v1/credential", { method: "POST", headers: app, body: JSON.stringify({ institution: FIXTURE_TENANT_SCOPE, token: FIXTURE_PERSONAL_TOKEN }) });
  const errorOf = async (response: Response) => (await response.json() as { error: { class: string } }).error.class;
  return { harness, store, upstream, connect, errorOf, answer: (next: Record<string, () => Response>) => { table = next; } };
}

describe("5.0.5.6 personal-token validation: 401 means rejected, 403 means one resource is not permitted", () => {
  it("reproduces the owner's failure: profile 403 from Canvas. The token is now accepted on the courses read and saved without an identity", async () => {
    const { harness, store, upstream, connect } = await setup();
    harness.scenario("profile-forbidden");
    const response = await connect();
    expect(response.status).toBe(200);
    const status = parseConnectionStatus(await response.json());
    expect(status).toMatchObject({ state: "connected", user: null, credential: { state: "active", profile: "unavailable" } });
    // Exactly the profile, then one page of the allowlisted courses list; GET only, only to the configured host.
    expect(upstream.map(entry => entry.method + " " + entry.url)).toEqual([
      "GET " + FIXTURE_TENANT_ORIGIN + PROFILE,
      "GET " + FIXTURE_TENANT_ORIGIN + COURSES + "?include%5B%5D=term&include%5B%5D=teachers&state%5B%5D=available&state%5B%5D=completed&per_page=1",
    ]);
    const record = await store.get("local-owner");
    expect(record).toMatchObject({ state: "active", user: null });
    expect(record!.envelope).toMatch(/^nscred1\./);
    expect(harness.logs.map(event => event.errorClass)).toEqual(expect.arrayContaining(["connected", "profile-unavailable:forbidden"]));
    expect(harness.logs.map(event => event.errorClass)).not.toContain("validation-forbidden");
  });

  it("after such a connection each resource is answered on its own: the profile read is 403, courses and the rest still work, and the token stays saved", async () => {
    const { harness, store, connect } = await setup();
    harness.scenario("profile-forbidden");
    expect((await connect()).status).toBe(200);
    const profile = await harness.browserFetch(read("profile"), { headers: app });
    expect(profile.status).toBe(403);
    expect(await profile.json()).toMatchObject({ error: { class: "forbidden" } });
    const courses = await harness.browserFetch(read("courses"), { headers: app });
    expect(courses.status).toBe(200);
    expect((await courses.json() as { items: unknown[] }).items.length).toBeGreaterThan(0);
    expect((await harness.browserFetch(read("enrollments"), { headers: app })).status).toBe(200);
    expect(await store.get("local-owner")).toMatchObject({ state: "active" });
    const connection = parseConnectionStatus(await (await harness.browserFetch("/api/northstar/v1/connection", { headers: { [BFF_HEADER]: "1" } })).json());
    expect(connection).toMatchObject({ state: "connected", credential: { state: "active", profile: "unavailable" } });
  });

  it("200 profile with a Canvas id: connected with that identity, and no other request is made", async () => {
    const { upstream, connect } = await setup();
    const status = await (await connect()).json();
    expect(status).toMatchObject({ state: "connected", user: { externalId: expect.stringMatching(/^\d+$/) }, credential: { profile: "available" } });
    expect(upstream.map(entry => new URL(entry.url).pathname)).toEqual([PROFILE]);
  });

  it("401 from the profile: authentication rejected, nothing saved, nothing else asked", async () => {
    const { store, upstream, connect, errorOf } = await setup({ [PROFILE]: unauthorized });
    const response = await connect();
    expect(response.status).toBe(401);
    expect(await errorOf(response)).toBe("token-rejected");
    expect(upstream.map(entry => new URL(entry.url).pathname)).toEqual([PROFILE]);
    expect(await store.get("local-owner")).toBeNull();
  });

  it("403 from the profile then 401 from courses: rejected (Canvas does not accept the token)", async () => {
    const { store, connect, errorOf } = await setup({ [PROFILE]: forbidden, [COURSES]: unauthorized });
    const response = await connect();
    expect(response.status).toBe(401);
    expect(await errorOf(response)).toBe("token-rejected");
    expect(await store.get("local-owner")).toBeNull();
  });

  it("restricted token: profile and courses 403, own enrollments 200: connected, profile unavailable", async () => {
    const { store, upstream, connect } = await setup({ [PROFILE]: forbidden, [COURSES]: forbidden });
    const status = await (await connect()).json();
    expect(status).toMatchObject({ state: "connected", user: null, credential: { profile: "unavailable" } });
    expect(upstream.map(entry => new URL(entry.url).pathname)).toEqual([PROFILE, COURSES, ENROLLMENTS]);
    expect(new URL(upstream[2].url).searchParams.get("per_page")).toBe("1");
    expect(await store.get("local-owner")).toMatchObject({ state: "active", user: null });
  });

  it("a token that may read none of profile, courses or enrollments is refused with an honest message; nothing is saved", async () => {
    const { harness, store, connect, errorOf } = await setup({ [PROFILE]: forbidden, [COURSES]: forbidden, [ENROLLMENTS]: forbidden });
    const response = await connect();
    expect(response.status).toBe(403);
    expect(await errorOf(response)).toBe("token-forbidden");
    expect(await store.get("local-owner")).toBeNull();
    expect(harness.logs.map(event => event.errorClass)).toContain("validation-forbidden");
    expect(credentialErrorMessage("token-forbidden", null)).toMatch(/may not read your profile, courses or enrollments.*Nothing was saved/);
  });

  it("malformed answers on the confirming read are refused (schema); nothing is saved", async () => {
    for (const make of [() => jsonOf({ not: "a list" }), () => new Response("<html></html>", { status: 200, headers: { "content-type": "text/html" } }), () => new Response("{oops", { status: 200, headers: { "content-type": "application/json" } })]) {
      const { store, connect, errorOf } = await setup({ [PROFILE]: forbidden, [COURSES]: make });
      const response = await connect();
      expect(response.status).toBe(502);
      expect(await errorOf(response)).toBe("schema");
      expect(await store.get("local-owner")).toBeNull();
    }
  });

  it("missing profile data (200 without an id) is not an identity: saved with user null after the courses read", async () => {
    const { store, connect } = await setup({ [PROFILE]: () => jsonOf({ name: "Name only" }) });
    expect(await (await connect()).json()).toMatchObject({ state: "connected", user: null, credential: { profile: "unavailable" } });
    expect((await store.get("local-owner"))!.user).toBeNull();
  });

  it("Canvas throttling (403 Rate Limit Exceeded, or 429) is not a permission answer: nothing is saved and it does not count as a failed token", async () => {
    for (const answers of [{ [PROFILE]: throttled }, { [PROFILE]: () => new Response("", { status: 429 }) }, { [PROFILE]: forbidden, [COURSES]: throttled }] as Array<Record<string, () => Response>>) {
      const { store, connect, errorOf } = await setup(answers);
      const response = await connect();
      expect(response.status).toBe(429);
      expect(await errorOf(response)).toBe("rate-limited");
      expect(await store.get("local-owner")).toBeNull();
    }
    const { connect, answer } = await setup({ [PROFILE]: throttled });
    for (let attempt = 0; attempt < 6; attempt += 1) expect((await connect()).status).toBe(429);
    answer({});
    expect((await connect()).status).toBe(200); // not locked out by the failed-validation limiter
  });

  it("network errors and timeouts during either read save nothing", async () => {
    for (const answers of [
      { [PROFILE]: () => { throw new TypeError("network down"); } },
      { [PROFILE]: forbidden, [COURSES]: () => { throw new TypeError("network down"); } },
      { [PROFILE]: forbidden, [COURSES]: () => { throw new DOMException("aborted", "AbortError"); } },
      { [PROFILE]: forbidden, [COURSES]: () => new Response("", { status: 503 }) },
    ] as Array<Record<string, () => Response>>) {
      const { store, connect } = await setup(answers);
      const response = await connect();
      expect([502, 504]).toContain(response.status);
      expect(await store.get("local-owner")).toBeNull();
    }
  });

  it("every validation request is an allowlisted GET to the configured host, and the token appears in no response, log or stored field", async () => {
    const { harness, store, upstream, connect } = await setup({ [PROFILE]: forbidden, [COURSES]: forbidden });
    const response = await connect();
    const body = await response.text();
    expect(upstream.length).toBe(3);
    for (const entry of upstream) {
      expect(entry.method).toBe("GET");
      expect(ALLOWED.some(pattern => pattern.test(entry.url))).toBe(true);
    }
    const secretPart = FIXTURE_PERSONAL_TOKEN.split("~")[1];
    expect(body + JSON.stringify(harness.logs) + JSON.stringify(await store.get("local-owner"))).not.toContain(secretPart);
  });
});
