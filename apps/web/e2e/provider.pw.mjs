import { test, expect } from "./fixtures.mjs";
import { findSmallTargets, measureContrast, sampleGradientContrast } from "./contrast-shared.mjs";

// Phase 5.0.1 provider journeys (J47–J55). They run the real build, the real BFF (server/bff/handler.ts) and the
// SIMULATED upstream (server/fixtures) mounted by `vite preview` with NORTHSTAR_BFF=simulated. No real Canvas tenant is
// contacted and no institution data exists here: these journeys verify NORTHSTAR's behaviour, not a Canvas tenant.
const BFF = "/api/northstar/v1";

async function scenario(page, name) {
  const response = await page.request.post(BFF + "/simulated/scenario", { headers: { "x-northstar-bff": "1", "content-type": "application/json" }, data: { scenario: name } });
  expect(response.ok()).toBe(true);
}

async function connect(page) {
  await page.goto("/integrations/canvas");
  await page.getByRole("button", { name: "Connect Simulated provider" }).click();
  await expect(page.getByRole("heading", { name: /^Connected · canvas\.simulated\.northstar\.invalid/ })).toBeVisible();
  await expect(page.locator(".sync-indicator")).toContainText("Synced", { timeout: 30_000 });
}

/** Opens a page by full navigation and waits until the provider store and bridge state have loaded (no route transition
 * is in progress while the journey types into a form). */
