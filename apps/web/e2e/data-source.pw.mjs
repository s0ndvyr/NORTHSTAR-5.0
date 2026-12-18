import { test, expect } from "./fixtures.mjs";

// 5.0.5.7 Canvas data-source integrity (J135–J140), on the iPad Pro 11-inch viewport. The real build, the real BFF and the
// SIMULATED upstream (no Canvas tenant). Every check identifies demo records by their stored provenance (source: "demo")
// and checks the screens for them, so a label can never pass while demo records are still shown.
const BFF = "/api/northstar/v1";
const KEY = "northstar-5-academic-demo-v1";
const ROUTES = ["/", "/courses", "/assignments", "/calendar", "/gradebook", "/resources", "/study", "/review"];

test.use({ viewport: { width: 1180, height: 820 } });

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    if (sessionStorage.getItem("northstar-e2e-clean") !== "1") { localStorage.clear(); sessionStorage.setItem("northstar-e2e-clean", "1"); }
  });
});
test.afterEach(async ({ page }) => { await scenario(page, "baseline"); });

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
/** Demo course codes and record titles, read from the stored workspace by provenance. */
async function demoFingerprints(page) {
  return page.evaluate(key => {
    const stored = JSON.parse(localStorage.getItem(key));
    const demo = list => (list ?? []).filter(item => item.source === "demo");
    return {
      codes: demo(stored.courses).map(course => course.code),
      titles: [...demo(stored.assignments), ...demo(stored.events), ...demo(stored.gradeItems), ...demo(stored.resources)].map(item => item.title),
      prompts: demo(stored.studyCards).map(card => card.prompt),
      count: [stored.courses, stored.assignments, stored.events, stored.gradeItems, stored.resources, stored.studyCards].reduce((sum, list) => sum + demo(list).length, 0),
    };
  }, KEY);
}
async function expectNoDemoOnScreens(page, demo) {
  for (const route of ROUTES) {
    await page.goto(route);
    await expect(page.locator("#main-content")).toBeVisible();
    await page.waitForTimeout(250);
    const text = await page.locator("#main-content").innerText();
    for (const code of demo.codes) expect(text, route + " shows demo course " + code).not.toContain(code);
    for (const title of [...demo.titles, ...demo.prompts]) expect(text, route + " shows demo record " + title).not.toContain(title);
  }
}
const badge = page => page.locator(".topbar .data-source-state");

test("J135 a new installation is the labelled demo workspace; connecting replaces every demo record on every screen (G1–G5, G11, G12)", async ({ page }) => {
  await page.goto("/");
  await expect(badge(page)).toHaveText("LOCAL DEMO DATA");
  await expect(badge(page)).toHaveAttribute("data-source-kind", "demo");
  const demo = await demoFingerprints(page);
  expect(demo.codes.length).toBeGreaterThan(0);
  await page.goto("/courses");
  await expect(page.locator("#main-content")).toContainText(demo.codes[0]);

  await connect(page);
  // Baseline: one simulated course does not share Files (Canvas 403), so the sync is partial and says so.
  await expect(badge(page)).toHaveText("SIMULATED PROVIDER DATA · PARTIAL SYNC");
  await expect(badge(page)).toHaveAttribute("data-source-kind", "provider-partial");
  const panel = page.getByRole("region", { name: "Data shown in NORTHSTAR" });
  await expect(panel).toContainText(demo.count + " demo records hidden from every workspace");
  await expect(panel).toContainText("Not shared by Simulated provider: Files in 1 scope.");
  await expectNoDemoOnScreens(page, demo);
  await page.goto("/courses");
  for (const code of ["BIO 220", "HIST 105"]) await expect(page.locator("#main-content")).toContainText(code); // CHEM 101 is concluded in Canvas
  await expect(page.locator("#main-content")).toContainText("Simulated provider courses are official and read-only; demo courses are not shown");
  // Nothing was deleted: the demo records are still stored in this browser.
  expect((await demoFingerprints(page)).count).toBe(demo.count);
  // The dashboard's own source line agrees with the badge.
  await page.goto("/");
  await expect(page.locator(".dash-footnote")).toContainText("Simulated provider connected (not Canvas)");
  await expect(page.locator(".dash-footnote")).not.toContainText("Local demo workspace");
});

