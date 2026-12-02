import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { test, expect } from "@playwright/test";
import { readFileSync } from "node:fs";

// The application version (single source: apps/web/package.json; docs/VERSIONING-POLICY.md). Backups and archives must
// name exactly this version, never an older one.
const APP_VERSION = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")).version;

// Phase 5.0.2 journeys (J59–J69): assignment states, the O-2 saved-data upgrade, and the workspace archive.
// The owner authorized the upgrade (D-502-01, 2026-12-02): a normal build has the gate open, so the @o2 journeys run on
// the default and CSP builds. J59 runs on the verification build made with NORTHSTAR_O2_GATE=closed, which proves the
// protections of a build that may not upgrade. Every journey uses a disposable browser profile.
const KEY = "northstar-5-academic-demo-v1";
const PREMIGRATION = "northstar-5-academic-premigration-v1";
const JOURNAL = "northstar-5-archive-restore-journal-v1";
const ARTIFACT_DB = "northstar-5-assignment-artifacts";
const BFF = "/api/northstar/v1";
const sha = buffer => createHash("sha256").update(buffer).digest("hex");

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    if (sessionStorage.getItem("northstar-e2e-clean") !== "1") {
      localStorage.clear();
      sessionStorage.setItem("northstar-e2e-clean", "1");
    }
  });
  await page.goto("/");
});

const stored = page => page.evaluate(key => JSON.parse(localStorage.getItem(key) ?? "null"), KEY);
/** The build's O-2 gate mode, exposed by App.tsx on <html data-o2-gate>. */
const gateMode = async page => { await page.waitForFunction(() => Boolean(document.documentElement.dataset.o2Gate)); return page.evaluate(() => document.documentElement.dataset.o2Gate); };
const gateOpen = async page => ["owner-authorized", "qualification-build"].includes(await gateMode(page));

async function storedFiles(page) {
  return page.evaluate(async dbName => {
    const database = await new Promise((resolve, reject) => { const request = indexedDB.open(dbName, 1); request.onupgradeneeded = () => request.result.createObjectStore("files", { keyPath: "id" }); request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error); });
    const records = await new Promise((resolve, reject) => { const request = database.transaction("files").objectStore("files").getAll(); request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error); });
    const out = [];
    for (const record of records) out.push({ id: record.id, fileName: record.fileName, bytes: Array.from(new Uint8Array(await record.blob.arrayBuffer())) });
    database.close();
    return out.sort((a, b) => a.id.localeCompare(b.id));
  }, ARTIFACT_DB);
}

async function attach(page, fileName, text) {
  const id = (await stored(page)).assignments.find(item => item.source === "demo" && item.status !== "submitted" && item.status !== "graded" && !item.providerState).id;
  await page.goto("/assignments/" + id);
  await page.locator('.assignment-artifacts input[type="file"]').setInputFiles({ name: fileName, mimeType: "text/plain", buffer: Buffer.from(text) });
  await expect(page.locator(".artifact-row").filter({ hasText: fileName })).toBeVisible();
  return id;
}

async function openSettings(page) {
  await page.goto("/settings");
  await expect(page.getByRole("heading", { name: /Settings/ })).toBeVisible();
}

test("J59 gate closed: the saved workspace stays version 1; v2-only choices are unavailable and say why", async ({ page }) => {
  test.skip(await gateOpen(page), "The gate is open in this build (owner-authorized); J59 runs on the NORTHSTAR_O2_GATE=closed verification build.");
  const before = await stored(page);
  expect(before.schemaVersion).toBe(1);
  const local = before.assignments.find(item => item.status === "not_started");
  await page.goto("/assignments");
  const select = page.getByLabel("Update personal status for " + local.title);
  await expect(select.locator("option", { hasText: "Completed (marked by you) — after the data upgrade" })).toBeDisabled();
  await select.selectOption("in_progress");
  await expect(page.locator(".assignment-row", { hasText: local.title }).locator(".status-pill.status-in_progress")).toBeVisible();
  await page.getByRole("button", { name: "New assignment" }).click();
  await expect(page.getByLabel("Your target date (personal)")).toBeDisabled();
  await page.getByRole("button", { name: "Close editor" }).click();
  // Stored text: still v1, the 5.0.1 shape (one status field), and no pre-upgrade copy was made.
  const after = await stored(page);
  expect(after.schemaVersion).toBe(1);
  expect(after.assignments.find(item => item.id === local.id).status).toBe("in_progress");
  expect(await page.evaluate(key => localStorage.getItem(key), PREMIGRATION)).toBeNull();
  await openSettings(page);
  const panel = page.locator(".data-upgrade-panel");
  await expect(panel).toContainText("Version 1 (readable by NORTHSTAR 5.0.1 and earlier)");
  await expect(panel).toContainText(await gateMode(page) === "verification-closed" ? "Switched off in this verification build" : "Not enabled: waiting for the owner's written authorization (O-2)");
});

