import { readFileSync } from "node:fs";
import { test, expect } from "@playwright/test";
import { readFile } from "node:fs/promises";

// 5.0.2: the stored workspace is schema v2 on a build whose O-2 gate is open (normal builds since the owner's authorization
// D-502-01) and v1 on the NORTHSTAR_O2_GATE=closed verification build. Journeys that inspect stored text accept the
// version the build must write.
const gateOpenBuild = async page => { await page.waitForFunction(() => Boolean(document.documentElement.dataset.o2Gate)); return ["owner-authorized", "qualification-build"].includes(await page.evaluate(() => document.documentElement.dataset.o2Gate)); };

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    if (sessionStorage.getItem("northstar-e2e-clean") !== "1") {
      localStorage.clear();
      sessionStorage.setItem("northstar-e2e-clean", "1");
    }
  });
  await page.goto("/");
});

test("dashboard, skip navigation, command palette and workspace navigation", async ({ page }) => {
  await expect(page.getByRole("heading", { name: /^Good (morning|afternoon|evening)!$/ })).toBeVisible();
  await page.keyboard.press("Tab");
  const skipLink = page.getByRole("link", { name: "Skip to main content" });
  await expect(skipLink).toBeFocused();

  const paletteButton = page.getByRole("button", { name: "Open command palette" });
  await paletteButton.click();
  const dialog = page.getByRole("dialog", { name: "NORTHSTAR command palette" });
  await expect(dialog).toBeVisible();
  await page.getByRole("combobox", { name: "Search NORTHSTAR" }).fill("calendar");
  await expect(page.locator("#palette-calendar")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(paletteButton).toBeFocused();

  await page.getByRole("navigation", { name: "Primary navigation" }).getByRole("link", { name: /^Assignments/ }).click();
  await expect(page.getByRole("heading", { name: /Assignments/ })).toBeVisible();
});

test("creates an assignment and updates its local workflow status", async ({ page }) => {
  await page.getByRole("navigation", { name: "Primary navigation" }).getByRole("link", { name: /^Assignments/ }).click();
  await page.getByRole("button", { name: "New assignment" }).click();
  const title = "Browser qualification assignment";
  await page.getByLabel("Assignment title").fill(title);
  await page.getByLabel("Description").fill("Created by the NORTHSTAR browser qualification suite.");
  await page.getByRole("button", { name: "Create assignment" }).click();

  const assignmentLink = page.getByRole("link", { name: title });
  await expect(assignmentLink).toBeVisible();
  const assignmentRow = page.locator(".assignment-row").filter({ has: assignmentLink });
  await expect(assignmentRow.locator(".origin-label")).toHaveText("PERSONAL");
  await page.getByLabel("Update personal status for " + title).selectOption("in_progress");
  await expect(assignmentRow.locator(".status-pill.status-in_progress")).toBeVisible();
  await page.reload();
  const persistedRow = page.locator(".assignment-row").filter({ has: page.getByRole("link", { name: title }) });
  await expect(persistedRow.locator(".status-pill.status-in_progress")).toBeVisible();
});

test("creates and edits the connected calendar agenda", async ({ page }) => {
  await page.getByRole("navigation", { name: "Primary navigation" }).getByRole("link", { name: /^Calendar/ }).click();
  // 5.0.3 (owner decision D-503-03): the calendar opens on Week; Day, Month, Semester and Agenda stay available.
  const views = page.getByRole("group", { name: "Calendar view" });
  await expect(views.getByRole("button", { name: "Week" })).toHaveAttribute("aria-pressed", "true");
  for (const name of ["Day", "Month", "Semester", "Agenda"]) await expect(views.getByRole("button", { name })).toHaveAttribute("aria-pressed", "false");
  await views.getByRole("button", { name: "Agenda" }).click();
  await page.getByRole("button", { name: "Add event" }).click();
  const title = "Browser qualification study block";
  await page.getByLabel("Event title").fill(title);
  await page.getByLabel("Notes").fill("Verify calendar persistence and edit workflow.");
  await page.getByRole("button", { name: "Save event" }).click();
  // Scoped to the agenda: when the new block overlaps a demo class (it is created at the current time of day), the
  // conflicts panel rightly names it too (GitHub run 50604399176 ran at 09:05 UTC, during the demo seminar).
  await expect(page.getByLabel("Agenda view").getByRole("button", { name: title, exact: true })).toBeVisible();
  await expect(page.locator(".calendar-item").filter({ hasText: title }).locator(".origin-label")).toHaveText("PERSONAL");

  await page.getByRole("button", { name: "Edit " + title }).click();
  await page.getByLabel("Event title").fill("Updated browser qualification study block");
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByLabel("Agenda view").getByRole("button", { name: "Updated browser qualification study block", exact: true })).toBeVisible();
});

test("creates a course and exposes its course hub", async ({ page }) => {
  await page.getByRole("navigation", { name: "Primary navigation" }).getByRole("link", { name: /^Courses/ }).click();
  await page.getByRole("button", { name: "Add course" }).click();
  await page.getByLabel("Course code").fill("QA 205");
  await page.getByLabel("Course name").fill("Browser Qualification");
  await page.getByLabel("Instructor").fill("Dr. Northstar");
  await page.locator("form.editor-panel").getByRole("button", { name: "Add course" }).click();

  await expect(page.getByText("QA 205").first()).toBeVisible();
  await expect(page.locator(".course-card").filter({ hasText: "QA 205" }).locator(".origin-label")).toHaveText("PERSONAL");
  await page.getByRole("link", { name: /Open course hub/ }).last().click();
  await expect(page.getByRole("heading", { name: /Browser Qualification/ })).toBeVisible();
});

test("creates a course-linked resource in the personal library", async ({ page }) => {
  await page.getByRole("navigation", { name: "Primary navigation" }).getByRole("link", { name: /^Resources/ }).click();
  await page.getByRole("button", { name: "Add resource" }).click();
  await page.getByLabel("Resource title").fill("Browser qualification reference");
  await page.getByLabel("Description").fill("A resource created by the browser qualification suite.");
  await page.getByLabel("Notes / content").fill("Local library persistence check.");
  await page.locator("form.editor-panel").getByRole("button", { name: "Add resource" }).click();
  await expect(page.getByText("Browser qualification reference")).toBeVisible();
});