test("J136 the student's own records stay visible and labelled Yours beside Canvas; a record on a demo course is hidden, not deleted (G6)", async ({ page }) => {
  await page.goto("/");
  await expect(badge(page)).toHaveText("LOCAL DEMO DATA");
  await page.evaluate(key => {
    const stored = JSON.parse(localStorage.getItem(key));
    const now = new Date().toISOString();
    const course = { ...stored.courses[0], id: "course-own-j136", code: "OWN 136", name: "My own seminar", source: "northstar", updatedAt: now };
    const template = stored.assignments.find(item => item.courseId === stored.courses[0].id);
    const mine = { ...template, id: "asg-own-j136", courseId: course.id, title: "My own planning task J136", source: "northstar", updatedAt: now };
    const onDemo = { ...template, id: "asg-own-demo-j136", title: "Mine on a demo course J136", source: "northstar", updatedAt: now };
    stored.courses.push(course); stored.assignments.push(mine, onDemo); stored.revision += 1;
    localStorage.setItem(key, JSON.stringify(stored));
  }, KEY);
  await page.reload();
  await connect(page);
  await page.goto("/assignments");
  const row = page.locator(".assignment-row", { hasText: "My own planning task J136" });
  await expect(row).toHaveCount(1);
  await expect(row.locator(".origin-label")).not.toHaveText("CANVAS");
  await expect(page.locator(".assignment-row", { hasText: "Lab Report 3: Enzyme Kinetics" }).locator(".origin-label")).toHaveText("CANVAS");
  await expect(page.locator("#main-content")).not.toContainText("Mine on a demo course J136");
  await page.goto("/courses");
  await expect(page.locator("#main-content")).toContainText("OWN 136");
  await page.goto("/integrations/canvas");
  await expect(page.getByRole("region", { name: "Data shown in NORTHSTAR" })).toContainText("1 of your own record belongs to a demo course and is hidden with it, also still stored.");
  const kept = await page.evaluate(key => JSON.parse(localStorage.getItem(key)).assignments.filter(item => item.id.endsWith("-j136")).map(item => item.title).sort(), KEY);
  expect(kept).toEqual(["Mine on a demo course J136", "My own planning task J136"]);
});

test("J137 Files 403 and Pages 404 in a course are reported as not shared, everything else still arrives, no demo record fills the gap (G7, G8)", async ({ page }) => {
  await page.goto("/");
  const demo = await demoFingerprints(page);
  await scenario(page, "pages-disabled");
  await connect(page);
  await expect(badge(page)).toHaveText("SIMULATED PROVIDER DATA · PARTIAL SYNC");
  const panel = page.getByRole("region", { name: "Data shown in NORTHSTAR" });
  await expect(panel).toContainText("Not shared by Simulated provider: Files in 1 scope, Pages in 1 scope.");
  await expect(panel).not.toContainText("not read this time");
  await page.goto("/assignments");
  await expect(page.locator(".assignment-row", { hasText: "Lab Report 3: Enzyme Kinetics" })).toHaveCount(1); // BIO 220, the course without Pages
  await expectNoDemoOnScreens(page, demo);
});

test("J138 offline, the Canvas records are labelled cached and demo records stay hidden (G9)", async ({ page, context }) => {
  await page.goto("/");
  const demo = await demoFingerprints(page);
  await connect(page);
  await page.goto("/assignments");
  await page.evaluate(async () => { await navigator.serviceWorker.ready; });
  await context.setOffline(true);
  await expect(badge(page)).toHaveText("CACHED SIMULATED PROVIDER DATA");
  await expect(badge(page)).toHaveAttribute("title", /This device is offline\. Showing the Simulated provider records saved in this browser\. Last successful sync /);
  await expect(page.locator(".assignment-row", { hasText: "Lab Report 3: Enzyme Kinetics" })).toHaveCount(1);
  const text = await page.locator("#main-content").innerText();
  for (const title of demo.titles) expect(text).not.toContain(title);
  await context.setOffline(false);
  await expect(badge(page)).toHaveText("SIMULATED PROVIDER DATA · PARTIAL SYNC");
});