test("J60 personal Completed on a Canvas assignment never reads as submitted and survives a refresh", async ({ page }) => {
  await page.request.post(BFF + "/simulated/scenario", { headers: { "x-northstar-bff": "1", "content-type": "application/json" }, data: { scenario: "baseline" } });
  await page.goto("/integrations/canvas");
  await page.getByRole("button", { name: "Connect Simulated provider" }).click();
  await expect(page.locator(".sync-indicator")).toContainText("Synced", { timeout: 30_000 });
  await page.goto("/assignments");
  const title = "Lab Report 3: Enzyme Kinetics";
  await page.goto(await page.getByRole("link", { name: title }).getAttribute("href"));
  await expect(page.getByRole("heading", { name: new RegExp(title) })).toBeVisible();
  const plan = page.getByRole("form", { name: "Your personal plan" });
  await plan.getByLabel("Planning status").selectOption("completed");
  await plan.getByRole("button", { name: "Save personal plan" }).click();
  await expect(plan.locator("[role=status]")).toBeVisible();
  // The official record still says what Canvas says.
  await expect(page.locator(".provider-panel")).toContainText("Not submitted");
  await page.goto("/assignments");
  const row = page.locator(".assignment-row", { hasText: title });
  await expect(row.locator(".personal-state")).toHaveText("Completed by you");
  await expect(row.locator(".state-note")).toHaveText("Not confirmed as submitted");
  await expect(row.locator(".status-pill.status-submitted, .status-pill.status-graded")).toHaveCount(0);
  await page.getByLabel("Filter by personal status").selectOption("completed");
  await expect(page.locator(".assignment-row")).toHaveCount(1);
  await page.getByLabel("Filter by official status").selectOption("submitted");
  await expect(page.locator(".assignment-row")).toHaveCount(0);
  // A provider refresh never overwrites the personal state.
  await page.goto("/integrations/canvas");
  await page.getByRole("button", { name: /Refresh now/ }).click();
  await expect(page.getByRole("button", { name: /Refresh now/ })).toBeEnabled({ timeout: 30_000 });
  await page.goto("/");
  await expect(page.locator(".stat", { hasText: "SUBMITTED / GRADED" })).toContainText("completed by you · not confirmed as submitted");
  await page.goto("/assignments");
  await expect(page.locator(".assignment-row", { hasText: title }).locator(".personal-state")).toHaveText("Completed by you");
});

test("J61 workspace archive: attachment bytes survive a reset and come back byte for byte from the archive", async ({ page }) => {
  const text = "Attachment bytes é😀 " + "x".repeat(5000);
  const assignmentId = await attach(page, "archive-me.txt", text);
  const filesBefore = await storedFiles(page);
  expect(filesBefore).toHaveLength(1);
  await openSettings(page);
  const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Download archive" }).click()]);
  expect(download.suggestedFilename()).toMatch(/^northstar-workspace-.*\.zip$/);
  const archive = await readFile(await download.path());
  expect(archive.subarray(0, 4)).toEqual(Buffer.from([0x50, 0x4b, 0x03, 0x04]));
  // The archive manifest and README name the application version (entries are stored uncompressed).
  expect(archive.includes('"appVersion": "' + APP_VERSION + '"')).toBe(true);
  expect(archive.includes("by NORTHSTAR " + APP_VERSION + ".")).toBe(true);
  await expect(page.locator(".workspace-archive-panel [role=status]")).toContainText("1 attachment file");
  // Reset replaces the workspace; the attachment's bytes are released (nothing else uses them).
  page.once("dialog", dialog => dialog.accept());
  await page.getByRole("button", { name: "Reset demo workspace" }).click();
  await expect.poll(() => storedFiles(page)).toEqual([]);
  // Restore: checked first, confirmed, then the workspace and the bytes return.
  await page.locator('.workspace-archive-panel input[type="file"]').setInputFiles({ name: "archive.zip", mimeType: "application/zip", buffer: archive });
  await expect(page.getByRole("group", { name: "Confirm archive restore" })).toContainText("1 attachment file");
  await page.getByRole("button", { name: "Restore this archive" }).click();
  await expect(page.locator(".workspace-archive-panel [role=status]")).toContainText("Archive restored");
  expect(await storedFiles(page)).toEqual(filesBefore);
  expect(Buffer.from(filesBefore[0].bytes).toString()).toBe(text);
  expect(await page.evaluate(key => localStorage.getItem(key), JOURNAL)).toBeNull();
  await page.goto("/assignments/" + assignmentId);
  await expect(page.locator(".artifact-row").filter({ hasText: "archive-me.txt" })).toBeVisible();
  const [fileDownload] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Download archive-me.txt" }).click()]);
  expect(sha(await readFile(await fileDownload.path()))).toBe(sha(Buffer.from(text)));
});