async function open(page, path) {
  await page.goto(path);
  await expect(page.locator(".sync-indicator")).toBeVisible();
  await page.waitForTimeout(300);
}
async function assignmentHref(page, title) {
  await open(page, "/assignments");
  return page.getByRole("link", { name: title }).getAttribute("href");
}
async function openAssignment(page, title) {
  await open(page, await assignmentHref(page, title));
  await expect(page.getByRole("heading", { name: new RegExp(title.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")) })).toBeVisible();
}

/**
 * Starts a manual refresh and waits until that run has FINISHED with a successful outcome. (Until 2026-11-30 this
 * waited for the Refresh button to be enabled, which the UI showed for a moment after the run had started — the J48
 * qualification failure, root cause D1 in docs/5.0.1/J48-ROOT-CAUSE.md.)
 */
async function refresh(page) {
  await open(page, "/integrations/canvas");
  const finished = page.locator(".editor-hint", { hasText: / · manual · (Synchronized|Partly synchronized) · / });
  const before = await finished.count();
  await page.getByRole("button", { name: /Refresh now/ }).click();
  // D1: the run shows as in progress at once, so the button is never enabled while a run is starting.
  await expect(page.getByRole("button", { name: /Synchronizing/ })).toBeDisabled();
  await expect(finished).toHaveCount(before + 1, { timeout: 30_000 });
  await expect(page.getByRole("button", { name: /Refresh now/ })).toBeEnabled();
}

test.beforeEach(async ({ page }) => {
  await page.goto("/");
  await scenario(page, "baseline");
});

test("J47 connect the simulated provider: canonical Canvas records appear once in every workspace, read-only and labelled", async ({ page }) => {
  await page.goto("/integrations/canvas");
  await expect(page.getByText("SIMULATED PROVIDER — NOT CANVAS")).toBeVisible();
  await expect(page.getByText("NOT CONNECTED")).toBeVisible();
  await connect(page);
  await expect(page.getByText(/Partly synchronized|Synchronized/).first()).toBeVisible();
  const device = page.getByRole("region", { name: "Data on this device" });
  await expect(device.getByRole("button", { name: "Export my plans and notes" })).toBeVisible();
  await device.getByRole("button", { name: "Verify data integrity" }).click();
  await expect(device.getByRole("status")).toContainText("Integrity check passed");

  await page.goto("/assignments");
  const row = page.locator(".assignment-row", { hasText: "Lab Report 3: Enzyme Kinetics" });
  await expect(row).toHaveCount(1);
  await expect(row.locator(".origin-label")).toHaveText("CANVAS");
  await expect(row.getByRole("button", { name: /Edit|Delete/ })).toHaveCount(0);
  // 5.0.2 (CS-5): the official state is its own badge with provenance; no personal state is invented for it.
  const gradedRow = page.locator(".assignment-row", { hasText: "Problem Set 6" });
  await expect(gradedRow.locator(".status-pill.status-graded")).toHaveText("GradedFROM CANVAS");
  await expect(gradedRow.locator(".personal-state")).toHaveCount(0);
  await expect(page.locator(".assignment-row", { hasText: "Midterm Project Proposal" })).toContainText("No official due date");

  await page.goto("/courses");
  await expect(page.locator(".course-card", { hasText: "Cell Biology" })).toContainText("Dr. Ada Lin");
  await expect(page.locator(".course-card", { hasText: "Modern World History" })).toHaveCount(1); // official name, not the nickname
  await page.goto("/calendar");
  // The fixture puts this event tomorrow at 19:00 and calendar weeks start on Sunday, so on a Saturday it is in next
  // week's view (5.0.4.2: J47 failed on Saturday 2026-12-05 on the untouched 5.0.4.1 build for this reason alone).
  if (await page.evaluate(() => new Date().getDay() === 6)) await page.getByRole("button", { name: "Next week" }).click();
  await expect(page.getByText("Lab Section — Room 214")).toBeVisible();
  await expect(page.getByText("Cancelled Seminar")).toHaveCount(0);
  await page.goto("/gradebook");
  const grade = page.locator(".grade-record", { hasText: "Problem Set 6" });
  await expect(grade).toContainText("18 / 20");
  await expect(grade).toContainText("GRADED");
  // 5.0.5.3 G-7: a Canvas grade shows its source and freshness, like every other Canvas value.
  await expect(grade.locator(".source-note")).toContainText("Simulated provider · Current");
  await page.goto("/resources");
  await expect(page.locator(".resource-card", { hasText: "Enzyme Kinetics Overview" })).toContainText("CANVAS");
  await page.goto("/");
  await expect(page.getByText(/Simulated provider connected \(not Canvas\)/)).toBeVisible();
});

test("J48 official record and personal plan stay separate; a provider refresh never overwrites the plan", async ({ page }) => {
  await connect(page);
  await openAssignment(page, "Lab Report 3: Enzyme Kinetics");
  const official = page.getByRole("region", { name: "Official Simulated provider record" });
  await expect(official).toContainText("Not submitted");
  await expect(page.locator("main")).not.toContainText("alert(");
  await expect(official.getByRole("link", { name: "lab guide" })).toHaveAttribute("href", "https://example.org/lab-guide");
  await expect(official).toContainText("Data analysis");
  const plan = page.getByRole("form", { name: "Your personal plan" });
  await plan.getByLabel("Planning status").selectOption("in_progress");
  await plan.getByLabel("Priority").selectOption("urgent");
  await plan.getByLabel("Personal notes").fill("Draft the introduction tonight");
  await plan.getByRole("button", { name: "Save personal plan" }).click();
  await expect(plan.getByRole("status")).toContainText("Saved on this device");
  await expect(official).toContainText("Not submitted"); // a personal status never becomes an official one

  await scenario(page, "due-date-changed");
  await refresh(page);
  await openAssignment(page, "Lab Report 3: Enzyme Kinetics");
  await expect(page.getByRole("form", { name: "Your personal plan" }).getByLabel("Personal notes")).toHaveValue("Draft the introduction tonight");
  await expect(page.getByRole("region", { name: "Official Simulated provider record" })).toContainText("Changed: dueAt");
  await expect(page.locator(".assignment-detail-notes")).toContainText("Draft the introduction tonight");
});

test("J49 graded work shows official feedback, rubric points and grade; hidden scores are not shown as zero", async ({ page }) => {
  await connect(page);
  await page.goto("/assignments");
  await page.getByRole("link", { name: "Problem Set 6" }).click();
  const official = page.getByRole("region", { name: "Official Simulated provider record" });
  await expect(official).toContainText("Graded");
  await expect(official).toContainText("18 / 20");
  await expect(official).toContainText("Great work on question 4.");
  await expect(official).toContainText("14 / 15 pts · One sign error in 3b.");
  await page.goto("/assignments");
  await page.getByRole("link", { name: "Primary Source Analysis 1" }).click();
  await expect(page.getByRole("region", { name: "Official Simulated provider record" })).toContainText("Score not visible to you yet");
});

test("J50 course hub: modules in order with coverage disclosure, permission-denied files, page body read on demand and sanitized", async ({ page }) => {
  await connect(page);
  await page.goto("/courses");
  await page.locator(".course-card", { hasText: "Cell Biology" }).getByRole("link").click();
  // 5.0.6.1: the official course record is on the course workspace's Overview, the course content on Materials.
  await expect(page.getByRole("region", { name: "Official Simulated provider course" })).toContainText("A-");
  await page.getByRole("navigation", { name: "Course sections" }).getByRole("link", { name: "Materials" }).click();
  const content = page.getByRole("region", { name: "Course content" });
  await expect(content).toContainText("Week 12: Enzymes");
  await expect(content.locator(".priority", { hasText: "Quiz 4: Membranes" })).toContainText("Opens in Canvas");
  await expect(content.locator(".priority", { hasText: "Interactive Simulation" })).toContainText("Not shown in NORTHSTAR");
  const pageRow = content.locator(".detail-related", { hasText: "Enzyme Kinetics Overview" });
  await pageRow.getByRole("button", { name: "Read page" }).click();
  await expect(pageRow).toContainText("Enzymes lower activation energy.");
  await expect(pageRow).not.toContainText("document.cookie");
  await expect(pageRow.getByRole("link", { name: "Enzyme kinetics" })).toHaveAttribute("href", "https://en.wikipedia.org/wiki/Enzyme_kinetics");
  await page.goto("/courses");
  await page.locator(".course-card", { hasText: "Modern World History" }).getByRole("link").click();
  await page.getByRole("navigation", { name: "Course sections" }).getByRole("link", { name: "Materials" }).click();
  await expect(page.getByText("This course does not let NORTHSTAR list its files.")).toBeVisible();
});

test("J51 offline: cached Canvas data stays readable, an offline plan edit is pending, and reconnect reconciles it", async ({ page, context }) => {
  await connect(page);
  await page.goto("/assignments");
  const href = await page.getByRole("link", { name: "Map Exercise" }).getAttribute("href");
  await page.evaluate(async () => { await navigator.serviceWorker.ready; });
  await context.setOffline(true);
  await page.goto(href);
  await expect(page.getByRole("heading", { name: /Map Exercise/ })).toBeVisible();
  await expect(page.locator(".sync-indicator")).toContainText("Offline");
  const plan = page.getByRole("form", { name: "Your personal plan" });
  await plan.getByLabel("Personal notes").fill("Outline the map legend");
  await plan.getByRole("button", { name: "Save personal plan" }).click();
  await expect(plan.getByRole("status")).toContainText("checked against Canvas when data is current");
  await page.goto("/integrations/canvas");
  await expect(page.getByText(/1 personal edits pending a check/)).toBeVisible();
  await context.setOffline(false);
  await page.evaluate(() => window.dispatchEvent(new Event("online")));
  await expect(page.getByText(/0 personal edits pending a check/)).toBeVisible({ timeout: 30_000 });
  await page.goto(href);
  await expect(page.getByRole("form", { name: "Your personal plan" })).toContainText("checked against current Canvas data");
});

test("J52 an official due date moving before the personal target becomes a review notice; both dates are kept", async ({ page }) => {
  await connect(page);
  await openAssignment(page, "Lab Report 3: Enzyme Kinetics");
  const plan = page.getByRole("form", { name: "Your personal plan" });
  // Target: one hour before the current official due date (+2 days), which the change moves to +1 day.
  const target = await page.evaluate(() => { const due = new Date(Date.now() + 2 * 86400000); due.setUTCHours(22, 59, 0, 0); const local = new Date(due.getTime() - due.getTimezoneOffset() * 60000); return local.toISOString().slice(0, 16); });
  await plan.getByLabel("Personal target date").fill(target);
  await plan.getByRole("button", { name: "Save personal plan" }).click();
  await expect(plan.getByRole("status")).toContainText("Saved on this device");
  await scenario(page, "due-date-changed");
  await refresh(page);
  const review = page.getByRole("region", { name: "Conflicts and notices" });
  await expect(review).toContainText("The official due date moved before your personal target date");
  await expect(page.locator(".sync-indicator b")).toHaveText("1");
  await review.getByRole("button", { name: "Acknowledge (keep everything)" }).click();
  await expect(review).toContainText("Nothing needs your review.");
});

test("J53 cross-tab: a personal plan saved in one tab appears in another without a reload", async ({ page, context }) => {
  await connect(page);
  await page.goto("/assignments");
  const href = await page.getByRole("link", { name: "Timeline Draft" }).getAttribute("href");
  const other = await context.newPage();
  await other.goto(href);
  await expect(other.getByRole("heading", { name: /Timeline Draft/ })).toBeVisible();
  await open(page, href);
  const plan = page.getByRole("form", { name: "Your personal plan" });
  await plan.getByLabel("Personal notes").fill("Shared across tabs");
  await plan.getByRole("button", { name: "Save personal plan" }).click();
  await expect(other.locator(".assignment-detail-notes")).toContainText("Shared across tabs");
});

test("J54 revoked authorization stops reads, keeps cached data stale-labelled, and disconnect preserves personal data", async ({ page }) => {
  await connect(page);
  await openAssignment(page, "Map Exercise");
  const plan = page.getByRole("form", { name: "Your personal plan" });
  await plan.getByLabel("Personal notes").fill("Keep after disconnect");
  await plan.getByRole("button", { name: "Save personal plan" }).click();
  await expect(plan.getByRole("status")).toContainText("Saved on this device");
  await scenario(page, "revoke-token");
  await page.goto("/integrations/canvas");
  await page.getByRole("button", { name: /Refresh now/ }).click();
  await expect(page.getByRole("heading", { name: "Authorization expired or revoked" })).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole("button", { name: "Reauthorize Simulated provider" })).toBeVisible();
  await openAssignment(page, "Map Exercise");
  await expect(page.locator(".source-note").first()).toContainText("Stale — not verified recently");
  await scenario(page, "baseline");
  await page.goto("/integrations/canvas");
  await page.getByRole("button", { name: "Disconnect and keep cached data" }).click();
  await expect(page.getByText("NOT CONNECTED")).toBeVisible();
  // 5.0.5.3 G-4: the grant was already refused, so there was nothing left to revoke, and the owner is told so.
  await expect(page.getByTestId("disconnect-result")).toContainText("no longer accepted this authorization");
  await openAssignment(page, "Map Exercise");
  await expect(page.locator(".assignment-detail-notes")).toContainText("Keep after disconnect");
});

test("J56 a sync interrupted by a reload is cancelled, never left running, and the next refresh completes (D2)", async ({ page }) => {
  await connect(page);
  await scenario(page, "slow-responses");
  await open(page, "/integrations/canvas");
  await page.getByRole("button", { name: /Refresh now/ }).click();
  await expect(page.getByRole("button", { name: /Synchronizing/ })).toBeDisabled();
  await expect(page.locator(".editor-hint", { hasText: / · manual · Synchronizing · / })).toHaveCount(1);
  await page.reload(); // the tab goes away mid-run
  await expect(page.locator(".sync-indicator")).toBeVisible();
  await scenario(page, "baseline");
  await page.getByRole("button", { name: /Refresh now/ }).click();
  await expect(page.locator(".editor-hint", { hasText: / · manual · (Synchronized|Partly synchronized) · / })).toHaveCount(1, { timeout: 30_000 });
  await expect(page.locator(".editor-hint", { hasText: / · manual · Cancelled · / })).toHaveCount(1);
  await expect(page.locator(".editor-hint", { hasText: / · Synchronizing · / })).toHaveCount(0);
});

test("J55 accessibility of the connected provider surfaces: names, WCAG AA contrast and 24px targets, both themes", async ({ page }) => {
  test.setTimeout(120_000);
  await connect(page);
  await page.goto("/assignments");
  const assignment = await page.getByRole("link", { name: "Problem Set 6" }).getAttribute("href");
  await page.goto("/courses");
  const course = await page.locator(".course-card", { hasText: "Cell Biology" }).getByRole("link").getAttribute("href");
  const problems = [];
  for (const theme of ["midnight", "light"]) {
    await page.evaluate(value => localStorage.setItem("northstar-theme", value), theme);
    for (const route of ["/integrations/canvas", assignment, course]) {
      await page.goto(route);
      await expect(page.locator("main#main-content")).toBeVisible();
      await expect(page.locator(".screen-loading")).toHaveCount(0); // D-507-02: an on-demand screen has loaded
      await page.waitForTimeout(200);
      const { failing, uncertain } = await page.evaluate(measureContrast);
      for (const item of failing) problems.push(`${theme} ${route}: contrast ${item.ratio}:1 < ${item.need}:1 for "${item.text}" (${item.color})`);
      for (const item of uncertain) { const sampled = await sampleGradientContrast(page, item); if (!sampled.pass) problems.push(`${theme} ${route}: contrast over gradient ${sampled.worst}:1 for "${item.text}"`); }
      for (const target of await page.evaluate(findSmallTargets)) problems.push(`${theme} ${route}: small target ${target}`);
    }
  }
  expect(problems).toEqual([]);
});

// NORTHSTAR 5.0.5.3 (docs/5.0.5/CANVAS-INTEGRATION-AUDIT-5.0.5.3.md). Simulated provider only, as every journey here.
test("J109 disconnect reports that the provider confirmed the revocation, and cached data stays readable", async ({ page }) => {
  await connect(page);
  await page.getByRole("button", { name: "Disconnect and keep cached data" }).click();
  await expect(page.getByText("NOT CONNECTED")).toBeVisible();
  await expect(page.getByTestId("disconnect-result")).toContainText("Simulated provider confirmed that NORTHSTAR's access was revoked.");
  await openAssignment(page, "Map Exercise");
  await expect(page.locator(".source-note").first()).toContainText("Stale — not verified recently");
});

test("J110 scheduled sync: opening NORTHSTAR refreshes data older than the interval, and so does staying open", async ({ page }) => {
  await connect(page);
  // 31 minutes later (the default interval is 30): the app is opened again.
  await page.clock.install({ time: new Date(Date.now() + 31 * 60_000) });
  await open(page, "/integrations/canvas");
  const automatic = page.locator(".editor-hint", { hasText: / · automatic · / });
  await expect(automatic).toHaveCount(1, { timeout: 30_000 });
  await expect(page.locator(".sync-indicator")).toContainText("Synced", { timeout: 30_000 });
  // The page stays visible for another 31 minutes: the once-a-minute check starts the next automatic refresh.
  await page.clock.fastForward("31:00");
  await expect(automatic).toHaveCount(2, { timeout: 30_000 });
});
