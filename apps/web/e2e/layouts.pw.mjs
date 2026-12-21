import { test, expect } from "@playwright/test";

import { findSmallTargets } from "./contrast-shared.mjs";
import { motionOf, stationary } from "./motion-helpers.mjs";
import { DASHBOARD_KEY, card, cardAction, closeSheet, customize, dialog, finish, openLayouts, removeWidget, saveLayout, stored, titles, waitSaved } from "./dashboard-helpers.mjs";

// Phase 5.0.4.2 layout management journeys J90–J98 (docs/5.0.4/LAYOUT-MANAGEMENT-5.0.4.2.md). Local demo workspace only
// (no provider, no Canvas). They drive the real production build: named layouts and the layout library, the three
// starter layouts, Reset to Default, building an empty layout, replacing a card, a 40-card layout across iPad and phone
// viewports, touch and pen pointers (Chromium input emulation, not a physical iPad or Apple Pencil), reduced motion,
// and keyboard use of the new menus and sheets. Physical iPad, Apple Pencil and VoiceOver review remain manual.
const EVERYDAY = ["Upcoming Schedule", "Progress Ring", "Priority Queue", "Mini Calendar", "Coursework Status", "Academic Overview", "Course Overview", "Today", "Quick Links", "Reminders"];

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    if (sessionStorage.getItem("northstar-e2e-clean") !== "1") { localStorage.clear(); sessionStorage.setItem("northstar-e2e-clean", "1"); }
  });
  await page.goto("/");
  await expect(page.locator(".dash-card").first()).toBeVisible();
});

const layoutSelect = page => page.getByLabel("Layout", { exact: true });
const selectedLayout = page => layoutSelect(page).evaluate(select => select.selectedOptions[0]?.textContent);
const arrangement = page => page.locator(".dash-card").evaluateAll(cards => cards.map(element => element.querySelector("h2").textContent + ":" + (element.className.match(/size-(\w+)/) ?? [])[1]));
const layoutRow = (page, name) => page.locator(".dash-layout-list li", { has: page.locator("b", { hasText: new RegExp("^" + name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "$") }) });
/** A card in the card library, by its exact name (descriptions mention other cards' names). */
const libraryCard = (page, name) => page.locator(".dash-lib-card", { has: page.locator("b", { hasText: new RegExp("^" + name + "$") }) });
/** A card's box relative to the grid, once its entrance animation is over (the page may scroll while focus moves). */
const gridBox = (page, title) => card(page, title).evaluate(async element => { await Promise.all(element.getAnimations().map(animation => animation.finished)); const grid = element.parentElement.getBoundingClientRect(), box = element.getBoundingClientRect(); return { x: box.left - grid.left, y: box.top - grid.top, width: box.width, height: box.height }; });
async function horizontalOverflow(page) { return page.evaluate(() => document.scrollingElement.scrollWidth - document.documentElement.clientWidth); }

