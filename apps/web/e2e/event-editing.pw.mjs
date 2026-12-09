import { test, expect } from "@playwright/test";

// Phase 5.0.4 universal calendar event editing, journeys J87–J89. Every displayed event has an editing path:
// demo and personal events are edited directly; Canvas events (here from the SIMULATED provider, never a real Canvas
// tenant) get a personal adjustment that is stored by NORTHSTAR, keeps Canvas's values beside it and survives a refresh;
// assignment deadlines are edited through their assignment. Runs in the simulated-provider project (one at a time).
const BFF = "/api/northstar/v1";
const ACADEMIC_KEY = "northstar-5-academic-demo-v1";

async function scenario(page, name) {
  const response = await page.request.post(BFF + "/simulated/scenario", { headers: { "x-northstar-bff": "1", "content-type": "application/json" }, data: { scenario: name } });
  expect(response.ok()).toBe(true);
}
async function connect(page) {
  await page.goto("/integrations/canvas");
  await page.getByRole("button", { name: "Connect Simulated provider" }).click();
  await expect(page.getByRole("heading", { name: /^Connected · canvas\.simulated\.northstar\.invalid/ })).toBeVisible();
  await expect(page.locator(".sync-indicator")).toContainText("Synced", { timeout: 30_000 });
}
async function refresh(page) {
  await page.goto("/integrations/canvas");
  await expect(page.locator(".sync-indicator")).toBeVisible();
  const finished = page.locator(".editor-hint", { hasText: / · manual · (Synchronized|Partly synchronized) · / });
  const before = await finished.count();
  await page.getByRole("button", { name: /Refresh now/ }).click();
  await expect(finished).toHaveCount(before + 1, { timeout: 30_000 });
}
async function agenda(page) {
  await page.goto("/calendar?view=agenda");
  await expect(page.locator(".calendar-list")).toBeVisible();
  await page.waitForTimeout(300);
}

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    if (sessionStorage.getItem("northstar-e2e-clean") !== "1") { localStorage.clear(); sessionStorage.setItem("northstar-e2e-clean", "1"); }
  });
  await page.goto("/");
  await scenario(page, "baseline");
});

test("J87 demo and personal events are edited directly: title, time, duration, location, notes and reminder; deletion stays limited", async ({ page }) => {
  await agenda(page);
  const row = page.locator(".calendar-item", { hasText: "Academic Writing seminar" });
  // Demo events are edited, not deleted (only your own events can be deleted here).
  await expect(row.getByRole("button", { name: "Delete Academic Writing seminar" })).toHaveCount(0);
  await row.getByRole("button", { name: "Edit Academic Writing seminar" }).click();
  const editor = page.getByRole("form", { name: "Event editor" });
  await editor.getByLabel("Event title").fill("Writing seminar (moved)");
  await editor.getByLabel("Duration (minutes)").fill("90");
  await editor.getByLabel("Location").fill("Library room 3");
  await editor.getByRole("combobox", { name: /^Reminder/ }).selectOption("2880");
  await editor.getByLabel("Notes").fill("Bring draft 2");
  await editor.getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Saved." })).toBeVisible();
  const saved = await page.evaluate(key => JSON.parse(localStorage.getItem(key)).events.find(event => event.id === "event-eng-seminar"), ACADEMIC_KEY);
  expect(saved).toMatchObject({ title: "Writing seminar (moved)", location: "Library room 3", reminderMinutes: 2880, notes: "Bring draft 2", source: "demo" });
  expect(Date.parse(saved.endsAt) - Date.parse(saved.startsAt)).toBe(90 * 60_000);
  // One event, the same identity: no copy was created.
  expect(await page.evaluate(key => JSON.parse(localStorage.getItem(key)).events.filter(event => event.id === "event-eng-seminar").length, ACADEMIC_KEY)).toBe(1);
  await page.getByRole("button", { name: "Writing seminar (moved)", exact: true }).click();
  const detail = page.getByRole("dialog");
  await expect(detail).toContainText("Location: Library room 3");
  await expect(detail).toContainText("Reminder: 2 days before");
  await page.keyboard.press("Escape");
  // The reminder reaches the dashboard's Reminders widget.
  await page.goto("/");
  await expect(page.locator(".dash-card", { hasText: "Reminders" })).toContainText("Writing seminar (moved)");
  // Your own events: edited and deleted directly.
  await agenda(page);
  await page.getByRole("button", { name: "Add event" }).click();
  const create = page.getByRole("form", { name: "Event editor" });
  await create.getByLabel("Event title").fill("Office visit");
  await create.getByLabel("Location").fill("Room 12");
  await create.getByRole("button", { name: "Save event" }).click();
  await agenda(page);
  await expect(page.getByRole("button", { name: "Delete Office visit" })).toHaveCount(1);
});

