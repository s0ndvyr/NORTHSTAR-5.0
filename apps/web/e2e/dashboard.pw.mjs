import { test, expect } from "@playwright/test";
import { readFileSync } from "node:fs";

import { findSmallTargets, measureContrast, sampleGradientContrast } from "./contrast-shared.mjs";
import { DASHBOARD_KEY, card, cardAction, closeSheet, customize, dialog, finish, openLayouts, removeWidget, saveLayout, stored, titles, waitSaved } from "./dashboard-helpers.mjs";

// The application version comes from package.json (one source; docs/VERSIONING-POLICY.md).
const APP_VERSION = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")).version;

// Phase 5.0.4 Dashboard Studio journeys J78–J86. Local demo workspace only (no provider). They exercise the real build:
// layout editing by pointer, keyboard and buttons, the widget library, saved layouts, modes, persistence and recovery,
// iPad viewports and accessibility while customizing. Physical iPad, Apple Pencil and VoiceOver review remain manual.
// 5.0.4.2 moved them to the new editor (toolbar, card menus, card library and layout sheets) with the same assertions,
// plus the unsaved-changes model: edits are kept on the device and become the layout on Save (docs/5.0.4 evidence map).
const UNREADABLE_KEY = "northstar-5-dashboard-unreadable-v1";
const INTERACTIVE = /^\s*- (button|link|textbox|combobox|checkbox|radio|spinbutton|slider|switch|tab|menuitem|searchbox)(\s*\[[^\]]*\])?:?\s*$/;

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    if (sessionStorage.getItem("northstar-e2e-clean") !== "1") { localStorage.clear(); sessionStorage.setItem("northstar-e2e-clean", "1"); }
  });
  await page.goto("/");
  await expect(page.locator(".dash-card").first()).toBeVisible();
});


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
  // 5.0.5.7: the footnote names the source the data-source policy resolved (was a fixed "Local demo workspace" text).
  await expect(page.getByText(/Local demo data · no Canvas connection/)).toBeVisible();
  // Nothing is stored until the student changes something; the status says so.
  expect(await stored(page)).toBeNull();
  await customize(page);
  await expect(page.locator(".dash-save")).toContainText("Starting layout · saved on your first change");
  // The layout holds presentation settings only: no academic record is copied into it (saved or unsaved).
  await cardAction(page, "Today", "Move earlier");
  await waitSaved(page);
  await expect(page.locator(".dash-save")).toHaveText("Unsaved changes · kept on this device");
  let text = JSON.stringify(await stored(page));
  expect(text).not.toContain("Module 6 knowledge check");
  expect(text).not.toContain("assignments");
  await saveLayout(page);
  text = JSON.stringify(await stored(page));
  expect(text).not.toContain("Module 6 knowledge check");
  expect(text).not.toContain("assignments");
  // Live data: a change in Assignments shows on the dashboard without editing the layout.
  await finish(page);
  await page.goto("/assignments");
  await page.getByLabel("Update personal status for Module 6 knowledge check").selectOption("in_progress");
  await page.goto("/");
  await expect(card(page, "Priority Queue").locator(".dash-row", { hasText: "Module 6 knowledge check" })).toContainText("In progress");
});