test("J90 named layouts: save, save as new, discard, rename, duplicate, delete, search and filter; everything survives a reload", async ({ page }) => {
  expect(await titles(page)).toEqual(EVERYDAY);
  await customize(page);
  // Nothing to save until something changes.
  await expect(page.getByRole("toolbar", { name: "Customizing" }).getByRole("button", { name: "Save", exact: true })).toBeDisabled();
  await cardAction(page, "Today", "Move earlier");
  await expect(page.locator(".badge-unsaved")).toHaveText("Unsaved");
  const changed = await arrangement(page);
  // Save as new: the new layout gets the changes; the original keeps its saved version.
  await page.getByRole("button", { name: "Save as new…" }).click();
  await expect(dialog(page).getByLabel("Name")).toHaveValue("Everyday copy");
  await dialog(page).getByLabel("Name").fill("Lab week");
  await dialog(page).getByRole("button", { name: "Save new layout" }).click();
  await expect(dialog(page)).toHaveCount(0);
  expect(await selectedLayout(page)).toBe("Lab week");
  expect(await arrangement(page)).toEqual(changed);
  await expect(page.locator(".badge-unsaved")).toHaveCount(0);
  await layoutSelect(page).selectOption({ label: "Everyday" });
  expect(await titles(page)).toEqual(EVERYDAY);
  // Save: changes to Lab week become its saved arrangement.
  await layoutSelect(page).selectOption({ label: "Lab week" });
  await removeWidget(page, "Reminders");
  await cardAction(page, "Coursework Status", "Large");
  await saveLayout(page);
  const labWeek = await arrangement(page);
  // Discard: unsaved changes go; the saved layout comes back (outside editing, from the unsaved-changes bar).
  await removeWidget(page, "Quick Links");
  await finish(page);
  const bar = page.getByRole("region", { name: "Unsaved layout changes" });
  await expect(bar).toContainText("Unsaved changes to “Lab week”");
  await bar.getByRole("button", { name: "Discard…" }).click();
  await page.getByRole("alertdialog", { name: "Discard unsaved changes?" }).getByRole("button", { name: "Keep them" }).click();
  await expect(card(page, "Quick Links")).toHaveCount(0);
  await bar.getByRole("button", { name: "Discard…" }).click();
  await page.getByRole("alertdialog", { name: "Discard unsaved changes?" }).getByRole("button", { name: "Discard changes" }).click();
  await expect(bar).toHaveCount(0);
  expect(await arrangement(page)).toEqual(labWeek);
  // Reload: the active layout, its saved arrangement and the untouched original all persist.
  await page.reload();
  await expect(page.locator(".dash-card").first()).toBeVisible();
  expect(await selectedLayout(page)).toBe("Lab week");
  expect(await arrangement(page)).toEqual(labWeek);
  // Library: duplicate, rename with a new mode, search, filter, delete with confirmation.
  await openLayouts(page);
  await expect(dialog(page).getByRole("heading", { name: /Your layouts/ })).toContainText("(4 of 24)");
  await expect(layoutRow(page, "Lab week")).toContainText("In use");
  await page.getByRole("button", { name: "Duplicate Lab week", exact: true }).click();
  await expect(layoutRow(page, "Lab week copy")).toContainText("In use");
  await page.getByRole("button", { name: "Rename Lab week copy", exact: true }).click();
  await page.getByLabel("Layout name", { exact: true }).fill("Exam crib");
  await page.getByLabel("Mode", { exact: true }).selectOption("exam");
  await page.locator(".dash-layout-list").getByRole("button", { name: "Save", exact: true }).click();
  await expect(layoutRow(page, "Exam crib")).toContainText("Exam Prep");
  await page.getByRole("group", { name: "Show layouts for" }).getByRole("button", { name: "Exam Prep" }).click();
  await expect(page.locator(".dash-layout-list li b")).toHaveText(["Exam crib", "Exam preparation"]); // most recently changed first
  await page.getByRole("group", { name: "Show layouts for" }).getByRole("button", { name: "All modes" }).click();
  await page.getByLabel("Search layouts").fill("CRIB");
  await expect(page.locator(".dash-layout-list li b")).toHaveText(["Exam crib"]);
  await page.getByLabel("Search layouts").fill("nothing like this");
  await expect(dialog(page)).toContainText("No layouts match.");
  await page.getByLabel("Search layouts").fill("");
  await page.getByRole("button", { name: "Delete Exam crib", exact: true }).click();
  await page.getByRole("alertdialog", { name: "Delete layout?" }).getByRole("button", { name: "Cancel" }).click();
  await expect(layoutRow(page, "Exam crib")).toHaveCount(1);
  await page.getByRole("button", { name: "Delete Exam crib", exact: true }).click();
  await page.getByRole("alertdialog", { name: "Delete layout?" }).getByRole("button", { name: "Delete" }).click();
  await expect(layoutRow(page, "Exam crib")).toHaveCount(0);
  await expect(dialog(page).getByRole("heading", { name: /Your layouts/ })).toContainText("(4 of 24)");
  await closeSheet(page);
  await page.reload();
  await expect(page.locator(".dash-card").first()).toBeVisible();
  const names = (await stored(page)).layouts.map(layout => layout.name).sort();
  expect(names).toEqual(["Everyday", "Exam preparation", "Lab week", "Study session"]);
  expect((await stored(page)).layouts.find(layout => layout.name === "Everyday").widgets.length).toBe(EVERYDAY.length);
});

test("J90b the library stays navigable with many layouts: counts, search, mode filter, scrolling inside the sheet, the limit", async ({ page }) => {
  await customize(page);
  await cardAction(page, "Today", "Move earlier");
  await saveLayout(page);
  // 23 saved layouts (presentation settings only; no academic records), written as a previous session would have.
  await page.evaluate(key => {
    const store = JSON.parse(localStorage.getItem(key));
    const base = store.layouts[0];
    const modes = ["normal", "study", "exam"];
    for (let n = 1; n <= 20; n++) {
      store.layouts.push({ ...base, id: "many-" + n, name: "Week " + n + (n % 5 === 0 ? " review" : ""), mode: modes[n % 3], preset: undefined, widgets: base.widgets.map((widget, index) => ({ ...widget, id: "many-" + n + "-" + index })), createdAt: new Date(Date.UTC(2026, 8, n)).toISOString(), updatedAt: new Date(Date.UTC(2026, 8, n)).toISOString() });
    }
    store.revision += 1;
    localStorage.setItem(key, JSON.stringify(store));
  }, DASHBOARD_KEY);
  await page.reload();
  await expect(page.locator(".dash-card").first()).toBeVisible();
  await openLayouts(page);
  await expect(dialog(page).getByRole("heading", { name: /Your layouts/ })).toContainText("(23 of 24)");
  await expect(page.locator(".dash-layout-list li")).toHaveCount(23);
  // The active layout is listed first; the rest most recent first.
  await expect(page.locator(".dash-layout-list li").first()).toContainText("In use");
  await page.getByLabel("Search layouts").fill("review");
  await expect(page.locator(".dash-layout-list li b")).toHaveText(["Week 20 review", "Week 15 review", "Week 10 review", "Week 5 review"]);
  await page.getByRole("group", { name: "Show layouts for" }).getByRole("button", { name: "Study" }).click();
  // Study is n % 3 === 1 (1, 4, 7, 10, 13, 16, 19); of those, only 10 is a review.
  await expect(page.locator(".dash-layout-list li b")).toHaveText(["Week 10 review"]);
  await page.getByLabel("Search layouts").fill("");
  await expect(page.locator(".dash-layout-list li")).toHaveCount(8); // 7 of the added layouts + Study session
  await page.getByRole("group", { name: "Show layouts for" }).getByRole("button", { name: "All modes" }).click();
  // The sheet scrolls; the page never scrolls sideways; the last row can be reached and opened.
  expect(await horizontalOverflow(page)).toBeLessThanOrEqual(1);
  const last = page.locator(".dash-layout-list li").last();
  await last.scrollIntoViewIfNeeded();
  const name = await last.locator("b").first().textContent();
  await last.getByRole("button", { name: "Open " + name, exact: true }).click();
  expect(await selectedLayout(page)).toBe(name);
  // At the limit, creating is refused with an explanation (nothing is deleted to make room).
  await page.evaluate(key => {
    const store = JSON.parse(localStorage.getItem(key));
    const base = store.layouts[0];
    for (let n = 1; store.layouts.length < 24; n++) store.layouts.push({ ...base, id: "fill-" + n, name: "Fill " + n, widgets: base.widgets.map((widget, index) => ({ ...widget, id: "fill-" + n + "-" + index })) });
    store.revision += 1;
    localStorage.setItem(key, JSON.stringify(store));
  }, DASHBOARD_KEY);
  await page.reload();
  await expect(page.locator(".dash-card").first()).toBeVisible();
  await openLayouts(page);
  await expect(page.getByRole("button", { name: "New layout" })).toBeDisabled();
  await expect(dialog(page)).toContainText("You have the maximum of 24 layouts. Delete one to add another.");
  expect((await stored(page)).layouts).toHaveLength(24);
});