test("records an explicit grade without inferring it from assignment status", async ({ page }) => {
  await page.getByRole("navigation", { name: "Primary navigation" }).getByRole("link", { name: /^Gradebook/ }).click();
  await page.getByRole("button", { name: "Add grade record" }).click();
  await page.getByLabel("Grade item title").fill("Browser qualification quiz");
  await page.getByLabel("Status").selectOption("graded");
  await page.getByLabel("Points possible").fill("20");
  await page.getByLabel("Score earned").fill("17");
  await page.getByRole("button", { name: "Save grade" }).click();
  await expect(page.getByText("Browser qualification quiz")).toBeVisible();
  await expect(page.locator(".grade-record").filter({ hasText: "Browser qualification quiz" }).locator(".origin-label")).toHaveText("PERSONAL");
  await expect(page.getByText("17 / 20").first()).toBeVisible();
});

test("saves a writing draft and runs the local structural review", async ({ page }) => {
  await page.getByRole("navigation", { name: "Primary navigation" }).getByRole("link", { name: /^Review Center/ }).click();
  // R-501-05 (owner-accepted, transition rework in 5.0.6): typing while the page is still entering can be lost when a
  // state update lands mid-transition. Observed once in the 5.0.2 qualification of b15f891 (both fields reset). The
  // journey types only after the entering page has settled; what it asserts is unchanged.
  await expect(page.locator("main#main-content")).toHaveCount(1);
  await expect(page.locator("main#main-content")).toHaveCSS("opacity", "1");
  await page.getByRole("button", { name: "New draft" }).click();
  await page.getByLabel("Draft title").fill("Browser qualification essay");
  await page.getByLabel("Your writing").fill("This is a short sample draft. It is saved locally for a workflow check.");
  await page.getByRole("button", { name: "Save draft" }).click();
  await expect(page.getByText("Saved to this browser")).toBeVisible();
  await page.getByRole("button", { name: "Review", exact: true }).click();
  await expect(page.getByText("Moderate", { exact: true })).toBeVisible();
});

test("uses self-guided flashcard practice without timed tests or graded attempts", async ({ page }) => {
  await page.getByRole("navigation", { name: "Primary navigation" }).getByRole("link", { name: /^Study Lab/ }).click();
  // 5.0.5 (Addendum §5 ALLOW): personal practice is permitted; timers, grades and Canvas submission still are not.
  await expect(page.getByText(/Practice here is personal and ungraded: no timers, no official grades, and nothing is sent to Canvas/)).toBeVisible();
  await expect(page.getByText(/SELF-GUIDED FLASHCARDS/)).toBeVisible();
  await expect(page.getByText("How well did you recall it?")).toBeVisible();
  await expect(page.getByRole("button", { name: "Again", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Good", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Start timed practice" })).toHaveCount(0);
  await expect(page.getByText(/QUESTION \\d+ OF/i)).toHaveCount(0);
});

test("persists the selected theme across reloads", async ({ page }) => {
  await page.locator(".sidebar").getByRole("link", { name: "Settings", exact: true }).click();
  await page.getByRole("button", { name: /Light/ }).click();
  await expect(page.locator(".app")).toHaveAttribute("data-theme", "light");
  await page.reload();
  await expect(page.locator(".app")).toHaveAttribute("data-theme", "light");
  await page.getByRole("button", { name: /Midnight/ }).click();
  await expect(page.locator(".app")).toHaveAttribute("data-theme", "midnight");
});

test("keeps AI and Canvas clearly in their unconnected boundaries", async ({ page }) => {
  // 5.0.5: the simulated co-pilot is gone; without an AI service the workspace says so and cannot send (J104 in detail).
  await page.getByRole("navigation", { name: "Primary navigation" }).getByRole("link", { name: /^AI Workspace/ }).click();
  await expect(page.getByRole("region", { name: "AI status" })).toContainText("AI is unavailable");
  await expect(page.getByRole("button", { name: "Send" })).toBeDisabled();
  await expect(page.getByText(/SIMULATION/)).toHaveCount(0);

  await page.locator(".sidebar").getByRole("link", { name: "Settings", exact: true }).click();
  await page.getByRole("link", { name: /View Canvas status/ }).click();
  await expect(page.getByText("NOT CONNECTED")).toBeVisible();
  await expect(page.getByText(/No Canvas URL, credentials/)).toBeVisible();
});

test("keeps the dashboard and assignments usable at an iPad Pro portrait viewport", async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 1366 });
  await page.goto("/");
  await expect(page.getByRole("heading", { name: /^Good (morning|afternoon|evening)!$/ })).toBeVisible();
  const dimensions = await page.evaluate(() => ({
    viewport: document.documentElement.clientWidth,
    document: document.documentElement.scrollWidth,
  }));
  expect(dimensions.document).toBeLessThanOrEqual(dimensions.viewport + 1);
  await page.getByRole("navigation", { name: "Primary navigation" }).getByRole("link", { name: /^Assignments/ }).click();
  await expect(page.getByRole("heading", { name: /Assignments/ })).toBeVisible();
});

test("loads the cached application shell after network loss", async ({ page, context }) => {
  await page.goto("/");
  await page.evaluate(async () => { await navigator.serviceWorker.ready; });
  await page.reload();
  await expect(page.getByRole("heading", { name: /^Good (morning|afternoon|evening)!$/ })).toBeVisible();
  const controlled = await page.evaluate(() => Boolean(navigator.serviceWorker.controller));
  expect(controlled).toBe(true);

  await context.setOffline(true);
  await page.reload();
  await expect(page.getByRole("heading", { name: /^Good (morning|afternoon|evening)!$/ })).toBeVisible();
  await context.setOffline(false);
});

