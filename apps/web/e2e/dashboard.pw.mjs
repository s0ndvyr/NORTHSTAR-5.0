import { test, expect } from "@playwright/test";
import { readFileSync } from "node:fs";

import { findSmallTargets, measureContrast, sampleGradientContrast } from "./contrast-shared.mjs";

// The application version comes from package.json (one source; docs/VERSIONING-POLICY.md).
const APP_VERSION = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")).version;

// Phase 5.0.4 Dashboard Studio journeys J78–J86. Local demo workspace only (no provider). They exercise the real build:
// layout editing by pointer, keyboard and buttons, the widget library, saved layouts, modes, persistence and recovery,
// iPad viewports and accessibility while customizing. Physical iPad, Apple Pencil and VoiceOver review remain manual.
const DASHBOARD_KEY = "northstar-5-dashboard-v1";
const UNREADABLE_KEY = "northstar-5-dashboard-unreadable-v1";
const INTERACTIVE = /^\s*- (button|link|textbox|combobox|checkbox|radio|spinbutton|slider|switch|tab|menuitem|searchbox)(\s*\[[^\]]*\])?:?\s*$/;

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    if (sessionStorage.getItem("northstar-e2e-clean") !== "1") { localStorage.clear(); sessionStorage.setItem("northstar-e2e-clean", "1"); }
  });
  await page.goto("/");
  await expect(page.locator(".dash-card").first()).toBeVisible();
});