test("J91 three starter layouts: distinct, usable, customizable, saved under a new name, and the starter can be used again", async ({ page }) => {
  await openLayouts(page);
  const starters = page.locator(".dash-starters li");
  await expect(starters.locator("b")).toHaveText([/^Everyday/, /^Study session/, /^Exam preparation/]);
  await expect(starters.first()).toContainText("Default");
  const sets = {};
  for (const [name, mode] of [["Everyday", "Normal"], ["Study session", "Study"], ["Exam preparation", "Exam Prep"]]) {
    if (!(await dialog(page).count())) await openLayouts(page);
    await page.getByRole("button", { name: "Use the " + name + " starter", exact: true }).click();
    await expect(dialog(page)).toHaveCount(0);
    await expect(page.getByRole("group", { name: "Dashboard mode" }).getByRole("button", { name: mode, exact: true })).toHaveAttribute("aria-pressed", "true");
    expect(await selectedLayout(page)).toBe(name);
    sets[name] = await titles(page);
    expect(sets[name].length).toBeGreaterThanOrEqual(9);
    // Real workspace data in every starter (no invented records): each card renders without the unavailable state.
    await expect(page.locator(".dash-error")).toHaveCount(0);
  }
  expect(sets.Everyday).toEqual(EVERYDAY);
  expect(sets["Study session"]).toContain("Study Queue");
  expect(sets["Exam preparation"]).toContain("Exam Readiness");
  const key = list => [...list].sort().join("|");
  expect(new Set([key(sets.Everyday), key(sets["Study session"]), key(sets["Exam preparation"])]).size).toBe(3);
  // Customize the Study starter and save it under a new name: the starter itself is untouched.
  await customize(page);
  await page.getByRole("button", { name: "Add card" }).click();
  await page.getByLabel("Search cards").fill("note");
  await page.getByRole("button", { name: "Add Note" }).click();
  await closeSheet(page);
  await page.getByRole("button", { name: "Save as new…" }).click();
  await dialog(page).getByLabel("Name").fill("My study");
  await dialog(page).getByLabel("Show in").selectOption("study");
  await dialog(page).getByRole("button", { name: "Save new layout" }).click();
  expect(await selectedLayout(page)).toBe("My study");
  await expect(card(page, "Note")).toHaveCount(1);
  await openLayouts(page);
  await page.getByRole("button", { name: "Use the Study session starter", exact: true }).click();
  expect(await selectedLayout(page)).toBe("Study session");
  expect(await titles(page)).toEqual(sets["Study session"]);
  await layoutSelect(page).selectOption({ label: "My study" });
  await expect(card(page, "Note")).toHaveCount(1);
  // A starter whose layout was customized and saved: using the starter adds a fresh copy and keeps the student's version.
  await page.getByRole("button", { name: "Normal", exact: true }).click();
  await removeWidget(page, "Today");
  await saveLayout(page);
  const mine = await titles(page);
  await openLayouts(page);
  await page.getByRole("button", { name: "Use the Everyday starter", exact: true }).click();
  expect(await selectedLayout(page)).toBe("Everyday 2");
  expect(await titles(page)).toEqual(EVERYDAY);
  await layoutSelect(page).selectOption({ label: "Everyday" });
  expect(await titles(page)).toEqual(mine);
  await page.reload();
  await expect(page.locator(".dash-card").first()).toBeVisible();
  expect((await stored(page)).layouts.map(layout => layout.name).sort()).toEqual(["Everyday", "Everyday 2", "Exam preparation", "My study", "Study session"]);
});