test("J62 a damaged archive is refused and nothing changes", async ({ page }) => {
  await attach(page, "keep.txt", "original bytes");
  await openSettings(page);
  const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Download archive" }).click()]);
  const archive = Buffer.from(await readFile(await download.path()));
  const at = archive.indexOf(Buffer.from("original bytes"));
  expect(at).toBeGreaterThan(0);
  archive[at] = "O".charCodeAt(0);
  const workspaceBefore = await page.evaluate(key => localStorage.getItem(key), KEY);
  const filesBefore = await storedFiles(page);
  await page.locator('.workspace-archive-panel input[type="file"]').setInputFiles({ name: "damaged.zip", mimeType: "application/zip", buffer: archive });
  await expect(page.locator(".workspace-archive-panel [role=status]")).toContainText("was not restored");
  await expect(page.getByRole("button", { name: "Restore this archive" })).toHaveCount(0);
  expect(await page.evaluate(key => localStorage.getItem(key), KEY)).toBe(workspaceBefore);
  expect(await storedFiles(page)).toEqual(filesBefore);
});

test("J63 an interrupted restore is reported at the next start; copied files are removed only after confirmation", async ({ page }) => {
  // State a tab closed mid-restore leaves: a journal and a copied file the (unchanged) workspace does not use.
  await page.evaluate(async ({ dbName, key }) => {
    const database = await new Promise((resolve, reject) => { const request = indexedDB.open(dbName, 1); request.onupgradeneeded = () => request.result.createObjectStore("files", { keyPath: "id" }); request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error); });
    await new Promise((resolve, reject) => { const tx = database.transaction("files", "readwrite"); tx.objectStore("files").put({ id: "artifact-copied", blob: new Blob(["copied"]), fileName: "copied.txt", mimeType: "text/plain", sizeBytes: 6, addedAt: "2026-11-01T00:00:00.000Z" }); tx.oncomplete = resolve; tx.onerror = () => reject(tx.error); });
    database.close();
    localStorage.setItem(key, JSON.stringify({ id: "restore-x", startedAt: "2026-12-01T10:00:00.000Z", phase: "saving-workspace", addedIds: ["artifact-copied"], previousIds: [], expected: "not-this-workspace" }));
  }, { dbName: ARTIFACT_DB, key: JOURNAL });
  await page.reload();
  const notice = page.getByRole("alert").filter({ hasText: "An archive restore was interrupted" });
  await expect(notice).toContainText("Your workspace was not changed. 1 attachment file(s) copied from the archive are not used by it.");
  page.once("dialog", dialog => dialog.dismiss());
  await notice.getByRole("button", { name: "Remove copied files" }).click();
  expect((await storedFiles(page)).map(file => file.id)).toEqual(["artifact-copied"]);
  page.once("dialog", dialog => dialog.accept());
  await notice.getByRole("button", { name: "Remove copied files" }).click();
  await expect(notice).toHaveCount(0);
  await expect.poll(async () => (await storedFiles(page)).length).toBe(0);
  expect(await page.evaluate(key => localStorage.getItem(key), JOURNAL)).toBeNull();
});

test("J64 regression D-502-D1: the JSON backup exports while Canvas is connected", async ({ page }) => {
  await page.request.post(BFF + "/simulated/scenario", { headers: { "x-northstar-bff": "1", "content-type": "application/json" }, data: { scenario: "baseline" } });
  await page.goto("/integrations/canvas");
  await page.getByRole("button", { name: "Connect Simulated provider" }).click();
  await expect(page.locator(".sync-indicator")).toContainText("Synced", { timeout: 30_000 });
  await openSettings(page);
  const [download] = await Promise.all([page.waitForEvent("download"), page.locator(".settings-panel", { hasText: "Export your academic workspace" }).getByRole("button", { name: "Export backup" }).click()]);
  const backup = JSON.parse(await readFile(await download.path(), "utf8"));
  expect(backup.format).toBe("northstar-academic-backup");
  expect(backup.appVersion).toBe(APP_VERSION);
  // The backup holds the local workspace only: official Canvas records stay in the provider store.
  expect(backup.snapshot.assignments.some(item => item.source === "canvas")).toBe(false);
});

