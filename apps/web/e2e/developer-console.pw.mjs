import { test, expect } from "@playwright/test";
import { readFileSync } from "node:fs";
import { motionOf } from "./motion-helpers.mjs";
// The application version comes from package.json (one source; docs/VERSIONING-POLICY.md).
const APP_VERSION = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")).version;

// NORTHSTAR 5.0.5.7 Developer Console journeys (J123–J131). They run the real production build at iPad Pro 11-inch
// size in a desktop Chromium (EMULATION, not a physical iPad). The server here is the vite preview with the SIMULATED
// BFF: there is no Worker, so the console must report the server as unobserved, never as healthy.
const IPAD = { viewport: { width: 1194, height: 834 }, hasTouch: true, isMobile: false };
const FAKE_SECRET = "Bearer nsTEST9xQ2mP7vK4rL8sW3zY6bN1cD5fG0hJ";
const FAKE_SECRET_CORE = "nsTEST9xQ2mP7vK4rL8sW3zY6bN1cD5fG0hJ";
test.use(IPAD);

async function openConsole(page, query = "") {
  await page.goto("/settings/developer" + query);
  await expect(page.getByTestId("developer-console")).toBeVisible();
}

async function grantClipboard(context) {
  await context.grantPermissions(["clipboard-read", "clipboard-write"], { origin: "http://127.0.0.1:4173" });
}

/** Reads the Developer Console's own IndexedDB record (the only place its history is stored since D-5057-05). */
async function storedHistory(page) {
  return page.evaluate(() => new Promise(resolve => {
    const open = indexedDB.open("northstar-5-diagnostics");
    open.onerror = () => resolve(null);
    open.onupgradeneeded = () => { open.transaction.abort(); resolve(null); };
    open.onsuccess = () => {
      const db = open.result;
      if (!db.objectStoreNames.contains("history")) { db.close(); resolve(null); return; }
      const get = db.transaction("history", "readonly").objectStore("history").get("state");
      get.onsuccess = () => { db.close(); resolve(get.result === undefined ? null : typeof get.result === "string" ? get.result : JSON.stringify(get.result)); };
      get.onerror = () => { db.close(); resolve(null); };
    };
  }));
}
const apiRequestCount = raw => (raw ? JSON.parse(raw).events ?? [] : []).filter(event => event.code === "api.request").length;

test("J123 both entry points open the same console, and its back link returns to where you came from", async ({ page }) => {
  await page.goto("/");
  const shortcut = page.getByTestId("dashboard-diagnostics");
  await expect(shortcut).toBeVisible();
  const box = await shortcut.boundingBox();
  expect(box.height).toBeLessThanOrEqual(48); // compact on the dashboard
  await shortcut.click();
  await expect(page).toHaveURL(/\/settings\/developer\?from=dashboard/);
  await expect(page.getByTestId("developer-console")).toBeVisible();
  await page.getByRole("link", { name: "Dashboard" }).first().click();
  await expect(page).toHaveURL(/\/$/);

  await page.goto("/settings");
  await page.getByRole("link", { name: /Open Developer Console/ }).click();
  await expect(page).toHaveURL(/\/settings\/developer$/);
  await expect(page.getByTestId("developer-console")).toBeVisible();
  await expect(page.locator(".dc-back")).toHaveText(/Settings/);
});

test("J124 System Monitor: every row comes from an observation; with no Worker the server rows are not reported healthy", async ({ page }) => {
  await openConsole(page);
  for (const id of ["app", "build", "environment", "worker", "deployment", "database", "canvas-connection", "canvas-auth", "encryption", "sync", "background", "network", "service-worker", "offline", "errors", "performance"]) {
    await expect(page.getByTestId("dc-row-" + id)).toBeVisible();
  }
  await expect(page.getByTestId("dc-row-app")).toHaveAttribute("data-state", "healthy");
  // No Worker behind the preview server, no owner sign-in: these must never claim health.
  for (const id of ["worker", "deployment", "database", "encryption", "canvas-auth"]) {
    await expect(page.getByTestId("dc-row-" + id), id).not.toHaveAttribute("data-state", "healthy");
  }
  await expect(page.getByTestId("dc-row-build")).toContainText(APP_VERSION);
  // Tapping a card opens the section that explains it.
  await page.getByTestId("dc-row-canvas-connection").click();
  await expect(page).toHaveURL(/section=connections/);
  await expect(page.getByTestId("dc-canvas")).toBeVisible();
});

