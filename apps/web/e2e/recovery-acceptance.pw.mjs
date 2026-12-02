import { test, expect } from "@playwright/test";
import { readFile } from "node:fs/promises";

// Phase 5.0.1 mandatory recovery acceptance tests (owner closure assignment, 2026-11-30). Each test runs in its own
// fresh, disposable browser context (isolated IndexedDB and localStorage) against the SIMULATED provider only. No real
// Canvas account or real NORTHSTAR data is touched.
const BFF = "/api/northstar/v1";
const DB = "northstar-5-provider-v1";

async function scenario(page, name) {
  const response = await page.request.post(BFF + "/simulated/scenario", { headers: { "x-northstar-bff": "1", "content-type": "application/json" }, data: { scenario: name } });
  expect(response.ok()).toBe(true);
}

/** Reads the provider database directly (meta value and every record). */
async function readProviderDatabase(page) {
  return page.evaluate(name => new Promise((resolve, reject) => {
    const request = indexedDB.open(name);
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains("meta")) { db.close(); resolve(null); return; }
      const tx = db.transaction(["meta", "records"], "readonly");
      const meta = tx.objectStore("meta").get("state");
      const records = tx.objectStore("records").getAll();
      tx.oncomplete = () => { db.close(); resolve({ meta: meta.result ?? null, records: records.result }); };
    };
  }), DB);
}

test("Test A (J57) raw recovery: an unreadable provider store is never replaced; the raw download preserves it; reload keeps it", async ({ page }) => {
  // 1. Disposable unreadable store: a format this NORTHSTAR version does not recognise (schema 99), with one official
  //    record and one personal plan, written before the app starts.
  await page.goto("/northstar-icon.svg");
  await page.evaluate(name => new Promise((resolve, reject) => {
    const request = indexedDB.open(name, 1);
    request.onupgradeneeded = () => { request.result.createObjectStore("meta"); request.result.createObjectStore("records", { keyPath: "id" }); };
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result;
      const tx = db.transaction(["meta", "records"], "readwrite");
      tx.objectStore("meta").put({ schemaVersion: 99, revision: 7, overlays: { "ns-asg-seededplan0001": { entityId: "ns-asg-seededplan0001", fields: { personalNotes: "Seeded personal plan" } } }, futureField: "kept" }, "state");
      tx.objectStore("records").put({ id: "ns-asg-seededplan0001", entityType: "assignment", fields: { title: "Seeded official record" } });
      tx.oncomplete = () => { db.close(); resolve(true); };
    };
  }), DB);
  const seeded = await readProviderDatabase(page);

  // 2. The app reports the problem, offers the recovery path, and does not offer to replace the store yet.
  await page.goto("/integrations/canvas");
  await expect(page.getByRole("alert")).toContainText("could not be read. Nothing has been changed or deleted.");
  const panel = page.getByRole("region", { name: "Data on this device" });
  await expect(panel.getByRole("button", { name: "Download stored Canvas data" })).toBeVisible();
  await expect(panel.getByRole("button", { name: "Start a new Canvas store" })).toHaveCount(0);
  expect(await readProviderDatabase(page)).toEqual(seeded);

  // 3. Connecting is not offered while the store is unreadable; an authorization return (which normally starts the
  //    first sync and writes) must not overwrite the unreadable store either.
  await expect(page.getByRole("button", { name: /^Connect / })).toHaveCount(0);
  await scenario(page, "baseline");
  await page.goto(BFF + "/oauth/start");
  await expect(page).toHaveURL(/\/integrations\/canvas\?canvas=connected$/);
  await expect(page.getByText("The first read-only synchronization has started")).toHaveCount(0);
  await expect(page.getByRole("alert")).toContainText("could not be read");
  await page.waitForTimeout(1500);
  expect(await readProviderDatabase(page)).toEqual(seeded);

  // 4. The raw recovery download contains exactly the preserved data, and its integrity is reported.
  const [download] = await Promise.all([page.waitForEvent("download"), panel.getByRole("button", { name: "Download stored Canvas data" }).click()]);
  expect(download.suggestedFilename()).toMatch(/^northstar-provider-store-.*\.json$/);
  const file = JSON.parse(await readFile(await download.path(), "utf8"));
  expect(file.database).toBe(DB);
  expect(file.meta).toEqual(seeded.meta);
  expect(file.records).toEqual(seeded.records);
  await expect(panel.getByRole("status")).toContainText("1 Canvas record(s) and 1 personal plan(s)");
  await expect(panel.getByRole("status")).toContainText("schema 99");

  // 5. Reloading does not overwrite or discard the original.
  await page.reload();
  await expect(page.getByRole("alert")).toContainText("could not be read");
  expect(await readProviderDatabase(page)).toEqual(seeded);

  // 6. Only after a download, and an explicit confirmation, can a new store replace it (disposable environment).
  const again = page.getByRole("region", { name: "Data on this device" });
  const [second] = await Promise.all([page.waitForEvent("download"), again.getByRole("button", { name: "Download stored Canvas data" }).click()]);
  expect(JSON.parse(await readFile(await second.path(), "utf8")).meta).toEqual(seeded.meta);
  let confirmText = "";
  page.once("dialog", dialog => { confirmText = dialog.message(); void dialog.accept(); });
  await again.getByRole("button", { name: "Start a new Canvas store" }).click();
  await expect(page.getByRole("alert")).toHaveCount(0);
  expect(confirmText).toContain("Keep the downloaded file: it is the only copy of that data.");
});