test("J65 planning groups and the calendar keep finished work visible but apart", async ({ page }) => {
  await page.goto("/assignments");
  const finished = page.getByRole("region", { name: "Finished for planning" });
  await expect(finished.locator(".assignment-row")).toHaveCount(3);
  await expect(finished.locator(".status-pill.status-graded")).toHaveCount(2);
  await expect(page.getByRole("region", { name: "Needs attention" })).toBeVisible();
  await page.getByRole("button", { name: "List" }).click();
  await expect(page.locator(".assignment-group")).toHaveCount(0);
  await page.goto("/calendar?view=agenda");
  await expect(page.locator(".calendar-item-finished").first()).toBeVisible();
  await expect(page.locator(".calendar-item-finished").first()).toContainText("(demo data) ✓");
});

// ------------------------------------------------------------------------------------------------------------------
// @o2 journeys: any build whose gate is open (since D-502-01 the default and CSP builds). T-M14, T-M15 IndexedDB part,
// rollback, and the no-room-for-a-copy path. They prove the upgrade in a real browser in a disposable profile; they never
// run against an owner's data.
// ------------------------------------------------------------------------------------------------------------------

async function seedV1WithFile(page) {
  // A v1 workspace exactly as 5.0.1 stored it, plus attachment bytes. The open app does not write on its own (an
  // unchanged workspace is never saved), and the next navigation loads this text.
  return page.evaluate(async ({ key, dbName }) => {
    const v1 = {
      schemaVersion: 1, revision: 7,
      term: { id: "term-fall-2026", name: "Fall 2026", startsAt: "2026-08-24T00:00:00", endsAt: "2026-12-18T23:59:59" },
      courses: [{ id: "eng-204", code: "ENG 204", name: "Academic Writing", instructor: "Dr. Morgan", termId: "term-fall-2026", source: "demo", color: "blue", progress: 82 }],
      assignments: [
        { id: "a-1", courseId: "eng-204", title: "Upgrade essay", description: "", dueAt: "2026-12-20T23:59:00.000Z", pointsPossible: 50, status: "in_progress", priority: "high", estimatedMinutes: 60, personalNotes: "", source: "northstar", updatedAt: "2026-11-20T10:00:00.000Z" },
        { id: "a-2", courseId: "eng-204", title: "Graded reflection", description: "", dueAt: "2026-11-10T23:59:00.000Z", pointsPossible: 15, status: "graded", priority: "normal", estimatedMinutes: 20, personalNotes: "", source: "demo", updatedAt: "2026-11-11T10:00:00.000Z" },
      ],
      resources: [], studyCards: [], writingDrafts: [{ id: "d-1", title: "Draft", body: "Text", assignmentId: "a-1", revision: 2, savedAt: "2026-11-21T10:00:00.000Z", source: "northstar" }],
      events: [], gradeItems: [],
      artifacts: [{ id: "artifact-v1", assignmentId: "a-1", fileName: "evidence.txt", mimeType: "text/plain", sizeBytes: 14, addedAt: "2026-11-20T10:05:00.000Z", source: "northstar" }],
    };
    const text = JSON.stringify(v1);
    localStorage.setItem(key, text);
    const database = await new Promise((resolve, reject) => { const request = indexedDB.open(dbName, 1); request.onupgradeneeded = () => request.result.createObjectStore("files", { keyPath: "id" }); request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error); });
    await new Promise((resolve, reject) => { const tx = database.transaction("files", "readwrite"); tx.objectStore("files").put({ id: "artifact-v1", blob: new Blob(["evidence bytes"], { type: "text/plain" }), fileName: "evidence.txt", mimeType: "text/plain", sizeBytes: 14, addedAt: "2026-11-20T10:05:00.000Z" }); tx.oncomplete = resolve; tx.onerror = () => reject(tx.error); });
    database.close();
    return text;
  }, { key: KEY, dbName: ARTIFACT_DB });
}