test("preserves concurrent edits until the conflict bundle save is acknowledged", async ({ page }) => {
  const secondTab = await page.context().newPage();
  // A genuinely concurrent edit: this tab never receives the first tab's change event (an older build without typed
  // events, a suspended tab, or a delivery race), so it edits the same saved revision.
  await secondTab.addInitScript(() => { delete window.BroadcastChannel; });
  await secondTab.goto("/");
  await expect(secondTab.getByRole("heading", { name: /^Good (morning|afternoon|evening)!$/ })).toBeVisible();

  const createAssignment = async (target, title) => {
    await target.getByRole("navigation", { name: "Primary navigation" }).getByRole("link", { name: /^Assignments/ }).click();
    await target.getByRole("button", { name: "New assignment" }).click();
    await target.getByLabel("Assignment title").fill(title);
    await target.getByLabel("Description").fill("Concurrent tab conflict qualification.");
    await target.getByRole("button", { name: "Create assignment" }).click();
    await expect(target.getByRole("link", { name: title })).toBeVisible();
  };

  const firstTitle = "First tab preserved assignment";
  const secondTitle = "Second tab preserved assignment";
  await createAssignment(page, firstTitle);
  await expect.poll(() => page.evaluate((title) => {
    const snapshot = JSON.parse(localStorage.getItem("northstar-5-academic-demo-v1") || "null");
    return snapshot?.assignments?.some(item => item.title === title) ?? false;
  }, firstTitle)).toBe(true);
  await createAssignment(secondTab, secondTitle);

  await expect(page.getByText("Concurrent academic edit preserved")).toBeVisible();
  await expect(secondTab.getByText("Concurrent academic edit preserved")).toBeVisible();
  const downloadPromise = secondTab.waitForEvent("download");
  await secondTab.getByRole("button", { name: "Download both versions" }).click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toMatch(/^northstar-conflict-/);
  const bundlePath = await download.path();
  const bundle = JSON.parse(await readFile(bundlePath, "utf8"));
  expect(bundle.format).toBe("northstar-academic-conflict");
  expect(bundle.conflicts[0].attachmentManifest).toBeTruthy();
  expect(bundle.conflicts[0].attachmentManifest.local).toBeInstanceOf(Array);
  expect(bundle.conflicts[0].attachmentManifest.saved).toBeInstanceOf(Array);
  const conflictSnapshots = bundle.conflicts.flatMap(conflict => [
    conflict.localBackup.snapshot,
    conflict.savedBackup.snapshot,
  ]);
  const preservedTitles = conflictSnapshots.flatMap(snapshot => snapshot.assignments.map(item => item.title));
  expect(preservedTitles).toContain(firstTitle);
  expect(preservedTitles).toContain(secondTitle);

  await expect(secondTab.getByText("Concurrent academic edit preserved")).toBeVisible();
  await expect(secondTab.getByRole("button", { name: "I've saved the bundle — reload latest saved copy" })).toBeVisible();
  secondTab.once("dialog", dialog => dialog.accept());
  await secondTab.getByRole("button", { name: "I've saved the bundle — reload latest saved copy" }).click();
  await expect(secondTab.getByRole("link", { name: firstTitle })).toBeVisible();
  await expect(secondTab.getByRole("link", { name: secondTitle })).toHaveCount(0);
  await expect(secondTab.getByText("Concurrent academic edit preserved")).toBeHidden();
});

test("tells the student when saved data cannot be loaded and never replaces it silently", async ({ page }) => {
  const storageKey = "northstar-5-academic-demo-v1";
  const recoveryKey = "northstar-5-academic-recovery-v1";
  const damaged = '{"schemaVersion":1,"revision":7,"courses":[';
  await page.evaluate(([key, value]) => localStorage.setItem(key, value), [storageKey, damaged]);
  await page.reload();

  await expect(page.getByText("Your saved academic data could not be loaded")).toBeVisible();
  await expect(page.getByText(/has not changed or deleted it/)).toBeVisible();

  // Working in the temporary demo workspace must not overwrite the damaged original.
  await page.getByRole("navigation", { name: "Primary navigation" }).getByRole("link", { name: /^Assignments/ }).click();
  await page.getByRole("button", { name: "New assignment" }).click();
  await page.getByLabel("Assignment title").fill("Temporary workspace assignment");
  await page.getByRole("button", { name: "Create assignment" }).click();
  expect(await page.evaluate(key => localStorage.getItem(key), storageKey)).toBe(damaged);
  await expect(page.getByText("Your saved academic data could not be loaded")).toBeVisible();

  await page.getByRole("button", { name: "Try loading again" }).click();
  await expect(page.getByText(/still cannot be loaded/)).toBeVisible();
  expect(await page.evaluate(key => localStorage.getItem(key), storageKey)).toBe(damaged);

  const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Download original data" }).click()]);
  expect(download.suggestedFilename()).toMatch(/^northstar-original-saved-data-.*\.json$/);
  expect(await readFile(await download.path(), "utf8")).toBe(damaged);

  page.once("dialog", dialog => dialog.accept());
  await page.getByRole("button", { name: "Start a fresh workspace" }).click();
  await expect(page.getByText("Your saved academic data could not be loaded")).toBeHidden();

  const after = await page.evaluate(([key, recovery]) => ({ saved: JSON.parse(localStorage.getItem(key) || "null"), archived: JSON.parse(localStorage.getItem(recovery) || "[]") }), [storageKey, recoveryKey]);
  expect(after.saved.schemaVersion).toBe(await gateOpenBuild(page) ? 2 : 1);
  expect(after.archived).toHaveLength(1);
  expect(after.archived[0].raw).toBe(damaged);
  expect(after.archived[0].reason).toBe("malformed-json");
});

// ---- NSX-022 / NSX-029: Settings storage-health panel, attachment audit and safe cleanup ----

const ARTIFACT_DB = "northstar-5-assignment-artifacts";
const HOURS_AGO = 3 * 3600_000;

/** Write a file record straight into the attachment store, as a crash between "bytes saved" and "metadata saved" would leave it. */
async function putStoredFile(page, record) {
  await page.evaluate(async ([dbName, item, ageMs]) => {
    const database = await new Promise((resolve, reject) => {
      const request = indexedDB.open(dbName, 1);
      request.onupgradeneeded = () => { if (!request.result.objectStoreNames.contains("files")) request.result.createObjectStore("files", { keyPath: "id" }); };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    await new Promise((resolve, reject) => {
      const tx = database.transaction("files", "readwrite");
      tx.objectStore("files").put({ id: item.id, blob: new Blob([item.text], { type: "text/plain" }), fileName: item.fileName, mimeType: "text/plain", sizeBytes: item.text.length, addedAt: new Date(Date.now() - ageMs).toISOString() });
      tx.oncomplete = resolve; tx.onerror = () => reject(tx.error);
    });
    database.close();
  }, [ARTIFACT_DB, record, record.ageMs ?? HOURS_AGO]);
}

async function storedFileIds(page) {
  return page.evaluate(async dbName => {
    const database = await new Promise((resolve, reject) => { const request = indexedDB.open(dbName, 1); request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error); });
    if (!database.objectStoreNames.contains("files")) { database.close(); return []; }
    const ids = await new Promise((resolve, reject) => { const request = database.transaction("files").objectStore("files").getAllKeys(); request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error); });
    database.close();
    return ids.sort();
  }, ARTIFACT_DB);
}

