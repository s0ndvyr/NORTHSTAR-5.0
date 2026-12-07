import { test, expect } from "@playwright/test";
import { card, closeSheet, customize, finish } from "./dashboard-helpers.mjs";

// 5.0.5 journeys J104–J107 (Addendum §5, §7, §10; AC-08..AC-12) on the default build, which has NO AI service: the AI
// Workspace must say so truthfully and never simulate an answer. Live AI is verified only on an owner-authorized
// deployment (docs/5.0.5/AI-FOUNDATION-5.0.5.md); the Worker journey J108 covers the server's own "AI is off" report.
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    if (sessionStorage.getItem("northstar-e2e-clean") !== "1") { localStorage.clear(); sessionStorage.setItem("northstar-e2e-clean", "1"); }
  });
  await page.goto("/");
});

test("J104 AI Workspace without an AI service: truthful unavailable state, nothing simulated, and the shared context shown before sending", async ({ page }) => {
  const requests = [];
  // Data requests only (fetch/XHR); the app's web fonts are static assets loaded on every page, unrelated to AI.
  page.on("request", request => { if (["fetch", "xhr"].includes(request.resourceType())) requests.push(request.url()); });
  await page.getByRole("navigation", { name: "Primary navigation" }).getByRole("link", { name: /^AI Workspace/ }).click();
  const status = page.getByRole("region", { name: "AI status" });
  await expect(status).toContainText("UNAVAILABLE");
  await expect(status.getByRole("heading", { name: "AI is unavailable" })).toBeVisible();
  await expect(status).toContainText("Everything else works without AI");
  await expect(page.getByText(/SIMULATION/)).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Send" })).toBeDisabled();
  await page.getByLabel("Your question").fill("When is my next lab report due?");
  await expect(page.getByRole("button", { name: "Send" })).toBeDisabled();

  // Nothing is shared by default; each category needs its own choice; grades and notes are off.
  const share = page.getByRole("region", { name: "Context you share" });
  await expect(share).toContainText("Only your question (no course information)");
  await expect(share.getByLabel(/^Assignments/)).toBeDisabled();
  await expect(share.getByLabel(/^Official grades/)).not.toBeChecked();
  await share.getByRole("checkbox").first().check();
  await expect(share).toContainText("Course names and instructors for 1 selected course");
  await expect(share.getByLabel(/^Personal notes/)).toBeDisabled();
  await share.getByLabel(/^Assignments/).check();
  await expect(share.getByLabel(/^Personal notes/)).toBeEnabled();
  await expect(share).toContainText("Assignment titles, due dates, points and status");
  // Grades stay off: no "Official grades" line in what will be sent (the checkbox label itself is not a sent category).
  await expect(share.getByRole("listitem").filter({ hasText: "Official grades" })).toHaveCount(0);
  await share.getByLabel(/^Official grades/).check();
  await expect(share.getByRole("listitem").filter({ hasText: "Official grades (this request only)" })).toHaveCount(1);
  await share.getByLabel(/^Official grades/).uncheck();
  await share.locator("summary").click();
  await expect(share.locator("details li").first()).toHaveText(/^\[S1\] course · .+ \(demo, local\)$/);
  await expect(share.locator("details li").nth(1)).toHaveText(/^\[S2\] assignment · /);

  // Only same-origin data requests, including the status check; no model request, no other host.
  const origin = new URL(page.url()).origin;
  expect(requests.filter(url => !url.startsWith(origin))).toEqual([]);
  expect(requests.some(url => url.includes("/ai/status"))).toBe(true);
  expect(requests.some(url => url.includes("/ai/respond"))).toBe(false);
});