test("J66 @o2 T-M14/T-M15: v1 data opens unchanged, the first change upgrades archive-first, attachments untouched, rollback restores the exact original", async ({ page }) => {
  test.skip(!(await gateOpen(page)), "Needs a build whose O-2 gate is open (this is the closed verification build).");
  const original = await seedV1WithFile(page);
  const filesBefore = await storedFiles(page);
  await page.goto("/assignments");
  await expect(page.getByRole("link", { name: "Upgrade essay" })).toBeVisible();
  // T-M5 in the browser: opening converts in memory only.
  expect(await page.evaluate(key => localStorage.getItem(key), KEY)).toBe(original);
  expect(await page.evaluate(key => localStorage.getItem(key), PREMIGRATION)).toBeNull();
  // First change: personal Completed (v2 only).
  await page.getByLabel("Update personal status for Upgrade essay").selectOption("completed");
  await expect(page.getByRole("status").filter({ hasText: "Your saved data now uses the new format" })).toBeVisible();
  const upgraded = await stored(page);
  expect(upgraded.schemaVersion).toBe(2);
  expect(upgraded.assignments.find(item => item.id === "a-1")).toMatchObject({ personalStatus: "completed" });
  expect(upgraded.assignments.find(item => item.id === "a-1").status).toBeUndefined();
  expect(upgraded.assignments.find(item => item.id === "a-2")).toMatchObject({ providerState: { status: "graded", source: "demo" } });
  expect(upgraded.writingDrafts[0].updatedAt).toBe(upgraded.writingDrafts[0].savedAt);
  const copies = await page.evaluate(key => JSON.parse(localStorage.getItem(key)), PREMIGRATION);
  expect(copies).toHaveLength(1);
  expect(copies[0].raw).toBe(original);
  // T-M15: the attachment's bytes are exactly as before, and it still downloads.
  expect(await storedFiles(page)).toEqual(filesBefore);
  // The original can be downloaded from the notice (BR-3, dismissible).
  const [originalDownload] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Download original" }).click()]);
  expect(await readFile(await originalDownload.path(), "utf8")).toBe(original);
  await page.getByRole("button", { name: "Dismiss" }).click();
  // Reload: v2 is read back and the personal Completed state persists.
  await page.reload();
  await expect(page.locator(".assignment-row", { hasText: "Upgrade essay" }).locator(".personal-state")).toHaveText("Completed by you");
  // Settings: format, the original copy, the explicit older-version export with its loss stated, and rollback.
  await openSettings(page);
  const panel = page.locator(".data-upgrade-panel");
  await expect(panel).toContainText("Version 2");
  await expect(panel).toContainText(await gateMode(page) === "owner-authorized" ? "Authorized by the owner (Owner decision D-502-01, 2026-12-02" : "Enabled in this qualification build only");
  const [v1Export] = await Promise.all([page.waitForEvent("download"), panel.getByRole("button", { name: "Export for an older NORTHSTAR" }).click()]);
  const v1Backup = JSON.parse(await readFile(await v1Export.path(), "utf8"));
  expect(v1Backup.version).toBe(1);
  expect(v1Backup.snapshot.assignments.find(item => item.id === "a-1").status).toBe("in_progress");
  await expect(panel.locator("[role=status]")).toContainText("“Completed (marked by you)” is shown as In progress");
  page.once("dialog", dialog => dialog.accept());
  await panel.getByRole("button", { name: "Restore original copy" }).click();
  await expect(panel.locator("[role=status]")).toContainText("Original data restored");
  expect(await page.evaluate(key => localStorage.getItem(key), KEY)).toBe(original);
  expect(await storedFiles(page)).toEqual(filesBefore);
});

test("J67 @o2 a stored workspace from a newer, unknown schema version shows the recovery banner and is never overwritten", async ({ page }) => {
  test.skip(!(await gateOpen(page)), "Needs a build whose O-2 gate is open (this is the closed verification build).");
  const future = JSON.stringify({ schemaVersion: 3, revision: 1, note: "from a newer build" });
  await page.evaluate(([key, value]) => localStorage.setItem(key, value), [KEY, future]);
  await page.reload();
  await expect(page.getByText("Your saved academic data could not be loaded")).toBeVisible();
  await page.goto("/assignments");
  expect(await page.evaluate(key => localStorage.getItem(key), KEY)).toBe(future);
  expect(await page.evaluate(key => localStorage.getItem(key), PREMIGRATION)).toBeNull();
});