const titles = page => page.locator(".dash-card h2").allTextContents();
const card = (page, title) => page.locator(".dash-card", { has: page.getByRole("heading", { name: title, exact: true }) });
const stored = page => page.evaluate(key => JSON.parse(localStorage.getItem(key) ?? "null"), DASHBOARD_KEY);
async function customize(page) {
  await page.getByRole("button", { name: "Customize" }).click();
  await expect(page.getByRole("heading", { name: "Customize your dashboard" })).toBeVisible();
}
async function waitSaved(page) { await expect(page.locator(".dash-save")).toHaveText(/^Saved/); }
async function removeWidget(page, title) {
  await page.getByRole("button", { name: "Remove " + title, exact: true }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Remove" }).click();
  await expect(card(page, title)).toHaveCount(0);
}

test("J78 the dashboard shows live workspace data with its source, three modes, and the preview identity", async ({ page }) => {
  await expect(page.getByRole("heading", { level: 1, name: /^Good (morning|afternoon|evening)!$/ })).toBeVisible();
  await expect(page.locator(".brand small")).toHaveText(APP_VERSION + " • Preview");
  const modes = page.getByRole("group", { name: "Dashboard mode" });
  await expect(modes.getByRole("button")).toHaveText(["Normal", "Study", "Exam Prep"]);
  await expect(modes.getByRole("button", { name: "Normal" })).toHaveAttribute("aria-pressed", "true");
  // Data comes from the live workspace (not a copy in the layout) and says where it comes from.
  await expect(card(page, "Priority Queue")).toContainText("Module 6 knowledge check");
  await expect(card(page, "Upcoming Schedule").locator(".dash-src").first()).toHaveText("Demo");
  await expect(page.locator(".stat", { hasText: "SUBMITTED / GRADED" })).toBeVisible();
  await expect(page.locator(".dash-fresh")).toHaveText("Canvas not connected");
  await expect(page.getByText(/Local demo workspace · no Canvas connection/)).toBeVisible();
  // Nothing is stored until the student changes something; the status says so.
  expect(await stored(page)).toBeNull();
  await customize(page);
  await expect(page.locator(".dash-save")).toContainText("Starting layout · saved on your first change");
  // The layout holds presentation settings only: no academic record is copied into it.
  await page.getByRole("button", { name: "Move Today earlier" }).click();
  await waitSaved(page);
  const text = JSON.stringify(await stored(page));
  expect(text).not.toContain("Module 6 knowledge check");
  expect(text).not.toContain("assignments");
  // Live data: a change in Assignments shows on the dashboard without editing the layout.
  await page.getByRole("button", { name: "Done" }).first().click();
  await page.goto("/assignments");
  await page.getByLabel("Update personal status for Module 6 knowledge check").selectOption("in_progress");
  await page.goto("/");
  await expect(card(page, "Priority Queue").locator(".dash-row", { hasText: "Module 6 knowledge check" })).toContainText("In progress");
});

test("J79 widget library: search, categories, previews, sizes and data sources; several independently configured instances", async ({ page }) => {
  await customize(page);
  const library = page.locator(".dash-library");
  await page.getByRole("button", { name: "Time", exact: true }).click();
  await expect(library.locator(".dash-lib-card b")).toHaveText(["Countdown", "Milestones", "Today"]);
  await page.getByRole("button", { name: "All", exact: true }).click();
  await page.getByLabel("Search widgets").fill("exam");
  await expect(library.locator(".dash-lib-card", { hasText: "Exam Readiness" })).toContainText("Data: Calendar exams");
  await page.getByLabel("Search widgets").fill("zzz-no-widget");
  await expect(library).toContainText("No widgets match");
  await page.getByLabel("Search widgets").fill("note");
  const noteCard = library.locator(".dash-lib-card", { hasText: "Note" }).first();
  await expect(noteCard.locator(".dash-preview")).toBeVisible();
  await noteCard.getByLabel("Size for Note").selectOption("small");
  await page.getByRole("button", { name: "Add Note" }).click();
  await page.getByRole("button", { name: "Add Note" }).click();
  // Two instances of the same widget, each configured on its own.
  const notes = page.locator(".dash-card", { has: page.getByRole("heading", { name: "Note", exact: true }) });
  await expect(notes).toHaveCount(2);
  await expect(notes.first()).toHaveClass(/size-small/);
  await notes.first().getByRole("button", { name: "Settings for Note" }).click();
  const sheet = page.getByRole("dialog");
  await sheet.getByLabel("Title", { exact: true }).fill("Lab notes");
  await sheet.getByLabel("Text", { exact: true }).fill("Bring goggles");
  await sheet.getByRole("button", { name: "Save settings" }).click();
  await notes.last().getByRole("button", { name: "Settings for Note" }).click();
  await page.getByRole("dialog").getByLabel("Text", { exact: true }).fill("Essay outline");
  await page.getByRole("dialog").getByRole("button", { name: "Save settings" }).click();
  await expect(card(page, "Lab notes")).toContainText("Bring goggles");
  await expect(card(page, "Note")).toContainText("Essay outline");
  // A single-instance widget cannot be added twice.
  await page.getByLabel("Search widgets").fill("mini calendar");
  await expect(page.getByRole("button", { name: "Add Mini Calendar" })).toBeDisabled();
  await expect(page.getByRole("button", { name: "Add Mini Calendar" })).toHaveText("On this layout");
  // A personal checklist: items edited in settings, ticked off outside editing, kept after reload.
  await page.getByLabel("Search widgets").fill("checklist");
  await page.getByRole("button", { name: "Add Personal Checklist" }).click();
  await card(page, "My checklist").getByRole("button", { name: "Settings for My checklist" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "Add item" }).click();
  await dialog.getByRole("textbox", { name: "Item 1", exact: true }).fill("Read chapter 4");
  await dialog.getByRole("button", { name: "Add item" }).click();
  await dialog.getByRole("textbox", { name: "Item 2", exact: true }).fill("Email lab partner");
  await dialog.getByRole("button", { name: "Save settings" }).click();
  await page.getByRole("button", { name: "Done" }).first().click();
  await card(page, "My checklist").getByRole("checkbox", { name: "Read chapter 4" }).click();
  await expect(card(page, "My checklist")).toContainText("1 of 2 done");
  await page.reload();
  await expect(card(page, "My checklist").getByRole("checkbox", { name: "Read chapter 4" })).toHaveAttribute("aria-checked", "true");
  await expect(card(page, "Lab notes")).toContainText("Bring goggles");
});

test("J80 move and resize by pointer, keyboard and buttons; unsupported sizes are never offered; the arrangement persists", async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 1024 });
  await customize(page);
  const start = await titles(page);
  // Buttons.
  await page.getByRole("button", { name: "Move Today earlier" }).click();
  let now = await titles(page);
  expect(now.indexOf("Today")).toBe(start.indexOf("Today") - 1);
  // Keyboard on the handle; focus stays with the widget.
  await page.getByRole("button", { name: /^Move Today, position/ }).focus();
  await page.keyboard.press("ArrowLeft");
  now = await titles(page);
  expect(now.indexOf("Today")).toBe(start.indexOf("Today") - 2);
  await expect(page.getByRole("button", { name: /^Move Today, position/ })).toBeFocused();
  // Pointer drag (mouse here; touch and Apple Pencil use the same pointer path): first widget onto the third.
  await page.locator("main").evaluate(element => element.scrollTo(0, 0));
  const first = now[0];
  const grip = await page.getByRole("button", { name: new RegExp("^Move " + first + ", position 1 ") }).boundingBox();
  const target = await page.locator(".dash-card").nth(2).boundingBox();
  await page.mouse.move(grip.x + grip.width / 2, grip.y + grip.height / 2);
  await page.mouse.down();
  await page.mouse.move(grip.x + 4, grip.y + 3); // below the drag threshold: a tap, not a drag
  await page.mouse.move(target.x + target.width / 2, target.y + target.height / 2, { steps: 12 });
  await page.mouse.up();
  await expect.poll(async () => (await titles(page)).indexOf(first)).toBe(2);
  // Size menu lists only the sizes this widget supports.
  await expect(page.getByLabel("Size of Today").locator("option")).toHaveText(["Small", "Medium"]);
  await page.getByLabel("Size of Today").selectOption("medium");
  await expect(card(page, "Today")).toHaveClass(/size-medium/);
  // Resize handle: drag down to grow a wide widget into a large one.
  const status = card(page, "Coursework Status");
  await status.scrollIntoViewIfNeeded();
  const handle = await status.locator(".dash-resize").boundingBox();
  await page.mouse.move(handle.x + 6, handle.y + 6);
  await page.mouse.down();
  await page.mouse.move(handle.x + 6, handle.y + 140, { steps: 10 });
  await page.mouse.up();
  await expect(status).toHaveClass(/size-large/);
  await waitSaved(page);
  const arranged = await titles(page);
  await page.reload();
  await expect(page.locator(".dash-card").first()).toBeVisible();
  expect(await titles(page)).toEqual(arranged);
  await expect(card(page, "Today")).toHaveClass(/size-medium/);
  await expect(card(page, "Coursework Status")).toHaveClass(/size-large/);
});

