// Writes data with the 5.0.6 build, then opens the accepted 5.0.5.7 build on the same origin with that data.
const { chromium } = require("playwright");
const { spawn } = require("child_process");
const [newDist, oldDist, out] = process.argv.slice(2);
const serve = async dist => {
  const p = spawn("node", ["node_modules/.bin/vite", "preview", "--outDir", dist, "--port", "4199", "--strictPort", "--host", "127.0.0.1"], { cwd: "/home/user/NORTHSTAR-2.0/apps/web", stdio: "ignore" });
  for (let i = 0; i < 60; i++) { try { const r = await fetch("http://127.0.0.1:4199/"); if (r.ok) return p; } catch {} await new Promise(r => setTimeout(r, 250)); }
  throw new Error("server did not start");
};
const stop = p => new Promise(r => { p.on("exit", () => setTimeout(r, 300)); p.kill(); });
(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1194, height: 834 } });
  const page = await ctx.newPage();
  const result = { new: {}, old: {} };
  let server = await serve(newDist);
  await page.goto("http://127.0.0.1:4199/");
  await page.getByRole("heading", { name: /^Good (morning|afternoon|evening)!$/ }).waitFor();
  await page.goto("http://127.0.0.1:4199/courses");
  await page.getByRole("button", { name: "Pin BIO 112" }).click();
  await page.goto("http://127.0.0.1:4199/courses/bio-112/overview");
  await page.getByRole("region", { name: "Course appearance" }).getByLabel("Colour").selectOption("violet");
  await page.goto("http://127.0.0.1:4199/settings");
  await page.getByRole("button", { name: "Light" }).click();
  result.new.version = await page.evaluate(() => document.title);
  const dump = await page.evaluate(() => Object.fromEntries(Object.keys(localStorage).map(k => [k, localStorage.getItem(k)])));
  result.new.keys = Object.keys(dump).sort();
  await stop(server);
  server = await serve(oldDist);
  // Same origin, so the 5.0.5.7 build sees exactly what 5.0.6 wrote.
  await page.goto("http://127.0.0.1:4199/");
  await page.getByRole("heading", { name: /^Good (morning|afternoon|evening)!$/ }).waitFor();
  result.old.version = await page.evaluate(() => document.title);
  result.old.theme = await page.evaluate(() => document.documentElement.dataset.theme);
  result.old.recoveryBanner = await page.locator(".storage-warning").count();
  result.old.dashboardCards = await page.locator(".dash-card").count();
  await page.goto("http://127.0.0.1:4199/courses");
  result.old.courses = await page.locator(".course-card").count();
  await page.goto("http://127.0.0.1:4199/courses/bio-112");
  result.old.courseHub = await page.getByRole("heading", { name: /General Biology/ }).count();
  const after = await page.evaluate(() => Object.fromEntries(Object.keys(localStorage).map(k => [k, localStorage.getItem(k)])));
  result.old.appearanceKept = after["northstar-5-appearance-v1"] === dump["northstar-5-appearance-v1"];
  result.old.academicUnchanged = after["northstar-5-academic-demo-v1"] === dump["northstar-5-academic-demo-v1"];
  result.old.dashboardUnchanged = after["northstar-5-dashboard-v1"] === dump["northstar-5-dashboard-v1"];
  await stop(server);
  // And back to 5.0.6: the preferences are still there.
  server = await serve(newDist);
  await page.goto("http://127.0.0.1:4199/courses");
  result.back = { firstCard: await page.locator(".course-grid .course-card").first().getAttribute("data-course-id"), theme: await page.evaluate(() => document.documentElement.dataset.theme) };
  await stop(server);
  require("fs").writeFileSync(out, JSON.stringify(result, null, 2));
  console.log(JSON.stringify(result));
  await browser.close();
})().catch(e => { console.error(String(e).slice(0, 400)); process.exit(1); });