test("J92 Reset to Default: confirmed, restores the original default, never deletes or changes saved layouts", async ({ page }) => {
  // From another mode, with the default untouched: Reset shows it (no new layout); Cancel changes nothing.
  await page.getByRole("button", { name: "Exam Prep", exact: true }).click();
  await customize(page);
  await removeWidget(page, "Exam notes");
  await saveLayout(page);
  const exam = await titles(page);
  await openLayouts(page);
  await page.getByRole("button", { name: "Reset to Default…" }).click();
  const confirm = page.getByRole("alertdialog", { name: "Reset to Default?" });
  await expect(confirm).toContainText("Show the original NORTHSTAR default (“Everyday”, Normal mode)?");
  await expect(confirm).toContainText("Your saved layouts are not changed or deleted.");
  await confirm.getByRole("button", { name: "Cancel" }).click();
  await expect(confirm).toHaveCount(0);
  await closeSheet(page);
  expect(await titles(page)).toEqual(exam);
  await openLayouts(page);
  await page.getByRole("button", { name: "Reset to Default…" }).click();
  await confirm.getByRole("button", { name: "Reset to Default" }).click();
  await expect(page.getByRole("button", { name: "Normal", exact: true })).toHaveAttribute("aria-pressed", "true");
  expect(await selectedLayout(page)).toBe("Everyday");
  expect(await titles(page)).toEqual(EVERYDAY);
  expect((await stored(page)).layouts).toHaveLength(3);
  // Unsaved changes on the default: Reset discards them (and keeps them as a version), after saying so.
  await removeWidget(page, "Today");
  await openLayouts(page);
  await page.getByRole("button", { name: "Reset to Default…" }).click();
  await expect(confirm).toContainText("Its unsaved changes are discarded and kept as a restore point.");
  await confirm.getByRole("button", { name: "Reset to Default" }).click();
  expect(await titles(page)).toEqual(EVERYDAY);
  await openLayouts(page);
  await expect(page.locator(".dash-snapshots li", { hasText: "Discarded unsaved changes" })).toHaveCount(1);
  await closeSheet(page);
  // The default customized and saved: Reset adds the original default as a new layout; the student's version stays.
  await removeWidget(page, "Today");
  await saveLayout(page);
  const customized = await titles(page);
  await openLayouts(page);
  await page.getByRole("button", { name: "Reset to Default…" }).click();
  await expect(confirm).toContainText("a new layout “Everyday 2” with the original NORTHSTAR default will be added and shown");
  await confirm.getByRole("button", { name: "Reset to Default" }).click();
  expect(await selectedLayout(page)).toBe("Everyday 2");
  expect(await titles(page)).toEqual(EVERYDAY);
  await layoutSelect(page).selectOption({ label: "Everyday" });
  expect(await titles(page)).toEqual(customized);
  await page.getByRole("button", { name: "Exam Prep", exact: true }).click();
  expect(await titles(page)).toEqual(exam);
  await page.reload();
  await expect(page.locator(".dash-card").first()).toBeVisible();
  expect((await stored(page)).layouts.map(layout => layout.name).sort()).toEqual(["Everyday", "Everyday 2", "Exam preparation", "Study session"]);
});

test("J93 an empty layout: a real empty dashboard with guidance, built from the card library, arranged and saved under a name", async ({ page }) => {
  await page.setViewportSize({ width: 1180, height: 820 });
  await openLayouts(page);
  await page.getByRole("button", { name: "New layout" }).click();
  await page.getByLabel("New layout name").fill("Blank slate");
  await page.getByRole("button", { name: "Create layout" }).click();
  await expect(dialog(page)).toHaveCount(0);
  const empty = page.locator(".dash-blank");
  await expect(empty.getByRole("heading", { name: "“Blank slate” is empty" })).toBeVisible();
  await expect(page.locator(".dash-card")).toHaveCount(0);
  await expect(page.getByRole("toolbar", { name: "Customizing" })).toBeVisible();
  // Outside editing the empty state still guides; adding a card starts customizing.
  await finish(page);
  await expect(empty).toContainText("Adding a card starts customizing.");
  await empty.getByRole("button", { name: "Add your first card" }).click();
  await expect(page.getByRole("toolbar", { name: "Customizing" })).toBeVisible();
  await expect(dialog(page)).toHaveAttribute("aria-label", "Add a card");
  for (const name of ["Priority Queue", "Today", "Note", "Countdown"]) {
    await page.getByLabel("Search cards").fill(name);
    await page.getByRole("button", { name: "Add " + name, exact: true }).click();
  }
  await expect(page.locator(".dash-added")).toContainText("Added: Priority Queue, Today, Note, Countdown");
  await closeSheet(page);
  expect(await titles(page)).toEqual(["Priority Queue", "Today", "Note", "Countdown"]);
  // The size first offered fills the space at the end of the dashboard, so the four cards leave no hole in 3 columns.
  const holes = await page.locator(".dash-grid").evaluate(grid => {
    const boxes = Array.from(grid.children).map(element => element.getBoundingClientRect());
    const top = Math.min(...boxes.map(box => box.top)), bottom = Math.max(...boxes.map(box => box.bottom));
    const left = grid.getBoundingClientRect().left, width = grid.getBoundingClientRect().width;
    let empty = 0;
    for (let y = top + 20; y < bottom - 20; y += 40) for (let x = left + 20; x < left + width - 20; x += 40) if (!boxes.some(box => x >= box.left - 9 && x <= box.right + 9 && y >= box.top - 9 && y <= box.bottom + 9)) empty++;
    return empty;
  });
  expect(holes).toBe(0);
  await cardAction(page, "Priority Queue", "Large");
  await page.getByRole("button", { name: "Replace Countdown", exact: true }).click();
  await page.getByLabel("Search cards").fill("milestones");
  await page.getByRole("button", { name: "Replace with Milestones" }).click();
  await removeWidget(page, "Today");
  const built = await arrangement(page);
  expect(built.map(item => item.split(":")[0])).toEqual(["Priority Queue", "Note", "Milestones"]);
  expect(built[0]).toBe("Priority Queue:large");
  await saveLayout(page);
  await page.reload();
  await expect(page.locator(".dash-card").first()).toBeVisible();
  expect(await selectedLayout(page)).toBe("Blank slate");
  expect(await arrangement(page)).toEqual(built);
  expect(await horizontalOverflow(page)).toBeLessThanOrEqual(1);
  // The other layouts are untouched.
  await layoutSelect(page).selectOption({ label: "Everyday" });
  expect(await titles(page)).toEqual(EVERYDAY);
});

