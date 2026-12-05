import { expect } from "@playwright/test";

// Shared by the dashboard journeys (dashboard.pw.mjs J78–J86, layouts.pw.mjs J90–J98). Not a test file.
export const DASHBOARD_KEY = "northstar-5-dashboard-v1";
export const titles = page => page.locator(".dash-card h2").allTextContents();
export const card = (page, title) => page.locator(".dash-card", { has: page.getByRole("heading", { name: title, exact: true }) });
export const stored = page => page.evaluate(key => JSON.parse(localStorage.getItem(key) ?? "null"), DASHBOARD_KEY);
export const dialog = page => page.getByRole("dialog");
// 5.0.4.2: customizing is a toolbar over the dashboard (no side panel); the library, layouts and display are sheets.
export async function customize(page) {
  await page.getByRole("button", { name: "Customize" }).click();
  await expect(page.getByRole("toolbar", { name: "Customizing" })).toBeVisible();
}
export async function finish(page) { await page.getByRole("button", { name: "Done", exact: true }).click(); await expect(page.getByRole("toolbar", { name: "Customizing" })).toHaveCount(0); }
export async function closeSheet(page) { await dialog(page).getByRole("button", { name: "Close", exact: true }).click(); await expect(dialog(page)).toHaveCount(0); }
export async function waitSaved(page) { await expect(page.locator(".dash-save")).toHaveAttribute("data-state", "saved"); }
/** A card's actions menu (5.0.4.2 replaced the row of buttons on each card): opens it and chooses one entry. */
export async function cardAction(page, title, entry, { within } = {}) {
  await (within ?? page).getByRole("button", { name: "More actions for " + title, exact: true }).click();
  const menu = page.getByRole("menu", { name: "Actions for " + title });
  await menu.getByRole(/^(Small|Medium|Wide|Large)$/.test(entry) ? "menuitemradio" : "menuitem", { name: entry, exact: true }).click();
  await expect(menu).toHaveCount(0);
}
export async function removeWidget(page, title) {
  await cardAction(page, title, "Remove…");
  await page.getByRole("alertdialog").getByRole("button", { name: "Remove" }).click();
  await expect(card(page, title)).toHaveCount(0);
}
export async function saveLayout(page) {
  await page.getByRole("toolbar", { name: "Customizing" }).getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.locator(".badge-unsaved")).toHaveCount(0);
  await waitSaved(page);
}
export async function openLayouts(page) { await page.getByRole("button", { name: "Layouts", exact: true }).click(); await expect(dialog(page)).toHaveAttribute("aria-label", "Layouts"); }