test("J139 disconnecting with cached data kept shows cached Canvas data, never a silent switch back to demo (G10)", async ({ page }) => {
  await page.goto("/");
  const demo = await demoFingerprints(page);
  await connect(page);
  await page.getByRole("button", { name: "Disconnect and keep cached data" }).click();
  await expect(page.getByText("NOT CONNECTED")).toBeVisible();
  await expect(badge(page)).toHaveText("CACHED SIMULATED PROVIDER DATA");
  await expect(badge(page)).toHaveAttribute("title", /Simulated provider is disconnected\./);
  await expectNoDemoOnScreens(page, demo);
  await page.goto("/courses");
  await expect(page.locator("#main-content")).toContainText("BIO 220");
});

test("J140 the Developer Console reports the same source (System Monitor row and the copied report)", async ({ page }) => {
  await page.goto("/");
  await connect(page);
  await page.goto("/settings/developer");
  const row = page.getByTestId("dc-row-data-source");
  // 5.0.5.7 final stabilization: the only gap is an area the course does not share, an external limit, not a fault.
  await expect(row).toHaveAttribute("data-state", "healthy");
  await expect(row).toContainText("SIMULATED PROVIDER DATA · PARTIAL SYNC");
  await expect(row).toContainText("demo records hidden (kept)");
});

test("J141 a dropped connection during synchronization is retried: the sync completes and no health row stays degraded (iPad)", async ({ page }) => {
  await page.goto("/");
  // The first provider read fails like Safari waking a backgrounded page ("Load failed"); later reads go through.
  let dropped = 0;
  await page.route("**" + BFF + "/provider/read**", route => { if (dropped === 0) { dropped += 1; return route.abort("failed"); } return route.continue(); });
  await connect(page);
  expect(dropped).toBe(1);
  await page.goto("/settings/developer");
  for (const id of ["sync", "data-source", "network", "background"]) await expect(page.getByTestId("dc-row-" + id), id).toHaveAttribute("data-state", "healthy");
  await expect(page.getByTestId("dc-row-sync")).toContainText("succeeded");
  await expect(page.getByTestId("dc-row-sync")).toContainText("not shared by Canvas");
  await expect(page.getByTestId("dc-row-network")).toContainText("earlier failure(s) recovered");
  // The whole synchronization's duration is synchronization telemetry: shown, but not counted as one slow operation.
  await expect(page.getByTestId("dc-row-sync")).toContainText(/took \d+\.\d s/);
  await expect(page.getByTestId("dc-row-performance")).toContainText(/last full synchronization \d+\.\d s \(synchronization telemetry, not counted\)/);
  // (Canvas authentication stays not-verified here: the simulated provider records no Canvas request trace; unit-tested.)
  // The demo workspace stays hidden behind the real records, and the gap is still reported honestly.
  await expect(badge(page)).toHaveAttribute("data-source-kind", "provider-partial");
});

