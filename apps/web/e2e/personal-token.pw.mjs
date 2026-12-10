import { test, expect } from "@playwright/test";

// NORTHSTAR 5.0.5.4 personal-token journeys (J111–J116, owner decision D-5054-01). They run the real build and the real
// BFF in personal-token mode over the SIMULATED tenant (vite preview on port 4174, NORTHSTAR_CANVAS_AUTH=personal-token).
// The token below is SYNTHETIC: it equals FIXTURE_PERSONAL_TOKEN in server/fixtures/fixture-canvas.ts (checked by
// server/bff/personal-token.test.ts) and works nowhere but the in-process fixture. No Canvas tenant is contacted.
const BFF = "/api/northstar/v1";
const SYNTHETIC_TOKEN = "SIMULATED~northstar-synthetic-personal-token-0001";
const HOST = "canvas.simulated.northstar.invalid";
const APP = { "x-northstar-bff": "1", "content-type": "application/json" };

async function scenario(page, name) {
  const response = await page.request.post(BFF + "/simulated/scenario", { headers: APP, data: { scenario: name } });
  expect(response.ok()).toBe(true);
}

async function fillToken(page, token, institution = HOST) {
  await page.getByLabel("Canvas address").fill(institution);
  await page.getByTestId("token-input").fill(token);
  await page.getByRole("button", { name: /Check and save token|Replace token/ }).click();
}

/** Everything the page can see or keep: DOM text and attribute values, URL, Web Storage, IndexedDB, Cache Storage, cookies readable by script. */
async function browserHaystack(page) {
  return page.evaluate(async () => {
    const parts = [location.href, document.documentElement.outerHTML, document.cookie, JSON.stringify({ ...localStorage }), JSON.stringify({ ...sessionStorage })];
    for (const input of document.querySelectorAll("input")) parts.push(input.value);
    if (indexedDB.databases) {
      for (const info of await indexedDB.databases()) {
        if (!info.name) continue;
        const db = await new Promise((resolve, reject) => { const request = indexedDB.open(info.name); request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error); });
        for (const store of db.objectStoreNames) {
          const rows = await new Promise(resolve => { const request = db.transaction(store, "readonly").objectStore(store).getAll(); request.onsuccess = () => resolve(request.result); request.onerror = () => resolve([]); });
          parts.push(JSON.stringify(rows));
        }
        db.close();
      }
    }
    if (self.caches) for (const name of await caches.keys()) for (const request of await (await caches.open(name)).keys()) parts.push(request.url);
    return parts.join("\n");
  });
}

test.beforeEach(async ({ page }) => {
  await page.goto("/");
  await scenario(page, "baseline");
  // One credential per server: start every journey disconnected.
  await page.request.post(BFF + "/disconnect", { headers: APP });
});

test("J111 connect with a personal token: validated server-side, field cleared, data synchronized, token kept nowhere in the browser", async ({ page }) => {
  const sent = [];
  page.on("request", request => { if (request.url().includes(BFF)) sent.push({ url: request.url(), body: request.postData() ?? "" }); });
  await page.goto("/integrations/canvas");
  await expect(page.getByTestId("token-panel")).toBeVisible();
  await expect(page.getByRole("button", { name: /^Connect Simulated provider$/ })).toHaveCount(0);
  const tokenInput = page.getByTestId("token-input");
  await expect(tokenInput).toHaveAttribute("type", "password");
  await expect(tokenInput).toHaveAttribute("autocomplete", "off");
  await fillToken(page, SYNTHETIC_TOKEN);
  await expect(page.getByTestId("token-message")).toContainText("saved encrypted on this server");
  await expect(page.getByRole("heading", { name: /^Connected · canvas\.simulated\.northstar\.invalid/ })).toBeVisible();
  await expect(page.locator(".sync-indicator")).toContainText("Synced", { timeout: 30_000 });
  await expect(page.getByTestId("token-status")).toContainText("Encrypted on the server");
  // The token travelled exactly once, in the body of POST /credential, never in a URL.
  const carrying = sent.filter(entry => entry.body.includes(SYNTHETIC_TOKEN) || entry.url.includes(SYNTHETIC_TOKEN));
  expect(carrying.map(entry => new URL(entry.url).pathname)).toEqual([BFF + "/credential"]);
  expect(sent.some(entry => entry.url.includes(SYNTHETIC_TOKEN))).toBe(false);
  // Canvas data reached the workspaces.
  await page.goto("/courses");
  await expect(page.getByText("Cell Biology").first()).toBeVisible();
  await page.goto("/integrations/canvas");
  await expect(page.getByTestId("token-panel")).toBeVisible();
  const haystack = await browserHaystack(page);
  expect(haystack).not.toContain(SYNTHETIC_TOKEN);
  expect(haystack).not.toContain("SIMULATED~");
});

