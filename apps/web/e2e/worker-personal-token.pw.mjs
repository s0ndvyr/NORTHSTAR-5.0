import { test, expect } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

// NORTHSTAR 5.0.5.4 Stage D journeys (J117–J122; J121 and the J117 encryption check since 5.0.5.5, J122 since 5.0.5.6): the built app served by the northstar-505 Worker in the LOCAL
// Cloudflare runtime in PERSONAL-TOKEN mode (playwright.worker.config.mjs, project "worker-personal-token", port 8789).
// Owner sessions, reauthentication, the D1 credential store, the audit log and the BFF are the Worker's real code. The
// upstream is the SIMULATED tenant, never Canvas. The passphrase is the published local-qualification test value and
// the token is the synthetic fixture token (server/fixtures/fixture-canvas.ts); neither is the owner's.
const PASSPHRASE = "northstar local qualification only";
const BFF = "/api/northstar/v1";
const SYNTHETIC_TOKEN = "SIMULATED~northstar-synthetic-personal-token-0001";
const SECRET_PART = SYNTHETIC_TOKEN.split("~")[1];
const HOST = "canvas.simulated.northstar.invalid";
const APP = { "x-northstar-bff": "1", "content-type": "application/json" };
const WORKER_DIR = fileURLToPath(new URL("../../worker/", import.meta.url));
const STATE = ".wrangler/local-qualification-8789";
// The twelve GET endpoints of apps/web/server/bff/canvas-allowlist.ts (the Vitest suite checks the same rule against
// that module directly); ":x" is one path segment.
const ALLOWLIST = [
  "/api/v1/users/self/profile", "/api/v1/courses", "/api/v1/users/self/enrollments", "/api/v1/courses/:c/assignment_groups",
  "/api/v1/courses/:c/assignments", "/api/v1/courses/:c/students/submissions", "/api/v1/courses/:c/modules",
  "/api/v1/courses/:c/modules/:m/items", "/api/v1/courses/:c/pages", "/api/v1/courses/:c/pages/:p", "/api/v1/courses/:c/files",
  "/api/v1/calendar_events",
].map(path => new RegExp("^" + path.replace(/:[a-z]+/g, "[^/?#]+") + "(\\?|$)"));

async function signIn(page) {
  const panel = page.getByRole("region", { name: "Server sign-in" });
  await panel.getByLabel("Owner passphrase").fill(PASSPHRASE);
  await panel.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("button", { name: "Sign out of this server" })).toBeVisible();
}

async function fillToken(page, token = SYNTHETIC_TOKEN) {
  await page.getByLabel("Canvas address").fill(HOST);
  await page.getByTestId("token-input").fill(token);
  await page.getByRole("button", { name: /Check and save token|Replace token/ }).click();
}

/** Time passes for every owner session on this local server: each one becomes older than the 15-minute window. */
function ageOwnerSessions(milliseconds) {
  execFileSync("npx", ["wrangler", "d1", "execute", "DB", "--local", "--persist-to", STATE,
    "--command", `UPDATE owner_sessions SET created_at = created_at - ${Number(milliseconds)}`], { cwd: WORKER_DIR, env: { ...process.env, CI: "1", WRANGLER_SEND_METRICS: "false" }, stdio: "pipe" });
}

async function audit(page) {
  const response = await page.request.get(BFF + "/owner/audit", { headers: { "x-northstar-bff": "1" } });
  expect(response.ok()).toBe(true);
  return response.text();
}

/** Everything the page can see or keep: DOM, URL, Web Storage, IndexedDB, Cache Storage, cookies readable by script. */
async function browserHaystack(page) {
  return page.evaluate(async () => {
    const parts = [location.href, document.documentElement.outerHTML, document.cookie, JSON.stringify({ ...localStorage }), JSON.stringify({ ...sessionStorage })];
    for (const input of document.querySelectorAll("input, textarea")) parts.push(input.value);
    for (const info of await indexedDB.databases()) {
      if (!info.name) continue;
      const db = await new Promise((resolve, reject) => { const request = indexedDB.open(info.name); request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error); });
      for (const store of db.objectStoreNames) {
        const rows = await new Promise(resolve => { const request = db.transaction(store, "readonly").objectStore(store).getAll(); request.onsuccess = () => resolve(request.result); request.onerror = () => resolve([]); });
        parts.push(JSON.stringify(rows));
      }
      db.close();
    }
    for (const name of await caches.keys()) for (const request of await (await caches.open(name)).keys()) parts.push(request.url, await (await (await caches.open(name)).match(request)).text());
    return parts.join("\n");
  });
}