// 5.0.6.3 (J164): simulated Canvas data only. Real Canvas verification is manual and recorded separately.
test("J164 Canvas facts drive the classification: Canvas's missing flag, late-but-submitted is not missing, a concluded course is inactive, and freshness is shown", async ({ page }) => {
  await connect(page);
  await page.goto("/assignments");
  const freshness = page.locator(".canvas-freshness");
  await expect(freshness).toContainText(/Canvas data is current · last read/);
  await expect(freshness).toContainText("checked every 30 min while open");
  const status = value => page.getByLabel("Show status").selectOption(value);
  const row = title => page.locator(".assignment-row", { hasText: title });
  await status("missing");
  await expect(row("Lab Safety Acknowledgement")).toHaveCount(1);
  await expect(row("Lab Safety Acknowledgement").locator(".cw-line")).toContainText("Canvas marks this missing");
  await expect(row("Reading Response: Chapter 9")).toHaveCount(0);
  await status("submitted");
  await expect(row("Reading Response: Chapter 9").locator(".cw-status")).toHaveText("SubmittedFROM CANVAS");
  await expect(row("Reading Response: Chapter 9").locator(".cw-line")).toContainText("Late in Canvas");
  // The concluded course's work (General Chemistry I, due 200 days ago) is not current work, and is kept.
  await status("all");
  await expect(row("Final Exam")).toHaveCount(0);
  await page.getByLabel(/Include archived and concluded courses/).check();
  await expect(row("Final Exam")).toHaveCount(1);
  await expect(row("Final Exam").locator(".cw-line")).toContainText("Archived course");
  // Manual refresh reads Canvas again and reports it.
  await freshness.getByRole("button", { name: "Refresh now" }).click();
  await expect(freshness).toContainText(/Canvas data is current/, { timeout: 30_000 });
  await expect(freshness.getByRole("button", { name: "Refresh now" })).toBeEnabled({ timeout: 30_000 });
});

// 5.0.6.5 (J169): the two official destinations. Simulated Canvas; the Canvas app itself is not available here, so on
// the emulated iPad the fallback message is what proves the app hand-off was attempted and not silently lost.
test("J169 Open in NORTHSTAR goes to the Canvas app (the same course and assignment), Open in Browser to the official page; no link is ever invented", async ({ page }) => {
  await connect(page);
  await page.goto("/assignments");
  await page.goto(await page.locator(".assignment-row h3 a", { hasText: "Lab Report 3: Enzyme Kinetics" }).getAttribute("href"));
  const actions = page.getByRole("group", { name: "Open the official assignment: Lab Report 3: Enzyme Kinetics" });
  const browserHref = await actions.getByRole("link", { name: "Open in Browser" }).getAttribute("href");
  expect(browserHref).toMatch(/^https:\/\/[^/]+\/courses\/\d+\/assignments\/1000000000000000201$/);
  await expect(actions.getByRole("link", { name: /^Open in NORTHSTAR/ })).toHaveAttribute("href", browserHref); // desktop: the browser
  // The same page as an iPad: the primary action becomes the Canvas app deep link to the same host and path.
  await page.addInitScript(() => Object.defineProperty(Navigator.prototype, "userAgent", { get: () => "Mozilla/5.0 (iPad; CPU OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148" }));
  await page.reload();
  const app = actions.getByRole("link", { name: /^Open in NORTHSTAR \(the Canvas app\)/ });
  await expect(app).toHaveAttribute("href", browserHref.replace(/^https:\/\//, "canvas-student://"));
  await expect(actions.getByRole("link", { name: "Open in Browser" })).toHaveAttribute("href", browserHref);
  await app.click();
  await expect(page.locator(".launch-fallback")).toContainText("The Canvas app did not open", { timeout: 5000 });
  // A Google document from the official instructions opens through its own link in both actions.
  await page.goto("/assignments");
  await page.goto(await page.locator(".assignment-row h3 a", { hasText: "Timeline Draft" }).getAttribute("href"));
  const timeline = page.getByRole("group", { name: "Open the official assignment: Timeline Draft" });
  await expect(timeline.getByRole("link", { name: /^Open in NORTHSTAR/ })).toHaveAttribute("href", "https://docs.google.com/document/d/simulated-timeline-template/edit");
  // Rows carry the same pair; a personal assignment has no official page and shows no invented link.
  await page.goto("/assignments");
  await expect(page.locator(".assignment-row", { hasText: "Map Exercise" }).getByRole("link", { name: "Open in Browser" })).toHaveAttribute("href", /^https:\/\//);
  expect(await page.locator("a[href^='canvas-student://']").evaluateAll(links => links.every(link => /^canvas-student:\/\/[^/]+\/courses\/\d+\/assignments\/\d+/.test(link.getAttribute("href"))))).toBe(true);
});