test("J81 remove with confirmation, undo and redo; widget contents cannot be activated while customizing", async ({ page }) => {
  await customize(page);
  // Contents are inert while editing: a link inside a widget does not navigate.
  await expect(card(page, "Quick Links").locator(".dash-body")).toHaveJSProperty("inert", true);
  await card(page, "Quick Links").getByRole("link", { name: /Calendar/ }).click({ force: true }).catch(() => {});
  await expect(page).toHaveURL(/\/$/);
  await page.getByRole("button", { name: "Remove Reminders", exact: true }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Keep" }).click();
  await expect(card(page, "Reminders")).toHaveCount(1);
  await removeWidget(page, "Reminders");
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(card(page, "Reminders")).toHaveCount(1);
  await page.getByRole("button", { name: "Redo" }).click();
  await expect(card(page, "Reminders")).toHaveCount(0);
  // With confirmation switched off, removal is immediate (and still undoable).
  await page.getByRole("tab", { name: "Display" }).click();
  await page.getByLabel(/Confirm before removing a widget/).uncheck();
  await page.getByRole("button", { name: "Remove Today", exact: true }).click();
  await expect(card(page, "Today")).toHaveCount(0);
  await page.keyboard.press("Control+z");
  await expect(card(page, "Today")).toHaveCount(1);
});

test("J82 saved layouts: duplicate never changes the original; rename, create, delete and restore, reset and restore points", async ({ page }) => {
  await customize(page);
  const original = await titles(page);
  await page.getByRole("button", { name: "Duplicate", exact: true }).click();
  await expect(page.getByLabel("Layout", { exact: true })).toHaveValue(await page.getByLabel("Layout", { exact: true }).locator("option", { hasText: "Everyday copy" }).getAttribute("value"));
  await removeWidget(page, "Today");
  await page.getByLabel("Layout", { exact: true }).selectOption({ label: "Everyday" });
  expect(await titles(page)).toEqual(original);
  // Rename the copy.
  await page.getByRole("tab", { name: "Layouts" }).click();
  const copyRow = page.locator(".dash-layout-list li", { hasText: "Everyday copy" });
  await copyRow.getByRole("button", { name: "Rename" }).click();
  await page.getByLabel("Layout name", { exact: true }).fill("Lab week");
  await page.locator(".dash-layout-list").getByRole("button", { name: "Save" }).click();
  await expect(page.locator(".dash-layout-list li", { hasText: "Lab week" })).toHaveCount(1);
  // Create a blank layout.
  await page.getByLabel("New layout name").fill("Minimal");
  await page.getByLabel("Start from").selectOption("blank");
  await page.getByRole("button", { name: "Create" }).click();
  await expect(page.locator(".dash-blank")).toContainText("This layout has no widgets yet");
  // Delete it, then bring it back from Deleted layouts.
  await page.locator(".dash-layout-list li", { hasText: "Minimal" }).getByRole("button", { name: "Delete Minimal" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Delete" }).click();
  await expect(page.locator(".dash-layout-list li", { hasText: "Minimal" })).toHaveCount(0);
  await page.locator(".dash-snapshots li", { hasText: "Minimal" }).getByRole("button", { name: "Restore" }).click();
  await expect(page.locator(".dash-layout-list li", { hasText: "Minimal" })).toHaveCount(1);
  // Reset keeps a restore point; restoring it brings the arrangement back.
  await page.getByLabel("Layout", { exact: true }).selectOption({ label: "Lab week" });
  const labWeek = await titles(page);
  await page.getByRole("button", { name: /^Reset Lab week/ }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Reset" }).click();
  await expect(card(page, "Today")).toHaveCount(1);
  await page.locator(".dash-snapshots li", { hasText: "Before reset" }).getByRole("button", { name: "Restore…" }).click();
  await page.locator(".dash-snapshots li", { hasText: "Before reset" }).getByRole("button", { name: "Restore", exact: true }).click();
  expect(await titles(page)).toEqual(labWeek);
  // "Save layout" adds a restore point.
  await page.getByRole("button", { name: "Save layout" }).click();
  await expect(page.locator(".dash-snapshots li", { hasText: "Saved by you" })).toHaveCount(1);
  // The last layout of a mode cannot be deleted.
  await page.getByRole("button", { name: "Study", exact: true }).click();
  await expect(page.getByRole("button", { name: "Delete Study session" })).toBeDisabled();
});

test("J83 modes are starting arrangements: switching never replaces or edits a layout, and each mode keeps its own", async ({ page }) => {
  await customize(page);
  await removeWidget(page, "Today");
  const everyday = await titles(page);
  await page.getByRole("button", { name: "Exam Prep", exact: true }).click();
  await expect(page.getByLabel("Layout", { exact: true })).toContainText("Exam preparation");
  await expect(card(page, "Exam Readiness")).toHaveCount(1);
  await expect(card(page, "Exam Readiness")).toContainText(/No upcoming exams|study items/);
  await page.getByRole("button", { name: "Study", exact: true }).click();
  await expect(card(page, "Study Queue")).toHaveCount(1);
  await page.getByRole("button", { name: "Normal", exact: true }).click();
  expect(await titles(page)).toEqual(everyday);
  await page.getByRole("button", { name: "Exam Prep", exact: true }).click();
  await waitSaved(page);
  await page.reload();
  await expect(page.getByRole("button", { name: "Exam Prep", exact: true })).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "Normal", exact: true }).click();
  expect(await titles(page)).toEqual(everyday);
});

test("J84 persistence and recovery: unreadable data is kept and reported, unknown widgets fail safely, imports are validated", async ({ page }) => {
  // Unreadable stored layouts: the dashboard opens with starting layouts and the original text is kept, not discarded.
  await page.evaluate(key => localStorage.setItem(key, "{not json"), DASHBOARD_KEY);
  await page.reload();
  await expect(page.locator(".storage-warning", { hasText: /could not be read/i })).toBeVisible();
  expect(await page.evaluate(key => localStorage.getItem(key), UNREADABLE_KEY)).toContain("{not json");
  await customize(page);
  await page.getByRole("tab", { name: "Layouts" }).click();
  await expect(page.locator(".dash-unreadable")).toContainText("could not be read");
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download it" }).click();
  expect((await download).suggestedFilename()).toBe("northstar-dashboard-unreadable.txt");
  await page.getByRole("button", { name: "Done" }).first().click();
  // A widget type this build does not know is kept with its settings and shown as unavailable; the rest still work.
  await customize(page);
  await page.getByRole("tab", { name: "Add widgets" }).click();
  await page.getByRole("button", { name: "Move Today earlier" }).click();
  await waitSaved(page);
  await page.evaluate(key => {
    const store = JSON.parse(localStorage.getItem(key));
    const layout = store.layouts.find(item => item.id === store.activeLayout.normal);
    layout.widgets.unshift({ id: "future-widget-1", type: "future-weather", size: "small", config: { city: "Paris" } });
    store.revision += 1;
    localStorage.setItem(key, JSON.stringify(store));
  }, DASHBOARD_KEY);
  await page.reload();
  await expect(page.locator(".dash-card").first()).toContainText("This widget is not available in this version");
  await expect(card(page, "Priority Queue")).toContainText("Module 6 knowledge check");
  await customize(page);
  await page.getByRole("button", { name: "Move Today earlier" }).click();
  await waitSaved(page);
  const kept = (await stored(page)).layouts.flatMap(layout => layout.widgets).find(widget => widget.id === "future-widget-1");
  expect(kept).toMatchObject({ type: "future-weather", config: { city: "Paris" } });
  // Import: invalid files are refused without changing anything; a valid export is added as new, validated layouts.
  await page.getByRole("tab", { name: "Layouts" }).click();
  const before = await page.getByLabel("Layout", { exact: true }).locator("option").count();
  await page.locator(".dash-layouts input[type=file]").setInputFiles({ name: "bad.json", mimeType: "application/json", buffer: Buffer.from('{"format":"something-else"}') });
  await expect(page.locator(".dash-import-result")).toContainText("Nothing was imported");
  const exported = { format: "northstar-dashboard-layouts", version: 1, exportedAt: new Date().toISOString(), layouts: [{ id: "x1", name: "Shared", mode: "normal", columns: 3, widgets: [
    { id: "w1", type: "note", size: "medium", config: { text: "<script>alert(1)</script>", extra: "dropped" } },
    { id: "w2", type: "countdown", size: "gigantic", config: { target: "rm -rf" } },
  ], createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() }] };
  await page.locator(".dash-layouts input[type=file]").setInputFiles({ name: "layouts.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(exported)) });
  await expect(page.locator(".dash-import-result")).toContainText("1 layout imported");
  await expect(page.getByLabel("Layout", { exact: true }).locator("option")).toHaveCount(before + 1);
  await page.getByLabel("Layout", { exact: true }).selectOption({ label: "Shared (imported)" });
  await expect(card(page, "Note")).toContainText("<script>alert(1)</script>"); // shown as text, never run
  await waitSaved(page);
  const imported = (await stored(page)).layouts.find(layout => layout.name === "Shared (imported)");
  expect(imported.widgets[0].config).not.toHaveProperty("extra");
  expect(imported.widgets[1]).toMatchObject({ size: "small", config: { target: "next-deadline" } });
});

test("J85 another tab's saved change is adopted, never overwritten", async ({ page, context }) => {
  await customize(page);
  await page.getByRole("button", { name: "Move Today earlier" }).click();
  await waitSaved(page);
  const second = await context.newPage();
  await second.goto("/");
  await second.getByRole("button", { name: "Customize" }).click();
  await removeWidget(second, "Reminders");
  await expect(second.locator(".dash-save")).toHaveText(/^Saved/);
  await expect(card(page, "Reminders")).toHaveCount(0);
  await second.close();
});

for (const viewport of [{ label: "iPad 11 portrait", width: 820, height: 1180, columns: 2 }, { label: "iPad 11 landscape", width: 1180, height: 820, columns: 3 }, { label: "iPad Pro 12.9 landscape", width: 1366, height: 1024, columns: 4 }, { label: "iPad 11 landscape, light theme", width: 1180, height: 820, columns: 3, theme: "light" }]) {
  test(`J86 ${viewport.label}: ${viewport.columns} columns, no horizontal scrolling, 24x24 targets, names and contrast while customizing`, async ({ page }) => {
    await page.setViewportSize({ width: viewport.width, height: viewport.height });
    if (viewport.theme) await page.evaluate(value => localStorage.setItem("northstar-theme", value), viewport.theme);
    await page.reload();
    await expect(page.locator(".dash-grid")).toHaveCSS("grid-template-columns", new RegExp("^(\\S+ ){" + (viewport.columns - 1) + "}\\S+$"));
    await customize(page);
    await page.waitForTimeout(500); // let the panel's entrance animation finish before measuring contrast
    const problems = [];
    for (const step of ["widgets", "layouts", "display", "settings"]) {
      if (step === "layouts") await page.getByRole("tab", { name: "Layouts" }).click();
      if (step === "display") await page.getByRole("tab", { name: "Display" }).click();
      if (step === "settings") { await page.getByRole("button", { name: "Settings for Upcoming Schedule" }).click(); await page.waitForTimeout(500); }
      const overflow = await page.evaluate(() => document.scrollingElement.scrollWidth - document.documentElement.clientWidth);
      if (overflow > 1) problems.push(`${step}: horizontal overflow ${overflow}px`);
      for (const target of await page.evaluate(findSmallTargets)) problems.push(`${step}: small target ${target}`);
      const unnamed = (await page.locator("body").ariaSnapshot()).split("\n").filter(line => INTERACTIVE.test(line));
      if (unnamed.length) problems.push(`${step}: unnamed controls ${unnamed.join(" | ")}`);
      const duplicates = await page.evaluate(() => { const ids = {}; for (const element of document.querySelectorAll("[id]")) ids[element.id] = (ids[element.id] || 0) + 1; return Object.keys(ids).filter(id => ids[id] > 1); });
      if (duplicates.length) problems.push(`${step}: duplicate ids ${duplicates}`);
      const { failing, uncertain } = await page.evaluate(measureContrast);
      for (const item of failing) problems.push(`${step}: contrast ${item.ratio}:1 < ${item.need}:1 for "${item.text}"`);
      // 5.0.4.1: text over a gradient (the Midnight cards) is sampled pixel by pixel, as in the full accessibility sweep;
      // J86 had checked only solid backgrounds, which is how the 5.0.4 chip contrast reached qualification.
      for (const item of uncertain) {
        // Pixel sampling screenshots the element's box on screen. Text that an open dialog covers (the Customize panel
        // behind the settings sheet) is not visible, and its screenshot would show the dialog, so it is not sampled;
        // each such skip is recorded in the test output.
        const coveredBy = await page.locator(`[data-contrast-sample="${item.id}"]`).evaluate(el => {
          el.scrollIntoView({ block: "center" });
          const r = el.getBoundingClientRect();
          const top = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
          const dialog = top && !el.contains(top) ? top.closest("[role=dialog]") : null;
          return dialog && !dialog.contains(el) ? dialog.getAttribute("aria-label") || "dialog" : null;
        });
        if (coveredBy) { test.info().annotations.push({ type: "not sampled (covered by an open dialog)", description: `${step}: "${item.text}" under ${coveredBy}` }); continue; }
        const sampled = await sampleGradientContrast(page, item);
        if (!sampled.pass) problems.push(`${step}: contrast over gradient ${sampled.worst}:1 < ${item.need}:1 for "${item.text}"`);
      }
    }
    expect(problems).toEqual([]);
  });
}