test("J125 a failed request becomes an event and an error: search, filters, trace, acknowledge, dismiss never mark it fixed", async ({ page }) => {
  await page.route("**/api/northstar/v1/connection", route => route.abort("connectionrefused"));
  await page.goto("/");
  await openConsole(page, "?section=events");
  const events = page.getByTestId("dc-events");
  await expect(events).toContainText("could not reach the NORTHSTAR server");
  await page.getByTestId("dc-search").fill("network.request-failed");
  await expect(events.locator("details, li, article").first()).toContainText("could not reach");
  await page.getByTestId("dc-severity").selectOption("critical");
  await expect(page.getByTestId("developer-console")).not.toContainText("could not reach");
  await page.getByTestId("dc-severity").selectOption("error");
  await page.getByTestId("dc-subsystem").selectOption("network");
  await expect(events).toContainText("could not reach");
  await page.getByTestId("dc-subsystem").selectOption("canvas-auth");
  await expect(page.getByTestId("developer-console")).not.toContainText("could not reach");

  await page.getByRole("button", { name: /Error Center/ }).click();
  const errors = page.getByTestId("dc-errors");
  await expect(errors).toContainText(/could not reach/);
  await errors.getByRole("button", { name: "Acknowledge" }).first().click();
  await page.getByRole("button", { name: /^Acknowledged/ }).click();
  await expect(errors).toContainText(/could not reach/);
  await errors.getByRole("button", { name: "Dismiss" }).first().click();
  await page.getByRole("button", { name: /^Dismissed/ }).click();
  await expect(errors).toContainText(/could not reach/);
  // Dismissing is not recovery: the Recovered view stays empty until the operation is observed to succeed.
  await page.getByRole("button", { name: /^Recovered/ }).click();
  await expect(page.getByTestId("developer-console")).not.toContainText(/could not reach/);

  // The failure is observed to recover once the server answers again.
  await page.unroute("**/api/northstar/v1/connection");
  await page.goto("/integrations/canvas");
  await page.waitForTimeout(500);
  await openConsole(page, "?section=errors");
  await page.getByRole("button", { name: /^Recovered/ }).click();
  await expect(page.getByTestId("dc-errors")).toContainText(/could not reach/);
});

test("J126 COPY FULL DIAGNOSTIC REPORT: copied to the clipboard, structured, sanitized; a secret in an error never leaves", async ({ page, context }) => {
  await grantClipboard(context);
  await page.goto("/");
  // An uncaught error whose message carries a credential-shaped string (as a careless library might).
  await page.evaluate(secret => { setTimeout(() => { throw new Error("upstream said " + secret); }, 0); }, FAKE_SECRET);
  await page.waitForTimeout(200);
  await openConsole(page);
  await page.getByTestId("dc-copy-full").click();
  await expect(page.getByTestId("dc-copy-status")).toContainText("Copied · NSR-");
  const copied = await page.evaluate(() => navigator.clipboard.readText());
  expect(copied).toMatch(/^NORTHSTAR Full diagnostic report/);
  expect(copied).toContain(APP_VERSION);
  const json = JSON.parse(copied.slice(copied.indexOf("```json") + 7, copied.lastIndexOf("```")));
  expect(json.format).toBe("northstar-diagnostic-report/1");
  expect(json.scope).toBe("full");
  for (const key of ["reportId", "generatedAt", "northstar", "device", "overall", "health", "server", "canvasTimeline", "errors", "events", "settings", "privacy"]) expect(json).toHaveProperty(key);
  expect(json.events.some(event => event.code === "app.uncaught-error")).toBe(true);
  expect(copied).not.toContain(FAKE_SECRET_CORE);
  // Redaction happened before storage, not only on export.
  await expect.poll(async () => (await storedHistory(page)) ?? "").toContain("app.uncaught-error");
  const stored = await storedHistory(page);
  expect(stored).not.toContain(FAKE_SECRET_CORE);
  // The history lives in its own IndexedDB database, never in localStorage (D-5057-05).
  const local = await page.evaluate(() => JSON.stringify({ ...localStorage }));
  expect(local).not.toContain(FAKE_SECRET_CORE);
  expect(local).not.toContain("app.uncaught-error");
});

test("J127 the clipboard is refused: the report is shown, selected and ready for manual copy", async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: () => Promise.reject(new DOMException("denied", "NotAllowedError")) } });
  });
  await openConsole(page, "?section=export");
  await page.getByTestId("dc-export-canvas").click();
  await expect(page.getByTestId("dc-copy-status")).toContainText("Not copied");
  const text = page.getByTestId("dc-report-text");
  await expect(text).toBeFocused();
  const selected = await text.evaluate(element => element.selectionEnd - element.selectionStart);
  expect(selected).toBeGreaterThan(100);
  await expect(text).toHaveValue(/"scope": "canvas"/);
  await expect(page.getByRole("button", { name: /Download/ })).toBeVisible();
});

