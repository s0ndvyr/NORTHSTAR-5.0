import { test, expect } from "./fixtures.mjs";
import { measureContrast } from "./contrast-shared.mjs";
import { card, closeSheet, customize, finish } from "./dashboard-helpers.mjs";

// NORTHSTAR 5.0.6.3 journeys J159–J163: academic organization and coursework intelligence. Demo workspace (simulated
// data only; real Canvas verification is separate and manual), real production build, iPad Pro 11-inch landscape.
// docs/5.0.6/ACADEMIC-ORGANIZATION-5.0.6.3.md.
const CALENDAR = "northstar-5-academic-calendar-v1";
const ACADEMIC = "northstar-5-academic-demo-v1";

test.use({ viewport: { width: 1194, height: 834 } });
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    if (sessionStorage.getItem("northstar-e2e-clean") !== "1") { localStorage.clear(); sessionStorage.setItem("northstar-e2e-clean", "1"); }
  });
});

/** A local date `days` from today in the browser's time zone (YYYY-MM-DD). */
const localDay = (page, days) => page.evaluate(offset => { const d = new Date(); d.setDate(d.getDate() + offset); return d.toLocaleDateString("en-CA"); }, days);
const rows = page => page.locator(".assignment-row");
const row = (page, title) => page.locator(".assignment-row", { hasText: title });

async function createAssignment(page, title, due) {
  await page.goto("/assignments");
  await page.getByRole("button", { name: "New assignment" }).click();
  await page.getByLabel("Assignment title").fill(title);
  await page.getByLabel("Due date and time").fill(due);
  await page.getByRole("button", { name: "Create assignment" }).click();
}

test("J159 work from earlier years is never current: kept under History, absent from the default list and the dashboard", async ({ page }) => {
  await createAssignment(page, "Ancient essay J159", "2019-03-04T23:59");
  await expect(row(page, "Ancient essay J159")).toHaveCount(0); // default range: current work
  await expect(page.locator(".list-footnote")).toContainText("Current work starts");
  await page.getByLabel("Show work from").selectOption("history");
  await expect(row(page, "Ancient essay J159")).toHaveCount(1);
  await expect(row(page, "Ancient essay J159").locator(".cw-line")).toContainText("Earlier work");
  await expect(row(page, "Ancient essay J159").locator(".cw-status")).toHaveText("Overdue");
  await page.getByLabel("Show work from").selectOption("all");
  await expect(row(page, "Ancient essay J159")).toHaveCount(1);
  // Nothing was deleted or rewritten: the record is stored with its original date.
  const stored = await page.evaluate(key => JSON.parse(localStorage.getItem(key)).assignments.find(item => item.title === "Ancient essay J159"), ACADEMIC);
  expect(stored.dueAt.startsWith("2019-03-0")).toBe(true);
  // Not on the dashboard, in notifications or in any count of current work.
  await page.goto("/");
  await expect(page.getByText("Ancient essay J159")).toHaveCount(0);
  await page.getByRole("button", { name: /notifications/i }).first().click();
  await expect(page.getByText("Ancient essay J159")).toHaveCount(0);
});

test("J160 missing is never inferred from a date: Canvas or you mark it; past due alone is overdue; submitted and graded are neither", async ({ page }) => {
  await page.goto("/assignments");
  await page.getByLabel("Show status").selectOption("missing");
  await expect(row(page, "Primary source discussion")).toHaveCount(1);
  await expect(row(page, "Primary source discussion").locator(".cw-line")).toContainText("You marked this missing");
  await expect(row(page, "Research response")).toHaveCount(0);
  await page.getByLabel("Show status").selectOption("overdue");
  await expect(row(page, "Research response")).toHaveCount(1);
  await expect(row(page, "Research response").locator(".cw-line")).toContainText("Canvas has not marked it missing");
  for (const title of ["Reading reflection", "Lab preparation worksheet", "Primary source discussion"]) await expect(row(page, title)).toHaveCount(0);
  // The overview counts are the same classification, and each opens its view.
  const overview = page.getByRole("group", { name: "Coursework overview" });
  await overview.getByRole("button", { name: /Awaiting Grade/ }).click();
  await expect(row(page, "Lab preparation worksheet")).toHaveCount(1);
  await expect(row(page, "Lab preparation worksheet").locator(".cw-status")).toHaveText("SubmittedDEMO DATA"); // official status, labelled with its source
  await expect(row(page, "Lab preparation worksheet").locator(".cw-line")).toContainText("Awaiting grade · not missing");
  // Active filters are visible and clear together.
  await page.getByLabel("Search assignments").fill("worksheet");
  await expect(page.getByLabel("Active filters").locator(".filter-chip")).toHaveCount(2); // the search and the quick view
  await page.getByLabel("Active filters").getByRole("button", { name: "Clear all" }).click();
  await expect(page.getByLabel("Search assignments")).toHaveValue("");
  await expect(page.getByLabel("Show status")).toHaveValue("all");
});