test("J94 replacing a card keeps its place and size, adapts when it must, changes nothing else, and can be undone", async ({ page }) => {
  await page.setViewportSize({ width: 1180, height: 820 }); // 11-inch iPad landscape: 3 columns
  await customize(page);
  // Some unrelated customization first: it must survive every replacement.
  await cardAction(page, "Reminders", "Medium");
  await cardAction(page, "Quick Links", "Move earlier");
  const before = await arrangement(page);
  const position = before.findIndex(item => item.startsWith("Upcoming Schedule:"));
  const box = await gridBox(page, "Upcoming Schedule");
  await page.getByRole("button", { name: "Replace Upcoming Schedule", exact: true }).click();
  await expect(dialog(page)).toHaveAttribute("aria-label", "Replace “Upcoming Schedule”");
  // The current card and single-instance cards already on the layout cannot be chosen, and say why.
  await page.getByLabel("Search cards").fill("upcoming schedule");
  await expect(page.getByRole("button", { name: "Replace with Upcoming Schedule" })).toBeDisabled();
  await expect(libraryCard(page, "Upcoming Schedule")).toContainText("This is the current card");
  await page.getByLabel("Search cards").fill("today");
  await expect(page.getByRole("button", { name: "Replace with Today", exact: true })).toBeDisabled(); // 5.0.7: "Today’s Schedule" also matches without exact
  await expect(libraryCard(page, "Today")).toContainText("Already on this layout (one per layout)");
  await page.getByLabel("Search cards").fill("deadlines");
  await expect(libraryCard(page, "Deadlines")).toContainText("Keeps the medium size");
  await page.getByRole("button", { name: "Replace with Deadlines" }).click();
  await expect(dialog(page)).toHaveCount(0);
  const after = await arrangement(page);
  expect(after[position]).toBe("Deadlines:medium");
  expect(after.filter((_, index) => index !== position)).toEqual(before.filter((_, index) => index !== position));
  const newBox = await gridBox(page, "Deadlines");
  for (const key of ["x", "y", "width", "height"]) expect(Math.abs(newBox[key] - box[key])).toBeLessThanOrEqual(1);
  // Focus lands on the new card, so keyboard and VoiceOver users continue from the same place.
  await expect(page.getByRole("button", { name: "Replace Deadlines", exact: true })).toBeFocused();
  // The kept size is the replaced card's, not the new card's default: the large Course Overview becomes a large
  // Recorded Scores card (its default is medium).
  const largePosition = after.findIndex(item => item === "Course Overview:large");
  await page.getByRole("button", { name: "Replace Course Overview", exact: true }).click();
  await page.getByLabel("Search cards").fill("recorded scores");
  await expect(libraryCard(page, "Recorded Scores")).toContainText("Keeps the large size");
  await page.getByRole("button", { name: "Replace with Recorded Scores" }).click();
  expect((await arrangement(page))[largePosition]).toBe("Recorded Scores:large");
  await page.getByRole("button", { name: "Undo" }).click();
  expect(await arrangement(page)).toEqual(after);
  // A size the new card does not support: it adapts, and the library says so before choosing.
  const widePosition = after.findIndex(item => item.startsWith("Coursework Status:"));
  await cardAction(page, "Coursework Status", "Replace…");
  await page.getByLabel("Search cards").fill("countdown");
  const note = await libraryCard(page, "Countdown").locator(".dash-size-note").textContent();
  expect(note).toMatch(/^Becomes (small|medium) \(wide is not available\)$/);
  const adapted = note.match(/^Becomes (\w+)/)[1];
  await page.getByRole("button", { name: "Replace with Countdown" }).click();
  const adaptedArrangement = await arrangement(page);
  expect(adaptedArrangement[widePosition]).toBe("Countdown:" + adapted);
  expect(adaptedArrangement.filter((_, index) => index !== widePosition)).toEqual(after.filter((_, index) => index !== widePosition));
  // Undo puts the original card back exactly; redo replaces again.
  await page.getByRole("button", { name: "Undo" }).click();
  expect(await arrangement(page)).toEqual(after);
  await page.getByRole("button", { name: "Redo" }).click();
  expect(await arrangement(page)).toEqual(adaptedArrangement);
  // Replacing an unavailable card (a type this build does not know) is how it is fixed in place.
  await saveLayout(page);
  await page.evaluate(key => {
    const store = JSON.parse(localStorage.getItem(key));
    const layout = store.layouts.find(item => item.id === store.activeLayout.normal);
    layout.widgets.splice(1, 0, { id: "future-1", type: "future-weather", size: "medium", config: { city: "Paris" } });
    store.revision += 1;
    localStorage.setItem(key, JSON.stringify(store));
  }, DASHBOARD_KEY);
  await page.reload();
  await customize(page);
  await expect(page.locator(".dash-card").nth(1)).toContainText("This card is not available in this version");
  await page.getByRole("button", { name: "Replace Unavailable card", exact: true }).click();
  await page.getByLabel("Search cards").fill("note");
  await expect(libraryCard(page, "Note")).toContainText("Keeps the medium size");
  await page.getByRole("button", { name: "Replace with Note" }).click();
  expect((await arrangement(page))[1]).toBe("Note:medium");
  await saveLayout(page);
  // The layouts no longer contain it; the previous saved version (a restore point under Layouts › versions) still does.
  const afterReplace = await stored(page);
  expect(JSON.stringify(afterReplace.layouts)).not.toContain("future-weather");
  expect(afterReplace.snapshots.some(snapshot => snapshot.reason === "before-save" && snapshot.widgets.some(widget => widget.type === "future-weather" && widget.config.city === "Paris"))).toBe(true);
});