test("J105 Study Lab self-check: personal, ungraded and untimed; estimated readiness; missed items reviewed; nothing stored", async ({ page }) => {
  await page.getByRole("navigation", { name: "Primary navigation" }).getByRole("link", { name: /^Study Lab/ }).click();
  await expect(page.getByText(/Practice here is personal and ungraded: no timers, no official grades, and nothing is sent to Canvas/)).toBeVisible();
  await page.getByRole("tab", { name: "Self-check" }).click();
  const setup = page.getByRole("region", { name: "Personal practice check" });
  await expect(setup).toContainText("PERSONAL PRACTICE CHECK · UNGRADED · UNTIMED");
  await setup.getByLabel("Items").selectOption("5");
  const before = await page.evaluate(() => JSON.stringify(localStorage));
  await setup.getByRole("button", { name: "Start practice check" }).click();
  const counter = page.getByRole("region", { name: "Personal practice check" }).getByText(/^Item 1 of \d+$/);
  await expect(counter).toBeVisible();
  const total = Number((await counter.textContent()).match(/of (\d+)/)[1]);
  expect(total).toBeGreaterThan(1);
  expect(total).toBeLessThanOrEqual(5);
  await expect(page.locator("[role=timer]")).toHaveCount(0);
  for (let item = 0; item < total; item++) {
    await page.getByRole("button", { name: "Show answer" }).click();
    await page.getByRole("button", { name: item === 0 ? "I missed it" : "I knew it" }).click();
  }
  const result = page.getByRole("region", { name: "Practice check result" });
  const knew = total - 1;
  await expect(result.getByRole("heading")).toHaveText("Estimated readiness: " + Math.round(knew / total * 100) + "% (" + knew + " of " + total + " marked as known).");
  await expect(result).toContainText("ungraded, not an official grade, and never sent to Canvas");
  await expect(result.locator(".detail-related")).toHaveCount(1);
  // The result itself was never written to the device.
  expect(await page.evaluate(() => JSON.stringify(localStorage))).toBe(before);
  // Review of incorrect answers: the missed card can be scheduled sooner in the user's own deck.
  await result.getByRole("button", { name: "Schedule missed items for review" }).click();
  await expect(result.getByRole("button", { name: "Scheduled for review" })).toBeDisabled();
  await result.getByRole("button", { name: "Practise missed items again" }).click();
  await expect(page.getByText("Item 1 of 1")).toBeVisible();
});

test("J106 personal workspace starts empty; the demo is archived, never deleted, and can be reopened", async ({ page }) => {
  await page.goto("/assignments");
  await expect(page.getByText("Module 6 knowledge check").first()).toBeVisible();
  await page.goto("/settings");
  const panel = page.getByRole("region", { name: "Workspace" });
  await expect(panel).toContainText("Open now: Demo workspace");
  await expect(page.locator(".topbar")).toContainText("LOCAL DEMO DATA");
  page.once("dialog", dialog => dialog.accept());
  await panel.getByRole("button", { name: "Start my personal workspace" }).click();
  await expect(panel).toContainText("Open now: Personal workspace");
  await expect(page.locator(".topbar")).toContainText("PERSONAL WORKSPACE");
  await expect(page.getByRole("button", { name: "Reset demo workspace" })).toHaveCount(0);
  await expect(panel.getByRole("list", { name: "Archived workspaces" }).locator("li")).toHaveCount(1);
  await expect(panel.getByRole("list", { name: "Archived workspaces" })).toContainText("Demo workspace · archived");

  // Empty: no demo course, assignment or study card was copied in, and it stays so after a reload.
  await page.reload();
  await expect(page.locator(".topbar")).toContainText("PERSONAL WORKSPACE");
  await page.goto("/assignments");
  await expect(page.getByText("Module 6 knowledge check")).toHaveCount(0);
  await page.goto("/study");
  await page.getByRole("tab", { name: "Self-check" }).click();
  await expect(page.getByText("0 cards available")).toBeVisible();

  // Reopen the demo: the personal workspace is archived first; both stay in the archive.
  await page.goto("/settings");
  const archived = page.getByRole("region", { name: "Workspace" }).getByRole("list", { name: "Archived workspaces" });
  page.once("dialog", dialog => dialog.accept());
  await archived.locator("li", { hasText: "Demo workspace" }).getByRole("button", { name: "Open" }).click();
  await expect(page.getByRole("region", { name: "Workspace" })).toContainText("Open now: Demo workspace");
  await expect(archived).toContainText("Personal workspace · archived");
  await expect(archived).toContainText("Demo workspace · archived");
  await page.goto("/assignments");
  await expect(page.getByText("Module 6 knowledge check").first()).toBeVisible();
});

test("J107 dashboard card 'Connections & AI' reports the workspace, Canvas and AI states as they are", async ({ page }) => {
  await expect(page.locator(".dash-card").first()).toBeVisible();
  await customize(page);
  await page.getByRole("button", { name: "Add card" }).click();
  await page.getByLabel("Search cards").fill("connections");
  const entry = page.locator(".dash-library .dash-lib-card", { hasText: "Connections & AI" });
  await expect(entry).toContainText("Data: This browser and this NORTHSTAR server's own reports");
  await page.getByRole("button", { name: "Add Connections & AI" }).click();
  await closeSheet(page);
  await finish(page);
  const services = card(page, "Connections & AI");
  await expect(services).toContainText("Demo workspace");
  await expect(services).toContainText("Canvas not connected");
  await expect(services).toContainText("AI is unavailable");
  await expect(services).toContainText(/\d+ study cards? for a self-check/);
});