test("J112 a token Canvas refuses is not saved; the message is NORTHSTAR's own and the field is cleared", async ({ page }) => {
  await page.goto("/integrations/canvas");
  await fillToken(page, "SIMULATED~this-token-was-never-issued-0000");
  await expect(page.getByTestId("token-message")).toHaveText("Canvas did not accept this token. It may be mistyped, expired or deleted.");
  await expect(page.getByTestId("token-input")).toHaveValue("");
  await expect(page.getByRole("heading", { name: "Connect with a personal access token" })).toBeVisible();
  const status = await (await page.request.get(BFF + "/connection", { headers: APP })).json();
  expect(status).toMatchObject({ state: "disconnected", credential: null });
});

test("J113 the token is never sent to another address: a different institution is refused before any request to it", async ({ page }) => {
  await page.goto("/integrations/canvas");
  await fillToken(page, SYNTHETIC_TOKEN, "evil.example");
  await expect(page.getByTestId("token-message")).toContainText("is set up for " + HOST + " only. Your token was not sent anywhere.");
  await fillToken(page, SYNTHETIC_TOKEN, "http://" + HOST);
  await expect(page.getByTestId("token-message")).toContainText("Enter your school's Canvas address");
  const status = await (await page.request.get(BFF + "/connection", { headers: APP })).json();
  expect(status.state).toBe("disconnected");
});

test("J114 a token revoked in Canvas is detected: erased on the server, explained, cached data kept", async ({ page }) => {
  await page.goto("/integrations/canvas");
  await fillToken(page, SYNTHETIC_TOKEN);
  await expect(page.locator(".sync-indicator")).toContainText("Synced", { timeout: 30_000 });
  await scenario(page, "revoke-token");
  await page.getByRole("button", { name: /Refresh now/ }).click();
  await expect(page.getByRole("heading", { name: "Your token stopped working" })).toBeVisible({ timeout: 30_000 });
  await expect(page.getByTestId("token-status")).toContainText("erased from the server");
  await expect(page.getByTestId("token-input")).toBeVisible();
  await page.goto("/courses");
  await expect(page.getByText("Cell Biology").first()).toBeVisible();
});

test("J115 replace and disconnect: a replacement is re-validated; disconnect deletes it and explains how to delete it in Canvas", async ({ page }) => {
  await page.goto("/integrations/canvas");
  await fillToken(page, SYNTHETIC_TOKEN);
  await expect(page.getByRole("heading", { name: "Connected with your personal token" })).toBeVisible();
  await page.getByRole("button", { name: "Replace token" }).click();
  await fillToken(page, "SIMULATED~this-token-was-never-issued-0000");
  await expect(page.getByTestId("token-message")).toContainText("Canvas did not accept this token");
  // A failed replacement leaves the working token in place.
  expect((await (await page.request.get(BFF + "/connection", { headers: APP })).json()).state).toBe("connected");
  await page.getByRole("button", { name: "Disconnect and keep cached data" }).click();
  await expect(page.getByTestId("disconnect-result")).toContainText("Approved Integrations");
  const status = await (await page.request.get(BFF + "/connection", { headers: APP })).json();
  expect(status).toMatchObject({ state: "disconnected", credential: null });
  await expect(page.getByRole("heading", { name: "Connect with a personal access token" })).toBeVisible();
});