test("J68 work destinations: Google document from the instructions, external tool through Canvas, writing to the Canvas page", async ({ page }) => {
  await page.request.post(BFF + "/simulated/scenario", { headers: { "x-northstar-bff": "1", "content-type": "application/json" }, data: { scenario: "baseline" } });
  await page.goto("/integrations/canvas");
  await page.getByRole("button", { name: "Connect Simulated provider" }).click();
  await expect(page.locator(".sync-indicator")).toContainText("Synced", { timeout: 30_000 });
  const destination = async title => {
    await page.goto("/assignments");
    await page.goto(await page.getByRole("link", { name: title }).getAttribute("href"));
    return page.getByLabel("Where to do this work");
  };
  const timeline = await destination("Timeline Draft");
  await expect(timeline.getByRole("link", { name: "Open the Google document" })).toHaveAttribute("href", "https://docs.google.com/document/d/simulated-timeline-template/edit");
  await expect(timeline.getByRole("link", { name: /^Open in Simulated provider/ })).toHaveAttribute("href", /\/assignments\/1000000000000000305$/);
  const tool = await destination("Midterm Project Proposal");
  await expect(tool.getByRole("link", { name: "Open the course's external tool" })).toHaveAttribute("href", /\/assignments\/1000000000000000204$/);
  await expect(tool).toContainText("does not launch tools or submit for you");
  const writing = await destination("Reading Response: Chapter 9");
  await expect(writing.getByRole("link", { name: "Open in Simulated provider to complete and turn in" })).toHaveAttribute("href", /\/assignments\/1000000000000000203$/);
  const quiz = await destination("Quiz 4: Membranes");
  await expect(quiz.getByRole("link", { name: "Open the quiz in Simulated provider" })).toBeVisible();
});

test("J69 @o2 spec 5.2.2: no room for the in-browser copy — nothing is upgraded until the user downloads the exact original and confirms", async ({ page }) => {
  test.skip(!(await gateOpen(page)), "Needs a build whose O-2 gate is open (this is the closed verification build).");
  const original = await seedV1WithFile(page);
  await page.goto("/assignments");
  await expect(page.getByRole("link", { name: "Upgrade essay" })).toBeVisible();
  // Fill browser storage so the copy cannot be stored, leaving room only for the slightly larger v2 text.
  await page.evaluate(size => {
    const chunk = "x".repeat(256 * 1024);
    let index = 0;
    try { for (;;) { localStorage.setItem("e2e-filler-" + index, chunk); index += 1; } } catch { /* full */ }
    let small = 0;
    try { for (;;) { localStorage.setItem("e2e-small-" + small, "y".repeat(1024)); small += 1; } } catch { /* full */ }
    for (let k = 0; k < Math.ceil(size / 1024 / 2); k += 1) localStorage.removeItem("e2e-small-" + k);
  }, original.length);
  await page.getByLabel("Update personal status for Upgrade essay").selectOption("completed");
  const alert = page.getByRole("alert").filter({ hasText: "The saved-data upgrade could not finish (archive-failed)" });
  await expect(alert).toBeVisible();
  expect(await page.evaluate(key => localStorage.getItem(key), KEY)).toBe(original);
  expect(await page.evaluate(key => localStorage.getItem(key), PREMIGRATION)).toBeNull();
  // Declining the confirmation changes nothing (the original is still downloaded for the user).
  page.once("dialog", dialog => dialog.dismiss());
  const [first] = await Promise.all([page.waitForEvent("download"), alert.getByRole("button", { name: "Download original and upgrade" }).click()]);
  expect(await readFile(await first.path(), "utf8")).toBe(original);
  expect(await page.evaluate(key => localStorage.getItem(key), KEY)).toBe(original);
  // Confirming after the download upgrades; the change that needed v2 is then saved.
  page.once("dialog", dialog => dialog.accept());
  await Promise.all([page.waitForEvent("download"), alert.getByRole("button", { name: "Download original and upgrade" }).click()]);
  await expect(page.getByRole("status").filter({ hasText: "The original was saved as the download you confirmed" })).toBeVisible();
  const upgraded = await stored(page);
  expect(upgraded.schemaVersion).toBe(2);
  expect(upgraded.assignments.find(item => item.id === "a-1").personalStatus).toBe("completed");
  expect(await page.evaluate(key => localStorage.getItem(key), PREMIGRATION)).toBeNull();
  await page.evaluate(() => { for (const key of Object.keys(localStorage)) if (key.startsWith("e2e-")) localStorage.removeItem(key); });
});