async function openSettings(page) {
  await page.getByRole("link", { name: "Settings" }).click();
  await expect(page.getByRole("heading", { name: "Archived copies of unreadable saved data" })).toBeVisible();
}

async function attachThroughAssignment(page, fileName, text) {
  const assignmentId = await page.evaluate(() => JSON.parse(localStorage.getItem("northstar-5-academic-demo-v1")).assignments[0].id);
  await page.goto("/assignments/" + assignmentId);
  await page.locator('.assignment-artifacts input[type="file"]').setInputFiles({ name: fileName, mimeType: "text/plain", buffer: Buffer.from(text) });
  await expect(page.locator(".artifact-row").filter({ hasText: fileName })).toBeVisible();
  return assignmentId;
}

test("Settings lists archived recovery copies and downloads or removes them only on confirmation", async ({ page }) => {
  const damaged = '{"schemaVersion":1,"revision":4,"assignments":[ "é😀 cut off';
  await page.evaluate(value => localStorage.setItem("northstar-5-academic-demo-v1", value), damaged);
  await page.reload();
  page.once("dialog", dialog => dialog.accept());
  await page.getByRole("button", { name: "Start a fresh workspace" }).click();
  await expect(page.getByText("Your saved academic data could not be loaded")).toBeHidden();

  await openSettings(page);
  const copies = page.getByRole("list", { name: "Archived copies" }).getByRole("listitem");
  await expect(copies).toHaveCount(1);
  await expect(copies.first()).toContainText("Damaged or cut-off text");

  const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: /^Download archived copy/ }).click()]);
  expect(download.suggestedFilename()).toMatch(/^northstar-recovery-copy-.*\.json$/);
  expect(await readFile(await download.path(), "utf8")).toBe(damaged);

  page.once("dialog", dialog => dialog.dismiss());
  await page.getByRole("button", { name: /^Remove archived copy/ }).click();
  await expect(copies).toHaveCount(1);

  // The copy survives a reload and is still exact.
  await page.reload();
  await expect(page.getByRole("list", { name: "Archived copies" }).getByRole("listitem")).toHaveCount(1);
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem("northstar-5-academic-recovery-v1"))[0].raw)).toBe(damaged);

  page.once("dialog", dialog => dialog.accept());
  await page.getByRole("button", { name: /^Remove archived copy/ }).click();
  await expect(page.getByText(/^No archived copies/)).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem("northstar-5-academic-recovery-v1"))).toBeNull();
});

test("attachment check finds a file left by an interrupted attach and removes only that file after confirmation", async ({ page }) => {
  await attachThroughAssignment(page, "linked-notes.txt", "linked bytes");
  await putStoredFile(page, { id: "artifact-interrupted", fileName: "never-linked.txt", text: "orphan bytes" });

  await openSettings(page);
  await page.getByRole("button", { name: "Check attachment files" }).click();
  const results = page.getByRole("list", { name: "Attachment check results" });
  await expect(results).toContainText("2 stored files");
  await expect(results).toContainText("1 not used by any assignment");

  page.once("dialog", dialog => dialog.dismiss());
  await page.getByRole("button", { name: "Remove 1 unlinked file" }).click();
  expect(await storedFileIds(page)).toHaveLength(2);

  page.once("dialog", dialog => dialog.accept());
  await page.getByRole("button", { name: "Remove 1 unlinked file" }).click();
  await expect(page.getByText("Removed 1 of 1 unlinked file.")).toBeVisible();
  await expect(results).toContainText("1 stored file");
  const remaining = await storedFileIds(page);
  expect(remaining).toHaveLength(1);
  expect(remaining).not.toContain("artifact-interrupted");

  // The linked attachment is intact and still downloads with its original bytes.
  const assignmentId = await page.evaluate(() => JSON.parse(localStorage.getItem("northstar-5-academic-demo-v1")).assignments[0].id);
  await page.goto("/assignments/" + assignmentId);
  const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Download linked-notes.txt" }).click()]);
  expect(await readFile(await download.path(), "utf8")).toBe("linked bytes");
});

test("attachment cleanup spares recent files, files named by conflict copies, and files another tab links after the check", async ({ page }) => {
  await page.evaluate(() => { const s = JSON.parse(localStorage.getItem("northstar-5-academic-demo-v1")); localStorage.setItem("northstar-5-academic-demo-v1", JSON.stringify(s)); });
  await putStoredFile(page, { id: "artifact-old-orphan", fileName: "old.txt", text: "old" });
  await putStoredFile(page, { id: "artifact-just-added", fileName: "new.txt", text: "new", ageMs: 30_000 });
  await putStoredFile(page, { id: "artifact-in-conflict", fileName: "conflict.txt", text: "kept" });
  await page.evaluate(() => localStorage.setItem("northstar-5-academic-conflicts-v1", JSON.stringify([{ id: "c1", note: "refers to artifact-in-conflict" }])));

  await openSettings(page);
  await page.getByRole("button", { name: "Check attachment files" }).click();
  const results = page.getByRole("list", { name: "Attachment check results" });
  await expect(results).toContainText("3 stored files");
  await expect(results).toContainText("1 not used by any assignment");
  await expect(results).toContainText("1 added in the last 10 minutes");
  await expect(results).toContainText("1 kept because a conflict copy or recovery copy refers to it");

  // Another tab links the old orphan after this tab's check, without this tab reloading.
  const other = await page.context().newPage();
  await other.goto("/");
  await other.evaluate(() => {
    const s = JSON.parse(localStorage.getItem("northstar-5-academic-demo-v1"));
    s.artifacts = [...(s.artifacts ?? []), { id: "artifact-old-orphan", assignmentId: s.assignments[0].id, fileName: "old.txt", mimeType: "text/plain", sizeBytes: 3, addedAt: new Date().toISOString(), source: "northstar" }];
    s.revision += 1;
    localStorage.setItem("northstar-5-academic-demo-v1", JSON.stringify(s));
  });
  await other.close();

  page.once("dialog", dialog => dialog.accept());
  await page.getByRole("button", { name: "Remove 1 unlinked file" }).click();
  await expect(page.getByText("Removed 0 of 0 unlinked files.")).toBeVisible();
  expect(await storedFileIds(page)).toEqual(["artifact-in-conflict", "artifact-just-added", "artifact-old-orphan"]);
});