test("J79 card library: search, categories, previews, sizes and data sources; several independently configured instances", async ({ page }) => {
  await customize(page);
  await page.getByRole("button", { name: "Add card" }).click();
  await expect(dialog(page)).toHaveAttribute("aria-label", "Add a card");
  const library = page.locator(".dash-library");
  await library.getByRole("button", { name: "Time", exact: true }).click();
  await expect(library.locator(".dash-lib-card b")).toHaveText(["Marking Period", "Countdown", "Milestones", "Today", "Current Class", "Next Class", "A/B Day", "School Countdown", "School Day Progress"]); // 5.0.7 adds five school-time cards
  await library.getByRole("button", { name: "All", exact: true }).click();
  await page.getByLabel("Search cards").fill("exam");
  await expect(library.locator(".dash-lib-card", { hasText: "Exam Readiness" })).toContainText("Data: Calendar exams");
  await page.getByLabel("Search cards").fill("zzz-no-widget");
  await expect(library).toContainText("No cards match");
  await page.getByLabel("Search cards").fill("note");
  const noteCard = library.locator(".dash-lib-card", { hasText: "Note" }).first();
  await expect(noteCard.getByRole("img", { name: "Note card illustration" })).toBeVisible(); // 5.0.6.5: each card has its own drawing
  await noteCard.getByLabel("Size for Note").selectOption("small");
  // Adding keeps the library open, so several cards can be added in a row; it reports what was added.
  await page.getByRole("button", { name: "Add Note" }).click();
  await page.getByRole("button", { name: "Add Note" }).click();
  await expect(library.locator(".dash-added")).toContainText("Added: Note, Note");
  await closeSheet(page);
  // Two instances of the same card, each configured on its own.
  const notes = page.locator(".dash-card", { has: page.getByRole("heading", { name: "Note", exact: true }) });
  await expect(notes).toHaveCount(2);
  await expect(notes.first()).toHaveClass(/size-small/);
  await cardAction(page, "Note", "Settings…", { within: notes.first() });
  await dialog(page).getByLabel("Title", { exact: true }).fill("Lab notes");
  await dialog(page).getByLabel("Text", { exact: true }).fill("Bring goggles");
  await dialog(page).getByRole("button", { name: "Save settings" }).click();
  await cardAction(page, "Note", "Settings…", { within: notes.last() });
  await dialog(page).getByLabel("Text", { exact: true }).fill("Essay outline");
  await dialog(page).getByRole("button", { name: "Save settings" }).click();
  await expect(card(page, "Lab notes")).toContainText("Bring goggles");
  await expect(card(page, "Note")).toContainText("Essay outline");
  // A single-instance card cannot be added twice.
  await page.getByRole("button", { name: "Add card" }).click();
  await page.getByLabel("Search cards").fill("mini calendar");
  await expect(page.getByRole("button", { name: "Add Mini Calendar" })).toBeDisabled();
  await expect(page.getByRole("button", { name: "Add Mini Calendar" })).toHaveText("On this layout");
  // A personal checklist: items edited in settings, ticked off outside editing, kept after reload.
  await page.getByLabel("Search cards").fill("checklist");
  await page.getByRole("button", { name: "Add Personal Checklist" }).click();
  await closeSheet(page);
  await cardAction(page, "My checklist", "Settings…");
  await dialog(page).getByRole("button", { name: "Add item" }).click();
  await dialog(page).getByRole("textbox", { name: "Item 1", exact: true }).fill("Read chapter 4");
  await dialog(page).getByRole("button", { name: "Add item" }).click();
  await dialog(page).getByRole("textbox", { name: "Item 2", exact: true }).fill("Email lab partner");
  await dialog(page).getByRole("button", { name: "Save settings" }).click();
  await finish(page);
  // Not yet saved to the layout: the dashboard says so outside editing, and the changes survive a reload.
  await expect(page.getByRole("region", { name: "Unsaved layout changes" })).toBeVisible();
  await card(page, "My checklist").getByRole("checkbox", { name: "Read chapter 4" }).click();
  await expect(card(page, "My checklist")).toContainText("1 of 2 done");
  await page.reload();
  await expect(card(page, "My checklist").getByRole("checkbox", { name: "Read chapter 4" })).toHaveAttribute("aria-checked", "true");
  await expect(card(page, "Lab notes")).toContainText("Bring goggles");
  await page.getByRole("region", { name: "Unsaved layout changes" }).getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("region", { name: "Unsaved layout changes" })).toHaveCount(0);
  await page.reload();
  await expect(card(page, "My checklist").getByRole("checkbox", { name: "Read chapter 4" })).toHaveAttribute("aria-checked", "true");
  await expect(card(page, "Lab notes")).toContainText("Bring goggles");
  const saved = (await stored(page)).layouts.find(layout => layout.name === "Everyday");
  expect(saved.draft).toBeUndefined();
  expect(saved.widgets.map(widget => widget.type)).toEqual(expect.arrayContaining(["note", "checklist"]));
});