test("J161 date headers, sorting and grouping; the detail page keeps the list's order and filters for back, previous and next", async ({ page }) => {
  await page.goto("/assignments");
  await page.getByLabel("Group assignments by").selectOption("date");
  const headers = await page.locator(".date-group .assignment-group-head b").allTextContents();
  expect(headers.length).toBeGreaterThan(2);
  for (const header of headers) expect(header).toMatch(/^(No due date|[A-Z][a-z]+day, [A-Z][a-z]+ \d{1,2}, \d{4})$/);
  // The header names the student's local date of each due time (no UTC shift).
  const first = page.locator(".date-group").first();
  const due = await first.locator(".assignment-row h3 a").first().getAttribute("href");
  const [headerText, localDate] = [await first.locator(".assignment-group-head b").textContent(), await page.evaluate(async id => {
    const stored = JSON.parse(localStorage.getItem("northstar-5-academic-demo-v1") ?? "null");
    const item = stored?.assignments.find(entry => entry.id === id);
    return item ? new Date(item.dueAt).toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", year: "numeric" }) : null;
  }, decodeURIComponent(due.split("/").pop()))];
  if (localDate) expect(headerText).toBe(localDate);
  await page.getByLabel("Sort assignments").selectOption("due-desc");
  await page.getByLabel("Show status").selectOption("upcoming");
  const order = await rows(page).locator("h3 a").allTextContents();
  expect(order.length).toBeGreaterThan(1);
  await rows(page).locator("h3 a").first().click();
  const nav = page.getByRole("navigation", { name: "Assignment navigation" });
  await expect(nav).toContainText("1 of " + order.length);
  await expect(page.getByRole("region", { name: "NORTHSTAR reading" })).toContainText("Status in NORTHSTAR");
  await nav.getByRole("link", { name: /Next/ }).click();
  await expect(page.getByRole("heading", { level: 1 })).toContainText(order[1]);
  await nav.getByRole("link", { name: /Previous/ }).click();
  await expect(page.getByRole("heading", { level: 1 })).toContainText(order[0]);
  await nav.getByRole("link", { name: "Back to Assignments" }).click();
  await expect(page.getByLabel("Show status")).toHaveValue("upcoming");
  await expect(page.getByLabel("Sort assignments")).toHaveValue("due-desc");
  await expect(page.getByLabel("Group assignments by")).toHaveValue("date");
});

test("J162 marking periods: entered and checked by the student, refused when they overlap, then used by every page", async ({ page }) => {
  const [aStart, aEnd, bStart, bEnd, overlap] = await Promise.all([localDay(page, -40), localDay(page, 20), localDay(page, 21), localDay(page, 90), localDay(page, 10)]);
  await page.goto("/settings");
  const panel = page.getByRole("region", { name: "ACADEMIC CALENDAR" });
  await expect(panel).toContainText("Not set up yet");
  await panel.getByRole("button", { name: "Add period" }).click();
  await panel.getByLabel("Period 1 name").fill("Quarter A");
  await panel.getByLabel("Period 1 starts").fill(aStart);
  await panel.getByLabel("Period 1 ends").fill(aEnd);
  await panel.getByRole("button", { name: "Add period" }).click();
  await panel.getByLabel("Period 2 name").fill("Quarter B");
  await panel.getByLabel("Period 2 starts").fill(overlap);
  await panel.getByLabel("Period 2 ends").fill(bEnd);
  await expect(panel.getByLabel("Problems to fix before saving")).toContainText(/overlap/);
  await expect(panel.getByRole("button", { name: "Save periods" })).toBeDisabled();
  expect(await page.evaluate(key => localStorage.getItem(key), CALENDAR)).toBeNull(); // nothing saved yet
  await panel.getByLabel("Period 2 starts").fill(bStart);
  await panel.getByRole("button", { name: "Save periods" }).click();
  await expect(panel).toContainText("Marking periods saved");
  await expect(panel).toContainText("Now: Quarter A");
  const saved = await page.evaluate(key => JSON.parse(localStorage.getItem(key)), CALENDAR);
  expect(saved).toMatchObject({ format: "northstar-academic-calendar", schemaVersion: 1, revision: 1, source: "owner" });
  expect(saved.periods.map(period => [period.name, period.startsOn, period.endsOn])).toEqual([["Quarter A", aStart, aEnd], ["Quarter B", bStart, bEnd]]);
  // Assignments offer the current period; the course overview names it.
  await page.goto("/assignments");
  await expect(page.getByLabel("Show work from").locator("option", { hasText: "This marking period · Quarter A" })).toHaveCount(1);
  await page.getByLabel("Show work from").selectOption("period");
  await expect(page.getByLabel("Show work from")).toHaveValue("period");
  await page.goto("/courses/eng-204/overview");
  await expect(page.getByRole("group", { name: "Current work in this course" })).toContainText("Quarter A");
  // Dashboard: the Marking Period and Missing Work cards read the same periods and classification.
  await page.goto("/");
  await customize(page);
  for (const name of ["Marking Period", "Missing Work"]) {
    await page.getByRole("button", { name: "Add card" }).click();
    await page.getByLabel("Search cards").fill(name);
    await page.getByRole("button", { name: "Add " + name }).click();
    await closeSheet(page);
  }
  await finish(page);
  await expect(card(page, "Marking Period")).toContainText("Quarter A");
  await expect(card(page, "Marking Period")).toContainText("Next: Quarter B");
  await expect(card(page, "Marking Period").getByRole("progressbar", { name: "Quarter A progress" })).toBeVisible();
  await expect(card(page, "Missing Work")).toContainText("Quarter A");
  await expect(card(page, "Missing Work")).toContainText("Primary source discussion");
  await expect(card(page, "Missing Work").locator(".stat").nth(0)).toContainText("MISSING");
  // Removing the periods changes grouping only; coursework is untouched.
  const before = await page.evaluate(key => localStorage.getItem(key), ACADEMIC);
  await page.goto("/settings");
  page.once("dialog", dialog => dialog.accept());
  await page.getByRole("region", { name: "ACADEMIC CALENDAR" }).getByRole("button", { name: "Remove all periods" }).click();
  await expect(page.getByRole("region", { name: "ACADEMIC CALENDAR" })).toContainText("Not set up yet");
  expect(await page.evaluate(key => localStorage.getItem(key), ACADEMIC)).toBe(before);
});

