import { test, expect } from "@playwright/test";

// Phase 5.0.3 journeys J75–J77 against the SIMULATED provider (never Canvas): the resource library keeps the module
// hierarchy and order, relationships carry their basis and accept personal corrections, study items keep their source,
// and a personal archive of a Canvas course is distinct from a course concluded in Canvas. Corrections are NORTHSTAR
// overlays; the provider records are compared before and after to prove Canvas data is never changed.
const BFF = "/api/northstar/v1";
const DB = "northstar-5-provider-v1";

async function scenario(page, name) {
  const response = await page.request.post(BFF + "/simulated/scenario", { headers: { "x-northstar-bff": "1", "content-type": "application/json" }, data: { scenario: name } });
  expect(response.ok()).toBe(true);
}
async function connect(page) {
  await page.goto("/integrations/canvas");
  await page.getByRole("button", { name: "Connect Simulated provider" }).click();
  await expect(page.locator(".sync-indicator")).toContainText("Synced", { timeout: 30_000 });
}
async function open(page, path) {
  await page.goto(path);
  await expect(page.locator(".sync-indicator")).toBeVisible();
  await page.waitForTimeout(300);
}
/** Provider records (official data) and overlays (personal data) as stored. */
async function providerData(page) {
  return page.evaluate(name => new Promise((resolve, reject) => {
    const request = indexedDB.open(name);
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result;
      const tx = db.transaction(["meta", "records"], "readonly");
      const meta = tx.objectStore("meta").get("state");
      const records = tx.objectStore("records").getAll();
      tx.oncomplete = () => { db.close(); resolve({ overlays: meta.result.overlays, records: records.result }); };
      tx.onerror = () => reject(tx.error);
    };
  }), DB);
}
const official = records => records.map(record => ({ id: record.id, fields: record.fields, lifecycle: record.lifecycle })).sort((a, b) => a.id.localeCompare(b.id));

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    if (sessionStorage.getItem("northstar-e2e-clean") !== "1") { localStorage.clear(); sessionStorage.setItem("northstar-e2e-clean", "1"); }
  });
  await page.goto("/");
  await scenario(page, "baseline");
  await connect(page);
});

test("J75 library: Canvas module order and structure, unfiled and permission-denied content, relationships with basis and corrections", async ({ page }) => {
  await open(page, "/resources");
  const bio = page.getByRole("region", { name: "BIO 220 library" });
  const week12 = bio.locator(".library-module", { hasText: "Week 12: Enzymes" });
  // Every module item, in Canvas order (headers, assignments, quizzes and tools stay listed; nothing is flattened away).
  const titles = await week12.locator(".library-subheader, .library-item .library-item-main b, .library-item.is-reference b").allTextContents();
  expect(titles).toEqual(["Before class", "Enzyme Kinetics Overview", "Lab3-Handout.pdf", "Lab Report 3: Enzyme Kinetics", "Quiz 4: Membranes", "Week 12 Discussion", "Khan Academy: Enzymes", "Publisher Homework"]);
  await expect(bio.locator(".library-module", { hasText: "Week 13: Cell Signaling" })).toContainText("Locked in Canvas");
  await expect(bio.locator(".library-module", { hasText: "Not in a module" })).toContainText("Enzyme Data.xlsx");
  await expect(bio.locator(".library-module", { hasText: "Not in a module" })).toContainText("Syllabus Notes");
  await expect(page.getByRole("region", { name: "HIST 105 library" })).toContainText("does not allow this account to list files");
  // Negative control: a course whose files Canvas lists has no such note.
  await expect(bio).not.toContainText("does not allow this account to list files");

  const before = official((await providerData(page)).records);
  const handout = week12.locator(".library-item", { hasText: "Lab3-Handout.pdf" });
  await expect(handout.locator(".type-badge")).toHaveText("Document");
  await handout.getByRole("button", { name: "Show details for Lab3-Handout.pdf" }).click();
  await expect(handout).toContainText("Suggested: same module");
  await handout.getByRole("button", { name: "Not related" }).click();
  await expect(handout.getByRole("status")).toContainText("Saved on this device");
  await expect(handout).not.toContainText("Suggested: same module");
  await handout.getByLabel("Link Lab3-Handout.pdf to an assignment").selectOption({ label: "Lab Report 3: Enzyme Kinetics" });
  await expect(handout).toContainText("Linked by you");
  await handout.getByLabel("Library type for Lab3-Handout.pdf").selectOption("slides");
  await expect(handout.locator(".type-badge")).toHaveText("Slides");
  await expect(handout).toContainText("(set by you)");

  // The corrections are personal overlays that survive a reload; the official records are unchanged.
  await open(page, "/resources");
  const reloaded = page.getByRole("region", { name: "BIO 220 library" }).locator(".library-module", { hasText: "Week 12: Enzymes" }).locator(".library-item", { hasText: "Lab3-Handout.pdf" });
  await expect(reloaded.locator(".type-badge")).toHaveText("Slides");
  const after = await providerData(page);
  expect(official(after.records)).toEqual(before);
  const overlay = Object.values(after.overlays).find(item => item.entityType === "file");
  // Rejecting the suggestion and then linking the same assignment yourself leaves one confirmed link and no rejection.
  expect(overlay.fields).toMatchObject({ resourceType: "slides", rejectedAssignmentIds: [], confirmedAssignmentIds: [expect.stringMatching(/^ns-/)] });
});