test("J88 a Canvas event gets a personal adjustment: Canvas is unchanged, its values stay visible, a refresh keeps it, and it can be cleared", async ({ page }) => {
  await connect(page);
  await agenda(page);
  const official = "Lab Section — Room 214";
  const row = page.locator(".calendar-item", { hasText: official });
  await expect(row).toContainText("CANVAS");
  await expect(row.getByRole("button", { name: "Delete " + official })).toHaveCount(0);
  await row.getByRole("button", { name: "Adjust " + official }).click();
  const editor = page.getByRole("form", { name: "Adjust Canvas event" });
  await expect(editor).toContainText("cannot change Canvas events");
  await expect(editor).toContainText("Canvas: Science Hall 214");
  await editor.getByLabel("Title").fill("My lab slot");
  await editor.getByLabel("Location").fill("Library 3F");
  await editor.getByRole("combobox", { name: /^Reminder/ }).selectOption("30");
  await editor.getByRole("button", { name: "Save adjustment" }).click();
  await expect(page.getByRole("status").filter({ hasText: /Saved on this device/ })).toBeVisible();
  // Shown once, with the same identity (no duplicate event as a workaround), marked as your adjustment.
  await expect(page.locator(".calendar-item", { hasText: "My lab slot" })).toHaveCount(1);
  await expect(page.locator(".calendar-item", { hasText: official })).toHaveCount(0);
  await expect(page.locator(".calendar-item", { hasText: "My lab slot" })).toContainText("your adjustment");
  await page.getByRole("button", { name: "My lab slot", exact: true }).click();
  const detail = page.getByRole("dialog");
  await expect(detail).toContainText("Your adjustment (only in NORTHSTAR; Canvas is unchanged)");
  await expect(detail).toContainText("Canvas: " + official);
  await expect(detail).toContainText("Yours: Library 3F");
  await page.keyboard.press("Escape");
  // A Canvas refresh never erases the adjustment.
  await refresh(page);
  await agenda(page);
  await expect(page.locator(".calendar-item", { hasText: "My lab slot" })).toHaveCount(1);
  // Clearing returns to Canvas's values.
  await page.locator(".calendar-item", { hasText: "My lab slot" }).getByRole("button", { name: "Adjust My lab slot" }).click();
  await page.getByRole("form", { name: "Adjust Canvas event" }).getByRole("button", { name: "Use Canvas values" }).click();
  await expect(page.locator(".calendar-item", { hasText: official })).toHaveCount(1);
  await expect(page.locator(".calendar-item", { hasText: official })).not.toContainText("your adjustment");
});

test("J89 assignment deadlines are edited through their assignment; an invalid adjustment is refused with a reason", async ({ page }) => {
  await agenda(page);
  const deadline = page.locator(".calendar-item", { hasText: "Module 6 knowledge check" }).first();
  await deadline.getByRole("link", { name: "Edit Module 6 knowledge check through its assignment" }).click();
  await expect(page).toHaveURL(/\/assignments\/a-bio-06$/);
  await connect(page);
  await agenda(page);
  const official = "Guest Lecture: Archives";
  await page.locator(".calendar-item", { hasText: official }).getByRole("button", { name: "Adjust " + official }).click();
  const editor = page.getByRole("form", { name: "Adjust Canvas event" });
  const start = await editor.getByLabel("Starts").inputValue();
  await editor.getByLabel("Ends").fill(start);
  await editor.getByRole("button", { name: "Save adjustment" }).click();
  await expect(editor.getByRole("alert")).toHaveText("Choose an end time later than the start time.");
  await editor.getByRole("button", { name: "Cancel" }).click();
  await expect(page.locator(".calendar-item", { hasText: official })).not.toContainText("your adjustment");
});
