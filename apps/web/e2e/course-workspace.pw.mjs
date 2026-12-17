import { test, expect } from "./fixtures.mjs";

// NORTHSTAR 5.0.6 (mini-phase 5.0.6.1) journeys J142–J146: course workspace routes and tabs, course organization,
// personal appearance store, Settings regrouping, and data compatibility. Demo workspace, real production build,
// iPad Pro 11-inch landscape. docs/5.0.6/ROUTES-AND-NAVIGATION-5.0.6.1.md, APPEARANCE-STORE-5.0.6.1.md.
const ACADEMIC = "northstar-5-academic-demo-v1";
const DASHBOARD = "northstar-5-dashboard-v1";
const APPEARANCE = "northstar-5-appearance-v1";
const TABS = ["Overview", "Work", "Calendar", "Grades", "Materials", "Notes"];

test.use({ viewport: { width: 1194, height: 834 } });
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    if (sessionStorage.getItem("northstar-e2e-clean") !== "1") { localStorage.clear(); sessionStorage.setItem("northstar-e2e-clean", "1"); }
  });
});
const tabs = page => page.getByRole("navigation", { name: "Course sections" });
const workspace = page => page.locator(".course-workspace");

test("J142 the six course tabs open with the right course, survive reload, back and forward, and old links still work", async ({ page }) => {
  await page.goto("/courses/bio-112");
  await expect(page).toHaveURL(/\/courses\/bio-112\/overview$/); // 5.0.5.7 link resolves to Overview
  await expect(page.getByRole("heading", { name: /General Biology/ })).toBeVisible();
  for (const tab of TABS) {
    await tabs(page).getByRole("link", { name: tab }).click();
    await expect(page).toHaveURL(new RegExp("/courses/bio-112/" + tab.toLowerCase() + "$"));
    await expect(workspace(page)).toHaveAttribute("data-course-id", "bio-112");
    await expect(workspace(page)).toHaveAttribute("data-course-tab", tab.toLowerCase());
    await expect(tabs(page).getByRole("link", { name: tab })).toHaveAttribute("aria-current", "page");
  }
  // Each tab shows this course's data only (existing components, scoped).
  await tabs(page).getByRole("link", { name: "Work" }).click();
  await expect(page.getByRole("link", { name: "Module 6 knowledge check" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Research response — Draft 2" })).toHaveCount(0); // ENG 204 work
  await expect(page.getByLabel("Filter by course")).toHaveCount(0); // the course is fixed here
  // Deep link + reload + back/forward.
  await page.goto("/courses/bio-112/grades");
  await page.reload();
  await expect(workspace(page)).toHaveAttribute("data-course-tab", "grades");
  await page.goto("/courses/bio-112/notes");
  await expect(page.getByRole("form", { name: "Your goals and notes" })).toBeVisible();
  await page.goBack();
  await expect(workspace(page)).toHaveAttribute("data-course-tab", "grades");
  await page.goForward();
  await expect(workspace(page)).toHaveAttribute("data-course-tab", "notes");
  // An unknown tab goes to Overview; a missing course never shows another course.
  await page.goto("/courses/bio-112/unknown");
  await expect(page).toHaveURL(/\/courses\/bio-112\/overview$/);
  await page.goto("/courses/no-such-course/work");
  await expect(page.getByRole("alert")).toContainText("Course not found");
  await expect(page.locator(".course-workspace")).toHaveCount(0);
  await expect(page.getByText("Module 6 knowledge check")).toHaveCount(0);
  // Global tools stay reachable.
  await page.getByRole("navigation", { name: "Primary navigation" }).getByRole("link", { name: /^Assignments/ }).click();
  await expect(page.getByRole("heading", { name: /^Assignments/ })).toBeVisible();
});

test("J143 switching courses keeps the tab; pinning and a custom order persist and never touch the course records", async ({ page }) => {
  await page.goto("/");
  const before = await page.evaluate(key => localStorage.getItem(key), ACADEMIC);
  await page.goto("/courses/bio-112/calendar");
  await page.getByLabel("Switch course").selectOption("his-210");
  await expect(page).toHaveURL(/\/courses\/his-210\/calendar$/);
  await expect(workspace(page)).toHaveAttribute("data-course-id", "his-210");
  // Pin from the workspace, then on the Courses page.
  await page.getByRole("button", { name: "Pin course" }).click();
  await expect(page.getByRole("button", { name: "Pinned" })).toHaveAttribute("aria-pressed", "true");
  await page.goto("/courses");
  const cards = page.locator(".course-grid .course-card");
  await expect(cards.first()).toHaveAttribute("data-course-id", "his-210"); // pinned first
  await page.getByRole("button", { name: "Pin MAT 151" }).click();
  await page.getByRole("tab", { name: /Pinned/ }).click();
  await expect(cards).toHaveCount(2);
  // Arrange: move MAT 151 before HIS 210 among the pinned courses.
  await page.getByRole("button", { name: "Arrange" }).click();
  await page.getByRole("button", { name: "Move MAT 151 earlier" }).click();
  await page.reload();
  await page.getByRole("tab", { name: /Pinned/ }).click();
  await expect(cards.nth(0)).toHaveAttribute("data-course-id", "mat-151");
  await expect(cards.nth(1)).toHaveAttribute("data-course-id", "his-210");
  // Unpin.
  await page.getByRole("button", { name: "Unpin MAT 151" }).click();
  await expect(cards).toHaveCount(1);
  const stored = await page.evaluate(key => JSON.parse(localStorage.getItem(key)), APPEARANCE);
  expect(stored.courses["his-210"]).toEqual({ pinned: true });
  expect(stored.courses["mat-151"]).toBeUndefined();
  expect(stored.courseOrder.slice(0, 2)).toEqual(["mat-151", "his-210"]);
  // Course identity and academic records are untouched by organization.
  expect(await page.evaluate(key => localStorage.getItem(key), ACADEMIC)).toBe(before);
});

test("J144 colour and icon are stored by course id, survive archive and restore, and the theme migrates without loss", async ({ page }) => {
  await page.addInitScript(() => { if (!localStorage.getItem("northstar-5-appearance-v1")) localStorage.setItem("northstar-theme", "light"); });
  await page.goto("/courses/eng-204/overview");
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light"); // 5.0.5.7 preference kept
  const look = page.getByRole("region", { name: "Course appearance" });
  await look.getByLabel("Colour").selectOption("teal");
  await look.getByLabel("Icon").selectOption("book");
  await expect(page.locator(".course-workspace h1")).toHaveClass(/tone-teal/);
  // Archive and restore: the preference stays (it is keyed by the course id, not the lifecycle).
  await page.getByRole("button", { name: "Archive course" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Archive course" }).click();
  await page.locator(".course-state-banner").getByRole("button", { name: "Restore" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Restore course" }).click();
  await page.reload();
  await expect(look.getByLabel("Colour")).toHaveValue("teal");
  await expect(look.getByLabel("Icon")).toHaveValue("book");
  const stored = await page.evaluate(() => ({ appearance: JSON.parse(localStorage.getItem("northstar-5-appearance-v1")), legacy: localStorage.getItem("northstar-theme") }));
  expect(stored.appearance).toMatchObject({ format: "northstar-appearance", schemaVersion: 1, theme: "light", courses: { "eng-204": { color: "teal", icon: "book" } } });
  expect(stored.legacy).toBe("light"); // still readable by 5.0.5.7
  await page.goto("/courses");
  await expect(page.locator('.course-card[data-course-id="eng-204"]')).toHaveClass(/tone-teal/);
});

test("J144b an unreadable appearance store is kept aside and the app still works with defaults", async ({ page }) => {
  await page.addInitScript(() => { if (!sessionStorage.getItem("seeded")) { localStorage.setItem("northstar-5-appearance-v1", "{broken"); sessionStorage.setItem("seeded", "1"); } });
  await page.goto("/courses");
  await expect(page.getByRole("heading", { name: /^Courses/ })).toBeVisible();
  await page.getByRole("button", { name: "Pin ENG 204" }).click();
  const stored = await page.evaluate(() => ({ kept: localStorage.getItem("northstar-5-appearance-unreadable-v1"), now: JSON.parse(localStorage.getItem("northstar-5-appearance-v1")) }));
  expect(stored.kept).toBe("{broken");
  expect(stored.now.courses["eng-204"]).toEqual({ pinned: true });
});

test("J145 Settings has six groups (5.0.6.3 adds Academic Calendar) and keeps every 5.0.5.7 capability", async ({ page }) => {
  await page.goto("/settings");
  const nav = page.getByRole("navigation", { name: "Settings sections" });
  for (const group of ["Appearance and Worlds", "Academic Calendar", "Dashboard", "Canvas and Data", "Backup and Recovery", "Advanced"]) {
    await expect(nav.getByRole("link", { name: group })).toBeVisible();
    await expect(page.getByRole("region", { name: group.toUpperCase() })).toBeVisible();
  }
  const region = name => page.getByRole("region", { name });
  await expect(region("APPEARANCE AND WORLDS").getByRole("group", { name: "Workspace theme" })).toBeVisible();
  await expect(region("CANVAS AND DATA").getByRole("link", { name: /View Canvas status/ })).toBeVisible();
  await expect(region("BACKUP AND RECOVERY").getByRole("button", { name: /Export backup/ })).toBeVisible();
  await expect(region("BACKUP AND RECOVERY").getByText("Choose backup")).toBeVisible();
  await expect(region("BACKUP AND RECOVERY").getByRole("button", { name: /Reset demo workspace/ })).toBeVisible();
  await expect(region("ADVANCED").getByRole("link", { name: /Open Developer Console/ })).toBeVisible();
  await expect(region("ADVANCED")).toContainText("ABOUT THIS BUILD");
  // The theme switch still works and is stored in both keys.
  await region("APPEARANCE AND WORLDS").getByRole("button", { name: "Light" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  expect(await page.evaluate(() => localStorage.getItem("northstar-theme"))).toBe("light");
});

test("J146 the new features write only the appearance store: the academic workspace and the dashboard are not rewritten", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: /^Good (morning|afternoon|evening)!$/ })).toBeVisible();
  const snapshot = () => page.evaluate(([a, d]) => ({ academic: localStorage.getItem(a), dashboard: localStorage.getItem(d) }), [ACADEMIC, DASHBOARD]);
  const before = await snapshot();
  for (const path of ["/courses", "/courses/mat-151/overview", "/courses/mat-151/work", "/courses/mat-151/calendar", "/courses/mat-151/grades", "/courses/mat-151/materials", "/courses/mat-151/notes", "/settings"]) {
    await page.goto(path);
    await expect(page.locator("#main-content")).toBeVisible();
  }
  await page.goto("/courses");
  await page.getByRole("button", { name: "Pin MAT 151" }).click();
  await page.goto("/courses/mat-151/overview");
  await page.getByRole("region", { name: "Course appearance" }).getByLabel("Colour").selectOption("rose");
  expect(await snapshot()).toEqual(before);
});

test("J147 D-5062-01: an archived pinned course leaves the Pinned section, keeps its pin, and returns when restored", async ({ page }) => {
  await page.goto("/courses");
  await page.getByRole("button", { name: "Pin HIS 210" }).click();
  await page.getByRole("button", { name: "Pin ENG 204" }).click();
  await page.getByRole("tab", { name: /Pinned/ }).click();
  const cards = page.locator(".course-grid .course-card");
  await expect(cards).toHaveCount(2);
  const before = await page.evaluate(() => localStorage.getItem("northstar-5-academic-demo-v1"));
  // Archive HIS 210 from the Active section.
  await page.getByRole("tab", { name: /Active/ }).click();
  await page.getByRole("button", { name: "Archive HIS 210" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Archive course" }).click();
  await page.getByRole("tab", { name: /Pinned/ }).click();
  await expect(cards).toHaveCount(1);
  await expect(cards.first()).toHaveAttribute("data-course-id", "eng-204");
  // Still reachable from Archived, still pinned (the preference is kept, not deleted).
  await page.getByRole("tab", { name: /Archived/ }).click();
  await expect(page.locator('.course-card[data-course-id="his-210"]')).toBeVisible();
  await expect(page.getByRole("button", { name: "Unpin HIS 210" })).toHaveAttribute("aria-pressed", "true");
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem("northstar-5-appearance-v1")).courses["his-210"])).toEqual({ pinned: true });
  // Not offered by the course switcher while archived.
  await page.goto("/courses/eng-204/overview");
  await expect(page.getByLabel("Switch course").locator('option[value="his-210"]')).toHaveCount(0);
  // Restore: the pin comes back with the course.
  await page.goto("/courses/his-210/overview");
  await page.locator(".course-state-banner").getByRole("button", { name: "Restore" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Restore course" }).click();
  await page.goto("/courses");
  await page.getByRole("tab", { name: /Pinned/ }).click();
  await expect(cards).toHaveCount(2);
  // Only the personal visibility field changed; no other course data was touched.
  const after = await page.evaluate(() => localStorage.getItem("northstar-5-academic-demo-v1"));
  const strip = text => { const value = JSON.parse(text); delete value.revision; delete value.updatedAt; value.courses = value.courses.map(({ visibility, visibilityChangedAt, updatedAt, ...rest }) => rest); return value; };
  expect(strip(after)).toEqual(strip(before));
});