test("J95 a 40-card layout: no horizontal overflow on iPad or phone, cards keep their full size, and editing stays responsive", async ({ page }) => {
  await customize(page);
  await cardAction(page, "Today", "Move earlier");
  await saveLayout(page);
  const types = [["note", ["small", "medium", "wide", "large"]], ["checklist", ["medium", "small", "wide"]], ["schedule", ["medium", "wide", "large"]], ["countdown", ["small", "medium"]], ["deadlines", ["medium", "wide"]], ["custom-list", ["small", "medium", "wide"]], ["week", ["wide", "large"]], ["status-ring", ["small", "medium"]], ["upcoming-work", ["medium", "large"]], ["custom-metric", ["small", "medium"]]];
  await page.evaluate(([key, types]) => {
    const store = JSON.parse(localStorage.getItem(key));
    const widgets = [];
    for (let n = 0; n < 40; n++) { const [type, sizes] = types[n % types.length]; widgets.push({ id: "forty-" + n, type, size: sizes[Math.floor(n / types.length) % sizes.length], config: {} }); }
    store.layouts.push({ ...store.layouts[0], id: "forty", name: "Forty cards", mode: "normal", columns: "auto", preset: undefined, widgets });
    store.activeLayout.normal = "forty";
    store.revision += 1;
    localStorage.setItem(key, JSON.stringify(store));
  }, [DASHBOARD_KEY, types]);
  await page.reload();
  await expect(page.locator(".dash-card")).toHaveCount(40);
  for (const viewport of [{ width: 820, height: 1180, columns: 2 }, { width: 1180, height: 820, columns: 3 }, { width: 1024, height: 1366, columns: 3 }, { width: 1366, height: 1024, columns: 4 }, { width: 390, height: 844, columns: 1 }]) {
    await page.setViewportSize(viewport);
    await expect(page.locator(".dash-grid")).toHaveCSS("grid-template-columns", new RegExp("^(\\S+ ){" + (viewport.columns - 1) + "}\\S+$"));
    expect(await horizontalOverflow(page), `${viewport.width}x${viewport.height}`).toBeLessThanOrEqual(1);
    // Spacious sizing: 160 px rows and 16 px gaps (comfortable density) at every iPad size; nothing is shrunk to fit.
    if (viewport.columns > 1) {
      await expect(page.locator(".dash-grid")).toHaveCSS("grid-auto-rows", "160px");
      await expect(page.locator(".dash-grid")).toHaveCSS("row-gap", "16px");
    }
    // No card's content spills sideways out of its card.
    const spilling = await page.locator(".dash-card").evaluateAll(cards => cards.filter(element => { const body = element.querySelector(".dash-body"); return body && body.scrollWidth > body.clientWidth + 1; }).map(element => element.querySelector("h2").textContent));
    expect(spilling, `${viewport.width}x${viewport.height}`).toEqual([]);
  }
  await page.setViewportSize({ width: 1180, height: 820 });
  // At the limit: no more cards can be added or duplicated, and the library explains why.
  await customize(page);
  await expect(page.getByRole("button", { name: "Add card" })).toBeDisabled();
  await page.getByRole("button", { name: "More actions for Note", exact: true }).first().click();
  await expect(page.getByRole("menuitem", { name: "Duplicate" })).toHaveAttribute("aria-disabled", "true");
  await page.keyboard.press("Escape");
  // Responsiveness: a drag across the 40-card grid, with long main-thread tasks recorded.
  await page.evaluate(() => { window.__longTasks = []; new PerformanceObserver(list => { for (const entry of list.getEntries()) window.__longTasks.push(entry.duration); }).observe({ type: "longtask", buffered: false }); });
  await page.locator("main").evaluate(element => element.scrollTo(0, 0));
  const grip = await page.locator(".dash-card").first().locator(".dash-grip").boundingBox();
  const target = await page.locator(".dash-card").nth(4).boundingBox();
  const started = Date.now();
  await page.mouse.move(grip.x + grip.width / 2, grip.y + grip.height / 2);
  await page.mouse.down();
  await page.mouse.move(target.x + target.width / 2, target.y + target.height / 2, { steps: 30 });
  await page.mouse.up();
  const elapsed = Date.now() - started;
  await expect.poll(async () => (await page.locator(".dash-card").nth(4).getAttribute("data-widget-id"))).toBe("forty-0");
  const longTasks = await page.evaluate(() => window.__longTasks);
  test.info().annotations.push({ type: "40-card drag", description: `30 pointer moves in ${elapsed} ms; long tasks: ${longTasks.length ? longTasks.map(Math.round).join(", ") + " ms" : "none"}` });
  expect(Math.max(0, ...longTasks)).toBeLessThan(200);
  await waitSaved(page);
});