test("attachment check refuses to run while saved data is unreadable and deletes nothing", async ({ page }) => {
  await putStoredFile(page, { id: "artifact-a", fileName: "a.txt", text: "a" });
  await page.evaluate(() => localStorage.setItem("northstar-5-academic-demo-v1", "{damaged"));
  await page.reload();
  await expect(page.getByText("Your saved academic data could not be loaded")).toBeVisible();
  await openSettings(page);
  await page.getByRole("button", { name: "Check attachment files" }).click();
  await expect(page.getByText(/could not be loaded, so attachment files cannot be checked safely/)).toBeVisible();
  await expect(page.getByRole("button", { name: /^Remove \d+ unlinked/ })).toHaveCount(0);
  expect(await storedFileIds(page)).toEqual(["artifact-a"]);
  expect(await page.evaluate(() => localStorage.getItem("northstar-5-academic-demo-v1"))).toBe("{damaged");
});

test("removing an attachment from its assignment removes its stored bytes too", async ({ page }) => {
  await attachThroughAssignment(page, "to-remove.txt", "bytes");
  expect(await storedFileIds(page)).toHaveLength(1);
  page.once("dialog", dialog => dialog.accept());
  await page.getByRole("button", { name: "Remove to-remove.txt" }).click();
  await expect(page.locator(".artifact-row").filter({ hasText: "to-remove.txt" })).toHaveCount(0);
  await expect.poll(() => storedFileIds(page)).toEqual([]);
  await openSettings(page);
  await page.getByRole("button", { name: "Check attachment files" }).click();
  await expect(page.getByRole("list", { name: "Attachment check results" })).toContainText("0 stored files");
});

test("opens and reloads deep links directly, online and offline", async ({ page, context }) => {
  const assignment = await page.evaluate(() => JSON.parse(localStorage.getItem("northstar-5-academic-demo-v1")).assignments[0]);
  const course = await page.evaluate(() => JSON.parse(localStorage.getItem("northstar-5-academic-demo-v1")).courses[0]);
  await page.goto("/assignments/" + assignment.id);
  await expect(page.getByRole("heading", { name: assignment.title })).toBeVisible();
  await page.reload();
  await expect(page.getByRole("heading", { name: assignment.title })).toBeVisible();
  await page.goto("/courses/" + course.id);
  await expect(page.getByRole("heading", { name: course.name })).toBeVisible();
  await page.goto("/integrations/canvas");
  await expect(page.getByRole("heading", { name: /Canvas/ })).toBeVisible();

  // The service worker registered from a deep link must control the app, so deep links also open offline.
  await page.evaluate(async () => { await navigator.serviceWorker.ready; });
  await page.reload();
  expect(await page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true);
  await context.setOffline(true);
  await page.goto("/assignments/" + assignment.id);
  await expect(page.getByRole("heading", { name: assignment.title })).toBeVisible();
  await context.setOffline(false);
});

test("when browser storage is full, start-fresh refuses to replace unreadable data, then succeeds once space is freed", async ({ page }) => {
  const damaged = '{"schemaVersion":1,"revision":9,"courses":[';
  await page.evaluate(value => localStorage.setItem("northstar-5-academic-demo-v1", value), damaged);
  await page.reload();
  await expect(page.getByText("Your saved academic data could not be loaded")).toBeVisible();
  const hitQuota = await page.evaluate(() => {
    let n = 0, quota = false;
    for (const size of [262144, 16384, 1024, 64, 4, 1]) for (;;) { try { localStorage.setItem("e2e-filler-" + size + "-" + n++, "x".repeat(size)); } catch (error) { quota = quota || error.name === "QuotaExceededError"; break; } }
    return quota;
  });
  expect(hitQuota).toBe(true);

  page.once("dialog", dialog => dialog.accept());
  await page.getByRole("button", { name: "Start a fresh workspace" }).click();
  await expect(page.getByText(/could not be copied to the recovery store .* so nothing was replaced/)).toBeVisible();
  await expect(page.getByText("Your saved academic data could not be loaded")).toBeVisible();
  expect(await page.evaluate(() => ({ saved: localStorage.getItem("northstar-5-academic-demo-v1"), archive: localStorage.getItem("northstar-5-academic-recovery-v1") }))).toEqual({ saved: damaged, archive: null });

  await page.evaluate(() => Object.keys(localStorage).filter(key => key.startsWith("e2e-filler-")).forEach(key => localStorage.removeItem(key)));
  page.once("dialog", dialog => dialog.accept());
  await page.getByRole("button", { name: "Start a fresh workspace" }).click();
  await expect(page.getByText("Your saved academic data could not be loaded")).toBeHidden();
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem("northstar-5-academic-recovery-v1"))[0].raw)).toBe(damaged);
});

test("removing an attachment while the workspace cannot be saved keeps the file bytes the saved workspace still lists", async ({ page }) => {
  const assignmentId = await attachThroughAssignment(page, "unsaved-removal.txt", "still needed");
  // Simulate storage refusing writes (full or blocked) from this point on.
  await page.evaluate(() => { Storage.prototype.setItem = function () { throw new DOMException("full", "QuotaExceededError"); }; });
  page.once("dialog", dialog => dialog.accept());
  await page.getByRole("button", { name: "Remove unsaved-removal.txt" }).click();
  await expect(page.locator(".artifact-row").filter({ hasText: "unsaved-removal.txt" })).toHaveCount(0);
  await expect.poll(() => storedFileIds(page)).toHaveLength(1);

  // After a reload the saved workspace still lists the attachment, and its bytes still download.
  await page.reload();
  await page.goto("/assignments/" + assignmentId);
  const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Download unsaved-removal.txt" }).click()]);
  expect(await readFile(await download.path(), "utf8")).toBe("still needed");
});

test("resetting the workspace keeps attachment bytes that a preserved conflict copy still names", async ({ page }) => {
  await attachThroughAssignment(page, "named-by-conflict.txt", "conflict bytes");
  const [id] = await storedFileIds(page);
  await page.evaluate(fileId => localStorage.setItem("northstar-5-academic-conflicts-v1", JSON.stringify([{ id: "c1", note: "keeps " + fileId }])), id);
  await page.reload();
  await openSettings(page);
  page.once("dialog", dialog => dialog.accept());
  await page.getByRole("button", { name: /Reset demo/ }).click();
  await expect(page.getByText("Demo workspace reset.", { exact: false }).first()).toBeVisible();
  expect(await storedFileIds(page)).toEqual([id]);
});

