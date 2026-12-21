import { test, expect } from "./fixtures.mjs";
import { card, closeSheet, customize, finish } from "./dashboard-helpers.mjs";

// Application 5.0.6.5 (milestone 5.0.6.4.1) journeys J166–J168, demo workspace, real production build, iPad Pro 11.
// J169 (assignment launch on simulated Canvas) is in data-source.pw.mjs. docs/5.0.6/QUALITY-OF-LIFE-5.0.6.5.md.
const CALENDAR = "northstar-5-academic-calendar-v1";
const LIBRARY = "northstar-5-card-library-v1";

test.use({ viewport: { width: 1194, height: 834 } });
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    if (sessionStorage.getItem("northstar-e2e-clean") !== "1") { localStorage.clear(); sessionStorage.setItem("northstar-e2e-clean", "1"); }
  });
});
const localDay = (page, days) => page.evaluate(offset => { const d = new Date(); d.setDate(d.getDate() + offset); return d.toLocaleDateString("en-CA"); }, days);

test("J166 the top bar shows the current marking period from the same calendar as the dashboard; not set up, it says so and links to Settings", async ({ page }) => {
  await page.goto("/");
  const chip = page.getByRole("button", { name: /^Marking period/ });
  await expect(chip).toContainText("Not set up");
  await chip.click();
  const pop = page.getByRole("dialog", { name: "Marking period details" });
  await expect(pop).toContainText("never guesses them");
  await pop.getByRole("link", { name: "Set up marking periods" }).click();
  await expect(page).toHaveURL(/\/settings#academic-calendar$/);
  // Saved periods (as Settings › Academic Calendar saves them): the chip and the dashboard card agree.
  const [aStart, aEnd, bStart, bEnd] = await Promise.all([localDay(page, -10), localDay(page, 14), localDay(page, 15), localDay(page, 80)]);
  await page.evaluate(([key, periods]) => localStorage.setItem(key, JSON.stringify({ format: "northstar-academic-calendar", schemaVersion: 1, revision: 1, updatedAt: new Date().toISOString(), yearName: "", source: "owner", periods })),
    [CALENDAR, [{ id: "mp1", name: "Marking Period 2", startsOn: aStart, endsOn: aEnd }, { id: "mp2", name: "Marking Period 3", startsOn: bStart, endsOn: bEnd }]]);
  await page.goto("/");
  await expect(chip).toContainText("Marking Period 2");
  await expect(chip).toHaveAttribute("aria-label", /^Marking period: Marking Period 2, \w{3} \d{1,2} – \w{3} \d{1,2}$/);
  await chip.click();
  await expect(pop).toContainText("15 days left, including today");
  await expect(pop).toContainText("Next: Marking Period 3 starts");
  await expect(pop).toContainText("in 15 days");
  await page.keyboard.press("Escape");
  await expect(pop).toHaveCount(0);
  await customize(page);
  await page.getByRole("button", { name: "Add card" }).click();
  await page.getByLabel("Search cards").fill("Marking Period");
  await page.getByRole("button", { name: "Add Marking Period" }).click();
  await closeSheet(page);
  await finish(page);
  await expect(card(page, "Marking Period")).toContainText("Marking Period 2");
  // iPad portrait: the chip stays (icon only) with its full name, and the top bar never scrolls sideways.
  await page.setViewportSize({ width: 820, height: 1180 });
  await expect(chip).toBeVisible();
  await expect(chip).toHaveAttribute("aria-label", /Marking Period 2/);
  expect(await page.evaluate(() => document.scrollingElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
});

test("J167 card library: every card has its own drawing; favorites and recent cards persist; a card can be previewed with your data before adding", async ({ page }) => {
  await page.goto("/");
  await customize(page);
  await page.getByRole("button", { name: "Add card" }).click();
  const library = page.locator(".dash-library");
  const cards = library.locator(".dash-lib-card");
  await expect(library.getByRole("img", { name: /card illustration$/ })).toHaveCount(await cards.count());
  expect(await cards.count()).toBe(44); // 5.0.7 adds 12 cards (DASHBOARD-5.0.7.md §1)
  await library.getByRole("button", { name: "Favorite: Missing Work" }).click();
  await expect(library.getByRole("button", { name: "Favorite: Missing Work" })).toHaveAttribute("aria-pressed", "true");
  await library.getByRole("button", { name: "★ Favorites", exact: true }).click();
  await expect(cards.locator("b")).toHaveText(["Missing Work"]);
  await library.getByRole("button", { name: "All", exact: true }).click();
  await library.getByRole("button", { name: "Preview Missing Work" }).click();
  await expect(library.getByLabel("Missing Work preview with your data")).toContainText("MISSING");
  await page.getByLabel("Search cards").fill("note");
  await page.getByRole("button", { name: "Add Note" }).click();
  await closeSheet(page);
  await page.getByRole("button", { name: "Add card" }).click();
  await library.getByRole("button", { name: "Recent", exact: true }).click();
  await expect(cards.locator("b")).toHaveText(["Note"]);
  expect(await page.evaluate(key => JSON.parse(localStorage.getItem(key)), LIBRARY)).toEqual({ favorites: ["missing-work"], recent: ["note"] });
  await closeSheet(page);
  await finish(page);
  await page.reload();
  await customize(page);
  await page.getByRole("button", { name: "Add card" }).click();
  await expect(library.getByRole("button", { name: "★ Favorites", exact: true })).toBeVisible();
});

test("J168 This Device shows only what the browser exposes: on iPad (no battery API) it says so and points to Settings, never a guess", async ({ page }) => {
  await page.addInitScript(() => { delete Navigator.prototype.getBattery; });
  await page.goto("/");
  await customize(page);
  await page.getByRole("button", { name: "Add card" }).click();
  await page.getByLabel("Search cards").fill("device");
  await page.getByRole("button", { name: "Add This Device" }).click();
  await closeSheet(page);
  await finish(page);
  const device = card(page, "This Device");
  await expect(device).toContainText("Not shared");
  await expect(device).toContainText("Settings › Battery › Battery Health & Charging");
  await expect(device).toContainText("Online");
  await expect(device).toContainText("Browser tab");
  await expect(device).not.toContainText(/health:\s*\d|\d+% health/i);
});