test("J116 iPad: the token form is usable at iPad size, with 44-point targets and 16 px inputs (no zoom on focus)", async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 820, height: 1180 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
  const page = await context.newPage();
  await page.goto("/integrations/canvas");
  const input = page.getByTestId("token-input");
  await expect(input).toBeVisible();
  expect(await input.evaluate(element => parseFloat(getComputedStyle(element).fontSize))).toBeGreaterThanOrEqual(16);
  for (const locator of [page.getByLabel("Canvas address"), input]) {
    const box = await locator.evaluate(element => element.closest(".filter-control").getBoundingClientRect().height);
    expect(box).toBeGreaterThanOrEqual(44);
  }
  const width = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(width).toBeLessThanOrEqual(820);
  await input.fill(SYNTHETIC_TOKEN);
  await page.getByRole("button", { name: "Check and save token" }).tap();
  await expect(page.getByRole("heading", { name: "Connected with your personal token" })).toBeVisible();
  await context.close();
});

// NORTHSTAR 5.0.5.7 (J132–J133): the 5.0.5.6 production failure, reproduced against the SIMULATED tenant only.
test("J132 blocked before Canvas: explained honestly, nothing saved, and the Connection Inspector shows what answered", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"], { origin: "http://127.0.0.1:4174" });
  await scenario(page, "edge-block");
  await page.goto("/integrations/canvas");
  await fillToken(page, SYNTHETIC_TOKEN);
  const message = page.getByTestId("token-message");
  await expect(message).toContainText("before Canvas checked the token");
  await expect(message).toContainText("do not create another one");
  await expect(message).not.toContainText(/recogni[sz]ed this token/i);
  await expect(page.getByTestId("token-input")).toHaveValue("");
  await page.getByTestId("token-inspector-link").getByRole("link").click();
  await expect(page).toHaveURL(/section=connections&from=canvas/);
  const timeline = page.getByTestId("dc-canvas-timeline");
  await expect(timeline).toContainText("Blocked before Canvas (HTML block page)");
  await expect(timeline).toContainText("cloudflare");
  await expect(timeline.locator("tbody tr")).toHaveCount(3);
  await expect(page.getByTestId("dc-attribution")).toContainText(/before Canvas|security/i);
  // The Canvas report carries the evidence and never the token.
  await page.getByTestId("dc-copy-canvas").click();
  await expect(page.getByTestId("dc-copy-status")).toContainText("Copied");
  const report = await page.evaluate(() => navigator.clipboard.readText());
  expect(report).toContain("upstream-html-block");
  expect(report).toContain("8f1e2d3c4b5a6978-IAD");
  expect(report).not.toContain(SYNTHETIC_TOKEN);
  expect(report).not.toContain("SIMULATED~");
  const haystack = await browserHaystack(page);
  expect(haystack).not.toContain(SYNTHETIC_TOKEN);
  expect(haystack).not.toContain("SIMULATED~");
  await page.goto("/integrations/canvas");
  await expect(page.getByRole("heading", { name: /Connected/ })).toHaveCount(0);
});

test("J133 an edge that needs a browser User-Agent: the browser's own is forwarded, so the token is checked and saved", async ({ page }) => {
  await scenario(page, "edge-requires-browser-ua");
  await page.goto("/integrations/canvas");
  await fillToken(page, SYNTHETIC_TOKEN);
  await expect(page.getByTestId("token-message")).toContainText("saved encrypted on this server");
  await expect(page.locator(".sync-indicator")).toContainText("Synced", { timeout: 30_000 });
  await page.goto("/settings/developer?section=connections");
  await expect(page.getByTestId("dc-canvas-timeline")).toContainText("Accepted by Canvas");
  await expect(page.getByTestId("dc-canvas-timeline")).toContainText("browser");
});