test.describe("touch and pen", () => {
  test.use({ hasTouch: true, viewport: { width: 1180, height: 820 } });

  test("J96 finger and pen pointers: tap a card's menu, drag to reorder, resize; small movements are taps; touch-sized targets", async ({ page }) => {
    // Chromium input emulation through the DevTools protocol: real touch and pen pointer events reach the app (their
    // pointerType is recorded below). This is not a physical iPad or Apple Pencil; that review remains manual.
    const cdp = await page.context().newCDPSession(page);
    await page.evaluate(() => { window.__pointerTypes = new Set(); window.addEventListener("pointerdown", event => window.__pointerTypes.add(event.pointerType), true); });
    expect(await page.evaluate(() => matchMedia("(pointer: coarse)").matches)).toBe(true);
    await page.getByRole("button", { name: "Customize" }).tap();
    await expect(page.getByRole("toolbar", { name: "Customizing" })).toBeVisible();
    // Touch-sized controls on a coarse pointer: 40 px handles and card buttons, 44 px menu rows.
    const grip = page.locator(".dash-card").first().locator(".dash-grip");
    // (39.5: a 40 px CSS box can measure 39.99998 after sub-pixel layout.)
    expect((await grip.boundingBox()).width).toBeGreaterThanOrEqual(39.5);
    expect((await page.getByRole("button", { name: "More actions for Upcoming Schedule", exact: true }).boundingBox()).height).toBeGreaterThanOrEqual(39.5);
    await page.getByRole("button", { name: "More actions for Upcoming Schedule", exact: true }).tap();
    const items = page.getByRole("menu", { name: "Actions for Upcoming Schedule" }).locator('[role^="menuitem"]');
    for (const height of await items.evaluateAll(list => list.map(element => element.getBoundingClientRect().height))) expect(height).toBeGreaterThanOrEqual(43.5);
    expect(await page.evaluate(findSmallTargets)).toEqual([]);
    // A tap outside closes the menu without doing anything.
    const start = await arrangement(page);
    await page.locator(".dash-head h1").tap();
    await expect(page.getByRole("menu")).toHaveCount(0);
    expect(await arrangement(page)).toEqual(start);

    const centre = box => ({ x: box.x + box.width / 2, y: box.y + box.height / 2 });
    async function touchDrag(from, to, steps = 12) {
      await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: from.x, y: from.y }] });
      for (let n = 1; n <= steps; n++) await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: from.x + (to.x - from.x) * n / steps, y: from.y + (to.y - from.y) * n / steps }] });
      await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    }
    async function penDrag(from, to, steps = 12) {
      await cdp.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: from.x, y: from.y, pointerType: "pen" });
      await cdp.send("Input.dispatchMouseEvent", { type: "mousePressed", x: from.x, y: from.y, button: "left", buttons: 1, clickCount: 1, pointerType: "pen", force: 0.5 });
      for (let n = 1; n <= steps; n++) await cdp.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: from.x + (to.x - from.x) * n / steps, y: from.y + (to.y - from.y) * n / steps, button: "left", buttons: 1, pointerType: "pen", force: 0.5 });
      await cdp.send("Input.dispatchMouseEvent", { type: "mouseReleased", x: to.x, y: to.y, button: "left", buttons: 0, clickCount: 1, pointerType: "pen" });
    }
    await page.locator("main").evaluate(element => element.scrollTo(0, 0));
    // Finger: a 4 px wobble is a tap, not a drag.
    let from = centre(await grip.boundingBox());
    await touchDrag(from, { x: from.x + 4, y: from.y + 3 }, 3);
    expect(await arrangement(page)).toEqual(start);
    // Finger: drag the first card onto the third.
    const first = start[0].split(":")[0];
    await touchDrag(centre(await grip.boundingBox()), centre(await page.locator(".dash-card").nth(2).boundingBox()));
    await expect.poll(async () => (await titles(page)).indexOf(first)).toBe(2);
    // Emulation artefact (not the app): after a DevTools-protocol touch drag, Chromium's gesture state swallows the click
    // of the next tap. It happens on a plain test element with none of the app's code as well (5.0.4.2 evidence map),
    // so one neutral tap on the heading clears it before the taps below.
    await page.locator(".dash-head h1").tap();
    // Pen: a small movement is a tap; a drag moves the card back to the front.
    const moved = await arrangement(page);
    const penGrip = page.locator(".dash-card").nth(2).locator(".dash-grip");
    from = centre(await penGrip.boundingBox());
    await penDrag(from, { x: from.x + 5, y: from.y + 2 }, 3);
    expect(await arrangement(page)).toEqual(moved);
    await penDrag(centre(await penGrip.boundingBox()), centre(await page.locator(".dash-card").first().boundingBox()));
    await expect.poll(async () => (await titles(page)).indexOf(first)).toBe(0);
    // Pen: resize a wide card into a large one with the corner handle.
    const status = card(page, "Coursework Status");
    await status.scrollIntoViewIfNeeded();
    const handle = await status.locator(".dash-resize").boundingBox();
    await penDrag({ x: handle.x + handle.width / 2, y: handle.y + handle.height / 2 }, { x: handle.x + handle.width / 2, y: handle.y + 150 });
    await expect(status).toHaveClass(/size-large/);
    // Finger: the menu and the replace button work by tap as well.
    await page.getByRole("button", { name: "Replace Reminders", exact: true }).tap();
    await page.getByLabel("Search cards").fill("note");
    await page.getByRole("button", { name: "Replace with Note" }).tap();
    await expect(card(page, "Note")).toHaveCount(1);
    expect([...await page.evaluate(() => [...window.__pointerTypes])].sort()).toEqual(expect.arrayContaining(["pen", "touch"]));
    await waitSaved(page);
    await page.getByRole("toolbar", { name: "Customizing" }).getByRole("button", { name: "Save", exact: true }).tap();
    await expect(page.locator(".badge-unsaved")).toHaveCount(0);
  });
});