test("J80 move and resize by pointer, keyboard and menu; unsupported sizes are never offered; the arrangement persists", async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 1024 });
  await customize(page);
  const start = await titles(page);
  // Menu.
  await cardAction(page, "Today", "Move earlier");
  let now = await titles(page);
  expect(now.indexOf("Today")).toBe(start.indexOf("Today") - 1);
  // Keyboard on the handle; focus stays with the card.
  await page.getByRole("button", { name: /^Move Today, position/ }).focus();
  await page.keyboard.press("ArrowLeft");
  now = await titles(page);
  expect(now.indexOf("Today")).toBe(start.indexOf("Today") - 2);
  await expect(page.getByRole("button", { name: /^Move Today, position/ })).toBeFocused();
  // Pointer drag (mouse here; touch and Apple Pencil are J96): first card onto the third.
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
  // The size choices list only the sizes this card supports.
  await page.getByRole("button", { name: "More actions for Today", exact: true }).click();
  await expect(page.getByRole("menu", { name: "Actions for Today" }).getByRole("menuitemradio")).toHaveText(["Small", "Medium"]);
  await expect(page.getByRole("menuitemradio", { name: "Small" })).toHaveAttribute("aria-checked", "true");
  await page.getByRole("menuitemradio", { name: "Medium" }).click();
  await expect(card(page, "Today")).toHaveClass(/size-medium/);
  // Resize handle: drag down to grow a wide card into a large one.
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
  // Unsaved changes survive a reload; Save makes them the layout.
  await page.reload();
  await expect(page.locator(".dash-card").first()).toBeVisible();
  expect(await titles(page)).toEqual(arranged);
  await expect(card(page, "Today")).toHaveClass(/size-medium/);
  await customize(page);
  await saveLayout(page);
  await page.reload();
  await expect(page.locator(".dash-card").first()).toBeVisible();
  expect(await titles(page)).toEqual(arranged);
  await expect(card(page, "Today")).toHaveClass(/size-medium/);
  await expect(card(page, "Coursework Status")).toHaveClass(/size-large/);
  expect((await stored(page)).layouts.find(layout => layout.name === "Everyday").draft).toBeUndefined();
});

test("J81 remove with confirmation, undo and redo; card contents cannot be activated while customizing", async ({ page }) => {
  await customize(page);
  // Contents are inert while editing: a link inside a card does not navigate.
  await expect(card(page, "Quick Links").locator(".dash-body")).toHaveJSProperty("inert", true);
  await card(page, "Quick Links").getByRole("link", { name: /Calendar/ }).click({ force: true }).catch(() => {});
  await expect(page).toHaveURL(/\/$/);
  await cardAction(page, "Reminders", "Remove…");
  await page.getByRole("alertdialog").getByRole("button", { name: "Keep" }).click();
  await expect(card(page, "Reminders")).toHaveCount(1);
  await removeWidget(page, "Reminders");
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(card(page, "Reminders")).toHaveCount(1);
  await page.getByRole("button", { name: "Redo" }).click();
  await expect(card(page, "Reminders")).toHaveCount(0);
  // With confirmation switched off, removal is immediate (and still undoable).
  await page.getByRole("button", { name: "Display" }).click();
  await dialog(page).getByLabel(/Confirm before removing a card/).uncheck();
  await closeSheet(page);
  await cardAction(page, "Today", "Remove…");
  await expect(card(page, "Today")).toHaveCount(0);
  await page.keyboard.press("Control+z");
  await expect(card(page, "Today")).toHaveCount(1);
});