test("J163 a course's Work tab is chronological (newest first, dated headers) and the overview counts match it, in every world", async ({ page }) => {
  await page.goto("/courses/eng-204/work");
  await expect(page.getByLabel("Sort assignments")).toHaveValue("due-desc");
  await expect(page.getByLabel("Group assignments by")).toHaveValue("date");
  const dates = await page.locator(".date-group .assignment-group-head b").allTextContents();
  const parsed = dates.filter(text => text !== "No due date").map(text => Date.parse(text));
  expect(parsed.length).toBeGreaterThan(0);
  expect([...parsed].sort((a, b) => b - a)).toEqual(parsed);
  await page.goto("/courses/eng-204/overview");
  const stats = page.getByRole("group", { name: "Current work in this course" });
  await stats.getByRole("link", { name: /Overdue/ }).click();
  await expect(page).toHaveURL(/\/courses\/eng-204\/work\?view=overdue$/);
  await expect(page.getByLabel("Show status")).toHaveValue("overdue");
  // Status chips and counts keep WCAG AA contrast in every Theme World.
  for (const world of ["midnight", "nebula", "ember", "glass", "frost", "aurora", "light"]) {
    await page.evaluate(value => { localStorage.removeItem("northstar-5-appearance-v1"); localStorage.setItem("northstar-theme", value); }, world);
    await page.reload();
    await expect(page.locator(".date-group").first()).toBeVisible();
    await page.waitForTimeout(200);
    const { failing } = await page.evaluate(measureContrast);
    expect(failing.map(item => `${world}: ${item.ratio}:1 for "${item.text}"`)).toEqual([]);
  }
});

// 5.0.6.4 (J165): the missing-work command center. Demo data only.
test("J165 saved views give one-tap answers: Needs Attention is sorted by urgency, the course strip narrows it, and every row shows one status", async ({ page }) => {
  await page.goto("/assignments");
  const views = page.getByRole("group", { name: "Saved views" });
  await views.getByRole("button", { name: "Needs Attention" }).click();
  await expect(views.getByRole("button", { name: "Needs Attention" })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByLabel("Sort assignments")).toHaveValue("urgent");
  await expect(page.getByLabel("Show status")).toHaveValue("attention");
  await expect(rows(page).locator("h3")).toHaveText(["Primary source discussion", "Research response — Draft 2"]);
  // Each row shows its status once: the badge, never a second "Past due" or duplicate "Missing" pill.
  await expect(row(page, "Research response").locator(".status-pill.status-missing")).toHaveCount(0);
  await expect(row(page, "Primary source discussion").locator(".cw-status")).toHaveCount(1);
  await expect(row(page, "Primary source discussion").locator(".cw-status")).toHaveText("MissingYOURS");
  // Which courses the work comes from; one tap narrows the list to that course.
  const strip = page.getByRole("group", { name: "By course" });
  await expect(strip.getByRole("button")).toHaveText(["ENG 2041", "HIS 2101"]);
  await strip.getByRole("button", { name: /HIS 210/ }).click();
  await expect(rows(page)).toHaveCount(1);
  await expect(views.getByRole("button", { name: "Needs Attention" })).toHaveAttribute("aria-pressed", "false"); // a course filter is not the saved view
  await views.getByRole("button", { name: "All Missing Work" }).click();
  await expect(rows(page).locator("h3")).toHaveText(["Primary source discussion"]);
  await expect(page.getByLabel("Sort assignments")).toHaveValue("missing-first");
  // The same badges appear on the dashboard and in search.
  await page.goto("/");
  await expect(page.locator(".dash-card .cw-status").first()).toBeVisible();
  await page.getByRole("button", { name: "Open command palette" }).click();
  await page.getByLabel("Search NORTHSTAR").fill("Primary source");
  await expect(page.getByRole("option", { name: /Primary source discussion/ }).locator(".cw-status")).toHaveText("MissingYOURS");
});