test("J97 reduced motion: menus, sheets and cards never move or scale, keep a short fade, and everything still works", async ({ page }) => {
  // 5.0.6.2 (MOTION-FOUNDATION-5.0.6.2.md): reduced motion removes all movement but keeps a <= 0.15 s fade as feedback;
  // until 5.0.6.2 this journey required no animation at all.
  // Control: without the preference, the menu enters with the shared animation and a real offset.
  await customize(page);
  await page.getByRole("button", { name: "More actions for Today", exact: true }).click();
  const normal = await page.locator(".ns-menu").evaluate(element => ({ name: getComputedStyle(element).animationName, offset: getComputedStyle(element).getPropertyValue("--ns-enter-y").trim(), distance: getComputedStyle(element).getPropertyValue("--ns-motion-distance").trim() }));
  expect(normal).toEqual({ name: "ns-enter", offset: "-4px", distance: "1" });
  await page.keyboard.press("Escape");
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.getByRole("button", { name: "More actions for Today", exact: true }).click();
  const menu = await page.locator(".ns-menu").evaluate(motionOf);
  expect(menu.animationDuration).toBeLessThanOrEqual(0.15);
  expect(menu.movingTransitions).toEqual([]);
  expect(await page.locator(".ns-menu").evaluate(element => getComputedStyle(element).getPropertyValue("--ns-motion-distance").trim())).toBe("0");
  await page.getByRole("menuitem", { name: "Move earlier" }).click();
  // The cards that moved get an opacity settle, never a translate.
  const flips = await page.evaluate(() => document.getAnimations().filter(animation => animation.id === "ns-flip").flatMap(animation => animation.effect.getKeyframes().map(frame => Object.keys(frame).filter(key => !["offset", "easing", "composite", "computedOffset"].includes(key)))).flat());
  expect(flips.every(key => key === "opacity"), flips.join(",")).toBe(true);
  await page.getByRole("button", { name: "Add card" }).click();
  for (const selector of [".sheet", ".sheet-backdrop"]) {
    const motion = await page.locator(selector).evaluate(motionOf);
    expect(motion.animationDuration, selector).toBeLessThanOrEqual(0.15);
    expect(motion.movingTransitions, selector).toEqual([]);
    expect(stationary(motion), selector + " " + JSON.stringify(motion)).toBe(true);
  }
  await page.getByLabel("Search cards").fill("note");
  await page.getByRole("button", { name: "Add Note" }).click();
  await closeSheet(page);
  const cardMotion = await page.locator(".dash-card").first().evaluate(motionOf);
  expect(cardMotion.animationDuration).toBeLessThanOrEqual(0.15);
  expect(cardMotion.movingTransitions).toEqual([]);
  await saveLayout(page);
  await expect(card(page, "Note")).toHaveCount(1);
});

test("J98 keyboard: card menus, the card library, the layout library and Save all work without a pointer, with focus kept in place", async ({ page }) => {
  await customize(page);
  const menuButton = page.getByRole("button", { name: "More actions for Today", exact: true });
  await expect(menuButton).toHaveAttribute("aria-haspopup", "menu");
  await expect(menuButton).toHaveAttribute("aria-expanded", "false");
  await menuButton.focus();
  await page.keyboard.press("ArrowDown");
  const menu = page.getByRole("menu", { name: "Actions for Today" });
  await expect(menuButton).toHaveAttribute("aria-expanded", "true");
  await expect(menu.getByRole("menuitem", { name: "Settings…" })).toBeFocused();
  await page.keyboard.press("End");
  await expect(menu.getByRole("menuitem", { name: "Remove…" })).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await expect(menu.getByRole("menuitem", { name: "Settings…" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(menu).toHaveCount(0);
  await expect(menuButton).toBeFocused();
  // Enter opens the menu; arrows reach "Move earlier"; Enter moves the card; focus returns to the card's button.
  const start = await titles(page);
  await page.keyboard.press("Enter");
  await expect(menu.getByRole("menuitem", { name: "Settings…" })).toBeFocused();
  for (let n = 0; n < 10 && !(await menu.getByRole("menuitem", { name: "Move earlier" }).evaluate(element => element === document.activeElement)); n++) await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  expect((await titles(page)).indexOf("Today")).toBe(start.indexOf("Today") - 1);
  await expect(menuButton).toBeFocused();
  await expect(page.getByRole("status").filter({ hasText: "Today moved to position" })).toHaveCount(1);
  // ⌘S / Ctrl+S saves the layout while customizing.
  await expect(page.locator(".badge-unsaved")).toHaveCount(1);
  await page.keyboard.press("Control+s");
  await expect(page.locator(".badge-unsaved")).toHaveCount(0);
  await expect(page.getByRole("status").filter({ hasText: "“Everyday” saved." })).toHaveCount(1);
  // Sheets keep focus inside and give it back to the control that opened them.
  const add = page.getByRole("button", { name: "Add card" });
  await add.focus();
  await page.keyboard.press("Enter");
  await expect(dialog(page)).toBeVisible();
  for (let n = 0; n < 60; n++) { await page.keyboard.press("Tab"); expect(await page.evaluate(() => Boolean(document.activeElement?.closest("[role=dialog]")))).toBe(true); }
  await page.keyboard.press("Escape");
  await expect(dialog(page)).toHaveCount(0);
  await expect(add).toBeFocused();
  const layouts = page.getByRole("button", { name: "Layouts", exact: true });
  await layouts.focus();
  await page.keyboard.press("Enter");
  await page.getByLabel("Search layouts").focus();
  await page.keyboard.type("study");
  await expect(page.locator(".dash-layout-list li b")).toHaveText(["Study session"]);
  await page.getByRole("button", { name: "Open Study session", exact: true }).focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("button", { name: "Study", exact: true })).toHaveAttribute("aria-pressed", "true");
  await expect(layouts).toBeFocused();
});