test("J82 saved layouts: duplicate never changes the original; rename, create, delete and restore, reset to starter and versions", async ({ page }) => {
  await customize(page);
  const original = await titles(page);
  await openLayouts(page);
  await page.getByRole("button", { name: "Duplicate Everyday", exact: true }).click();
  await closeSheet(page);
  await expect(page.getByLabel("Layout", { exact: true })).toHaveValue(await page.getByLabel("Layout", { exact: true }).locator("option", { hasText: "Everyday copy" }).getAttribute("value"));
  await removeWidget(page, "Today");
  await saveLayout(page);
  const copy = await titles(page);
  await page.getByLabel("Layout", { exact: true }).selectOption({ label: "Everyday" });
  expect(await titles(page)).toEqual(original);
  // Rename the copy.
  await openLayouts(page);
  await page.getByRole("button", { name: "Rename Everyday copy", exact: true }).click();
  await page.getByLabel("Layout name", { exact: true }).fill("Lab week");
  await page.locator(".dash-layout-list").getByRole("button", { name: "Save" }).click();
  await expect(page.locator(".dash-layout-list li", { hasText: "Lab week" })).toHaveCount(1);
  // Create an empty layout: it opens with the empty state, ready to customize.
  await page.getByRole("button", { name: "New layout" }).click();
  await page.getByLabel("New layout name").fill("Minimal");
  await expect(page.getByRole("radio", { name: /Empty layout/ })).toBeChecked();
  await page.getByRole("button", { name: "Create layout" }).click();
  await expect(page.locator(".dash-blank")).toContainText("“Minimal” is empty");
  // Delete it, then bring it back from Deleted layouts.
  await openLayouts(page);
  await page.getByRole("button", { name: "Delete Minimal", exact: true }).click();
  await page.getByRole("alertdialog", { name: "Delete layout?" }).getByRole("button", { name: "Delete" }).click();
  await expect(page.locator(".dash-layout-list li", { hasText: "Minimal" })).toHaveCount(0);
  await page.getByRole("button", { name: "Restore Minimal", exact: true }).click();
  await expect(page.locator(".dash-layout-list li", { hasText: "Minimal" })).toHaveCount(1);
  // Reset to the starter: shown as unsaved changes; Discard brings the saved layout back and keeps the discarded version.
  await page.getByRole("button", { name: "Open Lab week", exact: true }).click();
  expect(await titles(page)).toEqual(copy);
  await openLayouts(page);
  await page.getByRole("button", { name: /^Reset to the Everyday starter/ }).click();
  await page.getByRole("alertdialog", { name: "Reset to starter?" }).getByRole("button", { name: "Reset" }).click();
  await expect(card(page, "Today")).toHaveCount(1);
  await expect(page.locator(".badge-unsaved")).toHaveCount(1);
  await page.getByRole("toolbar", { name: "Customizing" }).getByRole("button", { name: "Discard…" }).click();
  await page.getByRole("alertdialog", { name: "Discard unsaved changes?" }).getByRole("button", { name: "Discard changes" }).click();
  expect(await titles(page)).toEqual(copy);
  await openLayouts(page);
  await page.getByRole("button", { name: /^Show discarded unsaved changes from/ }).click();
  await expect(card(page, "Today")).toHaveCount(1);
  // Save keeps the previous saved version as a restore point.
  await saveLayout(page);
  await openLayouts(page);
  // Two saves of this layout (after removing Today, and now), so two previous versions; the newest is listed first.
  await expect(page.locator(".dash-snapshots li", { hasText: "Previous saved version" })).toHaveCount(2);
  await page.getByRole("button", { name: /^Show previous saved version from/ }).first().click();
  expect(await titles(page)).toEqual(copy);
  // The last layout of a mode cannot be deleted.
  await page.getByRole("button", { name: "Study", exact: true }).click();
  await openLayouts(page);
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

test("J84 persistence and recovery: unreadable data is kept and reported, unknown cards fail safely, imports are validated", async ({ page }) => {
  // Unreadable stored layouts: the dashboard opens with starting layouts and the original text is kept, not discarded.
  await page.evaluate(key => localStorage.setItem(key, "{not json"), DASHBOARD_KEY);
  await page.reload();
  await expect(page.locator(".storage-warning", { hasText: /could not be read/i })).toBeVisible();
  expect(await page.evaluate(key => localStorage.getItem(key), UNREADABLE_KEY)).toContain("{not json");
  await openLayouts(page);
  await expect(page.locator(".dash-unreadable")).toContainText("could not be read");
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download it" }).click();
  expect((await download).suggestedFilename()).toBe("northstar-dashboard-unreadable.txt");
  await closeSheet(page);
  // A card type this build does not know is kept with its settings and shown as unavailable; the rest still work.
  await customize(page);
  await cardAction(page, "Today", "Move earlier");
  await saveLayout(page);
  await page.evaluate(key => {
    const store = JSON.parse(localStorage.getItem(key));
    const layout = store.layouts.find(item => item.id === store.activeLayout.normal);
    if (layout.draft) throw new Error("expected a saved layout without unsaved changes");
    layout.widgets.unshift({ id: "future-widget-1", type: "future-weather", size: "small", config: { city: "Paris" } });
    store.revision += 1;
    localStorage.setItem(key, JSON.stringify(store));
  }, DASHBOARD_KEY);
  await page.reload();
  await expect(page.locator(".dash-card").first()).toContainText("This card is not available in this version");
  await expect(card(page, "Priority Queue")).toContainText("Module 6 knowledge check");
  await customize(page);
  await cardAction(page, "Today", "Move earlier");
  await waitSaved(page);
  const everyCard = (await stored(page)).layouts.flatMap(layout => [...layout.widgets, ...(layout.draft?.widgets ?? [])]);
  const kept = everyCard.filter(widget => widget.id === "future-widget-1");
  expect(kept.length).toBeGreaterThan(0);
  for (const widget of kept) expect(widget).toMatchObject({ type: "future-weather", config: { city: "Paris" } });
  await saveLayout(page);
  expect((await stored(page)).layouts.find(layout => layout.widgets.some(widget => widget.id === "future-widget-1")).widgets.find(widget => widget.id === "future-widget-1")).toMatchObject({ type: "future-weather", config: { city: "Paris" } });
  // Import: invalid files are refused without changing anything; a valid export is added as new, validated layouts.
  await openLayouts(page);
  const before = await page.locator(".dash-layout-list li").count();
  await page.locator(".dash-layouts input[type=file]").setInputFiles({ name: "bad.json", mimeType: "application/json", buffer: Buffer.from('{"format":"something-else"}') });
  await expect(page.locator(".dash-import-result")).toContainText("Nothing was imported");
  await expect(page.locator(".dash-layout-list li")).toHaveCount(before);
  const exported = { format: "northstar-dashboard-layouts", version: 1, exportedAt: new Date().toISOString(), layouts: [{ id: "x1", name: "Shared", mode: "normal", columns: 3, widgets: [
    { id: "w1", type: "note", size: "medium", config: { text: "<script>alert(1)</script>", extra: "dropped" } },
    { id: "w2", type: "countdown", size: "gigantic", config: { target: "rm -rf" } },
  ], draft: { columns: 2, widgets: "not-a-list", updatedAt: "x" }, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() }] };
  await page.locator(".dash-layouts input[type=file]").setInputFiles({ name: "layouts.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(exported)) });
  await expect(page.locator(".dash-import-result")).toContainText("1 layout imported");
  await expect(page.locator(".dash-layout-list li")).toHaveCount(before + 1);
  await page.getByRole("button", { name: "Open Shared (imported)", exact: true }).click();
  await expect(card(page, "Note")).toContainText("<script>alert(1)</script>"); // shown as text, never run
  await waitSaved(page);
  const imported = (await stored(page)).layouts.find(layout => layout.name === "Shared (imported)");
  expect(imported.widgets[0].config).not.toHaveProperty("extra");
  expect(imported.widgets[1]).toMatchObject({ size: "small", config: { target: "next-deadline" } });
  expect(imported.draft).toBeUndefined(); // an imported file never brings unsaved changes with it
});

test("J85 another tab's saved change is adopted, never overwritten", async ({ page, context }) => {
  await customize(page);
  await cardAction(page, "Today", "Move earlier");
  await waitSaved(page);
  const second = await context.newPage();
  await second.goto("/");
  await second.getByRole("button", { name: "Customize" }).click();
  await removeWidget(second, "Reminders");
  await expect(second.locator(".dash-save")).toHaveAttribute("data-state", "saved");
  await expect(card(page, "Reminders")).toHaveCount(0);
  await saveLayout(second);
  await expect(page.locator(".badge-unsaved")).toHaveCount(0);
  await expect(card(page, "Reminders")).toHaveCount(0);
  await second.close();
});

for (const viewport of [{ label: "iPad 11 portrait", width: 820, height: 1180, columns: 2 }, { label: "iPad 11 landscape", width: 1180, height: 820, columns: 3 }, { label: "iPad Pro 12.9 landscape", width: 1366, height: 1024, columns: 4 }, { label: "iPad 11 landscape, light theme", width: 1180, height: 820, columns: 3, theme: "light" }]) {
  test(`J86 ${viewport.label}: ${viewport.columns} columns, no horizontal scrolling, 24x24 targets, names and contrast on every editor surface`, async ({ page }) => {
    // Measures every editor surface (toolbar, menus, library, settings, layouts): about 20 s on a typical CI runner and
    // over 30 s on a slow one (GitHub run 50129667037), so it has its own limit like the other multi-surface audits.
    test.setTimeout(90_000);
    await page.setViewportSize({ width: viewport.width, height: viewport.height });
    if (viewport.theme) await page.evaluate(value => localStorage.setItem("northstar-theme", value), viewport.theme);
    await page.reload();
    await expect(page.locator(".dash-grid")).toHaveCSS("grid-template-columns", new RegExp("^(\\S+ ){" + (viewport.columns - 1) + "}\\S+$"));
    await customize(page);
    await page.waitForTimeout(500); // let entrance animations finish before measuring contrast
    const problems = [];
    // 5.0.4.2: every surface of the editor: the toolbar over the dashboard, a card's menu, the card library (adding and
    // replacing), the layout library (and its new-layout form), Save as new, Display, card settings and, after Done,
    // the unsaved-changes bar.
    const steps = [
      { name: "customizing", open: async () => {}, close: async () => {} },
      { name: "card menu", open: () => page.getByRole("button", { name: "More actions for Upcoming Schedule", exact: true }).click(), close: () => page.keyboard.press("Escape") },
      { name: "add card", open: () => page.getByRole("button", { name: "Add card" }).click(), close: () => closeSheet(page) },
      { name: "replace card", open: () => page.getByRole("button", { name: "Replace Upcoming Schedule", exact: true }).click(), close: () => closeSheet(page) },
      { name: "layouts", open: () => openLayouts(page), close: async () => {} },
      { name: "new layout", open: () => page.getByRole("button", { name: "New layout" }).click(), close: () => closeSheet(page) },
      { name: "save as", open: async () => { await cardAction(page, "Today", "Move earlier"); await page.getByRole("button", { name: "Save as new…" }).click(); }, close: () => closeSheet(page) },
      { name: "display", open: () => page.getByRole("button", { name: "Display" }).click(), close: () => closeSheet(page) },
      { name: "settings", open: () => cardAction(page, "Upcoming Schedule", "Settings…"), close: () => closeSheet(page) },
      { name: "unsaved bar", open: () => finish(page), close: async () => {} },
    ];
    for (const { name: step, open, close } of steps) {
      await open();
      await page.waitForTimeout(400);
      const overflow = await page.evaluate(() => document.scrollingElement.scrollWidth - document.documentElement.clientWidth);
      if (overflow > 1) problems.push(`${step}: horizontal overflow ${overflow}px`);
      for (const target of await page.evaluate(findSmallTargets)) problems.push(`${step}: small target ${target}`);
      const unnamed = (await page.locator("body").ariaSnapshot()).split("\n").filter(line => INTERACTIVE.test(line));
      if (unnamed.length) problems.push(`${step}: unnamed controls ${unnamed.join(" | ")}`);
      const duplicates = await page.evaluate(() => { const ids = {}; for (const element of document.querySelectorAll("[id]")) ids[element.id] = (ids[element.id] || 0) + 1; return Object.keys(ids).filter(id => ids[id] > 1); });
      if (duplicates.length) problems.push(`${step}: duplicate ids ${duplicates}`);
      // Markers from the previous surface's measurement are cleared, so each sample id names one element.
      await page.evaluate(() => document.querySelectorAll("[data-contrast-sample]").forEach(element => element.removeAttribute("data-contrast-sample")));
      const { failing, uncertain } = await page.evaluate(measureContrast);
      for (const item of failing) problems.push(`${step}: contrast ${item.ratio}:1 < ${item.need}:1 for "${item.text}"`);
      // 5.0.4.1: text over a gradient (the Midnight cards) is sampled pixel by pixel, as in the full accessibility sweep;
      // J86 had checked only solid backgrounds, which is how the 5.0.4 chip contrast reached qualification.
      for (const item of uncertain) {
        // Pixel sampling screenshots the element's box on screen. Text that an open dialog, its backdrop or a menu covers
        // (the dashboard behind a sheet) is not visible, and its screenshot would show the dialog, so it is not sampled;
        // each such skip is recorded in the test output.
        const coveredBy = await page.locator(`[data-contrast-sample="${item.id}"]`).evaluate(el => {
          el.scrollIntoView({ block: "center" });
          const r = el.getBoundingClientRect();
          const top = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
          const over = top && !el.contains(top) ? top.closest("[role=dialog],[role=menu],.sheet-backdrop") : null;
          return over && !over.contains(el) ? (over.classList.contains("sheet-backdrop") ? "the backdrop of an open sheet" : over.getAttribute("aria-label") || "dialog") : null;
        });
        if (coveredBy) { test.info().annotations.push({ type: "not sampled (covered by an open dialog or menu)", description: `${step}: "${item.text}" under ${coveredBy}` }); continue; }
        const sampled = await sampleGradientContrast(page, item);
        if (!sampled.pass) problems.push(`${step}: contrast over gradient ${sampled.worst}:1 < ${item.need}:1 for "${item.text}"`);
      }
      await close();
    }
    expect(problems).toEqual([]);
  });
}