// ---- NS-CAI-002: typed internal events between tabs ----

test("a change saved in one tab appears in another open tab without a reload, and both tabs keep editing safely", async ({ page }) => {
  const other = await page.context().newPage();
  await other.goto("/assignments");
  await expect(other.getByRole("heading", { name: /Assignments/ })).toBeVisible();
  const nav = page.getByRole("navigation", { name: "Primary navigation" });
  await nav.getByRole("link", { name: /^Assignments/ }).click();
  await page.getByRole("button", { name: "New assignment" }).click();
  await page.getByLabel("Assignment title").fill("Created in the first tab");
  await page.getByRole("button", { name: "Create assignment" }).click();

  await expect(other.getByRole("link", { name: "Created in the first tab" })).toBeVisible();
  await expect(other.getByText("Updated with changes saved in another NORTHSTAR tab.")).toBeVisible();
  await expect(other.getByText("Another NORTHSTAR tab saved newer academic data")).toBeHidden();

  await other.getByRole("button", { name: "New assignment" }).click();
  await other.getByLabel("Assignment title").fill("Created in the second tab");
  await other.getByRole("button", { name: "Create assignment" }).click();
  await expect(page.getByRole("link", { name: "Created in the second tab" })).toBeVisible();
  await expect(page.getByText("Concurrent academic edit preserved")).toBeHidden();
  const titles = await page.evaluate(() => JSON.parse(localStorage.getItem("northstar-5-academic-demo-v1")).assignments.map(item => item.title));
  expect(titles).toEqual(expect.arrayContaining(["Created in the first tab", "Created in the second tab"]));
  expect(await page.evaluate(() => localStorage.getItem("northstar-5-academic-conflicts-v1"))).toBeNull();
});

test("forged, malformed, duplicate and stale events change nothing", async ({ page }) => {
  await page.goto("/assignments");
  const before = await page.evaluate(() => localStorage.getItem("northstar-5-academic-demo-v1"));
  const revision = JSON.parse(before).revision;
  const other = await page.context().newPage();
  await other.goto("/assignments");
  await other.evaluate(currentRevision => {
    const channel = new BroadcastChannel("northstar-academic-events-v1");
    const valid = { eventId: "evt-forged", eventType: "academic.snapshot.saved.v1", eventSchemaVersion: 1, entityType: "academic-workspace", entityId: "local", entityRevision: currentRevision + 50, occurredAt: new Date().toISOString(), source: "user-action", correlationId: "evt-forged", causationId: null, payload: { changedCollections: ["assignments"] } };
    for (const message of [null, "x", { ...valid, eventSchemaVersion: 9 }, { ...valid, eventType: "academic.snapshot.deleted.v1" }, valid, valid, { ...valid, eventId: "evt-stale", entityRevision: 1 }]) channel.postMessage(message);
    channel.close();
  }, revision);
  await page.waitForTimeout(500);
  // A forged "newer revision" is not trusted: the tab re-reads the saved workspace, which is not newer, and keeps its data.
  expect(await page.evaluate(() => localStorage.getItem("northstar-5-academic-demo-v1"))).toBe(before);
  await expect(page.getByText("Updated with changes saved in another NORTHSTAR tab.")).toBeHidden();
  await expect(page.getByRole("heading", { name: /Assignments/ })).toBeVisible();
});

test("a tab showing unreadable-data recovery never adopts another tab's workspace automatically", async ({ page }) => {
  await page.evaluate(() => localStorage.setItem("northstar-5-academic-demo-v1", "{damaged"));
  await page.reload();
  await expect(page.getByText("Your saved academic data could not be loaded")).toBeVisible();
  const other = await page.context().newPage();
  await other.goto("/");
  page.once("dialog", dialog => dialog.accept());
  await page.getByRole("button", { name: "Start a fresh workspace" }).click();
  await expect(page.getByText("Your saved academic data could not be loaded")).toBeHidden();
  // The other tab opened on the same damaged data; after this tab archived it and saved a fresh workspace, the other
  // tab must still show its recovery banner rather than silently switching workspaces.
  await expect(other.getByText("Your saved academic data could not be loaded")).toBeVisible();
  await expect(other.getByText("Updated with changes saved in another NORTHSTAR tab.")).toBeHidden();
});

test("D-3: demo assignments are labelled DEMO and stay editable; your own assignments are labelled PERSONAL", async ({ page }) => {
  const demo = await page.evaluate(() => JSON.parse(localStorage.getItem("northstar-5-academic-demo-v1")).assignments.find(item => item.source === "demo" && (item.status ?? item.personalStatus) === "not_started"));
  await page.goto("/assignments");
  const demoRow = page.locator(".assignment-row").filter({ has: page.getByRole("link", { name: demo.title, exact: true }) });
  await expect(demoRow.locator(".origin-label")).toHaveText("DEMO");
  await page.goto("/assignments/" + demo.id);
  await expect(page.locator(".eyebrow .origin-label")).toHaveText("DEMO");

  await page.goto("/assignments");
  await page.getByRole("button", { name: "New assignment" }).click();
  await page.getByLabel("Assignment title").fill("My own planning item");
  await page.getByRole("button", { name: "Create assignment" }).click();
  const mine = page.locator(".assignment-row").filter({ has: page.getByRole("link", { name: "My own planning item", exact: true }) });
  await expect(mine.locator(".origin-label")).toHaveText("PERSONAL");

  // Demo records remain editable (D-3): rename the demo assignment through the editor.
  await demoRow.getByRole("button", { name: /^Edit/ }).click();
  await page.getByLabel("Assignment title").fill(demo.title + " (edited)");
  await page.getByRole("button", { name: /Save/ }).click();
  await expect(page.getByRole("link", { name: demo.title + " (edited)", exact: true })).toBeVisible();
});

// ---- Failure-case matrix FC-1..FC-4 (docs/5.0.0/FAILURE-CASE-MATRIX.md) ----