test("J128 Developer Settings persist across a reload and really change what is recorded", async ({ page }) => {
  await openConsole(page, "?section=settings");
  await page.getByRole("radio", { name: /detailed/i }).click();
  await page.getByTestId("dc-set-retention").selectOption("30");
  await page.getByTestId("dc-set-networkDiagnostics").uncheck();
  await page.reload();
  await expect(page.getByRole("radio", { name: /detailed/i })).toHaveAttribute("aria-checked", "true");
  await expect(page.getByTestId("dc-set-retention")).toHaveValue("30");
  await expect(page.getByTestId("dc-set-networkDiagnostics")).not.toBeChecked();

  // Network diagnostics off: an ordinary successful request is no longer recorded…
  await page.waitForTimeout(1000);
  const before = apiRequestCount(await storedHistory(page));
  expect(before).toBeGreaterThan(0); // requests recorded earlier, while network diagnostics were on: the count is real
  await page.goto("/integrations/canvas");
  await page.waitForTimeout(1500);
  const after = apiRequestCount(await storedHistory(page));
  expect(after).toBe(before);
  // …but a failure still is (turning diagnostics down never hides errors).
  await page.route("**/api/northstar/v1/connection", route => route.abort("connectionrefused"));
  await page.goto("/integrations/canvas");
  await openConsole(page, "?section=errors");
  await expect(page.getByTestId("dc-errors")).toContainText(/could not reach/);

  // Clearing history keeps academic data.
  await page.unroute("**/api/northstar/v1/connection");
  await openConsole(page, "?section=settings");
  page.once("dialog", dialog => dialog.accept());
  await page.getByTestId("dc-clear").click();
  await page.getByRole("button", { name: /Error Center/ }).click();
  await expect(page.getByTestId("dc-errors-empty")).toBeVisible();
  await page.goto("/assignments");
  await expect(page.locator("main")).not.toContainText("No assignments");
});

test("J129 Connection Inspector with no Canvas connection says so; the read-only check is not offered", async ({ page }) => {
  await openConsole(page, "?section=connections");
  await expect(page.getByTestId("dc-canvas")).toBeVisible();
  await expect(page.getByTestId("dc-token-state")).toBeVisible();
  await expect(page.getByTestId("dc-canvas-test")).toBeDisabled();
  for (const id of ["dc-worker", "dc-database", "dc-encryption", "dc-network", "dc-api"]) await expect(page.getByTestId(id)).toBeVisible();
  // The server snapshot is owner-only and there is no Worker here: reported as not observed, never invented.
  await expect(page.getByTestId("dc-worker")).not.toContainText(/^Healthy/);
});

test("J130 iPad: sections, filters and buttons are touch-sized; no horizontal page scroll; reduced motion is honoured", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  for (const section of ["monitor", "events", "connections", "errors", "settings", "export"]) {
    await openConsole(page, "?section=" + section);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow, section).toBeLessThanOrEqual(0);
    const small = await page.evaluate(() => [...document.querySelectorAll(".dc button, .dc select, .dc input:not([type=checkbox]), .dc a")]
      .filter(element => element.getClientRects().length && getComputedStyle(element).visibility !== "hidden")
      .map(element => ({ text: (element.textContent || element.getAttribute("aria-label") || element.tagName).trim().slice(0, 30), height: element.getBoundingClientRect().height }))
      .filter(item => item.height < 43.5));
    expect(small, section).toEqual([]);
  }
  await openConsole(page);
  // 5.0.6.2 reduced-motion policy: no transition may move or scale the row (colour and opacity feedback may remain).
  const rowMotion = await page.getByTestId("dc-row-app").evaluate(motionOf);
  expect(rowMotion.movingTransitions).toEqual([]);
  expect(rowMotion.animationDuration).toBeLessThanOrEqual(0.15);
  // Portrait as well.
  await page.setViewportSize({ width: 834, height: 1194 });
  await openConsole(page, "?section=events");
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
});

test("J131 a screen that crashes is contained and recorded as critical; route templates never carry ids", async ({ page }) => {
  await openConsole(page, "?section=settings");
  await page.getByRole("radio", { name: /detailed/i }).click(); // debug-level navigation events are kept
  await page.goto("/");
  await expect(page.getByTestId("dashboard-diagnostics")).toBeVisible();
  // Break date formatting, then open Calendar in-app (no reload), so that screen throws while rendering.
  await page.evaluate(() => {
    const broken = () => { throw new Error("simulated render failure"); };
    Intl.DateTimeFormat.prototype.formatToParts = broken;
    Intl.DateTimeFormat.prototype.format = broken;
    Date.prototype.toLocaleDateString = broken;
    Date.prototype.toLocaleTimeString = broken;
  });
  await page.locator('a[href="/calendar"]').first().click();
  await expect(page.getByRole("alert").filter({ hasText: /could not be shown|went wrong/i }).first()).toBeVisible();
  // Recorded without any data; the Error Center link opens a fresh page (the page-hide flush keeps the debug-level
  // route event that followed the crash; found by J131 after the move to IndexedDB).
  await page.goto("/settings/developer?section=errors");
  await expect(page.getByTestId("dc-errors")).toContainText("A screen failed to render");
  await expect(page.getByTestId("dc-errors")).toContainText("simulated render failure");
  await page.getByRole("button", { name: /Diagnostic Console/ }).click();
  await page.getByTestId("dc-search").fill("nav.route");
  await expect(page.getByTestId("dc-events")).toContainText("Opened /calendar");
  // A course id in the URL is recorded as a template.
  await page.goto("/courses");
  const course = page.locator('a[href^="/courses/"]').first();
  if (await course.count()) {
    const href = await course.getAttribute("href");
    await course.click();
    await page.goto("/settings/developer?section=events");
    await page.getByTestId("dc-search").fill("nav.route");
    const text = await page.getByTestId("dc-events").innerText();
    // 5.0.6.1: the link is /courses/<id>/overview; the course id is the second segment (the tab name is kept).
    expect(text).not.toContain(href.split("/")[2]);
  }
});