test.beforeEach(async ({ page }) => {
  // One credential per account on this server: every journey starts signed in, disconnected and on the baseline.
  await page.goto("/integrations/canvas");
  await signIn(page);
  expect((await page.request.post(BFF + "/simulated/scenario", { headers: APP, data: { scenario: "baseline" } })).ok()).toBe(true);
  expect((await page.request.post(BFF + "/disconnect", { headers: APP })).ok()).toBe(true);
  await page.reload();
});

test("J117 Stage D: a recent sign-in is accepted for saving the token; it is validated, encrypted and used", async ({ page }) => {
  await expect(page.getByTestId("token-panel")).toBeVisible();
  // 5.0.5.5 preflight: the server's own encryption self-test is reported before a token is entered.
  await expect(page.getByTestId("encryption-status")).toHaveText(/^Encryption ready · AES-256-GCM self-test passed on this server · key generation 1$/);
  await expect(page.getByRole("button", { name: "Check and save token" })).toBeVisible();
  await fillToken(page);
  await expect(page.getByTestId("token-message")).toContainText("saved encrypted on this server");
  await expect(page.getByTestId("token-input")).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Connected with your personal token" })).toBeVisible();
  await expect(page.locator(".sync-indicator")).toContainText("Synced", { timeout: 30_000 });
  const status = await (await page.request.get(BFF + "/connection", { headers: { "x-northstar-bff": "1" } })).json();
  expect(status).toMatchObject({ authMode: "personal-token", state: "connected", credential: { state: "active", keyGeneration: 1 }, encryption: { ready: true, keyGeneration: 1, previousKey: false } });
  expect(await audit(page)).toContain("\"connected\"");
  // 5.0.5.5 (Stage D UX review): the "Open in Canvas" source links route to the real Canvas page; on the iPad their
  // touch area is at least 44 px tall although the text is small (an invisible hit area; the layout is unchanged).
  await page.goto("/gradebook");
  const link = page.locator(".source-note a").first();
  await link.scrollIntoViewIfNeeded();
  const area = await link.evaluate(a => { const b = a.getBoundingClientRect(); const x = b.left + b.width / 2; return { above: document.elementFromPoint(x, b.top - 15) === a, below: document.elementFromPoint(x, b.bottom + 15) === a, height: b.height + 34 }; });
  expect(area).toEqual(expect.objectContaining({ above: true, below: true }));
  expect(area.height).toBeGreaterThanOrEqual(44);
});

test("J121 Stage D: when the server reports encryption not ready, the page says so with the recovery step and offers no token field", async ({ page }) => {
  // The Worker's exact answer for a missing key (apps/worker/test/personal-token.test.ts proves the server side in the
  // local runtime with the production configuration); here the page is shown that answer.
  const message = "Encryption is not ready on this NORTHSTAR server (NORTHSTAR_CREDENTIAL_KEY_G1 is required in personal-token mode). No Canvas token can be saved; do not create one yet. Recovery: re-run the approved deployment, which creates a missing key.";
  await page.route("**" + BFF + "/connection", route => route.fulfill({ status: 503, contentType: "application/json", body: JSON.stringify({ error: { class: "bridge-unavailable", status: null, retryAfterMs: null, message } }) }));
  await page.reload();
  await expect(page.getByText(message)).toBeVisible();
  await expect(page.getByText("NORTHSTAR server · Canvas not configured")).toBeVisible();
  await expect(page.getByTestId("token-input")).toHaveCount(0);
  // A server that loaded its key but failed the self-test: the panel shows the alert and the save button stays disabled.
  await page.unroute("**" + BFF + "/connection");
  await page.route("**" + BFF + "/connection", async route => {
    const real = await (await route.fetch()).json();
    await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ ...real, encryption: { ready: false, keyGeneration: 1, previousKey: false } }) });
  });
  await page.reload();
  await expect(page.getByTestId("encryption-status")).toHaveText(/^Encryption is not ready on this server, so no token can be saved\. Do not create a Canvas token yet/);
  await page.getByLabel("Canvas address").fill(HOST);
  await page.getByTestId("token-input").fill(SYNTHETIC_TOKEN);
  await expect(page.getByRole("button", { name: "Check and save token" })).toBeDisabled();
});