test("FC-1: when browser storage refuses writes from the start, the app says so, keeps working in memory and stores no attachment", async ({ page }) => {
  await page.addInitScript(() => { Storage.prototype.setItem = function () { throw new DOMException("blocked", "SecurityError"); }; });
  await page.reload();
  const saved = await page.evaluate(() => localStorage.getItem("northstar-5-academic-demo-v1"));
  const nav = page.getByRole("navigation", { name: "Primary navigation" });
  await nav.getByRole("link", { name: /^Assignments/ }).click();
  await page.getByRole("button", { name: "New assignment" }).click();
  await page.getByLabel("Assignment title").fill("Session-only item");
  await page.getByRole("button", { name: "Create assignment" }).click();
  // Loading writes nothing, so the refused write is detected at the first save.
  await expect(page.getByText("Browser storage is unavailable. Changes are kept for this session only.")).toBeVisible();
  await expect(page.getByRole("link", { name: "Session-only item" })).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem("northstar-5-academic-demo-v1"))).toBe(saved);
  const id = await page.evaluate(() => [...document.querySelectorAll(".assignment-row a")].map(a => a.getAttribute("href")).find(href => href && href.startsWith("/assignments/")));
  await page.goto(id);
  await page.locator('.assignment-artifacts input[type="file"]').setInputFiles({ name: "not-stored.txt", mimeType: "text/plain", buffer: Buffer.from("x") });
  await expect(page.getByText("Browser storage is not saving changes, so the attachment was not stored.")).toBeVisible();
  expect(await storedFileIds(page)).toEqual([]);
});

test("FC-2: when IndexedDB cannot open, attaching reports the failure and the workspace keeps no dangling attachment", async ({ page }) => {
  await page.addInitScript(() => { Object.defineProperty(window, "indexedDB", { configurable: true, get: () => undefined }); });
  await page.reload();
  const assignmentId = await page.evaluate(() => JSON.parse(localStorage.getItem("northstar-5-academic-demo-v1")).assignments[0].id);
  await page.goto("/assignments/" + assignmentId);
  await page.locator('.assignment-artifacts input[type="file"]').setInputFiles({ name: "no-db.txt", mimeType: "text/plain", buffer: Buffer.from("x") });
  await expect(page.getByText("IndexedDB is unavailable in this browser.")).toBeVisible();
  await expect(page.locator(".artifact-row").filter({ hasText: "no-db.txt" })).toHaveCount(0);
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem("northstar-5-academic-demo-v1")).artifacts ?? [])).toEqual([]);
});

test("FC-3: while a conflict is open, further changes are preserved as conflicts, never published or adopted", async ({ page }) => {
  const second = await page.context().newPage();
  // Lets the test make this tab miss one event (to create a real conflict) and then receive the next one.
  await second.addInitScript(() => {
    const Real = window.BroadcastChannel;
    window.__dropEvents = false;
    window.__received = 0;
    window.BroadcastChannel = class extends Real {
      set onmessage(handler) { super.onmessage = event => { if (window.__dropEvents) return; window.__received += 1; handler(event); }; }
      get onmessage() { return super.onmessage; }
    };
  });
  await second.goto("/assignments");
  await second.evaluate(() => { window.__dropEvents = true; });
  await page.goto("/assignments");
  await page.getByRole("button", { name: "New assignment" }).click();
  await page.getByLabel("Assignment title").fill("First tab change");
  await page.getByRole("button", { name: "Create assignment" }).click();
  await second.getByRole("button", { name: "New assignment" }).click();
  await second.getByLabel("Assignment title").fill("Competing change");
  await second.getByRole("button", { name: "Create assignment" }).click();
  await expect(second.getByText("Concurrent academic edit preserved")).toBeVisible();

  await second.evaluate(() => { window.__dropEvents = false; });
  await page.getByRole("button", { name: "New assignment" }).click();
  await page.getByLabel("Assignment title").fill("Second change while conflicted");
  await page.getByRole("button", { name: "Create assignment" }).click();
  // While a conflict is open every save is preserved as another conflict (saveAcademicSnapshot), so nothing is
  // overwritten and no event is published; the receiving tab's adoption gate is a second layer behind that.
  await expect(page.getByRole("link", { name: "Second change while conflicted" })).toBeVisible();
  await expect.poll(() => page.evaluate(() => localStorage.getItem("northstar-5-academic-demo-v1").includes("Second change while conflicted"))).toBe(false);
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem("northstar-5-academic-conflicts-v1")).length)).toBeGreaterThanOrEqual(2);
  expect(await second.evaluate(() => window.__received)).toBe(0);
  await expect(second.getByRole("link", { name: "Second change while conflicted" })).toHaveCount(0);
  await expect(second.getByText("Updated with changes saved in another NORTHSTAR tab.")).toBeHidden();
  await expect(second.getByText("Concurrent academic edit preserved")).toBeVisible();
});

test("FC-4: an edit made offline is saved locally and survives an offline reload", async ({ page, context }) => {
  await page.evaluate(async () => { await navigator.serviceWorker.ready; });
  await page.reload();
  await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true);
  await page.goto("/assignments");
  await context.setOffline(true);
  await page.getByRole("button", { name: "New assignment" }).click();
  await page.getByLabel("Assignment title").fill("Written while offline");
  await page.getByRole("button", { name: "Create assignment" }).click();
  await expect(page.getByRole("link", { name: "Written while offline" })).toBeVisible();
  await page.reload();
  await expect(page.getByRole("link", { name: "Written while offline" })).toBeVisible();
  await context.setOffline(false);
});

