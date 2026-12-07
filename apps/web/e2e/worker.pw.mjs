import { test, expect } from "@playwright/test";
import { readFileSync } from "node:fs";

// 5.0.5 local integration journeys (J99–J103): the built application served by the northstar-505 Worker in the LOCAL
// Cloudflare runtime (playwright.worker.config.mjs → apps/worker/scripts/local-qualification-server.sh). Owner
// authentication, the D1 session store and the BFF are the Worker's real code; the upstream is the SIMULATED provider,
// never Canvas. The passphrase is the published local-qualification test value, not the owner's.
const PASSPHRASE = "northstar local qualification only";
const BFF = "/api/northstar/v1";
// The one version source (docs/VERSIONING-POLICY.md): never a second literal in a journey.
const VERSION = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")).version;

async function signIn(page, passphrase = PASSPHRASE) {
  const panel = page.getByRole("region", { name: "Server sign-in" });
  await panel.getByLabel("Owner passphrase").fill(passphrase);
  await panel.getByRole("button", { name: "Sign in" }).click();
}

test("J99 the Worker serves the app with security headers; local features work without signing in", async ({ page }) => {
  const response = await page.goto("/");
  expect(response.status()).toBe(200);
  const headers = response.headers();
  expect(headers["x-frame-options"]).toBe("DENY");
  expect(headers["x-content-type-options"]).toBe("nosniff");
  expect(headers["content-security-policy"]).toContain("frame-ancestors 'none'");
  // Without a server sign-in there is no bridge, so no sync indicator; the local workspace works.
  await expect(page.getByRole("link", { name: "NORTHSTAR " + VERSION + " • Preview" })).toBeVisible();
  await expect(page.locator(".sync-indicator")).toHaveCount(0);
  await page.goto("/assignments");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  // 5.0.5.2: the server's state is shown from its own answers (GET /health, owner session), always in Settings.
  await page.goto("/settings");
  const server = page.getByRole("region", { name: "NORTHSTAR server connected" });
  await expect(server).toHaveAttribute("data-server-state", "connected");
  await expect(server).toContainText("Version " + VERSION + " · sign in for Canvas and AI");
});

test("J100 Canvas page on the Worker: owner sign-in required, nothing contacted, wrong passphrase refused", async ({ page }) => {
  await page.goto("/integrations/canvas");
  await expect(page.getByText("This NORTHSTAR server is protected")).toBeVisible();
  await expect(page.getByText("NORTHSTAR server · owner sign-in required")).toBeVisible();
  await expect(page.getByRole("button", { name: /^Connect / })).toHaveCount(0);
  await signIn(page, "not the passphrase at all");
  await expect(page.getByRole("alert")).toHaveText("The passphrase is not correct");
  await expect(page.getByLabel("Owner passphrase")).toHaveValue("");
  // The browser cannot read the owner cookie (HttpOnly) and nothing is kept in storage.
  expect(await page.evaluate(() => document.cookie)).toBe("");
});

test("J101 sign in, connect the simulated provider through the Worker, synchronize, sign out", async ({ page, context }) => {
  await page.goto("/integrations/canvas");
  await signIn(page);
  await expect(page.getByRole("region", { name: "Server sign-in" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Sign out of this server" })).toBeVisible();
  const cookies = await context.cookies();
  const owner = cookies.find(cookie => cookie.name === "northstar_owner");
  expect(owner).toMatchObject({ httpOnly: true, sameSite: "Lax", path: "/" });
  expect(await page.evaluate(() => JSON.stringify(localStorage) + document.cookie)).not.toContain(owner.value);

  await page.getByRole("button", { name: "Connect Simulated provider" }).click();
  await expect(page.getByRole("heading", { name: /^Connected · canvas\.simulated\.northstar\.invalid/ })).toBeVisible();
  await expect(page.locator(".sync-indicator")).toContainText("Synced", { timeout: 30_000 });
  await expect(page.getByText("SIMULATED PROVIDER — NOT CANVAS")).toBeVisible();

  await page.getByRole("button", { name: "Sign out of this server" }).click();
  await expect(page.getByRole("region", { name: "Server sign-in" })).toBeVisible();
  // Signed out: the server refuses Canvas reads even with the Canvas session cookie still in the browser.
  const read = await page.request.get(BFF + "/provider/read?resource=courses", { headers: { "x-northstar-bff": "1" } });
  expect(read.status()).toBe(401);
});

test("J102 after a reload the server still recognises the connection (the session is read from D1, not held in the page)", async ({ page }) => {
  await page.goto("/integrations/canvas");
  await signIn(page);
  await page.getByRole("button", { name: "Connect Simulated provider" }).click();
  await expect(page.getByRole("heading", { name: /^Connected · / })).toBeVisible();
  await page.reload();
  await expect(page.getByRole("heading", { name: /^Connected · / })).toBeVisible();
  const status = await page.request.get(BFF + "/connection", { headers: { "x-northstar-bff": "1" } });
  expect((await status.json()).state).toBe("connected");
});

test("J103 cross-site requests are refused by the Worker even with the owner signed in", async ({ page }) => {
  await page.goto("/integrations/canvas");
  await signIn(page);
  await expect(page.getByRole("button", { name: "Sign out of this server" })).toBeVisible();
  const noHeader = await page.request.get(BFF + "/connection");
  expect(noHeader.status()).toBe(403);
  const foreign = await page.request.post(BFF + "/owner/logout", { headers: { "x-northstar-bff": "1", origin: "https://evil.example" } });
  expect(foreign.status()).toBe(403);
  const audit = await page.request.get(BFF + "/owner/audit", { headers: { "x-northstar-bff": "1" } });
  const events = (await audit.json()).events.map(event => event.event + ":" + event.outcome);
  expect(events).toContain("owner-login:success");
  expect(JSON.stringify(events)).not.toContain(PASSPHRASE);
});

test("J108 AI on the Worker: owner sign-in first, then the server's own reasons why AI is off; nothing can be sent", async ({ page }) => {
  await page.goto("/ai");
  const status = page.getByRole("region", { name: "AI status" });
  await expect(status.getByRole("heading", { name: "Sign in to this NORTHSTAR server" })).toBeVisible();
  await status.getByRole("link", { name: "Go to server sign-in" }).click();
  await signIn(page);
  await expect(page.getByRole("button", { name: "Sign out of this server" })).toBeVisible();
  await page.goto("/ai");
  await expect(status.getByRole("heading", { name: "AI is off" })).toBeVisible();
  // The Worker's report: no zero-spend verification, no AI binding, no qualified model; today's usage against the cap.
  await expect(status).toContainText("not been verified for strict $0");
  await expect(status).toContainText("no AI service configured");
  await expect(status).toContainText("no model has passed NORTHSTAR's qualification");
  await expect(status).toContainText("0 of 9,000 Neurons used");
  await page.getByLabel("Your question").fill("Explain photosynthesis");
  await expect(page.getByRole("button", { name: "Send" })).toBeDisabled();
  // Even a direct request is refused by the server with the reason, and nothing is charged.
  const refused = await page.request.post(BFF + "/ai/respond", { headers: { "x-northstar-bff": "1", "content-type": "application/json" }, data: { task: "ask", question: "hello", context: "", history: [] } });
  expect(refused.status()).toBe(503);
  expect((await refused.json()).error.reason).toBe("verification-missing");
  await page.getByRole("button", { name: "Check again" }).click();
  await expect(status).toContainText("0 of 9,000 Neurons used");
});