test("J122 5.0.5.6: Canvas refuses the profile (403) but accepts the token: it is saved, synchronized, and each resource is reported on its own", async ({ page }) => {
  // The owner's production failure on 5.0.5.5, reproduced with the SIMULATED tenant: users/self/profile answers 403.
  expect((await page.request.post(BFF + "/simulated/scenario", { headers: APP, data: { scenario: "profile-forbidden" } })).ok()).toBe(true);
  await page.reload();
  await fillToken(page);
  await expect(page.getByTestId("token-message")).toContainText("saved encrypted on this server");
  await expect(page.getByTestId("token-message")).toContainText("does not share your profile with this token");
  await expect(page.getByRole("heading", { name: "Connected with your personal token" })).toBeVisible();
  await expect(page.getByTestId("token-profile")).toContainText("Profile unavailable");
  // The run finishes; the simulated tenant also refuses one course's files, which is named; the profile is not a failure.
  await expect(page.getByTestId("token-sync")).toHaveAttribute("data-kind", "not-permitted", { timeout: 30_000 });
  await expect(page.getByTestId("token-sync")).toContainText("Synchronized, except what Canvas does not let this token read: files (1 course).");
  await expect(page.getByText(/Signed in as/)).toHaveCount(0);
  const status = await (await page.request.get(BFF + "/connection", { headers: { "x-northstar-bff": "1" } })).json();
  expect(status).toMatchObject({ state: "connected", user: null, credential: { state: "active", profile: "unavailable" } });
  // Permitted academic data arrived despite the profile refusal.
  await page.goto("/courses");
  await expect(page.getByText("Cell Biology").first()).toBeVisible();
  const log = await audit(page);
  expect(log).toContain("profile-unavailable:forbidden");
  expect(log).not.toContain(SECRET_PART);
  expect(await browserHaystack(page)).not.toContain(SECRET_PART);
});

test("J118 Stage D: an expired sign-in is refused before Canvas is contacted, and the owner is led through recovery", async ({ page }) => {
  const before = (await (await page.request.get(BFF + "/simulated/requests", { headers: { "x-northstar-bff": "1" } })).json()).requests.length;
  ageOwnerSessions(16 * 60 * 1000);
  await fillToken(page);
  // Refused, explained, signed out; the token was not kept anywhere and Canvas was never asked.
  const panel = page.getByRole("region", { name: "Server sign-in" });
  await expect(panel.getByLabel("Owner passphrase")).toBeVisible();
  const notice = panel.getByRole("alert");
  await expect(notice).toHaveText("For your security, sign in to NORTHSTAR again before saving a token. Then paste the token again; it was not kept.");
  await expect(page.getByTestId("token-input")).toHaveCount(0);
  expect(await browserHaystack(page)).not.toContain(SECRET_PART);
  // Recovery: sign in again, paste again, saved.
  await signIn(page);
  await expect(page.getByTestId("sign-in-notice")).toHaveCount(0);
  expect((await (await page.request.get(BFF + "/simulated/requests", { headers: { "x-northstar-bff": "1" } })).json()).requests.length).toBe(before);
  const refusedStatus = await (await page.request.get(BFF + "/connection", { headers: { "x-northstar-bff": "1" } })).json();
  expect(refusedStatus.credential ?? null).toBeNull();
  expect(await audit(page)).toContain("\"reauthentication-required\"");
  await expect(page.getByTestId("token-input")).toHaveValue("");
  await fillToken(page);
  await expect(page.getByTestId("token-message")).toContainText("saved encrypted on this server");
  await expect(page.getByRole("heading", { name: "Connected with your personal token" })).toBeVisible();
  // Reading never needs a fresh sign-in: an aged session still synchronizes.
  ageOwnerSessions(16 * 60 * 1000);
  await page.getByRole("button", { name: /Refresh now/ }).first().click();
  await expect(page.locator(".sync-indicator")).toContainText("Synced", { timeout: 30_000 });
});