test("WC-03: the course editor has no progress field and progress is derived from the course's assignments", async ({ page }) => {
  const STORAGE_KEY = "northstar-5-academic-demo-v1";
  await page.getByRole("navigation", { name: "Primary navigation" }).getByRole("link", { name: /^Courses/ }).click();
  await page.getByRole("button", { name: "Add course" }).click();
  const editor = page.locator("form.editor-panel");
  await expect(editor.getByLabel("Course code")).toBeVisible();
  await expect(editor.getByLabel(/progress/i)).toHaveCount(0);
  await expect(editor.locator('input[type="number"]')).toHaveCount(0);
  await editor.getByLabel("Course code").fill("QA 310");
  await editor.getByLabel("Course name").fill("Derived Progress");
  await editor.getByLabel("Instructor").fill("Dr. Northstar");
  await editor.getByRole("button", { name: "Add course" }).click();
  const card = page.locator(".course-card").filter({ hasText: "QA 310" });
  await expect(card).toContainText("0% course progress · 0 assignments");

  // A stored value (kept for compatibility, never migrated) is not shown as progress, and assignments at four
  // completion states give the derived ratio: graded and submitted are closed (2 of 4 = 50%).
  await page.evaluate(key => {
    const snapshot = JSON.parse(localStorage.getItem(key));
    const course = snapshot.courses.find(item => item.code === "QA 310");
    course.progress = 73;
    localStorage.setItem(key, JSON.stringify(snapshot));
  }, STORAGE_KEY);
  await page.reload();
  await expect(page.locator(".course-card").filter({ hasText: "QA 310" })).toContainText("0% course progress · 0 assignments");

  await page.evaluate(key => {
    const snapshot = JSON.parse(localStorage.getItem(key));
    const course = snapshot.courses.find(item => item.code === "QA 310");
    const { status: _v1, personalStatus: _personal, providerState: _provider, ...template } = snapshot.assignments[0];
    const v2 = snapshot.schemaVersion === 2;
    ["graded", "submitted", "in_progress", "not_started"].forEach((status, index) => {
      const state = !v2 ? { status } : status === "graded" || status === "submitted" ? { providerState: { status, source: "demo", observedAt: template.updatedAt } } : { personalStatus: status };
      snapshot.assignments.push({ ...template, id: `wc03-${index}`, courseId: course.id, title: `WC-03 ${status}`, ...state });
    });
    snapshot.revision = (snapshot.revision ?? 0) + 1;
    localStorage.setItem(key, JSON.stringify(snapshot));
  }, STORAGE_KEY);
  await page.reload();
  await expect(page.locator(".course-card").filter({ hasText: "QA 310" })).toContainText("50% course progress · 4 assignments");

  // Editing the course keeps the stored value untouched.
  await page.getByRole("button", { name: "Edit QA 310" }).click();
  await expect(page.locator("form.editor-panel").getByLabel(/progress/i)).toHaveCount(0);
  await page.locator("form.editor-panel").getByLabel("Course name").fill("Derived Progress (renamed)");
  await page.locator("form.editor-panel").getByRole("button", { name: "Save course" }).click();
  await expect(page.locator(".course-card").filter({ hasText: "QA 310" })).toContainText("Derived Progress (renamed)");
  await expect(page.locator(".course-card").filter({ hasText: "QA 310" })).toContainText("50% course progress");
  const stored = await page.evaluate(key => JSON.parse(localStorage.getItem(key)).courses.find(item => item.code === "QA 310").progress, STORAGE_KEY);
  expect(stored).toBe(73);

  await page.locator(".course-card").filter({ hasText: "QA 310" }).getByRole("link", { name: /Open course hub/ }).click();
  await expect(page.locator(".course-detail-progress strong")).toHaveText("50%");
});

test("WC-05: the Gradebook shows Scored while the stored grade status stays graded", async ({ page }) => {
  await page.getByRole("navigation", { name: "Primary navigation" }).getByRole("link", { name: /^Gradebook/ }).click();
  await page.getByRole("button", { name: "Add grade record" }).click();
  await expect(page.getByLabel("Status").locator('option[value="graded"]')).toHaveText("Scored");
  await expect(page.getByLabel("Status").locator("option", { hasText: /^Graded$/ })).toHaveCount(0);
  await page.getByLabel("Grade item title").fill("WC-05 label check");
  await page.getByLabel("Status").selectOption("graded");
  await page.getByLabel("Points possible").fill("10");
  await page.getByLabel("Score earned").fill("9");
  await page.getByRole("button", { name: "Save grade" }).click();
  const row = page.locator(".grade-record").filter({ hasText: "WC-05 label check" });
  await expect(row.locator("small")).toContainText("SCORED");
  await expect(row.locator("small")).not.toContainText("GRADED");
  await expect(row.locator("strong")).toHaveText("9 / 10");
  const stored = await page.evaluate(() => JSON.parse(localStorage.getItem("northstar-5-academic-demo-v1")).gradeItems.find(item => item.title === "WC-05 label check").status);
  expect(stored).toBe("graded");
  await expect(page.locator(".grade-record-list")).not.toContainText("GRADED");

  // Provider-owned assignment states keep their own label.
  await page.getByRole("navigation", { name: "Primary navigation" }).getByRole("link", { name: /^Assignments/ }).click();
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem("northstar-5-academic-demo-v1")).assignments.some(item => (item.status ?? item.providerState?.status) === "graded"))).toBe(true);
  await expect(page.locator("main")).toContainText("Graded");
});

// The product version comes from package.json (5.0.0 in Phase 5.0.0, 5.0.1 in Phase 5.0.1, 5.0.2 since Phase 5.0.2).
const APP_VERSION = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")).version;
const VERSION_PATTERN = APP_VERSION.replaceAll(".", "\\.");

test("preview identity: every screen says the NORTHSTAR version's development preview and names the exact commit", async ({ page }) => {
  const badge = page.locator(".preview-state");
  await expect(badge).toHaveText(new RegExp("^PREVIEW · " + VERSION_PATTERN + " · ([0-9a-f]{7}|unknown)( \\+ LOCAL CHANGES)?$"));
  await expect(page).toHaveTitle(new RegExp("^NORTHSTAR " + VERSION_PATTERN + " · Preview ([0-9a-f]{7}|unknown)$"));
  const short = (await badge.textContent()).split(" · ")[2].slice(0, 7);
  for (const name of [/^Assignments/, /^Courses/, /^Gradebook/]) {
    await page.getByRole("navigation", { name: "Primary navigation" }).getByRole("link", { name }).click();
    await expect(badge).toBeVisible();
  }
  await page.goto("/settings");
  const panel = page.locator(".build-panel");
  await expect(panel).toContainText("NORTHSTAR " + APP_VERSION + " · Development preview");
  await expect(panel).toContainText("Development preview — not production");
  const commit = await panel.locator("dt", { hasText: "Commit" }).locator("xpath=following-sibling::dd[1]").textContent();
  expect(commit).toMatch(/^([0-9a-f]{40}|unknown)$/);
  if (commit !== "unknown") expect(commit.slice(0, 7)).toBe(short);
  // When the suite is given the expected commit (qualify.sh and CI do), the build must name exactly that commit.
  if (process.env.NORTHSTAR_EXPECT_COMMIT) expect(commit).toBe(process.env.NORTHSTAR_EXPECT_COMMIT);
});