test("J76 a study item created from a library resource keeps its source reference", async ({ page }) => {
  await open(page, "/resources");
  const entry = page.getByRole("region", { name: "BIO 220 library" }).locator(".library-item", { hasText: "Enzyme Kinetics Overview" }).first();
  await entry.getByRole("button", { name: "Show details for Enzyme Kinetics Overview" }).click();
  const href = await entry.getByRole("link", { name: /Create a study item from this/ }).getAttribute("href");
  expect(href).toMatch(/^\/study\?source=ns-pge-/);
  // Full navigation, as the other provider journeys do (no route transition in progress while typing into the form).
  await open(page, href);
  await expect(page.getByRole("heading", { name: "Create a study item" })).toBeVisible();
  const form = page.locator("form.editor-panel");
  await expect(form.getByLabel("Source")).toHaveValue(/^resource:/);
  await form.getByLabel("Study item type").selectOption("practice-question");
  await form.getByRole("textbox", { name: "Question" }).fill("What does an enzyme lower?");
  await form.getByRole("textbox", { name: "Answer" }).fill("The activation energy of a reaction.");
  await form.getByRole("button", { name: "Save study item" }).click();
  const card = page.locator(".detail-related", { hasText: "What does an enzyme lower?" });
  await expect(card).toContainText("Practice question");
  await expect(card).toContainText("From: Enzyme Kinetics Overview");
  const stored = await page.evaluate(() => JSON.parse(localStorage.getItem("northstar-5-academic-demo-v1")));
  const saved = stored.studyCards.find(item => item.prompt === "What does an enzyme lower?");
  expect(saved).toMatchObject({ kind: "practice-question", sourceRefs: [{ type: "resource", title: "Enzyme Kinetics Overview" }] });
  expect(saved).not.toHaveProperty("score");
  await open(page, "/resources");
  await expect(page.getByRole("region", { name: "BIO 220 library" }).locator(".library-item", { hasText: "Enzyme Kinetics Overview" }).first()).toContainText("1 study item");
});

test("J77 a personal archive of a Canvas course is an overlay, distinct from a course concluded in Canvas", async ({ page }) => {
  await open(page, "/courses");
  await expect(page.getByRole("tab", { name: /Concluded in Canvas/ })).toBeVisible();
  await page.getByRole("tab", { name: /Concluded in Canvas/ }).click();
  await expect(page.locator(".course-card", { hasText: "CHEM 101" })).toContainText("Concluded in Canvas");
  await expect(page.locator(".course-card", { hasText: "CHEM 101" }).getByRole("button", { name: "Archive CHEM 101" })).toBeVisible();
  await page.getByRole("tab", { name: /Active/ }).click();
  const before = official((await providerData(page)).records);
  await page.getByRole("button", { name: "Archive BIO 220" }).click();
  const dialog = page.getByRole("dialog", { name: /^Archive Cell Biology/ });
  await expect(dialog).toContainText("This changes only your NORTHSTAR view");
  await dialog.getByRole("button", { name: "Archive course" }).click();
  await expect(page.getByRole("status")).toContainText("BIO 220 archived. Nothing was deleted.");
  await page.getByRole("tab", { name: /Archived/ }).click();
  await expect(page.locator(".course-card", { hasText: "BIO 220" })).toContainText("Archived by you");
  const after = await providerData(page);
  expect(official(after.records)).toEqual(before);
  expect(Object.values(after.overlays).find(item => item.entityType === "course").fields).toMatchObject({ visibility: "archived" });
  // Its Canvas assignments leave the default queue and stay one filter away.
  await open(page, "/assignments");
  await expect(page.locator(".assignment-row", { hasText: "Lab Report 3: Enzyme Kinetics" })).toHaveCount(0);
  await page.getByLabel(/Include archived and concluded courses/).check();
  await expect(page.locator(".assignment-row", { hasText: "Lab Report 3: Enzyme Kinetics" })).toHaveCount(1);
  // Restore.
  await open(page, "/courses");
  await page.getByRole("tab", { name: /Archived/ }).click();
  await page.getByRole("button", { name: "Restore BIO 220" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Restore course" }).click();
  await expect(page.getByRole("status")).toContainText("BIO 220 restored to active planning.");
});