test("Test B (J58) remove all Canvas data: provider records are removed, the personal plan and local workspace stay intact", async ({ page }) => {
  await page.goto("/");
  await scenario(page, "baseline");
  // 1–2. Connect the simulated provider and confirm provider records appear.
  await page.goto("/integrations/canvas");
  await page.getByRole("button", { name: "Connect Simulated provider" }).click();
  await expect(page.locator(".sync-indicator")).toContainText("Synced", { timeout: 30_000 });
  await page.goto("/assignments");
  // 5.0.3 (WC-04): the default queue is active planning; CHEM 101 is concluded in Canvas, so its one assignment is listed
  // only with the archived/concluded filter. All 12 Canvas assignments are still present.
  await expect(page.locator(".assignment-row .origin-label", { hasText: "CANVAS" })).toHaveCount(11);
  await page.getByLabel(/Include archived and concluded courses/).check();
  await expect(page.locator(".assignment-row .origin-label", { hasText: "CANVAS" })).toHaveCount(12);
  const href = await page.getByRole("link", { name: "Map Exercise" }).getAttribute("href");
  // 3. Create a personal plan on a Canvas assignment.
  await page.goto(href);
  await expect(page.locator(".sync-indicator")).toBeVisible();
  await page.waitForTimeout(300);
  const plan = page.getByRole("form", { name: "Your personal plan" });
  await plan.getByLabel("Personal notes").fill("Plan survives removal");
  await plan.getByRole("button", { name: "Save personal plan" }).click();
  await expect(plan.getByRole("status")).toContainText("Saved on this device");
  const localBefore = await page.evaluate(() => localStorage.getItem("northstar-5-academic-demo-v1"));
  const before = await readProviderDatabase(page);
  expect(before.records.length).toBeGreaterThan(50);

  // 4–6. Open provider settings, initiate removal, review the confirmation, confirm.
  await page.goto("/integrations/canvas");
  let confirmText = "";
  page.once("dialog", dialog => { confirmText = dialog.message(); void dialog.accept(); });
  await page.getByRole("button", { name: "Remove all Simulated provider data" }).click();
  await expect(page.getByText("NOT CONNECTED")).toBeVisible();
  expect(confirmText).toBe("Remove all Simulated provider data from this device? Official Simulated provider records, sync history and the connection are removed. Your personal plans and notes for Simulated provider items are kept and reattach if you connect again.");

  // 7. Provider-sourced records are removed — in the UI and in the database.
  const after = await readProviderDatabase(page);
  expect(after.records).toEqual([]);
  expect(after.meta.connection).toBeNull();
  expect(after.meta.externalIndex).toEqual({});
  expect(after.meta.checkpoints).toEqual({});
  expect(after.meta.runs).toEqual([]);
  expect(after.meta.history).toEqual([]);
  expect(after.meta.syncLease).toBeNull();
  // 9. No unintended provider data is retained anywhere in the stored value (official titles, names, grades, feedback).
  expect(JSON.stringify(after)).not.toMatch(/Map Exercise|Cell Biology|Dr\. Ada Lin|Great work on question 4|Modern World History/);
  await page.goto("/assignments");
  await expect(page.locator(".assignment-row .origin-label", { hasText: "CANVAS" })).toHaveCount(0);

  // 8. The personal plan remains intact (kept as orphaned personal data), and the local workspace is untouched.
  const overlays = Object.values(after.meta.overlays);
  expect(overlays).toHaveLength(1);
  expect(overlays[0].fields.personalNotes).toBe("Plan survives removal");
  expect(await page.evaluate(() => localStorage.getItem("northstar-5-academic-demo-v1"))).toBe(localBefore);
  await page.goto("/integrations/canvas");
  await expect(page.getByRole("region", { name: "Data on this device" })).toContainText("1 personal plan for Canvas items is kept on this device");

  // The plan re-attaches when the provider is connected again.
  await page.getByRole("button", { name: "Connect Simulated provider" }).click();
  await expect(page.locator(".sync-indicator")).toContainText("Synced", { timeout: 30_000 });
  await page.goto(href);
  await expect(page.locator(".assignment-detail-notes")).toContainText("Plan survives removal");
});