test("J119 Stage D: the token never appears in any response, request other than the one save, storage, page, AI request, audit or server log", async ({ page }) => {
  const requests = [];
  const responses = [];
  page.on("request", request => requests.push({ url: request.url(), method: request.method(), headers: JSON.stringify(request.headers()), body: request.postData() ?? "" }));
  page.on("response", async response => {
    let body = "";
    try { body = await response.text(); } catch { /* redirects and aborted requests have no body */ }
    responses.push({ url: response.url(), headers: JSON.stringify(response.headers()), body });
  });
  await fillToken(page);
  await expect(page.locator(".sync-indicator")).toContainText("Synced", { timeout: 30_000 });
  for (const path of ["/courses", "/assignments", "/calendar", "/resources", "/ai", "/settings", "/integrations/canvas"]) {
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  }
  // AI: the workspace's own request and a direct one; neither carries the token (AI stays off under the $0 policy).
  await page.goto("/ai");
  await page.getByRole("button", { name: "Check again" }).click();
  const ai = await page.request.post(BFF + "/ai/respond", { headers: APP, data: { task: "ask", question: "What is due this week?", context: "", history: [] } });
  expect(ai.status()).toBe(503);
  await page.waitForLoadState("networkidle");
  // Exactly one request carried the token: the POST /credential body. Never a URL, a header or another body.
  const carrying = requests.filter(entry => (entry.url + entry.headers + entry.body).includes(SECRET_PART));
  expect(carrying.map(entry => entry.method + " " + new URL(entry.url).pathname)).toEqual(["POST " + BFF + "/credential"]);
  expect(requests.filter(entry => entry.url.includes(BFF + "/ai/")).length).toBeGreaterThan(0);
  expect(responses.length).toBeGreaterThan(20);
  expect(responses.filter(entry => (entry.url + entry.headers + entry.body).includes(SECRET_PART)).map(entry => entry.url)).toEqual([]);
  expect(await browserHaystack(page)).not.toContain(SECRET_PART);
  expect(await audit(page)).not.toContain(SECRET_PART);
  // The Worker's own log of this whole run (local-qualification-server.sh keeps it).
  const log = readFileSync(WORKER_DIR + STATE + ".log", "utf8");
  expect(log).toContain(BFF + "/credential");
  expect(log).not.toContain(SECRET_PART);
});

test("J120 Stage D: no route, method or parameter reaches a Canvas write; Canvas only ever received allowlisted GETs", async ({ page }) => {
  await fillToken(page);
  await expect(page.locator(".sync-indicator")).toContainText("Synced", { timeout: 30_000 });
  const statuses = [];
  const targets = [
    BFF + "/provider/read?resource=courses", BFF + "/provider/read?resource=submissions&course=1000000000000000101",
    BFF + "/provider/write", BFF + "/provider/proxy?url=https%3A%2F%2F" + HOST + "%2Fapi%2Fv1%2Fcourses",
    BFF + "/canvas/api/v1/courses/1000000000000000101/assignments/1/submissions", BFF + "/proxy?url=%2Fapi%2Fv1%2Fcourses",
  ];
  for (const method of ["post", "put", "patch", "delete"]) for (const target of targets) {
    const response = await page.request[method](target, { headers: APP, data: method === "delete" ? undefined : { submission: { body: "x" } } });
    statuses.push(response.status());
  }
  expect(statuses.filter(status => ![400, 403, 404, 405].includes(status))).toEqual([]);
  for (const override of ["POST", "PUT", "DELETE"]) {
    const response = await page.request.get(BFF + "/provider/read?resource=courses", { headers: { ...APP, "x-http-method-override": override } });
    expect(response.status()).toBe(200);
    expect((await page.request.get(BFF + "/provider/read?resource=courses&_method=" + override, { headers: APP })).status()).toBe(400);
  }
  expect((await page.request.get(BFF + "/provider/read?resource=assignments&course=" + encodeURIComponent("1/../../users/self"), { headers: APP })).status()).toBe(400);
  const seen = (await (await page.request.get(BFF + "/simulated/requests", { headers: { "x-northstar-bff": "1" } })).json()).requests;
  expect(seen.length).toBeGreaterThan(12);
  expect(seen.filter(entry => { const [method, target] = entry.split(" ", 2); return method !== "GET" || !ALLOWLIST.some(pattern => pattern.test(target)); })).toEqual([]);
});
